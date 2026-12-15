@echo off
title CSHighlite - push to GitHub
cd /d "%~dp0"
echo Sending the latest commits to GitHub (NagatoPa1n/cshighlite)...
echo.
git push origin HEAD
echo.
if errorlevel 1 (echo Push failed: see the message above.) else (echo Done: GitHub is up to date.)
pause
