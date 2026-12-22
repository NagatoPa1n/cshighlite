@echo off
title CSHighlite - set Click keys on the server
cd /d "%~dp0"
echo.
echo  Automatic Click payments. Take the four values from Click (merchant cabinet or their letter).
echo  Right-click pastes in this window. Then you type the server password once.
echo  Never send the secret key to anyone.
echo.
:sid
set SID=
set /p SID=service_id: 
echo %SID%| findstr /r "^[0-9][0-9]*$" >nul || (echo   Only digits, please. & goto sid)
:mid
set MID=
set /p MID=merchant_id: 
echo %MID%| findstr /r "^[0-9][0-9]*$" >nul || (echo   Only digits, please. & goto mid)
:uid
set MUID=
set /p MUID=merchant user id: 
echo %MUID%| findstr /r "^[0-9][0-9]*$" >nul || (echo   Only digits, please. & goto uid)
set SKEY=
set /p SKEY=secret_key: 
if not defined SKEY goto :eof
rem The key can contain symbols, so everything travels as base64 and the key is written in single quotes.
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "$n=[string][char]10; $q=[string][char]39; $t='CLICK_SERVICE_ID='+$env:SID.Trim()+$n+'CLICK_MERCHANT_ID='+$env:MID.Trim()+$n+'CLICK_MERCHANT_USER_ID='+$env:MUID.Trim()+$n+'CLICK_SECRET_KEY='+$q+$env:SKEY.Trim()+$q+$n; [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))"`) do set C64=%%i
set SKEY=
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "cd cshighlite/deploy && sed -i -e '/^CLICK_SERVICE_ID=/d' -e '/^CLICK_MERCHANT_ID=/d' -e '/^CLICK_MERCHANT_USER_ID=/d' -e '/^CLICK_SECRET_KEY=/d' .env && echo >> .env && echo %C64% | base64 -d >> .env && docker compose up -d backend && echo OK: automatic Click payments are switched on"
set C64=
echo.
echo  In the Click merchant cabinet, open your service and set:
echo     Prepare URL:   https://cshighlite.uz/api/payments/click/prepare
echo     Complete URL:  https://cshighlite.uz/api/payments/click/complete
echo.
pause
