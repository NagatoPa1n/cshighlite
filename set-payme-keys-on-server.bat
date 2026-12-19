@echo off
title CSHighlite - set Payme keys on the server
cd /d "%~dp0"
echo.
echo  Paste your Payme Business cashbox details (Payme Business, Kassa, Settings).
echo  Right-click pastes in this window. Then you type the server password once.
echo.
echo  Mode: type  test  while you try it with Payme's TEST key,
echo        type  live  when you switch to the real key.
echo.
set /p PMODE=Mode (test/live): 
set /p PMID=Merchant ID (cashbox ID): 
set /p PKEY=Key: 
if "%PMID%"=="" goto :eof
if "%PKEY%"=="" goto :eof
set PTEST=true
if /i "%PMODE%"=="live" set PTEST=false
rem The key can contain symbols, so it travels as base64 and is written in single quotes.
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($env:PKEY))"`) do set PKEY64=%%i
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "cd cshighlite/deploy && sed -i '/^PAYME_MERCHANT_ID=/d;/^PAYME_KEY=/d;/^PAYME_TEST=/d' .env && echo PAYME_MERCHANT_ID=%PMID% >> .env && { printf \"PAYME_KEY='\"; echo %PKEY64% | base64 -d; printf \"'\n\"; } >> .env && echo PAYME_TEST=%PTEST% >> .env && docker compose up -d backend && echo OK: Payme is switched on, test mode %PTEST%"
set PKEY=
set PKEY64=
echo.
echo  In Payme Business, set the cashbox endpoint (URL) to:
echo     https://cshighlite.uz/api/payments/payme
echo.
pause
