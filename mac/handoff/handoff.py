"""Open an Orca session in the Claude Code or Codex desktop app.

The session is copied under a new ID, so the original stays in Orca unchanged and
the two can carry on separately. Only session files are read, never sign-in files.
"""
import argparse, json, os, pty, re, secrets, select, shutil, sqlite3, subprocess, sys, time, uuid
from pathlib import Path
from urllib.parse import quote

HOME = Path.home()
ORCA_DATA = Path(os.environ.get('ORCA_USER_DATA_PATH') or HOME / 'Library/Application Support/orca')
ORCA_CLI = next((c for c in (os.environ.get('ORCA_CLI_COMMAND'), '/Applications/Orca Blocks.app/Contents/Resources/bin/orca') if c and os.path.exists(c)), '/Applications/Orca.app/Contents/Resources/bin/orca')
CLAUDE_HOME, CODEX_HOME = HOME / '.claude', HOME / '.codex'
CLAUDE_HOMES = [HOME / '.claude-orca', CLAUDE_HOME]  # Orca's own folder first, then the normal one
NOTES = HOME / '.local/share/orca-handoff/transcripts'
SENT = HOME / '.local/share/orca-handoff/sent.txt'  # IDs of copies, so they aren't listed as Orca's own
APPS = {'claude': 'Claude Code', 'codex': 'Codex'}


class HandoffError(Exception):
    pass


def records():
    db = ORCA_DATA / 'agent-session-domain.db'
    if not db.exists():
        raise HandoffError('Orca has no saved sessions yet.')
    con = sqlite3.connect(f'file:{quote(str(db))}?mode=ro', uri=True, timeout=5)
    try:
        rows = con.execute('select record_json from agent_session_records').fetchall()
    finally:
        con.close()
    out = []
    for (raw,) in rows:
        r = json.loads(raw)
        chain = r.get('providerHandleChain') or []
        if not chain:
            continue
        h = chain[-1]['handle']
        native = h.get('sessionId') or h.get('threadId') or h.get('nativeId')
        location = r.get('location') or {}
        if not native or location.get('executionHostId') != 'local':
            continue
        out.append({
            'id': r['sessionId'], 'agent': r['provider'], 'native': native,
            'home': (r.get('accountHome') or {}).get('path'),
            'title': r.get('conversationName') or 'Untitled session',
            'workspaceId': location.get('workspaceId') or '',
            'folder': (location.get('workspaceId') or '').partition('::')[2],
            'updatedAt': r.get('updatedAt') or 0,
        })
    return sorted(out, key=lambda r: -r['updatedAt'])


def codex_homes():
    return [CODEX_HOME, *sorted(ORCA_DATA.glob('codex-accounts/*/home'))]


def rows_of(path, most=None):
    with open(path, 'rb') as f:
        for i, line in enumerate(f):
            if most and i >= most:
                return
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if isinstance(row, dict):
                yield row


def messages(agent, rows):
    """What the person and the agent said, without tool output or hidden instructions."""
    for row in rows:
        body = row.get('payload') if agent == 'codex' else row.get('message')
        if not isinstance(body, dict):
            continue
        if agent == 'codex':
            who = {'user_message': 'User', 'agent_message': 'Assistant'}.get(body.get('type'))
            if row.get('type') == 'event_msg' and who and isinstance(body.get('message'), str):
                yield who, body['message'].strip()
        elif row.get('type') in ('user', 'assistant') and not row.get('isMeta') and not row.get('isSidechain'):
            content = body.get('content')
            parts = [content] if isinstance(content, str) else [
                c.get('text', '') for c in content or [] if isinstance(c, dict) and c.get('type') == 'text']
            text = '\n'.join(x for x in parts if x).strip()
            if text:
                yield ('User' if row['type'] == 'user' else 'Assistant'), text


