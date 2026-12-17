@echo off
setlocal EnableExtensions
title BT5AB - Guest connection test
cd /d "%~dp0"
echo BT5AB - READ ONLY diagnostic
echo No real trades, no account login, no credentials.
echo.
if not exist "tools\pocket_guest_demo.py" (
  echo Extract the entire BT5AB ZIP first, then run this file.
  pause
  exit /b 1
)
set "PYCMD=py -3"
py -3 -c "import sys; assert sys.version_info >= (3,10)" >nul 2>&1
if errorlevel 1 (
  set "PYCMD=python"
  python -c "import sys; assert sys.version_info >= (3,10)" >nul 2>&1
  if errorlevel 1 (
    echo Python 3.10 or newer is required. Install it from https://www.python.org/downloads/windows/
    pause
    exit /b 1
  )
)
set "WORK=%TEMP%\BT5AB_probe_%RANDOM%_%RANDOM%"
set "REPORT=%~dp0BT5AB_CONNECTION_RESULT.txt"
echo BT5AB local guest connection test > "%REPORT%"
echo.
echo [1/3] Checking official public websites...
curl.exe --silent --show-error --max-time 12 --output NUL --write-out "Pocket Option HTTP: %%{http_code}\n" https://pocketoption.com/en/cabinet/try-demo/ >> "%REPORT%" 2>&1
curl.exe --silent --show-error --max-time 12 --output NUL --write-out "Quotex HTTP: %%{http_code}\n" https://quotex.com/ >> "%REPORT%" 2>&1
echo [2/3] Preparing isolated Python environment...
%PYCMD% -m venv "%WORK%"
if errorlevel 1 goto setup_error
"%WORK%\Scripts\python.exe" -m pip install --disable-pip-version-check --timeout 15 --retries 1 -r "tools\requirements-guest-demo.txt"
if errorlevel 1 goto setup_error
echo [3/3] Running read-only Pocket Option guest probe...
"%WORK%\Scripts\python.exe" "tools\pocket_guest_demo.py" >> "%REPORT%" 2>&1
set "RESULT=%ERRORLEVEL%"
goto finish
:setup_error
echo SETUP_FAILED >> "%REPORT%"
set "RESULT=1"
:finish
if exist "%WORK%\Scripts\python.exe" rmdir /s /q "%WORK%"
echo.
type "%REPORT%"
echo.
echo Results saved in BT5AB_CONNECTION_RESULT.txt
echo This test does not open trades or connect personal accounts.
pause
exit /b %RESULT%
