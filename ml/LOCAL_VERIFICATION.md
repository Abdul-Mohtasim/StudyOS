# Local verification on Windows

This tells you exactly how to check, on your own PC, that the research package is intact and that every test passes. **Nothing here connects to StudyOS, activates a model, or uses real student data.** The scripts only read the package and write their own results into the folder `local_results\` (and temporary files in `%TEMP%`).

## 0. What you are checking, and what you are not
- **You are checking:** the files are exactly the ones I built (SHA-256 of every file), the registry and its history are intact, the safety state is right (no model active, everything synthetic, StudyOS not touched), 140 Python tests and 103 Node.js tests pass, and (optional) the models can be rescored and retrained from the synthetic dataset to the same results.
- **You are not checking:** whether any model works for real students. It has never seen real students (see `FINAL_REPORT.md`).
- **Honest status:** I could not run these exact commands or the `.bat` files on Windows; I ran the same code in the AWS Quick sandbox with the package files loaded directly. So you are the first real test of the scripts. If a script itself fails (not a check), that is a packaging bug on my side: send me the text.

## 1. Install (once)
1. **Python 3.12, 64-bit:** https://www.python.org/downloads/ . In the installer tick **"Add python.exe to PATH"**. Check in a new Command Prompt: `py -3.12 --version`
2. **Node.js LTS (version 18 or newer):** https://nodejs.org . Check: `node --version`
3. About 500 MB of free disk space. Internet is needed only to install Python, Node and the two Python libraries.

## 2. Unpack
Right-click `StudyOS_ML_research_package_v1.zip` -> **Extract All...** -> set the destination to `C:\` so that the folder `C:\StudyOS_ML` appears. Use a short path outside OneDrive / Desktop sync folders. Do **not** open and re-save the files in an editor and do **not** let Git convert line endings: the checks compare exact bytes.

## 3. Open a Command Prompt in the folder
Press **Win + R**, type `cmd`, press Enter, then:
```
cd /d C:\StudyOS_ML
dir
```
You should see `studyos_ml`, `node_scorer`, `registry`, `reports`, `windows`, `MANIFEST.sha256.json` and others. (PowerShell works too, but its script-activation policy often blocks the virtual environment; Command Prompt is simpler.)

## 4. Create the Python environment (once)
```
py -3.12 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install -r requirements-tested.txt
```
`requirements-tested.txt` pins the exact versions I used (numpy 2.5.5, pandas 3.0.2). If pip cannot find those, use `requirements.txt` instead; the checks of the shipped files still work, and the optional retraining check may then report tiny numeric differences (section 6).

## 5. Run everything (the short way)
```
windows\run_all.bat
```
It runs four steps and stops with a summary. Each step can also be run alone:

| step | command | what it checks | expected last line |
|---|---|---|---|
| 0 | `windows\step0_check_environment.bat` | Python, numpy, pandas, Node are found | `[ OK ] Python, numpy, pandas and Node.js are available.` |
| 1 | `windows\step1_verify_package.bat`<br>= `python -m studyos_ml verify .` | every file's SHA-256 against `MANIFEST.sha256.json`; registry history chain; every model file hash; nothing active; everything synthetic; golden vectors match the registry; StudyOS not touched | `PACKAGE VERIFICATION: 15 ok, 0 failed` (16 ok if the package sits next to a StudyOS project folder, because one more check then runs) |
| 2 | `windows\step2_python_tests.bat`<br>= `python -m studyos_ml test` | the five Python test suites | five lines, below |
| 3 | `windows\step3_node_tests.bat`<br>= `node node_scorer\test\run_tests.js` | Node scorer reproduces the Python scorer on 1,350 golden rows; damaged-model, bad-input and loader tests | `NODE SCORER TESTS: 103 pass, 0 fail` |

Step 2 should print exactly these lines (the pipeline suite also prints a `per builder:` line):
```
CORE TESTS: 26 pass, 0 fail []
SCORER TESTS: 10 pass, 0 fail []
VERIFY TESTS: 11 pass, 0 fail []
PIPELINE TESTS: 35 pass, 0 fail []
REGISTRY TESTS: 58 pass, 0 fail []
```
Step 1 also prints a line `[info] manifest fingerprint ... :: <64 hex characters>`. **Compare it with the fingerprint I gave you in the chat.** A match proves the package manifest is the one I produced. `[warn]` lines (different library versions, extra files from your own runs) are not failures. At the very end `run_all.bat` prints `ALL CHECKS PASSED.` or `SOME CHECKS FAILED.` and returns a non-zero exit code on failure.

## 6. Optional deep checks (need the dataset archive)
1. Extract `StudyOS_ML_dataset_v0.2_SYNTHETIC.zip` into the folder `C:\StudyOS_ML\data\full_v02` (create it first; the files `manifest.json`, `students.npz` ... must sit directly inside it).
2. Run `windows\run_all.bat full`, or the steps alone:
```
windows\step4_dataset_and_parity.bat
windows\step5_reproduce_training.bat
```
- **Step 4** recomputes the dataset hash (`cf78b22c217d45e4`) and rescoring every registered model file on its untouched test rows; expect `VERIFY-DATASET: 2 ok, 0 failed` and `VERIFY-PARITY: 5 ok, 0 failed`.
- **Step 5** retrains each of the nine models, one process at a time, into `local_results\retrain\` and compares with the shipped model files: `[ OK ] <model>: retrained artifact is byte-identical to the shipped one`. On the same library versions I got byte-identical files for all nine. With different numpy/pandas versions you may see `retrained model is not byte-identical :: headline metrics differ by ... (acceptable: below 1e-6)`, which still counts as OK; a difference above 1e-6 is shown as `[FAIL]` and means the training is not reproducible on your machine.
Memory: each model is trained in its own process; a PC with 4 GB or more of free memory is plenty.

## 7. If something fails
| what you see | what it means / what to do |
|---|---|
| `Python 3 was not found` | Install Python 3.12 and tick "Add python.exe to PATH"; open a **new** Command Prompt. |
| `No module named studyos_ml` | You are in the wrong folder. `cd /d C:\StudyOS_ML` first (the folder that contains `studyos_ml`). |
| `numpy or pandas is missing` | Activate the environment (`.venv\Scripts\activate`) and run `python -m pip install -r requirements-tested.txt`. |
| `Node.js was not found` / Node older than 18 | Install the Node LTS and open a new Command Prompt. |
| `[FAIL] all N files match their SHA-256` with names | Those files differ from mine. Usually the zip was extracted by a tool that changed line endings, or a file was edited/re-saved. Extract the zip again with Windows "Extract All". If the same files fail again, send me the names. |
| `[warn] library versions differ` | Not a failure. The shipped files are fixed; only optional retraining may differ in the last digits. |
| `[FAIL] ... artifact content does not match its registered SHA-256` | A model file changed. Do not use the package; extract again. |
| PowerShell: "running scripts is disabled" | Use Command Prompt, or in PowerShell run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first. |
| a test line shows `fail` with a name in `[...]` | Copy the whole console text and send it to me; do not change any file. |
| a path-too-long or "access denied" error | Extract closer to the drive root (`C:\StudyOS_ML`), outside OneDrive; check antivirus is not quarantining `.json` files. |
Never edit files in the package to "make it pass". Run `python -m studyos_ml make-manifest` or `registry-build` only if you are a developer who intends to change the package; they rewrite shipped files.

## 8. What to send back
The full text from `windows\run_all.bat` (select all in the window, right-click to copy), and, if you ran them, the folder `C:\StudyOS_ML\local_results\`.

## 9. What a pass means
It means the package is intact and its code, tests and recorded results hold up on your machine. It does **not** mean any model is good enough for students, safe to activate, or validated on real data. None of those has been done. The next steps are in `FINAL_REPORT.md` section 5.

## 10. What the scripts touch
Read: every file in the package. Write: `local_results\` (inside the package folder, ignored by the manifest) and `%TEMP%` (temporary test data, created by the tests). No network access, no files outside these places, no connection to StudyOS or any database.