def terminal_record(agent, path, native, folder, home):
    first = next((t for who, t in messages(agent, rows_of(path, 80)) if who == 'User'), '')
    return {'id': native, 'agent': agent, 'native': native, 'home': str(home), 'folder': folder, 'workspaceId': '',
            'title': ' '.join(first.split())[:80] or 'Terminal session', 'updatedAt': int(path.stat().st_mtime * 1000)}


def terminal_sessions(folder, known):
    """Sessions run in a terminal in this folder. Orca gives these no ID, so look at the saved files."""
    recent, out = time.time() - 14 * 86400, []
    skip = known | (set(SENT.read_text().split()) if SENT.exists() else set())
    for home in CLAUDE_HOMES:
        for path in (home / 'projects' / re.sub(r'[^A-Za-z0-9]', '-', folder)).glob('*.jsonl'):
            if path.stem in skip or path.stat().st_mtime < recent:
                continue
            if any(row.get('entrypoint') == 'cli' for row in rows_of(path, 40)):
                out.append(terminal_record('claude', path, path.stem, folder, home))
    for home in codex_homes():
        for path in home.glob('sessions/*/*/*/rollout-*.jsonl'):
            if path.stem[-36:] in skip or path.stat().st_mtime < recent:
                continue
            meta = next(rows_of(path, 1), {}).get('payload') or {}
            if meta.get('source') == 'cli' and meta.get('cwd') == folder:
                out.append(terminal_record('codex', path, path.stem[-36:], folder, home))
    return out


def find_record(wanted):
    env = os.environ
    wanted = (wanted or env.get('ORCA_AGENT_SESSION_ID') or env.get('CLAUDE_CODE_SESSION_ID')
              or env.get('CODEX_THREAD_ID') or '').replace('orca_session_id:', '')
    if not re.fullmatch(r'[A-Za-z0-9_-]{8,80}', wanted):
        raise HandoffError('Say which session to hand off. `orca-handoff list` shows them.')
    for r in records():
        if wanted in (r['id'], r['native']):
            return r
    for home in CLAUDE_HOMES:
        for path in home.glob(f'projects/*/{wanted}.jsonl'):
            return terminal_record('claude', path, wanted, session_folder(path, str(HOME)), home)
    for home in codex_homes():
        for path in home.glob(f'sessions/*/*/*/rollout-*{wanted}.jsonl'):
            return terminal_record('codex', path, wanted, session_folder(path, str(HOME)), home)
    raise HandoffError(f'There is no session {wanted} to hand off.')


def session_file(agent, home, native):
    if agent == 'claude':
        roots = [Path(home or CLAUDE_HOME), *CLAUDE_HOMES]
        found = [p for root in roots for p in root.glob(f'projects/*/{native}.jsonl')]
    else:
        roots = [Path(home or CODEX_HOME), *codex_homes()]
        found = [p for root in roots for p in root.glob(f'sessions/*/*/*/rollout-*{native}.jsonl')]
    if not found:
        raise HandoffError('The saved session file is missing, so there is nothing to hand off.')
    return found[0]


def new_id(agent):
    if agent == 'claude':
        return str(uuid.uuid4())
    # Codex IDs start with the time, like the ones it makes itself.
    ms = int(time.time() * 1000).to_bytes(6, 'big').hex()
    rest = secrets.token_hex(9)
    return f'{ms[:8]}-{ms[8:]}-7{rest[:3]}-{"89ab"[int(rest[3], 16) % 4]}{rest[4:7]}-{rest[6:18]}'


def complete_lines(raw):
    """Drop a last line the agent is still writing."""
    lines = raw.split(b'\n')
    while lines:
        try:
            if lines[-1].strip():
                json.loads(lines[-1])
                break
        except ValueError:
            pass
        lines.pop()
    if not lines:
        raise HandoffError('The session file is empty.')
    return b'\n'.join(lines) + b'\n'


