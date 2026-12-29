@echo off
rem The ZCode command Orca runs (Orca > Settings > Agents > ZCode).
rem Chats go through a small translator; everything else goes straight to ZCode.
rem To undo, clear that command in Orca's settings.
setlocal
set "APP=%ZCODE_APP_BUNDLE%"
if not defined APP set "APP=%LOCALAPPDATA%\Programs\ZCode"
if not exist "%APP%\ZCode.exe" (
  echo orca-zcode: ZCode isn't installed at "%APP%". 1>&2
  exit /b 127
)
rem Keep sessions started in Orca out of the ZCode app's own list. Orca passes the
rem app's history file by default; temporary files it picks for itself are kept.
if not defined ZCODE_SESSION_DB_PATH goto own
if /I "%ZCODE_SESSION_DB_PATH%"=="%USERPROFILE%\.zcode\cli\db\db.sqlite" goto own
goto ready
:own
set "ZCODE_SESSION_DB_PATH=%USERPROFILE%\.local\share\orca-zcode\sessions\db.sqlite"
:ready
set "ZCODE_SESSION_DB="
set "ELECTRON_RUN_AS_NODE=1"
set "SCRIPT=%APP%\resources\glm\zcode.cjs"
if "%~1"=="app-server" set "SCRIPT=%USERPROFILE%\.local\share\orca-zcode\bridge.mjs"
"%APP%\ZCode.exe" "%SCRIPT%" %*
exit /b %ERRORLEVEL%
