@echo off
title CSHighlite - test the Claude key
cd /d "%~dp0render-worker"
node --env-file-if-exists=.env src/claude-check.js
echo.
pause
