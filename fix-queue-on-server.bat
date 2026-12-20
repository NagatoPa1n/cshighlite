@echo off
title CSHighlite - fix the render job queue
cd /d "%~dp0"
echo.
echo  Makes the job queue (RabbitMQ) on the server reachable for the render worker again.
echo  Type the server password once when asked.
echo.
ssh -o StrictHostKeyChecking=accept-new root@13.140.191.179 "bash -s" < deploy\tools\fix-queue.sh
echo.
echo  If it says OK above: close the render worker window and run start-render.bat.
pause
