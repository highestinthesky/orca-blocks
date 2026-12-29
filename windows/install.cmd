@echo off
rem Builds Orca Blocks on Windows. See the top of install.mjs for the options.
setlocal
set "APP=%LOCALAPPDATA%\Programs\Orca\Orca.exe"
if not exist "%APP%" for %%N in (node.exe) do set "APP=%%~$PATH:N"
if not defined APP (
  echo Stopped: install the official Orca first. 1>&2
  exit /b 1
)
set "ELECTRON_RUN_AS_NODE=1"
"%APP%" "%~dp0install.mjs" %*
exit /b %ERRORLEVEL%
