# Orca Blocks

A wood look for [Orca](https://github.com/stablyai/orca), where every part of the window is a wooden block. When you change tab, workspace or page, the old block slides out and the new one slides in, like a sliding puzzle.

This repo holds the changes, not Orca itself. The installer copies an official Orca you already have, adds the blocks to the copy and leaves the original alone. This project isn't affiliated with Orca or its makers.

It was built and tested with Orca 1.4.325 on an Apple silicon Mac. There's no Windows installer yet; [WINDOWS.md](WINDOWS.md) explains what one needs to do.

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
| `theme/` | The Chart Room theme, an ordinary Orca plugin. It works in normal Orca too. |
| `textures-src/` | Scripts that draw the wood from random noise. They need numpy and Pillow. |
| `tests/` | Checks that run against an open copy. See [tests/README.md](tests/README.md). |
| `mac/handoff/` | A **Hand off** button and command that open an Orca chat in the Claude Code or Codex app. |
| `mac/zcode/` | A translator that lets Orca 1.4.325 chat with ZCode 4.2. |
| `mac/agents/` | A guide that every agent in Orca Blocks reads, so Claude, Codex and ZCode know how to start each other. |

The `mac/` tools are optional and expect these places:

- **Hand off:** `handoff.py` in `~/.local/share/orca-handoff/` and `orca-handoff` in `~/.local/bin/`. Install the `plugin` folder with `orca plugin install`. It runs code, so Orca asks you to approve it.
- **ZCode:** `bridge.mjs` in `~/.local/share/orca-zcode/` and `orca-zcode` in `~/.local/bin/`. Set that as the ZCode command in Orca's agent settings. It also expects a `zcode` command in `~/.local/bin/`.
- **Agent guide:** run `python3 mac/agents/install.py`, then edit the guide at `~/.local/share/orca-blocks/AGENTS.md`. Run the script again after changing the guide or your normal Codex instructions, because Codex reads a combined copy. `--undo` takes it out. Claude is only covered if Orca's Claude sessions use a settings folder at `~/.claude-orca`. Codex is only covered if you've added its account in Orca.

## License and credits

Orca Blocks is under the [MIT License](LICENSE), except for the fonts.

Orca is made by Lovecast Inc. and released under the MIT License. The fonts are Besley, Courier Prime and Literata, under the SIL Open Font License; each license is in `theme/fonts/`.
