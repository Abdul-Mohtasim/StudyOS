@echo off
call "%~dp0_env.bat" || exit /b 1
echo Using: %PY%
%PY% --version
%PY% -c "import numpy, pandas; print('numpy', numpy.__version__, 'pandas', pandas.__version__)"
if errorlevel 1 goto nolibs
where node >nul 2>nul
if errorlevel 1 goto nonode
node --version
echo [ OK ] Python, numpy, pandas and Node.js are available.
exit /b 0
:nolibs
echo [FAIL] numpy or pandas is missing. Run:  %PY% -m pip install -r requirements-tested.txt
exit /b 1
:nonode
echo [FAIL] Node.js was not found. Install the LTS version 18 or newer from https://nodejs.org and open a NEW Command Prompt.
exit /b 1
