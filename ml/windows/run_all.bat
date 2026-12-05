@echo off
rem Runs steps 0-3 (about a few minutes). Add the word  full  to also run steps 4 and 5 (needs the dataset zip unpacked).
setlocal
set FAILED=0
call "%~dp0step0_check_environment.bat"
if errorlevel 1 ( echo. & echo STOPPED: fix the environment first. & exit /b 1 )
call "%~dp0step1_verify_package.bat"
if errorlevel 1 set FAILED=1
call "%~dp0step2_python_tests.bat"
if errorlevel 1 set FAILED=1
call "%~dp0step3_node_tests.bat"
if errorlevel 1 set FAILED=1
if /i "%~1"=="full" (
  call "%~dp0step4_dataset_and_parity.bat"
  if errorlevel 1 set FAILED=1
  call "%~dp0step5_reproduce_training.bat"
  if errorlevel 1 set FAILED=1
)
echo.
if "%FAILED%"=="0" ( echo ALL CHECKS PASSED. Nothing was connected to StudyOS and no model is active. ) else ( echo SOME CHECKS FAILED. See the [FAIL] lines above and LOCAL_VERIFICATION.md section 7. )
exit /b %FAILED%
