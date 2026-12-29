@echo off
rem Open an Orca session in the Claude Code or Codex app. See `orca-handoff --help`.
setlocal
set "APP=%LOCALAPPDATA%\Programs\Orca Blocks\Orca.exe"
if not exist "%APP%" set "APP=%LOCALAPPDATA%\Programs\Orca\Orca.exe"
if not exist "%APP%" (
  echo orca-handoff: Orca isn't installed in its usual place. 1>&2
  exit /b 1
)
rem Orca's own program can run scripts, so nothing else needs installing.
set "ELECTRON_RUN_AS_NODE=1"
"%APP%" "%USERPROFILE%\.local\share\orca-handoff\handoff.mjs" %*
exit /b %ERRORLEVEL%
