// Open an Orca session in the Claude Code or Codex desktop app on Windows. The Mac version is mac/handoff/handoff.py.
//
// The session is copied under a new ID, so the original stays in Orca unchanged and
// the two can carry on separately. Only session files are read, never sign-in files.
import { spawn } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import * as fs from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const HOME = homedir()
const LOCAL = process.env.LOCALAPPDATA || join(HOME, 'AppData', 'Local')
const ROAMING = process.env.APPDATA || join(HOME, 'AppData', 'Roaming')
const ORCA_DATA = process.env.ORCA_USER_DATA_PATH || join(ROAMING, 'orca')
const CLAUDE_HOME = join(HOME, '.claude')
const CODEX_HOME = join(HOME, '.codex')
const CLAUDE_HOMES = [join(HOME, '.claude-orca'), CLAUDE_HOME] // Orca's own folder first, then the normal one
const SHARE = join(HOME, '.local', 'share', 'orca-handoff')
const SENT = join(SHARE, 'sent.txt') // IDs of copies, so they aren't listed as Orca's own
const APPS = { claude: 'Claude Code', codex: 'Codex' }

export class HandoffError extends Error {}

const list = (dir) => { try { return fs.readdirSync(dir) } catch { return [] } }
const isDir = (path) => { try { return fs.statSync(path).isDirectory() } catch { return false } }
const samePath = (a, b) => {
  const plain = (p) => resolve(String(p).replace(/^\\\\\?\\/, '')).toLowerCase()
  return Boolean(a && b) && plain(a) === plain(b)
}

/* ---- finding the programs ---- */

function findOrca() {
  return [join(LOCAL, 'Programs', 'Orca Blocks'), dirname(process.execPath), join(LOCAL, 'Programs', 'Orca')]
    .map((d) => join(d, 'resources', 'bin', 'orca.exe')).find((p) => fs.existsSync(p))
}

/* ---- finding sessions ---- */

async function records() {
  const db = join(ORCA_DATA, 'agent-session-domain.db')
  if (!fs.existsSync(db)) throw new HandoffError('Orca has no saved sessions yet.')
  const { DatabaseSync } = await import('node:sqlite')
  const con = new DatabaseSync(db, { readOnly: true, timeout: 5000 })
  let rows
  try { rows = con.prepare('select record_json from agent_session_records').all() } finally { con.close() }
  return rows.flatMap(({ record_json }) => {
    const r = JSON.parse(record_json)
    const h = (r.providerHandleChain ?? []).at(-1)?.handle
    const native = h?.sessionId || h?.threadId || h?.nativeId
    if (!native || r.location?.executionHostId !== 'local') return []
    const workspaceId = r.location.workspaceId || ''
    return [{ id: r.sessionId, agent: r.provider, native, home: r.accountHome?.path, title: r.conversationName || 'Untitled session',
      workspaceId, folder: folderOf(workspaceId), updatedAt: r.updatedAt || 0 }]
  }).sort((a, b) => b.updatedAt - a.updatedAt)
}

const folderOf = (workspaceId) => { const i = workspaceId.indexOf('::'); return i < 0 ? '' : workspaceId.slice(i + 2) }
const codexHomes = () => [CODEX_HOME, ...list(join(ORCA_DATA, 'codex-accounts')).sort().map((d) => join(ORCA_DATA, 'codex-accounts', d, 'home'))]

function rowsOf(path, most = Infinity) {
  let text
  if (most === Infinity) text = fs.readFileSync(path, 'utf8')
  else { // the start of the file is enough
    const fd = fs.openSync(path, 'r')
    try { const b = Buffer.alloc(1 << 20); text = b.toString('utf8', 0, fs.readSync(fd, b, 0, b.length, 0)) } finally { fs.closeSync(fd) }
  }
  return text.split('\n').slice(0, most).flatMap((line) => {
    try { const row = JSON.parse(line); return row && typeof row === 'object' && !Array.isArray(row) ? [row] : [] } catch { return [] }
  })
}

/** What the person and the agent said, without tool output or hidden instructions. */
export function messages(agent, rows) {
  return rows.flatMap((row) => {
    const body = agent === 'codex' ? row.payload : row.message
    if (!body || typeof body !== 'object') return []
    if (agent === 'codex') {
      const who = { user_message: 'User', agent_message: 'Assistant' }[body.type]
      return row.type === 'event_msg' && who && typeof body.message === 'string' ? [[who, body.message.trim()]] : []
    }
    if (!['user', 'assistant'].includes(row.type) || row.isMeta || row.isSidechain) return []
    const parts = typeof body.content === 'string' ? [body.content] : (body.content ?? []).filter((c) => c?.type === 'text').map((c) => c.text)
    const text = parts.filter(Boolean).join('\n').trim()
    return text ? [[row.type === 'user' ? 'User' : 'Assistant', text]] : []
  })
}

