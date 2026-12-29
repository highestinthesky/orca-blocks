import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

// Orca's tests run with an empty home folder, so this stands in for the real command.
const bin = join(homedir(), '.local/bin')
mkdirSync(bin, { recursive: true })
writeFileSync(join(bin, 'orca-handoff'), `#!/bin/sh
case "$1:$2" in
  codex:gone) echo '{"error": "The saved session file is missing."}'; exit 1 ;;
  codex:other) echo '{"app": "Codex", "kind": "draft"}' ;;
  *) echo '{"app": "Claude Code", "kind": "session"}' ;;
esac
`, { mode: 0o755 })
writeFileSync(join(bin, 'orca-handoff.cmd'), `@echo off\r\nset ORCA_HANDOFF_ARGS | findstr /c:gone >nul && (echo {"error": "The saved session file is missing."}& exit /b 1)\r\nset ORCA_HANDOFF_ARGS | findstr /c:other >nul && (echo {"app": "Codex", "kind": "draft"}& exit /b 0)\r\necho {"app": "Claude Code", "kind": "session"}\r\n`)

test('reports each kind of handoff, and why one failed', async () => {
  const worker = await mountWorker(main, { host: mockHost({}) })
  assert.match((await worker.request('session.send', { id: 'a', app: 'claude' })).message, /^Opened in Claude Code/)
  assert.match((await worker.request('session.send', { id: 'other', app: 'codex' })).message, /Press send there/)
  await assert.rejects(worker.request('session.send', { id: 'gone', app: 'codex' }), /saved session file is missing/)
  await assert.rejects(worker.request('session.send', { id: 'a', app: 'safari' as 'claude' }), /Unknown app/)
  await worker.deactivate()
})
