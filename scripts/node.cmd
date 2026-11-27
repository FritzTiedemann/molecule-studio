@echo off
rem Runs Node.js. Without an installed Node.js, the project's own Electron runs as Node (same engine as the app).
where node >nul 2>nul || goto electron
node %*
exit /b
:electron
set ELECTRON_RUN_AS_NODE=1
"%~dp0..\node_modules\electron\dist\electron.exe" %*
