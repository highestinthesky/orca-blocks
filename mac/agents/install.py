"""Gives every agent in Orca Blocks the same guide to starting helpers, and leaves the normal apps alone.

  python3 install.py          set it up, or run it again after a change
  python3 install.py --undo   take it out (the guide itself is kept)

The guide lives in ~/.local/share/orca-blocks/AGENTS.md. Edit it there.
Claude and ZCode read it at the start of each session. Codex reads a combined copy of your normal Codex
instructions and the guide, so run this again after changing either one, or after adding a Codex account in Orca.
"""
import os, shutil, subprocess, sys
from pathlib import Path

HERE, HOME = Path(__file__).resolve().parent, Path.home()
BASE = HOME / '.local/share/orca-blocks'
GUIDE, MARKET = BASE / 'AGENTS.md', BASE / 'zcode-marketplace'
CLAUDE = HOME / '.claude-orca'
RULE = CLAUDE / 'rules/orca-blocks.md'
CODEX_HOMES = sorted((HOME / 'Library/Application Support/orca/codex-accounts').glob('*/home'))
NOTE = '<!-- Made by Orca Blocks from ~/.codex/AGENTS.md and ~/.local/share/orca-blocks/AGENTS.md. Edit those, then run install.py again. -->'
ZCODE = HOME / '.local/bin/zcode'


def zcode(*args):
    done = subprocess.run([str(ZCODE), 'plugins', *args], capture_output=True, text=True, timeout=60)
    return done.returncode == 0, (done.stderr or done.stdout).strip().splitlines()[-1:]


def ours(path):
    return path.is_file() and path.read_text().startswith(NOTE)


def claude(undo):
    if undo:
        if RULE.is_symlink():
            RULE.unlink()
        return 'removed'
    if not CLAUDE.is_dir():
        return 'skipped, because Orca has no Claude folder of its own (~/.claude-orca)'
    RULE.parent.mkdir(exist_ok=True)
    if RULE.is_symlink():
        RULE.unlink()
    elif RULE.exists():
        return f'skipped, because {RULE} is a file this script did not make'
    RULE.symlink_to(GUIDE)
    return 'ready'


def codex(undo):
    if not CODEX_HOMES:
        return 'skipped, because Orca has no Codex account of its own'
    said = 'removed' if undo else 'ready'
    for home in CODEX_HOMES:
        combined, normal = home / 'AGENTS.override.md', HOME / '.codex/AGENTS.md'
        if combined.exists() and not ours(combined):
            said = f'skipped, because {combined} is a file this script did not make'
        elif undo:
            combined.unlink(missing_ok=True)
        else:
            text = '\n\n'.join([NOTE, GUIDE.read_text().strip(), normal.read_text().strip() if normal.is_file() else '']).strip() + '\n'
            if len(text.encode()) > 32768:
                said = 'ready, but over 32 KB, so Codex will cut off the end'
            fresh = combined.with_suffix('.new')
            fresh.write_text(text)
            fresh.replace(combined)
    return said


def zcode_plugin(undo):
    if not ZCODE.exists():
        return 'skipped, because there is no zcode command in ~/.local/bin'
    listed = subprocess.run([str(ZCODE), 'plugins', 'list'], capture_output=True, text=True, timeout=60).stdout
    if 'orca-guide@orca-blocks' in listed:
        ok, why = zcode('uninstall', 'orca-guide@orca-blocks', '--force')  # ZCode won't ask without a terminal
        if not ok:
            return f'failed: {" ".join(why)}'
    zcode('marketplace', 'remove', 'orca-blocks')
    if undo:
        shutil.rmtree(MARKET, ignore_errors=True)
        return 'removed'
    shutil.rmtree(MARKET, ignore_errors=True)
    shutil.copytree(HERE / 'zcode-marketplace', MARKET)
    for step in (('marketplace', 'add', str(MARKET)), ('install', 'orca-guide@orca-blocks')):
        ok, why = zcode(*step)
        if not ok:
            return f'failed: {" ".join(why)}'
    return 'ready'


def main():
    undo = '--undo' in sys.argv[1:]
    BASE.mkdir(parents=True, exist_ok=True)
    if not undo and not GUIDE.exists():
        shutil.copy(HERE / 'AGENTS.md', GUIDE)
    results = {'Claude': claude(undo), 'Codex': codex(undo), 'ZCode': zcode_plugin(undo)}
    for name, said in results.items():
        print(f'{name}: {said}')
    sys.exit(any('failed' in s for s in results.values()))


main()
