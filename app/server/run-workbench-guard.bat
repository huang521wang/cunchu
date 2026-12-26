@echo off
rem ============================================================================
rem [v1.78 guard] run-workbench-guard.bat  (v1.78.1 ASCII-ONLY rewrite)
rem WHY ASCII-ONLY: this file used to be UTF-8 with Chinese comments. Under
rem cmd's GBK codepage the multi-byte chars mis-align and EAT following ASCII
rem bytes, corrupting every command below it (the node line degraded into
rem '?-max-old-space-size', set /a into 'ARTS+'), so the guard died instantly
rem on every launch (found 2026-12-26, real outage).
rem RULE: keep this .bat pure ASCII forever. If Chinese is ever needed, save
rem the file as ANSI/GBK first - never UTF-8.
rem Features: 1) V8 heap cap 1024MB; 2) auto-restart on abnormal exit;
rem 3) circuit-break after 5 consecutive crashes; 4) zero C-drive writes.
rem ============================================================================
cd /d "%~dp0.."
set RESTARTS=0

:loop
echo [%date% %time%] Starting workbench engine (--max-old-space-size=1024) ...
node --max-old-space-size=1024 --expose-gc server\server.js
set EXIT_CODE=%ERRORLEVEL%
if "%EXIT_CODE%"=="0" (
  echo [%date% %time%] Workbench exited normally, guard stops.
  exit /b 0
)

set /a RESTARTS+=1
echo [%date% %time%] Engine exited abnormally (code=%EXIT_CODE%), auto-restart #%RESTARTS% in 3s ...
if %RESTARTS% GEQ 5 (
  echo [!] 5 consecutive crash-restarts reached - circuit breaker ON, guard stops.
  echo [!] Check the engine output above and data\server-crash.log
  pause
  exit /b 1
)
timeout /t 3 /nobreak >nul
goto loop
