# Tests

These drive a running copy of Orca Blocks through its debugging port. They click around and type in a terminal, so use a throwaway profile, never your own.

## Start a test copy

Build one somewhere else with `python3 install.py --dest <folder>/Test.app`, then start it with its own data:

```bash
ORCA_E2E_USER_DATA_DIR=<folder>/data ORCA_E2E_HOME_DIR=<folder>/home ORCA_E2E_HEADLESS=1 HOME=<folder>/home \
  "<folder>/Test.app/Contents/MacOS/Orca" --use-mock-keychain --remote-debugging-port=9377 --user-data-dir=<folder>/data
```

On a Mac, a test copy has the same app ID as the real one. Quitting Orca Blocks can close it too.

On Windows, build one with `.\windows\install.cmd --dest <folder>\Test` and start it from PowerShell. The extra options keep it drawing while other windows cover it:

```powershell
$env:ORCA_E2E_USER_DATA_DIR = "<folder>\data"; $env:ORCA_E2E_HOME_DIR = "<folder>\home"; $env:USERPROFILE = "<folder>\home"
& "<folder>\Test\Orca.exe" --remote-debugging-port=9377 --user-data-dir="<folder>\data" --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion
```

Set `PACKED=1` on Windows, because reloading the page from the tests can time out. After closing the copy, also end the `Orca.exe` it leaves running from `%LOCALAPPDATA%\Orca\daemon-host-profiles`. It can hold the debugging port, and the next run then hangs. A test copy also takes over `orca://` links until you open your own Orca again.

Don't hand chats off from a test copy. They land in your real Claude Code and Codex lists.

The tests expect the light theme and two workspaces in the left sidebar. The second one needs a terminal tab named `demo` and an open file named `a.ts`, with a `README` file in a pane beside them.

## Run them

```bash
npm install
node check.mjs
```

| File | What it checks |
|---|---|
| `check.mjs` | Fast clicking, leftovers, typing after a slide, Reduce Motion |
| `check2.mjs misc` | Keyboard switching, browser tabs, smoothness |
| `check2.mjs size` | Small and large windows |
| `cut.mjs` | Changing your mind part way through a slide |
| `plane2.mjs` | No block crosses another and the frame stays still |
| `px.py` | The frame's pixels don't change, using pictures from `plane2.mjs` |
| `px.mjs` | The same without Python, for example `node px.mjs tabR,tabL,up,down,tasks,work` |

The tests load `blocks/` from this repo, so you can edit it and rerun without rebuilding. Set `PACKED=1` to test the built copy as it is, and `CDP` to use another address.

`plane2.mjs`, `px.py` and `px.mjs` contain the Mac sizes of the frame (36 px top, 24 px bottom, 40 px rail). They're the same on Windows.

Some `plane2.mjs` moves need a certain layout first: `rA,rB` two tabs in the right-hand pane; `bL,bR` and the moves ending in `3` or named `Rc`, `Ro`, `Lc`, `Lo` a second terminal named `demo · 2`, then `node stack.mjs make` and `STAY=1`; `tL,tR` also `a.ts` dragged up beside `README`.

`px` reports the side panel moves as changed on Windows, because the buttons and dividers in the top row move with the tab names.
