@echo off
title CSHighlite - test GPU subtitles
cd /d "%~dp0render-worker"
set WAV=
for /f "delims=" %%f in ('dir /b /s /o-d "work\jobs\sub-1.wav" 2^>nul') do if not defined WAV set "WAV=%%f"
if not defined WAV (echo No voice recording found to test with. Render a clip with voice first. & pause & goto :eof)
echo Test file: %WAV%
echo.
echo ===== GPU (NVIDIA) =====
powershell -NoProfile -Command "$t=Measure-Command { & 'tools\whisper-cuda\whisper-cli.exe' -m 'tools\whisper\ggml-large-v3-turbo.bin' -f '%WAV%' -l auto -np -nt | Out-Host }; 'GPU time: {0:N1} s' -f $t.TotalSeconds"
echo.
echo ===== CPU (old) =====
powershell -NoProfile -Command "$t=Measure-Command { & 'tools\whisper\whisper-cli.exe' -m 'tools\whisper\ggml-large-v3-turbo.bin' -f '%WAV%' -l auto -np -nt | Out-Host }; 'CPU time: {0:N1} s' -f $t.TotalSeconds"
echo.
echo If the GPU part shows an error, the worker simply keeps using the CPU.
pause
