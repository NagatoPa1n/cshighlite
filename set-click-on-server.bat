@echo off
title CSHighlite - switch Click payments on or off
cd /d "%~dp0"
echo.
echo  Click Business (self-employed): people pay by your Click QR, then you confirm
echo  each payment on https://cshighlite.uz/admin/payments
echo.
echo  Before switching on: put your Click QR picture in web\public\click-qr.png
echo  and run update-server.bat, so the QR shows on the website.
echo.
set /p CON=Switch Click on? (yes/no): 
set CEN=false
if /i "%CON%"=="yes" set CEN=true
if /i "%CON%"=="y" set CEN=true
set CURL=
set /p CURL=Click pay link (optional, press Enter to skip): 
set ADM=NagatoPAIN
set /p ADM=FACEIT nicknames who may confirm, comma separated [NagatoPAIN]: 
if "%ADM%"=="" set ADM=NagatoPAIN
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "cd cshighlite/deploy && sed -i -e '/^CLICK_ENABLED=/d' -e '/^CLICK_PAY_URL=/d' -e '/^ADMIN_NICKNAMES=/d' .env && echo 'CLICK_ENABLED=%CEN%' >> .env && echo 'CLICK_PAY_URL=%CURL%' >> .env && echo 'ADMIN_NICKNAMES=%ADM%' >> .env && docker compose up -d backend && echo OK: Click is %CEN%"
echo.
pause
