@echo off
rem Rebuilds and restarts the demo parser, the backend and the render worker after an update.
rem First run also downloads the Whisper model for voice chat subtitles (about 1.6 GB).
rem Double-click it, or run it from the clutchcut folder.
setlocal
cd /d "%~dp0"
title CSHighlite update
set LOG=%~dp0update-2d-replay.log
echo Update started %date% %time% > "%LOG%"

echo.
echo [0/5] Whisper model for voice chat subtitles...
set "MODEL=render-worker\tools\whisper\ggml-large-v3-turbo.bin"
if exist "%MODEL%" (
  echo   already there
) else (
  echo   downloading ggml-large-v3-turbo.bin, about 1.6 GB - this takes a while
  curl.exe -L --fail -o "%MODEL%.part" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin" && move /y "%MODEL%.part" "%MODEL%" >nul
  if not exist "%MODEL%" echo   model download failed: subtitles stay off until it is there >> "%LOG%"
)

echo.
echo [1/5] Rebuilding the demo parser (Docker)...
docker compose build parser >> "%LOG%" 2>&1 || goto :fail
docker compose up -d rabbitmq minio parser >> "%LOG%" 2>&1 || goto :fail
rem The same parser as a Windows program for the render worker: takes the players' clean voice out of demos.
echo   building tools\parser\cshl-parser.exe for the render worker...
if not exist "render-worker\tools\parser" mkdir "render-worker\tools\parser"
docker run --rm -v "%~dp0parser:/src" -v "%~dp0render-worker\tools\parser:/out" -w /src -e CGO_ENABLED=0 -e GOOS=windows -e GOARCH=amd64 golang:1.25 go build -o /out/cshl-parser.exe . >> "%LOG%" 2>&1 || goto :fail

echo.
echo [2/5] Stopping the running backend...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='java.exe' or Name='javaw.exe'\" | Where-Object { $_.CommandLine -like '*backend-0.1.0.jar*' -or $_.CommandLine -like '*gg.cshighlite*' -or $_.CommandLine -like '*spring-boot:run*' } | ForEach-Object { Write-Host ('  stopping process ' + $_.ProcessId); Stop-Process -Id $_.ProcessId -Force }" >> "%LOG%" 2>&1
timeout /t 3 /nobreak >nul

echo.
echo [3/5] Building the backend (Maven)...
rem Maven from PATH, else the copy that comes with IntelliJ IDEA.
set "MVN=mvn"
where mvn >nul 2>&1 || for /d %%D in ("C:\Program Files\JetBrains\*") do if exist "%%D\plugins\maven\lib\maven3\bin\mvn.cmd" set "MVN=%%D\plugins\maven\lib\maven3\bin\mvn.cmd"
echo Maven: %MVN% >> "%LOG%"
pushd backend
call "%MVN%" -q package -DskipTests >> "%LOG%" 2>&1 || (popd & goto :fail)
popd

echo.
echo [4/5] Starting the backend in a new (minimized) window...
start "CSHighlite backend (log: backend-run.log)" /min cmd /c "java -jar backend\target\backend-0.1.0.jar > backend-run.log 2>&1"

echo.
echo [5/5] Restarting the render worker...
pushd render-worker
call npm run check >> "%LOG%" 2>&1
popd
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*src/index.js*' -or $_.CommandLine -like '*src\index.js*' } | ForEach-Object { Write-Host ('  stopping worker ' + $_.ProcessId); Stop-Process -Id $_.ProcessId -Force }" >> "%LOG%" 2>&1
start "CSHighlite render worker (log: render-worker\worker-run.log)" /min cmd /c "cd /d render-worker && npm start > worker-run.log 2>&1"

echo.
echo DONE >> "%LOG%"
echo Done. The backend needs about 20 seconds to start (https://localhost:8080/actuator/health).
echo The website (npm run dev) picks up its changes by itself.
echo Old matches are re-scanned by the backend on its own (2D replay and voice data).
echo.
pause
exit /b 0

:fail
echo FAILED >> "%LOG%"
echo.
echo Something went wrong above. Fix it and run this file again.
pause
exit /b 1
