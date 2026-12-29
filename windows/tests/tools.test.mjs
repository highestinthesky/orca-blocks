// Quick checks that need no Orca: node --test windows/tests/tools.test.mjs
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { cleanEnv, completeLines, copySession, HandoffError, messages, newId, parse } from '../handoff/handoff.mjs'
import { problems } from '../check.mjs'
import { addAgents, addBlocks, digest, readList } from '../install.mjs'
import { planMessage, toZcode } from '../../mac/zcode/bridge.mjs'

const dir = fs.mkdtempSync(join(tmpdir(), 'orca blocks & test '))
after(() => fs.rmSync(dir, { recursive: true, force: true }))
const write = (path, text) => { fs.mkdirSync(join(path, '..'), { recursive: true }); fs.writeFileSync(path, text) }

test('a Claude session is copied under a new ID with its extra files, and the original is untouched', () => {
  const id = '11111111-2222-3333-4444-555555555555', home = join(dir, 'from'), src = join(home, 'projects', 'C--a', `${id}.jsonl`)
  const text = `{"type":"user","sessionId":"${id}","message":{"content":"木"}}\n{"half`
  write(src, text); write(join(home, 'projects', 'C--a', id, 'x.txt'), 'x')
  const { fresh, dest } = copySession('claude', home, id, join(dir, 'to'))
  assert.equal(fs.readFileSync(dest, 'utf8'), `{"type":"user","sessionId":"${fresh}","message":{"content":"木"}}\n`)
  assert.ok(fs.existsSync(join(dest.slice(0, -6), 'x.txt')))
  assert.equal(fs.readFileSync(src, 'utf8'), text)
})

test('a Codex session keeps its date folders and gets a time-based ID', () => {
  const id = newId('codex'), home = join(dir, 'cx')
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  write(join(home, 'sessions', '2026', '12', '29', `rollout-2026-12-29T00-00-00-${id}.jsonl`), `{"payload":{"id":"${id}"}}\n`)
  const { fresh, dest } = copySession('codex', home, id, undefined, join(dir, 'cy'))
  assert.equal(dest, join(dir, 'cy', 'sessions', '2026', '12', '29', `rollout-2026-12-29T00-00-00-${fresh}.jsonl`))
})

test('only what was said is passed on', () => {
  assert.deepEqual(messages('claude', [
    { type: 'user', message: { content: 'hi' } }, { type: 'user', isMeta: true, message: { content: 'hidden' } },
    { type: 'assistant', message: { content: [{ type: 'tool_use' }, { type: 'text', text: 'yes' }] } }]), [['User', 'hi'], ['Assistant', 'yes']])
  assert.deepEqual(messages('codex', [{ type: 'event_msg', payload: { type: 'user_message', message: ' a ' } }, { type: 'response_item', payload: { type: 'user_message', message: 'b' } }]), [['User', 'a']])
  assert.throws(() => completeLines(Buffer.from('')), HandoffError)
})

test('arguments and environment', () => {
  assert.equal(parse(['list', '--workspace', 'r::C:\\A & B', '--json']).workspace, 'r::C:\\A & B')
  for (const bad of [[], ['zcode'], ['codex', 'a', 'b'], ['list', '--what']]) assert.ok(parse(bad).bad)
  assert.deepEqual(cleanEnv({ CLAUDE_X: '1', ORCA_Y: '1', codex_z: '1', Path: 'p' }), { Path: 'p' })
})

test('ZCode: sign-in details move to requestAuth and other lines pass unchanged', () => {
  assert.deepEqual(JSON.parse(toZcode('{"id":1,"result":{"headersApplied":true,"apiKey":"k","headers":{"a":"b"}}}')), { id: 1, result: { headersApplied: true, requestAuth: { apiKey: 'k', headers: { a: 'b' } } } })
  assert.equal(toZcode('{"id":1}'), '{"id":1}')
  assert.match(planMessage('C:\\x.json', '{"revision":53}').params.basedOnZCodeBuiltinRevision, /^zcode-builtin:53:[0-9a-f]{64}$/)
})

test('the archive list gains the blocks and nothing else moves', () => {
  const app = join(dir, 'app'), page = join(app, 'resources', 'app.asar.unpacked', 'out', 'renderer', 'index.html')
  write(page, '<head>\n  </head>')
  const raw = Buffer.from(JSON.stringify({ files: { 'a.txt': { size: 3, offset: '0' }, out: { files: { renderer: { files: { 'index.html': { size: 1, unpacked: true } } } } } } })), pad = (4 - raw.length % 4) % 4, start = Buffer.alloc(16)
  ;[4, 8 + raw.length + pad, 4 + raw.length + pad, raw.length].forEach((v, i) => start.writeUInt32LE(v, i * 4))
  fs.writeFileSync(join(app, 'resources', 'app.asar'), Buffer.concat([start, raw, Buffer.alloc(pad), Buffer.from('abc')]))
  addBlocks(app)
  const { head, body } = readList(join(app, 'resources', 'app.asar')), files = head.files.out.files.renderer.files
  assert.equal(body.toString(), 'abc')
  assert.deepEqual(files['index.html'], digest(fs.readFileSync(page)))
  assert.deepEqual(Object.keys(files.blocks.files), fs.readdirSync(new URL('../../blocks', import.meta.url)).sort())
  assert.throws(() => addBlocks(app), /already has the blocks/)
})

test('the agent commands land where Orca and the plugin look', () => {
  const bin = addAgents(join(dir, 'home'))
  assert.match(fs.readFileSync(join(bin, 'orca-zcode.cmd'), 'utf8'), /\r\n/)
  assert.doesNotMatch(fs.readFileSync(join(bin, 'orca-handoff'), 'utf8'), /\r/)
  assert.ok(!fs.existsSync(join(dir, 'home', '.claude')))
})

test('the privacy check catches every way Orca chats reach the other apps', () => {
  const home = 'C:\\Users\\me', good = { codexShareHistoryAcrossAccounts: false, activeCodexManagedAccountId: 'a', agentDefaultEnv: { claude: { CLAUDE_CONFIG_DIR: 'C:\\Users\\me\\.claude-orca' } } }
  assert.deepEqual(problems(good, home), [])
  assert.equal(problems({}, home).length, 3) // Orca as it comes
  for (const bad of [{ codexShareHistoryAcrossAccounts: true }, { activeCodexManagedAccountId: null }, { agentDefaultEnv: { claude: { CLAUDE_CONFIG_DIR: 'c:/users/me/.claude/' } } },
    { agentDefaultEnv: { ...good.agentDefaultEnv, codex: { CODEX_HOME: 'C:\\x' } } }, { activeClaudeManagedAccountId: 'b' }]) assert.equal(problems({ ...good, ...bad }, home).length, 1)
})
