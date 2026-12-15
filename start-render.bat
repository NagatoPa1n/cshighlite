@echo off
title CSHighlite render worker
cd /d "%~dp0render-worker"
echo CSHighlite render worker - keep this window open while rendering. Close it to stop.
echo Make sure Tailscale is on.
echo.
npm start
pause
