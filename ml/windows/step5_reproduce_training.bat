@echo off
call "%~dp0_env.bat" || exit /b 1
echo === Step 5 (optional): retrain every model and compare with the shipped files. One process per model keeps memory low. ===
if not exist "data\full_v02\manifest.json" goto nodata
set FAILED=0
for %%T in (duration completion retention revision_schedule exam_readiness workload_capacity workload_overload recommendation_ranking study_window) do (
  echo --- %%T ---
  %PY% -m studyos_ml reproduce data\full_v02 . %%T
  if errorlevel 1 set FAILED=1
)
if "%FAILED%"=="1" ( echo [FAIL] at least one model did not reproduce & exit /b 1 )
echo [ OK ] all nine models reproduced.
exit /b 0
:nodata
echo [FAIL] data\full_v02\manifest.json not found. Unpack the dataset zip into the data folder first.
exit /b 1
