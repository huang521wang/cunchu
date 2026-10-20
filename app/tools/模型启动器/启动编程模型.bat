@echo off
title 编程模型 Qwen2.5-Coder-7B（写代码专用）
cd /d "%~dp0"

if not exist "model\qwen2.5-coder-7b-instruct-q4_0.gguf" (
  echo.
  echo  编程模型还没下载完（正在后台下载中），等它下好再双击一次。
  pause
  exit /b 1
)

echo.
echo  正在启动 Coder 7B（显卡加速）。注意：显卡装不下两个聊天模型——
echo  想用编程模型就先关掉千问/R1 的窗口，再启动本窗口（8082）。
echo  看到 "server is listening" 后，工作台的"自动调度"会在你问代码问题时自动用它。
echo  关闭本窗口即停止。
echo.

llama-cuda\llama-server.exe -m "model\qwen2.5-coder-7b-instruct-q4_0.gguf" -a qwen2.5-coder-7b --host 127.0.0.1 --port 8082 -c 4096 -ngl 99
pause
