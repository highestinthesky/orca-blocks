# Orca Blocks on Windows

How the Windows version works, what was checked and what wasn't. To install it, see the [README](README.md#install-on-windows).

Checked on Windows 11 (x64) with Orca 1.4.326. The arm64 version hasn't been tried.

## How it's built

`windows/install.cmd` runs `windows/install.mjs` with Orca's own program, so it needs neither Python nor Node. It does this:

1. Checks that `Orca.exe` has a valid signature from one of Orca's publishers, `SignPath Foundation` or `Lovecast Inc. d/b/a Stably AI`.
2. Stops if the copy is running.
3. Copies `%LOCALAPPDATA%\Programs\Orca` to `%LOCALAPPDATA%\Programs\Orca Blocks`, without the uninstaller, which would remove the original.
4. Adds the two lines in `TAGS` to `resources\app.asar.unpacked\out\renderer\index.html` and copies `blocks/` beside it.
5. Updates the file list at the start of `resources\app.asar`. The app only sees files on this list.
6. Adds an **Orca Blocks** shortcut to the Start menu.

`Orca.exe` isn't changed, so it keeps its signature.

Keep the copy outside Orca's own install folder, because Orca's installer closes programs running from there.

## How the agent tools differ from the Mac

- `orca-handoff` opens the apps through their own links (`claude://` and `codex://`), so neither command-line tool has to be signed in.
- The hand off button and `bridge.mjs` are the same files as on the Mac, with Windows checks inside.
- Orca 1.4.326 can't start ZCode 4.2 without the bridge.
- ZCode chats from Orca are kept in `~\.local\share\orca-zcode\sessions\db.sqlite`, apart from the ZCode app's own.

## What was checked

- **Blocks.** Movement, quick clicking, keyboard switching, browser tabs, typing straight after a slide, and small and large windows. One picture check still fails: while a side panel slides, the buttons, dividers and arrows in the top row move along with the tab names. The wood itself stays still.
- **Frame and window buttons.** The frame is 36 px at the top, 24 px at the bottom and 40 px for the icon rail, as on the Mac, at 100%, 125% and 150% scaling. Nothing slides under the window buttons. Windows paints a plain patch behind them, so the grain stops there.
- **Terminal colors.** Orca keeps these apart from the app's theme, so terminals stay grey with Chart Room. The end of `blocks.js` picks the matching ones, once, if they still have Orca's stock colors.
- **Hand off.** Codex to Codex and Claude to Claude open a working copy in the app.
- **Hand off button.** Its four tests pass in Orca's plugin tester.
- **ZCode.** Orca starts a ZCode chat through the bridge and messages go both ways, up to the point where ZCode needs an API key.
- **Separate chat lists.** With the settings in the README, test chats stayed out of `~\.codex` and `~\.claude`. This used stand-in accounts and a stand-in server.

## What wasn't checked

- A real ZCode reply, which needs a GLM Coding Plan API key.
- The Hand off button inside a real Orca, and handing off a ZCode chat.
- Seeing the draft on screen when a chat goes from Codex to Claude or from Claude to Codex. The apps accepted the links.
- The separate chat lists with real accounts.
- **Updates.** Orca's code says that updating from a folder with a space in its name updates the original and leaves the copy alone. Nobody has tried it. Update the original instead and build again.
- **Shared data.** Orca's code gives the copy and the original the same data folder and lets only one open at a time. Testing used separate data.
- Windows' own display scaling setting (scaling was tested with a start option) and more than one monitor.
- The Mac. Every fix in `blocks.js` only runs on Windows. Two of them, for blocks that turn round part way, are for faults the Mac may have too.

## Known flaws

- While a side panel opens, plain paper briefly covers the wooden edge at the top and bottom of a pane.
- The name of a sleeping workspace is faint on the wood, because Orca dims it.

## Run the tool tests

```powershell
node --test windows/tests/tools.test.mjs
```

The block tests are in [tests/README.md](tests/README.md).

Don't commit Orca's own files, installers or built copies.
