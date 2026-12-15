@echo off
title CSHighlite - update the website on the server
cd /d "%~dp0"
echo.
echo  Updating https://cshighlite.uz with the latest changes.
echo  Type the server password when asked (twice). Nothing shows while you type.
echo.
scp -o StrictHostKeyChecking=accept-new cshighlite-update.tar.gz root@13.140.191.179:/root/
if errorlevel 1 (
  echo Upload failed. Check the password and try again.
  pause
  goto :eof
)
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "tar -xzf cshighlite-update.tar.gz -C cshighlite && bash cshighlite/deploy/update.sh"
echo.
echo Done. Open https://cshighlite.uz and press Ctrl+F5.
pause
