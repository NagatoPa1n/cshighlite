@echo off
title CSHighlite - set FACEIT keys on the server
cd /d "%~dp0"
echo.
echo  Paste the NEW FACEIT OAuth2 client (the one with the cshighlite.uz redirect).
echo  Right-click pastes in this window. Then you type the server password once.
echo.
set /p CID=New Client ID: 
set /p CSECRET=New Client secret: 
if "%CID%"=="" goto :eof
if "%CSECRET%"=="" goto :eof
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "cd cshighlite/deploy && sed -i 's|^FACEIT_CLIENT_ID=.*|FACEIT_CLIENT_ID=%CID%|; s|^FACEIT_CLIENT_SECRET=.*|FACEIT_CLIENT_SECRET=%CSECRET%|' .env && docker compose up -d backend && echo OK: backend restarted with the new FACEIT client"
set CSECRET=
echo.
pause
