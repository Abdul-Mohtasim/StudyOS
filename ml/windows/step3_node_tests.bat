@echo off
call "%~dp0_env.bat" || exit /b 1
echo === Step 3: Node.js scorer tests ===
where node >nul 2>nul
if errorlevel 1 goto nonode
node node_scorer\test\run_tests.js
exit /b %errorlevel%
:nonode
echo [FAIL] Node.js was not found.
exit /b 1
