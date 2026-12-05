@echo off
rem Shared setup: finds Python 3, sets UTF-8 mode, moves to the package folder. Called by the other scripts.
cd /d "%~dp0.."
set PYTHONUTF8=1
set PYTHONDONTWRITEBYTECODE=1
set "PY="
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
if not defined PY ( where py >nul 2>nul && set "PY=py -3" )
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY goto nopy
exit /b 0
:nopy
echo [FAIL] Python 3 was not found.
echo         Install Python 3.12 from https://www.python.org/downloads/ and tick Add python.exe to PATH,
echo         then open a NEW Command Prompt and try again.
exit /b 1
