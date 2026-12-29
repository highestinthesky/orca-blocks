// Lets Orca's ZCode chat work with ZCode 4.2, whose app-server protocol moved
// ahead of the one Orca 1.4.325 and 1.4.326 speak. Used on both Mac and Windows. It relays every message unchanged
// except for two things:
//   1. Before Orca's first message, it tells ZCode which plan is in use. Orca
//      skips this step whenever a custom ZCode command is set.
//   2. It moves the sign-in details in Orca's reply to where ZCode 4.2 reads them.
// Sign-in details only pass through memory. Nothing is logged or saved.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const PLAN_REQUEST_ID = 'orca-zcode-bridge-plan'
const PLAN_TIMEOUT_MS = 8000

const windows = process.platform === 'win32'
const app = process.env.ZCODE_APP_BUNDLE || (windows ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData/Local'), 'Programs/ZCode') : '/Applications/ZCode.app')
const catalog = resolve(app, windows ? 'resources' : 'Contents/Resources', 'config/provider/zcode-builtin.json')
// Windows has no `zcode` command, so the app's own program runs the script inside it.
const launcher = process.env.ORCA_ZCODE_LAUNCHER || (windows ? join(app, 'ZCode.exe') : join(homedir(), '.local/bin/zcode'))
const first = windows && !process.env.ORCA_ZCODE_LAUNCHER ? [join(app, 'resources/glm/zcode.cjs')] : []

export function planMessage(catalogPath, catalogText) {
  // ZCode ignores plan details unless they name the exact provider list it loaded.
  const pathHash = createHash('sha256').update(catalogPath).digest('hex')
  const basedOn = `zcode-builtin:${JSON.parse(catalogText).revision}:${pathHash}`
  const providers = {}
  const states = {}
  for (const [accountType, entitled] of [['zai', true], ['bigmodel', false]]) {
    const id = `account:${accountType}-individual-coding-plan`
    providers[id] = { access: { type: 'zhipu-account', entitled } }
    states[id] = { availability: entitled ? 'available' : 'unavailable', entitled, current: entitled }
  }
  return {
    id: PLAN_REQUEST_ID,
    method: 'provider/updateAccountConfig',
    params: { revision: `orca-bridge:${basedOn}`, basedOnZCodeBuiltinRevision: basedOn, providers, states }
  }
}

export function toZcode(line) {
  if (!line.includes('"headersApplied"')) return line
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return line
  }
  const result = message.result
  if (message.method || result?.headersApplied !== true || result.requestAuth) return line
  const { apiKey, headers, ...rest } = result
  const requestAuth = { ...(apiKey ? { apiKey } : {}), ...(headers ? { headers } : {}) }
  return JSON.stringify({ ...message, result: { ...rest, requestAuth } })
}

function eachLine(stream, onLine, onEnd) {
  let parts = []
  stream.on('data', (chunk) => {
    let start = 0
    for (let end; (end = chunk.indexOf(10, start)) !== -1; start = end + 1) {
      parts.push(chunk.subarray(start, end))
      onLine(Buffer.concat(parts).toString('utf8'))
      parts = []
    }
    if (start < chunk.length) parts.push(chunk.subarray(start))
  })
  stream.on('end', () => {
    if (parts.length) onLine(Buffer.concat(parts).toString('utf8'))
    onEnd?.()
  })
}

function relay(from, to, line) {
  if (!to.write(`${line}\n`) && !from.isPaused()) {
    from.pause()
    to.once('drain', () => from.resume())
  }
}

export function run(args) {
  const child = spawn(launcher, [...first, ...args], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
    env: {
      ...process.env,
      ...(first.length ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      ZCODE_BUILTIN_PROVIDER_CONFIG_FILE: catalog,
      ZCODE_PERSONAL_PROVIDER_CONFIG_FILE:
        process.env.ZCODE_PERSONAL_PROVIDER_CONFIG_FILE || join(process.env.ZCODE_DATA_BASE_DIR || homedir(), '.zcode/v2/provider_config.json')
    }
  })
  const note = (text) => process.stderr.write(`orca-zcode: ${text}\n`)
  let waiting = []
  let inputEnded = false

  const release = () => {
    if (!waiting) return
    clearTimeout(timer)
    const held = waiting
    waiting = null
    for (const line of held) relay(process.stdin, child.stdin, toZcode(line))
    if (inputEnded) child.stdin.end()
  }
  const timer = setTimeout(() => {
    note('ZCode did not confirm the plan details in time')
    release()
  }, PLAN_TIMEOUT_MS)

  child.on('error', (error) => {
    note(`could not start ZCode: ${error.message}`)
    process.exit(127)
  })
  child.on('close', (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 0)
    process.stdout.end(() => process.exit())
  })
  child.stdin.on('error', () => {})
  process.stdout.on('error', () => child.kill())
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => child.kill(signal))

  eachLine(child.stdout, (line) => {
    if (waiting && line.includes(PLAN_REQUEST_ID)) {
      const reply = JSON.parse(line)
      if (reply.id === PLAN_REQUEST_ID) {
        if (reply.error) note(`ZCode refused the plan details: ${reply.error.message}`)
        release()
        return
      }
    }
    relay(child.stdout, process.stdout, line)
  })
  eachLine(
    process.stdin,
    (line) => (waiting ? waiting.push(line) : relay(process.stdin, child.stdin, toZcode(line))),
    () => {
      inputEnded = true
      if (!waiting) child.stdin.end()
    }
  )

  child.stdin.write(`${JSON.stringify(planMessage(catalog, readFileSync(catalog, 'utf8')))}\n`)
}

if (process.argv[2] === 'app-server') run(process.argv.slice(2))
