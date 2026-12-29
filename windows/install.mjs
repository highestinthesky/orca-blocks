// Make "Orca Blocks" on Windows: a copy of your installed Orca with the sliding wood blocks added. The original is only read.
// Run it through install.cmd, which uses Orca's own program to run this file.
//
//   install.cmd                  build %LOCALAPPDATA%\Programs\Orca Blocks from %LOCALAPPDATA%\Programs\Orca
//   install.cmd --dest PATH      build it somewhere else, without a shortcut
//   install.cmd --source PATH    copy an Orca installed somewhere else
//   install.cmd agents           add the hand off and ZCode commands to your user folder
//   install.cmd check            say whether chats in Orca stay out of the Codex and Claude Code lists
//   install.cmd agents --skill   also teach Claude and Codex to hand off when you ask them to
//
// Run it again after Orca updates. The last Orca Blocks is kept beside the new one as "Orca Blocks (previous)".
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { check } from './check.mjs'

process.noAsar = true // Orca's program would otherwise open app.asar as if it were a folder
const REPO = dirname(dirname(fileURLToPath(import.meta.url)))
const TAGS = '    <link rel="stylesheet" href="./blocks/blocks.css">\n    <script defer src="./blocks/blocks.js"></script>\n  </head>'
const MAKERS = ['SignPath Foundation', 'Lovecast Inc. d/b/a Stably AI'] // who signs the original

class Stop extends Error {}
const stop = (why) => { throw new Stop(why) }
const sha = (data) => createHash('sha256').update(data).digest('hex')

function powershell(script, vars = {}) {
  const exe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const code = Buffer.from(`$ProgressPreference='SilentlyContinue'; $ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`, 'utf16le').toString('base64')
  const { ELECTRON_RUN_AS_NODE: _, PSModulePath: __, ...env } = process.env
  return execFileSync(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', code], { env: { ...env, ...vars }, encoding: 'utf8', windowsHide: true }).trim()
}

export function digest(data) {
  const n = 4194304, blocks = []
  for (let i = 0; i < Math.max(data.length, 1); i += n) blocks.push(sha(data.subarray(i, i + n)))
  return { size: data.length, unpacked: true, integrity: { algorithm: 'SHA256', hash: sha(data), blockSize: n, blocks } }
}

export function readList(asar) {
  const data = fs.readFileSync(asar), size = data.readUInt32LE(4), length = data.readUInt32LE(12)
  return { head: JSON.parse(data.toString('utf8', 16, 16 + length)), body: data.subarray(8 + size) }
}

export function addBlocks(app, blocks = join(REPO, 'blocks')) {
  const res = join(app, 'resources'), asar = join(res, 'app.asar'), pageDir = join(res, 'app.asar.unpacked', 'out', 'renderer'), page = join(pageDir, 'index.html')
  const html = fs.readFileSync(page, 'utf8')
  if (html.includes('blocks/blocks.js')) stop('the source app already has the blocks in it. Point --source at the original Orca.')
  if (html.split('</head>').length !== 2) stop("Orca's page has changed shape, so I don't know where to add the blocks.")
  fs.writeFileSync(page, html.replace(html.includes('  </head>') ? '  </head>' : '</head>', () => TAGS))
  fs.cpSync(blocks, join(pageDir, 'blocks'), { recursive: true })
  // The app only reads files its archive lists, at the size listed, so the list has to match.
  const { head, body } = readList(asar), node = head.files.out.files.renderer.files
  node['index.html'] = digest(fs.readFileSync(page))
  node.blocks = { files: Object.fromEntries(fs.readdirSync(join(pageDir, 'blocks')).sort().map((n) => [n, digest(fs.readFileSync(join(pageDir, 'blocks', n)))])) }
  const raw = Buffer.from(JSON.stringify(head)), pad = (4 - raw.length % 4) % 4, start = Buffer.alloc(16)
  ;[4, 8 + raw.length + pad, 4 + raw.length + pad, raw.length].forEach((v, i) => start.writeUInt32LE(v, i * 4))
  fs.writeFileSync(`${asar}.new`, Buffer.concat([start, raw, Buffer.alloc(pad), body]))
  fs.renameSync(`${asar}.new`, asar)
}

const inside = (path, dir) => `${resolve(path)}${sep}`.toLowerCase().startsWith(`${resolve(dir)}${sep}`.toLowerCase())

function build(a) {
  const programs = join(process.env.LOCALAPPDATA, 'Programs'), usual = join(programs, 'Orca Blocks')
  const src = resolve(a.source || join(programs, 'Orca')), dest = resolve(a.dest || usual), exe = join(src, 'Orca.exe')
  if (!fs.existsSync(join(src, 'resources', 'app.asar')) || !fs.existsSync(exe)) stop(`there is no Orca at ${src}. Install the original and pass its folder with --source.`)
  if (inside(dest, src) || inside(src, dest)) stop('the copy needs its own folder, apart from the original.') // Orca's installer empties its own folder
  if (fs.existsSync(dest) && !fs.existsSync(join(dest, 'resources', 'app.asar.unpacked', 'out', 'renderer', 'blocks'))) stop(`${dest} already exists and isn't an Orca Blocks folder, so I won't replace it.`)
  const [status, signer, product] = powershell('$s = Get-AuthenticodeSignature -LiteralPath $env:OB_EXE; $s.Status; if ($s.SignerCertificate) { $s.SignerCertificate.GetNameInfo("SimpleName", $false) } else { "nobody" }; (Get-Item -LiteralPath $env:OB_EXE).VersionInfo.ProductName', { OB_EXE: exe }).split(/\r?\n/)
  if (status !== 'Valid') stop(`${exe} doesn't pass its signature check (${status}), so I won't copy it.`)
  if (!MAKERS.includes(signer) || product !== 'Orca') stop(`${exe} isn't signed by Orca's maker (it says ${signer}), so I won't copy it.`)
  const open = powershell('Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($env:OB_DIR + "\\", "OrdinalIgnoreCase") } | ForEach-Object { "$($_.Name) ($($_.Id))" }', { OB_DIR: dest })
  if (open) stop(`${basename(dest)} is still running: ${open.split(/\r?\n/).join(', ')}. Quit it and run this again.`)
  const work = join(dirname(dest), `.${basename(dest)} building`), old = `${dest} (previous)`
  fs.rmSync(work, { recursive: true, force: true })
  try {
    console.log('Copying Orca...')
    const copy = spawnSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'robocopy.exe'), [src, work, '/E', '/MT:16', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { windowsHide: true, encoding: 'utf8' })
    if (copy.error || copy.status === null || copy.status >= 8) stop(`I couldn't copy Orca. Check the free space. ${(copy.stdout || '').trim()}`) // below 8 means it worked
    fs.rmSync(join(work, 'Uninstall Orca.exe'), { force: true }) // it would remove the original, not the copy
    addBlocks(work)
    if (fs.existsSync(dest)) { fs.rmSync(old, { recursive: true, force: true }); fs.renameSync(dest, old) }
    fs.renameSync(work, dest)
  } finally { fs.rmSync(work, { recursive: true, force: true }) }
  if (dest.toLowerCase() === usual.toLowerCase()) {
    powershell(`$l = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'Orca Blocks.lnk'))
      $l.TargetPath = Join-Path $env:OB_DIR 'Orca.exe'; $l.WorkingDirectory = $env:OB_DIR; $l.Description = 'Orca with sliding wood blocks'; $l.Save()`, { OB_DIR: dest })
  }
  const { head, body } = readList(join(dest, 'resources', 'app.asar')), p = head.files['package.json']
  console.log(`Built ${dest} from Orca ${JSON.parse(body.toString('utf8', +p.offset, +p.offset + p.size)).version}.`)
}