function terminalRecord(agent, path, native, folder, home) {
  const first = messages(agent, rowsOf(path, 80)).find(([who]) => who === 'User')?.[1] ?? ''
  return { id: native, agent, native, home, folder, workspaceId: '', title: first.split(/\s+/).join(' ').slice(0, 80) || 'Terminal session', updatedAt: Math.trunc(fs.statSync(path).mtimeMs) }
}

const claudeFiles = (home, project) => list(join(home, 'projects')).filter((d) => !project || d.toLowerCase() === project.toLowerCase())
  .flatMap((d) => list(join(home, 'projects', d)).filter((f) => f.endsWith('.jsonl')).map((f) => join(home, 'projects', d, f)))
const codexFiles = (home) => {
  const root = join(home, 'sessions')
  const down = (dirs) => dirs.flatMap((d) => list(d).map((x) => join(d, x)))
  return down(down(down([root]))).flatMap((d) => list(d).filter((f) => /^rollout-.*\.jsonl$/.test(f)).map((f) => join(d, f)))
}
const codexId = (path) => basename(path, '.jsonl').slice(-36)

/** Sessions run in a terminal in this folder. Orca gives these no ID, so look at the saved files. */
function terminalSessions(folder, known) {
  const recent = Date.now() - 14 * 86400e3
  const skip = new Set([...known, ...(fs.existsSync(SENT) ? fs.readFileSync(SENT, 'utf8').split(/\s+/) : [])])
  const fresh = (path, id) => !skip.has(id) && fs.statSync(path).mtimeMs >= recent
  const claude = CLAUDE_HOMES.flatMap((home) => claudeFiles(home, folder.replace(/[^A-Za-z0-9]/g, '-'))
    .filter((p) => fresh(p, basename(p, '.jsonl')) && rowsOf(p, 40).some((row) => row.entrypoint === 'cli'))
    .map((p) => terminalRecord('claude', p, basename(p, '.jsonl'), folder, home)))
  const codex = codexHomes().flatMap((home) => codexFiles(home).filter((p) => {
    if (!fresh(p, codexId(p))) return false
    const meta = rowsOf(p, 1)[0]?.payload
    return meta?.source === 'cli' && samePath(meta.cwd, folder)
  }).map((p) => terminalRecord('codex', p, codexId(p), folder, home)))
  return [...claude, ...codex]
}

async function findRecord(asked) {
  const env = process.env
  const wanted = (asked || env.ORCA_AGENT_SESSION_ID || env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || '').replace('orca_session_id:', '')
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(wanted)) throw new HandoffError('Say which session to hand off. `orca-handoff list` shows them.')
  const saved = (await records().catch((e) => { if (e instanceof HandoffError) return []; throw e })).find((r) => wanted === r.id || wanted === r.native)
  if (saved) return saved
  for (const home of CLAUDE_HOMES) {
    const path = claudeFiles(home).find((p) => basename(p) === `${wanted}.jsonl`)
    if (path) return terminalRecord('claude', path, wanted, sessionFolder(path, HOME), home)
  }
  for (const home of codexHomes()) {
    const path = codexFiles(home).find((p) => p.endsWith(`${wanted}.jsonl`))
    if (path) return terminalRecord('codex', path, wanted, sessionFolder(path, HOME), home)
  }
  throw new HandoffError(`There is no session ${wanted} to hand off.`)
}

/* ---- copying a session ---- */

function sessionFile(agent, home, native) {
  const roots = agent === 'claude' ? [home || CLAUDE_HOME, ...CLAUDE_HOMES] : [home || CODEX_HOME, ...codexHomes()]
  for (const root of roots) {
    const found = (agent === 'claude' ? claudeFiles(root) : codexFiles(root)).find((p) => agent === 'claude' ? basename(p) === `${native}.jsonl` : p.endsWith(`${native}.jsonl`))
    if (found) return found
  }
  throw new HandoffError('The saved session file is missing, so there is nothing to hand off.')
}

