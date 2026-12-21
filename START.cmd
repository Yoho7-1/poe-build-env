@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "runtime\node.exe" (
  echo Extract the complete PoE-Lab-win-x64.zip release, not the source code.
  pause
  exit /b 1
)
set "PATH=%~dp0runtime;%PATH%"
if exist "poe-db\cache\portable-ready" goto menu
echo First launch: installing local data and downloading Path of Building from GitHub.
"runtime\node.exe" poe-db\scripts\setup.mjs --portable --deep
if errorlevel 1 goto failed
echo OK>poe-db\cache\portable-ready
:menu
chcp 65001 >nul
"runtime\node.exe" poe-db\scripts\portable-menu.mjs
if errorlevel 1 goto failed
exit /b 0
:failed
echo Check the error above. Run START.cmd again to retry.
pause
exit /b 1
