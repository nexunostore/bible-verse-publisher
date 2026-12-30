@echo off
cd /d "%~dp0"
echo.
echo Syncing this computer and the live site...
echo.
node tools\publish.js sync
echo.
pause
