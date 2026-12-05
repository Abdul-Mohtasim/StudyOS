@echo off
call "%~dp0_env.bat" || exit /b 1
echo === Step 4 (optional): dataset hash and artifact parity. Needs the dataset zip unpacked to data\full_v02 ===
if not exist "data\full_v02\manifest.json" goto nodata
%PY% -m studyos_ml verify-dataset data\full_v02
if errorlevel 1 exit /b 1
%PY% -m studyos_ml verify-parity data\full_v02 .
exit /b %errorlevel%
:nodata
echo [FAIL] data\full_v02\manifest.json not found. Unpack StudyOS_ML_dataset_v0.2_SYNTHETIC.zip into the data folder first.
exit /b 1