/** The hand off and ZCode commands, in the same places as on a Mac. */
export function addAgents(home = homedir(), skill = false) {
  const bin = join(home, '.local', 'bin'), share = join(home, '.local', 'share')
  const put = (from, to) => {
    fs.mkdirSync(dirname(to), { recursive: true })
    const text = fs.readFileSync(join(REPO, from), 'utf8').replaceAll('\r\n', '\n')
    fs.writeFileSync(to, to.endsWith('.cmd') ? text.replaceAll('\n', '\r\n') : text) // cmd can misread files without Windows line ends
  }
  put('windows/handoff/handoff.mjs', join(share, 'orca-handoff', 'handoff.mjs'))
  put('windows/handoff/orca-handoff.cmd', join(bin, 'orca-handoff.cmd'))
  put('windows/handoff/orca-handoff', join(bin, 'orca-handoff'))
  put('mac/zcode/bridge.mjs', join(share, 'orca-zcode', 'bridge.mjs'))
  put('windows/zcode/orca-zcode.cmd', join(bin, 'orca-zcode.cmd'))
  fs.mkdirSync(join(share, 'orca-zcode', 'sessions'), { recursive: true })
  if (skill) for (const agent of ['.claude', '.codex']) put('mac/handoff/SKILL.md', join(home, agent, 'skills', 'orca-handoff', 'SKILL.md'))
  return bin
}

async function main(argv) {
  const a = {}, words = []
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--source' || argv[i] === '--dest') && argv[i + 1]) a[argv[i].slice(2)] = argv[++i]
    else if (argv[i] === '--skill') a.skill = true
    else words.push(argv[i])
  }
  if (words.length === 0 && !a.skill) return build(a)
  if (words.length === 1 && words[0] === 'check') { process.exitCode = await check(); return }
  if (words.length !== 1 || words[0] !== 'agents') stop(`I don't know "${words.join(' ') || '--skill'}". Use: install.cmd [--source PATH] [--dest PATH], install.cmd agents [--skill], or install.cmd check`)
  const bin = addAgents(homedir(), a.skill)
  console.log(`Added orca-handoff and orca-zcode to ${bin}.\nIn Orca, open Settings > Agents > ZCode and set its command to:\n  ${join(bin, 'orca-zcode.cmd')}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(process.argv.slice(2)) } catch (e) {
    console.error(`Stopped: ${e instanceof Stop ? e.message : e.stack}`)
    process.exitCode = 1
  }
}
