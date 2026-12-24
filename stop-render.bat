@echo off
title CSHighlite - stop rendering
echo Stopping the CSHighlite render worker and CS2...
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -like '*src/index.js*' -or $_.CommandLine -like '*src\index.js*' }; if ($p) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Write-Host 'Render worker stopped.' } else { Write-Host 'Render worker was not running.' }"
rem 1) Ask CS2 to quit through its console (works even when CS2 runs as administrator).
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', 2121); $w = New-Object IO.StreamWriter($c.GetStream()); $w.Write(\"quit`n\"); $w.Flush(); Start-Sleep -Milliseconds 500; $c.Close() } catch {}" >nul 2>&1
for /l %%i in (1,1,8) do (
  tasklist /fi "imagename eq cs2.exe" /nh | find /i "cs2.exe" >nul || goto :cs2gone
  timeout /t 1 /nobreak >nul
)
rem 2) Force it closed.
taskkill /im cs2.exe /f >nul 2>&1
timeout /t 2 /nobreak >nul
tasklist /fi "imagename eq cs2.exe" /nh | find /i "cs2.exe" >nul || goto :cs2gone
rem 3) CS2 was started with administrator rights: close it with administrator rights (Windows asks once).
echo CS2 runs as administrator, asking Windows for permission to close it...
powershell -NoProfile -Command "Start-Process taskkill -ArgumentList '/im cs2.exe /f' -Verb RunAs -WindowStyle Hidden -Wait" >nul 2>&1
timeout /t 2 /nobreak >nul
tasklist /fi "imagename eq cs2.exe" /nh | find /i "cs2.exe" >nul
if errorlevel 1 goto :cs2gone
echo Could not close CS2. Close it from the taskbar.
goto :cs2done
:cs2gone
echo CS2 closed.
:cs2done
taskkill /im HLAE.exe /f >nul 2>&1
taskkill /im whisper-server.exe /f >nul 2>&1
echo.
echo Renders now wait on the server until you run start-render.bat.
pause
