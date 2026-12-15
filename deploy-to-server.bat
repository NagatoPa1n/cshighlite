@echo off
title CSHighlite - put the site on the server
cd /d "%~dp0"
echo.
echo  CSHighlite server setup
echo  ------------------------
echo  You will type the server password from Contabo's email TWICE.
echo  Nothing shows while you type the password - that is normal. Press Enter after it.
echo.
set /p IP=Server IP from Contabo's email: 
if "%IP%"=="" goto :eof
echo.
echo [1/2] Uploading the site to %IP% ...
scp -o StrictHostKeyChecking=accept-new cshighlite-server.tar.gz root@%IP%:/root/
if errorlevel 1 (
  echo.
  echo Upload failed. Check the IP and the password, then run this file again.
  pause
  goto :eof
)
echo.
echo [2/2] Installing and starting everything (10-15 minutes).
echo       When a Tailscale link appears, open it in your browser and sign in.
echo.
ssh -t -o StrictHostKeyChecking=accept-new root@%IP% "mkdir -p cshighlite && tar -xzf cshighlite-server.tar.gz -C cshighlite && bash cshighlite/deploy/setup-server.sh"
echo.
echo Finished. Send Claude the "Tailscale address" shown above (starts with 100.)
pause
