// Runs the same `orca-handoff` command that agents use, so there is one way sessions move.
import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'

const WINDOWS = process.platform === 'win32'
const BIN = join(homedir(), '.local/bin')
// On Windows, Orca puts its own command's folder on a plugin's PATH.
const ORCA = WINDOWS ? 'orca.exe' : process.env.ORCA_CLI_COMMAND || '/Applications/Orca.app/Contents/Resources/bin/orca'

function run(file: string, args: string[], timeout: number, more: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { ...more, timeout, windowsHide: true, maxBuffer: 1024 * 1024 }, (error, stdout) => {
      // The command explains its own failures as JSON on stdout.
      if (error && !stdout.trim()) reject(new Error('The handoff command did not run.'))
      else resolve(stdout)
    })
  })
}

async function handoff<T>(args: string[], timeout: number): Promise<T> {
  const all = [...args, '--json']
  // Windows only starts a .cmd file through cmd, which would read some characters in a folder name as commands.
  // So the arguments go in a variable instead.
  const answer = JSON.parse(await (WINDOWS
    ? run(process.env.ComSpec || 'cmd.exe', ['/d', '/c', '.\\orca-handoff.cmd'], timeout, { cwd: BIN, env: { ...process.env, ORCA_HANDOFF_ARGS: JSON.stringify(all) } })
    : run(join(BIN, 'orca-handoff'), all, timeout)))
  if (answer.error) throw new Error(answer.error)
  return answer
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.commands.register('open', async () => {
    await run(ORCA, ['plugin', 'open', 'local.handoff', '--panel', 'handoff'], 10_000)
  })

  orca.panels.handle('sessions.list', async () => {
    const workspace = await orca.host.call('workspace.readContext', {})
    if (!workspace?.workspaceId) return { sessions: [] }
    const sessions = await handoff<{ id: string; agent: string; title: string; updatedAt: number }[]>(
      ['list', '--workspace', workspace.workspaceId], 20_000)
    return { sessions: sessions.slice(0, 40) }
  })

  orca.panels.handle('session.send', async ({ id, app }) => {
    if (app !== 'claude' && app !== 'codex') throw new Error('Unknown app.')
    const done = await handoff<{ app: string; kind: string }>([app, id], 115_000)
    return {
      message: done.kind === 'draft'
        ? `Opened a new ${done.app} chat with this conversation attached. Press send there to continue.`
        : `Opened in ${done.app}. The original is still here.`
    }
  })
}
