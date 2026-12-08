@echo off
setlocal
cd /d "%~dp0"
set DEMO_DATASET=DEMO_RICH
node scripts/demo-rich/init.mjs
if errorlevel 1 exit /b 1
node scripts/demo/launch.mjs services
if errorlevel 1 exit /b 1
node --import tsx scripts/demo-rich/seed.mts
if errorlevel 1 exit /b 1
node --import tsx scripts/demo-rich/enrich.mts
if errorlevel 1 exit /b 1
node --import tsx scripts/demo-rich/photos.mts
if errorlevel 1 exit /b 1
node --import tsx scripts/demo-rich/verify.mts
if errorlevel 1 exit /b 1
python scripts/presentation/prepare.py --count 3 --environment-only
if errorlevel 1 exit /b 1
echo DEMO_RICH prepared. Baseline startup remains the default. See docs/demo/DEMO_RICH.md.
