@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist main.tex python generate_report.py
if errorlevel 1 exit /b 1
for /L %%i in (1,1,2) do (
  xelatex -no-pdf --disable-installer -interaction=nonstopmode -halt-on-error -output-directory=output main.tex
  if errorlevel 1 exit /b 1
)
xelatex --disable-installer -interaction=nonstopmode -halt-on-error -output-directory=output main.tex
if errorlevel 1 exit /b 1
python finalize_report.py
exit /b %errorlevel%
