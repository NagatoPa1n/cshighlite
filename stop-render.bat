@echo off
title CSHighlite - stop rendering
echo Stopping the CSHighlite render worker and CS2...
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -like '*src/index.js*' -or $_.CommandLine -like '*src\index.js*' }; if ($p) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Write-Host 'Render worker stopped.' } else { Write-Host 'Render worker was not running.' }"
taskkill /im cs2.exe /f >nul 2>&1 && echo CS2 closed.
echo.
echo Renders now wait on the server until you run start-render.bat.
pause