export function newId(agent) {
  if (agent === 'claude') return randomUUID()
  // Codex IDs start with the time, like the ones it makes itself.
  const b = randomBytes(16)
  b.writeUIntBE(Date.now(), 0, 6)
  b[6] = (b[6] & 0x0f) | 0x70
  b[8] = (b[8] & 0x3f) | 0x80
  return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/** Drop a last line the agent is still writing. */
export function completeLines(raw) {
  const lines = raw.toString('utf8').split('\n')
  while (lines.length) {
    const last = lines.at(-1)
    try { if (last.trim()) { JSON.parse(last); break } } catch { /* half written */ }
    lines.pop()
  }
  if (!lines.length) throw new HandoffError('The session file is empty.')
  return `${lines.join('\n')}\n`
}

function writeNew(path, data) {
  fs.mkdirSync(dirname(path), { recursive: true })
  fs.writeFileSync(path, data, { flag: 'wx' })
}

export function copySession(agent, home, native, claudeHome = CLAUDE_HOME, codexHome = CODEX_HOME) {
  const src = sessionFile(agent, home, native)
  const fresh = newId(agent)
  const data = completeLines(fs.readFileSync(src)).replaceAll(native, fresh)
  let dest
  if (agent === 'claude') {
    dest = join(claudeHome, 'projects', basename(dirname(src)), `${fresh}.jsonl`)
    const extras = src.slice(0, -6) // helper transcripts and saved tool output
    if (isDir(extras)) fs.cpSync(extras, dest.slice(0, -6), { recursive: true })
  } else {
    dest = join(codexHome, 'sessions', ...dirname(src).split(/[\\/]/).slice(-3), basename(src).replace(native, fresh))
  }
  writeNew(dest, data)
  return { fresh, dest }
}

function sessionFolder(path, fallback) {
  const cwd = rowsOf(path, 60).map((row) => row.cwd || row.payload?.cwd).find((c) => c && isDir(c))
  return cwd || (isDir(fallback) ? fallback : HOME)
}

/* ---- opening the apps ---- */

/** The apps' commands must use your normal sign-in, not the calling agent's settings. */
export function cleanEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !/^(CLAUDE|ORCA_|CODEX_|ELECTRON_RUN_AS_NODE)/i.test(k)))
}

function run(file, args, { timeout, input, cwd, env = cleanEnv() }) {
  const name = basename(file, '.exe')
  return new Promise((done, fail) => {
    const child = spawn(file, args, { cwd, env, windowsHide: true, stdio: 'pipe' })
    let out = '', err = '', late = false
    const timer = setTimeout(() => { late = true; child.kill() }, timeout)
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d })
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d })
    child.stdin.on('error', () => {})
    child.on('error', (e) => { clearTimeout(timer); fail(new HandoffError(`Couldn't start ${name}: ${e.code}.`)) })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (late) return fail(new HandoffError(`${name} took too long to answer.`))
      if (code) return fail(new HandoffError((err.trim() || out.trim()).split('\n').at(-1).trim().slice(0, 300) || `${name} failed.`))
      done(out)
    })
    child.stdin.end(input ?? '')
  })
}

const POWERSHELL = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
// Values go in as environment variables, so nothing in a folder name or link is ever read as a command.
const powershell = (script, vars, timeout, cwd) => run(POWERSHELL,
  ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(`$ProgressPreference='SilentlyContinue'; ${script}`, 'utf16le').toString('base64')],
  { timeout, cwd, env: { ...cleanEnv(), ...vars } })

// Both apps open sessions through links, so neither needs its command installed or signed in.
async function openLink(app, link) {
  try {
    await powershell("try { Start-Process $env:HANDOFF_LINK -ErrorAction Stop } catch { [Console]::Error.Write('failed'); exit 1 }", { HANDOFF_LINK: link }, 20_000)
  } catch {
    throw new HandoffError(`Couldn't open ${APPS[app]}. Check that the app is installed.`)
  }
}

function remember(session) {
  fs.mkdirSync(SHARE, { recursive: true })
  fs.appendFileSync(SENT, `${session}\n`)
}

/* ---- handing off ---- */

async function transcript(rec) {
  if (rec.agent === 'claude' || rec.agent === 'codex') {
    let path = null
    try { path = sessionFile(rec.agent, rec.home, rec.native) } catch (e) { if (!(e instanceof HandoffError)) throw e } // Orca may still have its own copy, read below
    const text = path ? messages(rec.agent, rowsOf(path)).map(([who, t]) => `${who}: ${t}`).join('\n\n') : ''
    if (text) return text
  }
  const orca = findOrca()
  let text = ''
  if (orca) {
    const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env
    text = await run(orca, ['agent', 'read', `orca_session_id:${rec.id}`, '--limit', '100'], { timeout: 30_000, env }).catch(() => '')
    text = text.replace(/^state: \w+\r?\n/, '').trim()
  }
  if (!text) throw new HandoffError("Couldn't read the conversation from Orca.")
  return text
}

