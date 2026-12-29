#!/usr/bin/env python3
"""Make "Orca Blocks": a copy of your installed Orca with the sliding wood blocks added. The original app is only read.

  python3 install.py                 build /Applications/Orca Blocks.app from /Applications/Orca.app
  python3 install.py --dest PATH     build it somewhere else

The original doesn't need to stay installed. To update, download the new Orca, keep it outside Applications and pass it with --source.
Run it again after Orca updates. An earlier Orca Blocks is moved to the Trash, never deleted."""
import argparse, hashlib, json, os, pathlib, plistlib, shutil, struct, subprocess, sys, time

HERE = pathlib.Path(__file__).resolve().parent
TAGS = '    <link rel="stylesheet" href="./blocks/blocks.css">\n    <script defer src="./blocks/blocks.js"></script>\n  </head>'
ID = 'local.orca.blocks'
MAKER = '6CX3WHS9HZ'  # the Apple team that signs the original


def stop(why): sys.exit(f'Stopped: {why}')
def run(*a): return subprocess.run(a, capture_output=True, text=True)
def digest(data):
    n = 4194304
    return {'size': len(data), 'unpacked': True, 'integrity': {'algorithm': 'SHA256', 'hash': hashlib.sha256(data).hexdigest(), 'blockSize': n,
            'blocks': [hashlib.sha256(data[i:i + n]).hexdigest() for i in range(0, max(len(data), 1), n)]}}


def add_blocks(app):
    res = app / 'Contents/Resources'; asar = res / 'app.asar'; page_dir = res / 'app.asar.unpacked/out/renderer'; page = page_dir / 'index.html'
    html = page.read_text()
    if 'blocks/blocks.js' in html: stop('the source app already has the blocks in it. Point --source at the original Orca.')
    if html.count('</head>') != 1: stop("Orca's page has changed shape, so I don't know where to add the blocks.")
    page.write_text(html.replace('  </head>' if '  </head>' in html else '</head>', TAGS)); shutil.copytree(HERE / 'blocks', page_dir / 'blocks')
    # The app only reads files its archive lists, at the size listed, so the list has to match.
    with asar.open('rb') as f:
        _, size, _, length = struct.unpack('<4I', f.read(16)); head = json.loads(f.read(length)); f.seek(8 + size)
        node = head['files']['out']['files']['renderer']['files']; node['index.html'] = digest(page.read_bytes())
        node['blocks'] = {'files': {p.name: digest(p.read_bytes()) for p in sorted((page_dir / 'blocks').iterdir())}}
        raw = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode(); pad = -len(raw) % 4; new = asar.with_suffix('.new')
        with new.open('wb') as out:
            out.write(struct.pack('<4I', 4, 8 + len(raw) + pad, 4 + len(raw) + pad, len(raw)) + raw + b'\0' * pad); shutil.copyfileobj(f, out, 1 << 22)
    new.replace(asar)
    info = app / 'Contents/Info.plist'; p = plistlib.loads(info.read_bytes()); p['CFBundleIdentifier'] = ID; p['CFBundleDisplayName'] = 'Orca Blocks'
    p.setdefault('ElectronAsarIntegrity', {})['Resources/app.asar'] = {'algorithm': 'SHA256', 'hash': hashlib.sha256(raw).hexdigest()}
    if pathlib.Path('/Applications/Orca.app').exists(): p.pop('CFBundleURLTypes', None); p.pop('CFBundleDocumentTypes', None)  # links and files keep opening in the original
    info.write_bytes(plistlib.dumps(p))


def main():
    a = argparse.ArgumentParser(); a.add_argument('--source', default='/Applications/Orca.app'); a.add_argument('--dest', default='/Applications/Orca Blocks.app'); a = a.parse_args()
    src, dest = pathlib.Path(a.source), pathlib.Path(a.dest)
    if not (src / 'Contents/Resources/app.asar').is_file(): stop(f'there is no Orca at {src}. Download the original and pass it with --source.')
    if run('codesign', '--verify', '--deep', str(src)).returncode: stop(f"{src} doesn't pass its signature check, so I won't copy it.")
    if f'TeamIdentifier={MAKER}' not in run('codesign', '-dv', '--verbose=2', str(src)).stderr: stop(f"{src} isn't signed by Orca's maker, so I won't copy it.")
    if dest.resolve() == src.resolve(): stop('the copy needs a different name from the original.')
    if any(l.strip().startswith(f'{dest}/Contents/MacOS/Orca') and 'orca-process' not in l for l in run('ps', '-axo', 'command').stdout.splitlines()): stop(f'{dest.name} is open. Quit it and run this again.')
    work = dest.with_name(f'.{dest.stem} building.app'); shutil.rmtree(work, ignore_errors=True)
    try:
        if run('cp', '-Rc', str(src), str(work)).returncode and run('cp', '-R', str(src), str(work)).returncode: stop("I couldn't copy Orca. Check the free space.")
        add_blocks(work)
        # The changes break the maker's signature, so the copy is signed for this Mac only, with the same permissions list.
        s = run('codesign', '--force', '--deep', '--sign', '-', '--preserve-metadata=entitlements', str(work))
        if s.returncode or run('codesign', '--verify', '--deep', str(work)).returncode: stop(f'signing the copy failed. {s.stderr.strip()}')
        if dest.exists(): shutil.move(str(dest), str(pathlib.Path.home() / '.Trash' / f'{dest.stem} {time.strftime("%Y-%m-%d %H.%M.%S")}.app'))
        work.rename(dest)
    finally: shutil.rmtree(work, ignore_errors=True)
    print(f'Built {dest} from Orca {plistlib.loads((src / "Contents/Info.plist").read_bytes())["CFBundleShortVersionString"]}.')


main()
