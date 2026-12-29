import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

test('lists sessions, sends one and reports the result', async () => {
  const sent: unknown[] = []
  const host = mockHost({
    requests: {
      'sessions.list': () => ({ sessions: [{ id: 'a1', agent: 'claude', title: 'Fix the parser 木', updatedAt: 1 }] }),
      'session.send': (input) => { sent.push(input); return { message: 'Opened in Claude Code. The original is still here.' } }
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: 'Fix the parser 木' }))
  await view.press({ role: 'button', text: 'Claude Code' })
  assert.deepEqual(sent, [{ id: 'a1', app: 'claude' }])
  assert.ok(view.find({ text: 'Opened in Claude Code. The original is still here.' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('shows why a handoff failed', async () => {
  const host = mockHost({
    requests: {
      'sessions.list': () => ({ sessions: [{ id: 'a1', agent: 'codex', title: 'T', updatedAt: 1 }] }),
      'session.send': () => { throw new Error('The saved session file is missing.') }
    }
  })
  const view = await mount(panel, { host })
  await view.press({ role: 'button', text: 'Codex' })
  assert.ok(view.find({ text: /Couldn't hand it off. The saved session file is missing/ }))
  await view.unmount()
})

test('explains an empty workspace', async () => {
  const view = await mount(panel, { host: mockHost({ requests: { 'sessions.list': () => ({ sessions: [] }) } }) })
  assert.ok(view.find({ label: 'No sessions here yet' }))
  await view.unmount()
})
