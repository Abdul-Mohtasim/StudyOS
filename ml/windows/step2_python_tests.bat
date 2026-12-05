@echo off
call "%~dp0_env.bat" || exit /b 1
echo === Step 2: Python tests (core, scorer, verifier, pipeline and leakage, registry) ===
%PY% -m studyos_ml test
exit /b %errorlevel%
