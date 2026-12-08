@echo off
setlocal
cd /d "%~dp0"
set DEMO_DATASET=DEMO_RICH
node scripts/demo/launch.mjs stop
