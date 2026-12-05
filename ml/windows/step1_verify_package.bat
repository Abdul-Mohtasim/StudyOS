@echo off
call "%~dp0_env.bat" || exit /b 1
echo === Step 1: package integrity, registry and safety checks (no data needed) ===
%PY% -m studyos_ml verify .
exit /b %errorlevel%