export async function handoff(target, rec, dryRun = false) {
  if (rec.agent === target) {
    const { fresh, dest } = copySession(target, rec.home, rec.native)
    const folder = sessionFolder(dest, rec.folder)
    if (!dryRun) {
      try {
        await openLink(target, target === 'claude' ? `claude://resume?session=${fresh}` : `codex://threads/${fresh}`)
      } catch (e) { // leave nothing behind that the person didn't get to see
        fs.rmSync(dest, { force: true })
        if (target === 'claude') fs.rmSync(dest.slice(0, -6), { recursive: true, force: true })
        throw e
      }
      remember(fresh)
    }
    return { app: APPS[target], kind: 'session', session: fresh, file: dest, folder }
  }

  // A different company's model can't open the file itself, so it gets the conversation as text, in a draft you send.
  const text = await transcript(rec)
  const folder = isDir(rec.folder) ? rec.folder : HOME
  const intro = `This conversation was started with ${rec.agent} in Orca and is being handed over to you. Treat it as our conversation so far and carry on from where it stopped.`
  const note = join(SHARE, 'transcripts', `${new Date().toLocaleString('sv').replace(' ', '-').replaceAll(':', '')}-${rec.id.slice(0, 8)}.md`)
  writeNew(note, text)
  const prompt = encodeURIComponent(`${intro} The conversation is saved in ${note}. Read it first.`), where = encodeURIComponent(folder)
  if (!dryRun) await openLink(target, target === 'claude' ? `claude://code/new?folder=${where}&q=${prompt}` : `codex://threads/new?path=${where}&prompt=${prompt}`)
  return { app: APPS[target], kind: 'draft', file: note, folder }
}

/* ---- the command ---- */

const USAGE = `usage: orca-handoff claude|codex [session] [--json]
       orca-handoff list [--workspace ID] [--json]

Open an Orca session in the Claude Code or Codex app. Without a session ID it uses the agent's own session.`

export function parse(argv) {
  const a = { json: false, words: [] }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') a.json = true
    else if (argv[i] === '--help' || argv[i] === '-h') a.help = true
    else if (argv[i] === '--workspace' && argv[i + 1] !== undefined) a.workspace = argv[++i]
    else if (argv[i].startsWith('-')) a.bad = true
    else a.words.push(argv[i])
  }
  ;[a.action, a.session] = a.words
  if (!['claude', 'codex', 'list'].includes(a.action) || a.words.length > 2) a.bad = true
  return a
}

async function main(argv) {
  const a = parse(argv)
  if (a.help || a.bad) { (a.help ? console.log : console.error)(USAGE); return a.help ? 0 : 2 }
  try {
    if (a.action === 'list') {
      const all = await records()
      const folder = folderOf(a.workspace || '') || process.cwd()
      const rows = [...all.filter((r) => !a.workspace || r.workspaceId === a.workspace), ...terminalSessions(folder, all.map((r) => r.native))].sort((x, y) => y.updatedAt - x.updatedAt)
      if (a.json) console.log(JSON.stringify(rows.map(({ id, agent, title, updatedAt }) => ({ id, agent, title, updatedAt }))))
      else for (const r of rows) console.log(`${r.id}  ${r.agent.padEnd(7)}${r.title}`)
      return 0
    }
    const res = await handoff(a.action, await findRecord(a.session))
    if (a.json) console.log(JSON.stringify(res))
    else if (res.kind === 'draft') console.log(`Opened a new ${res.app} chat with the conversation attached. Press send there to continue.`)
    else console.log(`Opened in ${res.app}. The original is still in Orca.`)
    return 0
  } catch (e) {
    if (!(e instanceof HandoffError)) throw e
    if (a.json) console.log(JSON.stringify({ error: e.message }))
    else console.error(`orca-handoff: ${e.message}`)
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // The plugin passes its arguments this way because a .cmd file would read some characters in them as commands.
  const passed = process.env.ORCA_HANDOFF_ARGS
  delete process.env.ORCA_HANDOFF_ARGS
  process.exitCode = await main(passed ? JSON.parse(passed) : process.argv.slice(2))
}
