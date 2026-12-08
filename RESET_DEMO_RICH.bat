@echo off
setlocal
cd /d "%~dp0"
set DEMO_DATASET=DEMO_RICH
python scripts/demo-rich/prepare-next.py
exit /b %errorlevel%
