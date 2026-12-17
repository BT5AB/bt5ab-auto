@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
  echo Install Python 3 from python.org, then run this file again.
  goto :end
)
py -3 -m venv .venv-browser || goto :end
".venv-browser\Scripts\python.exe" -m pip install playwright || goto :end
".venv-browser\Scripts\python.exe" -m playwright install chromium || goto :end
".venv-browser\Scripts\python.exe" tools\browser_demo_probe.py
:end
pause
