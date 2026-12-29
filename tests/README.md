# Tests

These drive a running copy of Orca Blocks through its debugging port. They click around and type in a terminal, so use a throwaway profile, never your own.

## Start a test copy

Build one somewhere else with `python3 install.py --dest <folder>/Test.app`, then start it with its own data:

```bash
ORCA_E2E_USER_DATA_DIR=<folder>/data ORCA_E2E_HOME_DIR=<folder>/home ORCA_E2E_HEADLESS=1 HOME=<folder>/home \
  "<folder>/Test.app/Contents/MacOS/Orca" --use-mock-keychain --remote-debugging-port=9377 --user-data-dir=<folder>/data
```

On a Mac, a test copy has the same app ID as the real one. Quitting Orca Blocks can close it too.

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

The tests load `blocks/` from this repo, so you can edit it and rerun without rebuilding. Set `PACKED=1` to test the built copy as it is, and `CDP` to use another address.

`plane2.mjs` and `px.py` contain the Mac sizes of the frame (36 px top, 24 px bottom, 40 px rail).
