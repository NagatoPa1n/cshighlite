@echo off
title CSHighlite - connect the Telegram bot on the server
cd /d "%~dp0"
echo.
echo  1. In Telegram open @BotFather, send /newbot
echo     name: CSHighlite     username: CSHighliteBot
echo  2. BotFather answers with a token (numbers:letters). Copy it.
echo  3. Paste it here (right-click pastes), then type the server password once.
echo.
set /p TGTOKEN=Bot token: 
if "%TGTOKEN%"=="" goto :eof
rem The token travels as base64 and is written in single quotes; the webhook secret is made on the server.
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($env:TGTOKEN.Trim()))"`) do set TG64=%%i
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "cd cshighlite/deploy && sed -i '/^TELEGRAM_BOT_TOKEN=/d;/^TELEGRAM_BOT_USERNAME=/d;/^TELEGRAM_WEBHOOK_SECRET=/d' .env && { printf \"TELEGRAM_BOT_TOKEN='\"; echo %TG64% | base64 -d; printf \"'\n\"; } >> .env && echo TELEGRAM_BOT_USERNAME=CSHighliteBot >> .env && echo TELEGRAM_WEBHOOK_SECRET=$(openssl rand -hex 24) >> .env && docker compose up -d backend && echo OK: the bot is connected. Open t.me/CSHighliteBot and press Start."
set TGTOKEN=
set TG64=
echo.
echo  If you have not run update-server.bat since this file appeared, run it now.
echo.
pause