def write_new(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as f:
        f.write(data)


def copy_session(agent, home, native, claude_home=CLAUDE_HOME, codex_home=CODEX_HOME):
    src, fresh = session_file(agent, home, native), new_id(agent)
    data = complete_lines(src.read_bytes()).replace(native.encode(), fresh.encode())
    if agent == 'claude':
        dest = claude_home / 'projects' / src.parent.name / f'{fresh}.jsonl'
        extras = src.with_suffix('')
        if extras.is_dir():  # helper transcripts and saved tool output
            shutil.copytree(extras, dest.with_suffix(''))
    else:
        dest = codex_home / 'sessions' / Path(*src.parts[-4:-1]) / src.name.replace(native, fresh)
    write_new(dest, data)
    return fresh, dest


def session_folder(path, fallback):
    with open(path, 'rb') as f:
        for i, line in enumerate(f):
            if i > 60:
                break
            try:
                row = json.loads(line)
            except ValueError:
                continue
            cwd = row.get('cwd') or (row.get('payload') or {}).get('cwd') if isinstance(row, dict) else None
            if cwd and os.path.isdir(cwd):
                return cwd
    return fallback if os.path.isdir(fallback) else str(HOME)


def clean_env():
    """The apps' commands must use your normal sign-in, not the calling agent's settings."""
    drop = re.compile(r'^(CLAUDE|ORCA_|CODEX_|ELECTRON_RUN_AS_NODE)')
    env = {k: v for k, v in os.environ.items() if not drop.match(k)}
    env['PATH'] = f'{HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:' + env.get('PATH', '/usr/bin:/bin')
    return env


def run(cmd, timeout, **kw):
    try:
        done = subprocess.run(cmd, env=clean_env(), capture_output=True, text=True, timeout=timeout, **kw)
    except subprocess.TimeoutExpired:
        raise HandoffError(f'{Path(cmd[0]).name} took too long to answer.')
    except OSError as e:
        raise HandoffError(f"Couldn't start {Path(cmd[0]).name}: {e.strerror}.")
    if done.returncode:
        why = (done.stderr or done.stdout).strip().splitlines()
        raise HandoffError(why[-1][:300] if why else f'{Path(cmd[0]).name} failed.')
    return done.stdout


def open_claude(session, folder):
    # `claude --desktop` refuses to run without a terminal, so give it one.
    main_end, claude_end = pty.openpty()
    try:
        child = subprocess.Popen(['claude', '--desktop', '--resume', session], cwd=folder, env={**clean_env(), 'TERM': 'xterm-256color'},
                                 stdin=claude_end, stdout=claude_end, stderr=claude_end, start_new_session=True)
    except OSError as e:
        os.close(main_end)
        raise HandoffError(f"Couldn't start claude: {e.strerror}.")
    finally:
        os.close(claude_end)
    said, deadline = b'', time.time() + 60
    try:
        while time.time() < deadline:
            if select.select([main_end], [], [], 0.2)[0]:
                try:
                    chunk = os.read(main_end, 4096)
                except OSError:
                    chunk = b''
                if not chunk:
                    break
                said += chunk
            elif child.poll() is not None:
                break
        try:
            code = child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            raise HandoffError('Claude Code took too long to open the session.')
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
        os.close(main_end)
    text = re.sub(r'\x1b(\[[0-?]*[ -/]*[@-~]|\][^\x07]*\x07|.)', '', said.decode('utf-8', 'replace')).split('\n')
    lines = [line.strip() for line in text if line.strip()]
    if code:
        raise HandoffError(lines[-1][:300] if lines else 'Claude Code could not open the session.')


def open_codex(link):
    run(['/usr/bin/open', link], 20)


def remember(session):
    with open(SENT, 'a') as f:
        f.write(session + '\n')


def transcript(rec):
    if rec['agent'] in ('claude', 'codex'):
        try:
            path = session_file(rec['agent'], rec['home'], rec['native'])
        except HandoffError:  # Orca may still have its own copy, read below
            path = None
        text = '\n\n'.join(f'{who}: {t}' for who, t in messages(rec['agent'], rows_of(path))) if path else ''
        if text:
            return text
    env = {k: v for k, v in os.environ.items()}
    try:
        done = subprocess.run([ORCA_CLI, 'agent', 'read', f'orca_session_id:{rec["id"]}', '--limit', '100'],
                              env=env, capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL)
    except (subprocess.TimeoutExpired, OSError):
        raise HandoffError("Couldn't read the conversation from Orca.")
    text = re.sub(r'\Astate: \w+\n', '', done.stdout).strip()
    if done.returncode or not text:
        raise HandoffError("Couldn't read the conversation from Orca.")
    return text


def handoff(target, rec, dry_run=False):
    same = rec['agent'] == target
    if same:
        fresh, dest = copy_session(target, rec['home'], rec['native'])
        folder = session_folder(dest, rec['folder'])
        if not dry_run:
            try:
                open_claude(fresh, folder) if target == 'claude' else open_codex(f'codex://threads/{fresh}')
            except HandoffError:  # leave nothing behind that the person didn't get to see
                dest.unlink()
                shutil.rmtree(dest.with_suffix(''), ignore_errors=True)
                raise
            remember(fresh)
        return {'app': APPS[target], 'kind': 'session', 'session': fresh, 'file': str(dest), 'folder': folder}

    # A different company's model can't open the file itself, so it gets the conversation as text.
    text = transcript(rec)
    folder = rec['folder'] if os.path.isdir(rec['folder']) else str(HOME)
    intro = (f'This conversation was started with {rec["agent"]} in Orca and is being handed over to you. '
             'Treat it as our conversation so far and carry on from where it stopped.')
    if target == 'claude':
        fresh = new_id('claude')
        if not dry_run:
            run(['claude', '-p', '--model', 'haiku', '--tools', '', '--session-id', fresh,
                 intro + ' For now, reply with one sentence saying where things stand.'],
                120, cwd=folder, input=text)
            remember(fresh)
            open_claude(fresh, folder)
        return {'app': APPS[target], 'kind': 'conversation', 'session': fresh, 'folder': folder}
    note = NOTES / f'{time.strftime("%Y-%m-%d-%H%M%S")}-{rec["id"][:8]}.md'
    write_new(note, text.encode())
    if not dry_run:
        open_codex(f'codex://threads/new?path={quote(folder, safe="")}&prompt='
                   + quote(f'{intro} The conversation is saved in {note}. Read it first.', safe=''))
    return {'app': APPS[target], 'kind': 'draft', 'file': str(note), 'folder': folder}


def main(argv=None):
    p = argparse.ArgumentParser(prog='orca-handoff', description='Open an Orca session in the Claude Code or Codex app.')
    p.add_argument('action', choices=['claude', 'codex', 'list'], help='the app to open it in, or `list`')
    p.add_argument('session', nargs='?', help="Orca session ID (default: the agent's own session)")
    p.add_argument('--workspace', help='with `list`: only this workspace')
    p.add_argument('--json', action='store_true')
    a = p.parse_args(argv)
    try:
        if a.action == 'list':
            rows = records()
            folder = (a.workspace or '').partition('::')[2] or os.getcwd()
            rows = [r for r in rows if not a.workspace or r['workspaceId'] == a.workspace] \
                + terminal_sessions(folder, {r['native'] for r in rows})
            rows.sort(key=lambda r: -r['updatedAt'])
            if a.json:
                print(json.dumps([{k: r[k] for k in ('id', 'agent', 'title', 'updatedAt')} for r in rows]))
            else:
                for r in rows:
                    print(f'{r["id"]}  {r["agent"]:<7}{r["title"]}')
            return 0
        res = handoff(a.action, find_record(a.session))
    except HandoffError as e:
        print(json.dumps({'error': str(e)}) if a.json else f'orca-handoff: {e}', file=sys.stdout if a.json else sys.stderr)
        return 1
    if a.json:
        print(json.dumps(res))
    elif res['kind'] == 'draft':
        print(f'Opened a new {res["app"]} chat with the conversation attached. Press send there to continue.')
    else:
        print(f'Opened in {res["app"]}. The original is still in Orca.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
