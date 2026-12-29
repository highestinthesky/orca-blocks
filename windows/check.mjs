// Says whether chats held in Orca stay out of the Codex and Claude Code apps' own lists. It only reads Orca's settings.
import * as fs from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const same = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase()

/** What is wrong with these settings, as steps to take. An empty list means the chats are kept apart. */
export function problems(s, home = homedir()) {
  const out = [], env = s.agentDefaultEnv ?? {}, dir = env.claude?.CLAUDE_CONFIG_DIR?.trim()
  // Orca copies Codex chats to ~/.codex whenever no account of its own is chosen, even if CODEX_HOME says otherwise.
  if (s.codexShareHistoryAcrossAccounts !== false) out.push('Codex: turn off Settings > Agents > "Share Codex history across accounts". Do this before adding an account.')
  if (!(s.activeCodexManagedAccountIdsByRuntime?.host ?? s.activeCodexManagedAccountId)) out.push('Codex: add an account in Settings > AI Provider Accounts > Codex, and keep it Active instead of "System default".')
  if (env.codex?.CODEX_HOME) out.push("Codex: remove CODEX_HOME from Codex's Environment. Orca ignores the folder it names.")
  if (!dir || same(dir, join(home, '.claude'))) out.push(`Claude: in Settings > Agents > Claude > Environment, set CLAUDE_CONFIG_DIR to ${join(home, '.claude-orca')}`)
  if (s.activeClaudeManagedAccountIdsByRuntime?.host ?? s.activeClaudeManagedAccountId) out.push('Claude: choose "System default" in Settings > AI Provider Accounts > Claude. Accounts added there share their chats with the Claude app.')
  return out
}

export async function readSettings(data) {
  const db = join(data, 'profiles', 'local-default', 'profile-state.db')
  if (!fs.existsSync(db)) return null
  const { DatabaseSync } = await import('node:sqlite')
  const con = new DatabaseSync(db, { readOnly: true, timeout: 5000 })
  try {
    const row = con.prepare("select * from profile_state_documents where domain = 'settings'").get()
    const text = row && Object.values(row).find((v) => typeof v === 'string' && v.startsWith('{'))
    return text ? JSON.parse(text) : null
  } finally { con.close() }
}

export async function check(data = process.env.ORCA_USER_DATA_PATH || join(process.env.APPDATA, 'orca')) {
  const settings = await readSettings(data)
  if (!settings) { console.log(`There are no Orca settings at ${data} yet. Open Orca Blocks once, then run this again.`); return 1 }
  const todo = problems(settings)
  if (!todo.length) { console.log('Chats in Orca are kept out of the Codex and Claude Code lists.'); return 0 }
  console.log(`New chats in Orca can still show up in the other apps. To fix that:\n${todo.map((t) => `  - ${t}`).join('\n')}`)
  return 1
}
