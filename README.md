# Orca Blocks

A wood look for [Orca](https://github.com/stablyai/orca), where every part of the window is a wooden block. When you change tab, workspace or page, the old block slides out and the new one slides in, like a sliding puzzle.

This repo holds the changes, not Orca itself. The installer copies an official Orca you already have, adds the blocks to the copy and leaves the original alone. This project isn't affiliated with Orca or its makers.

It was built and tested with Orca 1.4.325 on an Apple silicon Mac and Orca 1.4.326 on Windows 11 (x64). [WINDOWS.md](WINDOWS.md) has the details of the Windows version and what hasn't been tested on it.

## Install on a Mac

You need Python 3 and the official Orca.

1. Quit Orca Blocks if it's open.
2. Build it:

   ```bash
   python3 install.py --source /Applications/Orca.app
   ```

3. Open **Orca Blocks** from Applications. It uses the same chats and settings as Orca, so only one of the two can be open at a time.
4. Add the colors and fonts, then choose **Chart Room** or **Chart Room Dark** in Orca's settings:

   ```bash
   "/Applications/Orca Blocks.app/Contents/Resources/bin/orca" plugin install "$PWD/theme"
   ```

The copy is signed for your own Mac only, because changing the app breaks its maker's signature.

To update, download the new official Orca, quit Orca Blocks and run step 2 again with `--source` pointing at the new download. Orca's own **Update** button hasn't been tested in Orca Blocks and may remove the blocks.

## Install on Windows

You only need the official Orca, installed the normal way. Run these in PowerShell from this folder.

1. Quit Orca and Orca Blocks if they're open.
2. Build it:

   ```powershell
   .\windows\install.cmd
   ```

3. Open **Orca Blocks** from the Start menu. It uses the same chats and settings as Orca, so only one of the two can be open at a time.
4. With Orca Blocks open, add the colors and fonts, then choose **Chart Room** or **Chart Room Dark** in Orca's settings:

   ```powershell
   & "$env:LOCALAPPDATA\Programs\Orca Blocks\resources\bin\orca.exe" plugin install "$PWD\theme"
   ```

5. Close Orca Blocks and open it again. It then gives the terminals the matching wood or paper colors too. It does this once, and only if they still have the colors Orca comes with, so you can change them later in **Settings > Appearance**.

To update, update the official Orca, quit both and run step 2 again. The build before is kept beside the new one as `Orca Blocks (previous)`.

## Claude, Codex and ZCode on Windows

```powershell
.\windows\install.cmd agents
```

This adds two commands to `~\.local\bin`:

- **`orca-handoff`** opens an Orca chat in the Claude Code or Codex app. Handing a chat to the same agent opens a copy of it. Handing it to the other one opens a new chat with a message pointing at the transcript, and you press send. ZCode chats can be handed to either.
- **`orca-zcode.cmd`** lets Orca chat with ZCode 4.2. In Orca, open **Settings > Agents > ZCode** and set the command to the full path the installer prints. ZCode also needs a GLM Coding Plan API key entered in Orca, because Orca can't use the ZCode app's own sign-in on Windows.

For the **Hand off** button inside Orca, install the plugin. It runs code, so Orca asks you to approve it:

```powershell
& "$env:LOCALAPPDATA\Programs\Orca Blocks\resources\bin\orca.exe" plugin install "$PWD\mac\handoff\plugin"
```

`.\windows\install.cmd agents --skill` also teaches Claude and Codex to hand off when you ask them to. In an Orca terminal they can only find the command if `~\.local\bin` is on your PATH.

### Keep Orca chats out of the other apps' lists

As it comes, Orca shares its chats with the Codex and Claude Code apps. To keep new ones apart, do these in order:

1. **Settings > Agents:** turn off **Share Codex history across accounts**. Do this before step 2.
2. **Settings > AI Provider Accounts > Codex:** choose **Add Codex account**, sign in, and keep it **Active**. "System default" shares its chats.
3. **Settings > Agents > Claude > Environment:** set `CLAUDE_CONFIG_DIR` to a new folder, such as `C:\Users\you\.claude-orca`.
4. Start a Claude terminal agent from Orca and sign in with `/login`. Leave Claude on "System default" under AI Provider Accounts.

Then check it:

```powershell
.\windows\install.cmd check
```

Things to know:

- The new Claude folder starts empty, so your Claude settings, skills, MCP servers and `CLAUDE.md` don't carry over.
- Chats you already have stay where they are.
- Setting `CODEX_HOME` doesn't work. Orca still copies the chats to `~\.codex`.
- If you type `claude` yourself in a plain Orca terminal, that chat still goes to the usual list.
- A chat you hand off does appear in the app you hand it to.

## How the blocks move

- The title bar, the top row of tabs, the status bar and the icon rail are a fixed frame. Blocks slide under it.
- Blocks never pass over or under each other.
- The old block drops out under the status bar first. The new one then comes in from the side.
- If other blocks stand on both sides, the new one follows the old one down from under the tabs.
- Side panels slide to their own edge of the window, and the page stays against them.
- With Reduce Motion on, nothing slides.

## What's here

| Folder | Contents |
|---|---|
| `blocks/` | The movement and the wood. These two files and four pictures are added to Orca's page. |
| `install.py` | The Mac installer. |
| `windows/` | The Windows installer, the Windows hand off and ZCode commands, and their tests. |
| `theme/` | The Chart Room theme, an ordinary Orca plugin. It works in normal Orca too. |
| `textures-src/` | Scripts that draw the wood from random noise. They need numpy and Pillow. |
| `tests/` | Checks that run against an open copy. See [tests/README.md](tests/README.md). |
| `mac/handoff/` | A **Hand off** button and command that open an Orca chat in the Claude Code or Codex app. Windows uses the same button and skill. |
| `mac/zcode/` | A translator that lets Orca chat with ZCode 4.2. Both systems use the same `bridge.mjs`. |

The two tools are optional. On Windows, `install.cmd agents` puts them in place. On a Mac they expect these places:

- **Hand off:** `handoff.py` in `~/.local/share/orca-handoff/` and `orca-handoff` in `~/.local/bin/`. Install the `plugin` folder with `orca plugin install`. It runs code, so Orca asks you to approve it.
- **ZCode:** `bridge.mjs` in `~/.local/share/orca-zcode/` and `orca-zcode` in `~/.local/bin/`. Set that as the ZCode command in Orca's agent settings. It also expects a `zcode` command in `~/.local/bin/`.

## Credits

Orca is made by Lovecast Inc. and released under the MIT License. The fonts are Besley, Courier Prime and Literata, under the SIL Open Font License; each license is in `theme/fonts/`.
