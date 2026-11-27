@echo off
rem Stand-in for pnpm during electron-builder runs (see scripts/electron-builder.cjs).
"%~dp0..\node.cmd" "%~dp0pnpm-shim.cjs" %*
