# Building Orca Blocks for Windows

Nothing here has been run on Windows yet. The packaging facts come from Orca's build settings at tag `v1.4.325` and the Windows title bar code at `v1.4.326`. Check them against the installed app before relying on them.

## Goal

A Windows version of `install.py` that copies an installed official Orca, adds `blocks/` to the copy and leaves the original working. `blocks/` and `theme/` should work on both systems from the same files, so put Windows fixes in them behind a check instead of making a second version.

## Get Orca

1. Download `orca-windows-setup.exe` (or `orca-windows-setup-arm64.exe`) from [Orca's releases](https://github.com/stablyai/orca/releases).
2. Check the signature with `Get-AuthenticodeSignature`. The build settings name the publishers as `SignPath Foundation` and `Lovecast Inc. d/b/a Stably AI`.
3. Install it. It installs for the current user only, normally in `%LOCALAPPDATA%\Programs\Orca`.

The blocks were tested on 1.4.325, which is no longer on the releases page. 1.4.326 changed Orca's main stylesheet and some sidebar and browser files, so run the tests again on it.

## What the installer has to do

`add_blocks()` in `install.py` does the same job on a Mac. On Windows, `Contents/Resources` becomes `resources`.

1. Stop if the copy is running.
2. Copy the whole install folder to a new one, such as `%LOCALAPPDATA%\Programs\Orca Blocks`. Don't edit the original.
3. In `resources\app.asar.unpacked\out\renderer\index.html`, add the two lines in `TAGS` just before `</head>`. Stop if the page doesn't have exactly one `</head>`.
4. Copy `blocks/` to `resources\app.asar.unpacked\out\renderer\blocks`.
5. Update the file list at the start of `resources\app.asar`: the new size and hash of `index.html`, plus an entry for each file in `blocks`, all marked `unpacked`. The app only sees files on this list. The archive code in `install.py` isn't Mac-specific.
6. Make a separate **Orca Blocks** shortcut.

Leave out the Mac steps: `codesign`, `Info.plist` and `ElectronAsarIntegrity`. Orca's Windows build turns off the archive integrity check, so `Orca.exe` shouldn't need any changes and should keep its signature.

## What to check

- **Window buttons.** Windows draws minimize, maximize and close over the top right corner, and Orca colors the area behind them. The right panel's header and its toggle button are there too. Make sure nothing slides over or hides behind them.
- **Frame sizes.** `blocks.css` assumes a 36 px top bar. Measure the top bar, status bar and icon rail, including at 125% and 150% display scaling.
- **Shared data.** On a Mac, the copy and the original share chats and settings, and only one can be open. See whether that holds on Windows, and use a separate profile for testing.
- **Updates.** Orca's updater may replace the copy or update the original instead. Find out which before telling anyone to use it.
- **Orca's installer.** It closes programs running from its own install folder, so keep the copy outside that folder.
- **Terminal.** Type straight after a slide and check that the text reaches the terminal.

The movement rules are in the [README](README.md#how-the-blocks-move). Text has to stay dark and heavy enough to read on the wood, and no green should show anywhere.

The tools in `mac/` are Mac-only. Leave them until the blocks work.

Don't commit Orca's own files, installers or built copies.
