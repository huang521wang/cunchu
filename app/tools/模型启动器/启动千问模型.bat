@echo off
title 千问模型 Qwen2.5-7B-Instruct（日常大脑）
cd /d "%~dp0"

if not exist "model\qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf" (
  echo.
  echo  千问模型还没下载完（正在后台下载中），等它下好再双击一次。
  pause
  exit /b 1
)

echo.
echo  正在启动千问 7B（显卡加速）。注意：显卡装不下两个聊天模型——
echo  想用千问就先关掉 DeepSeek-R1 的窗口（8080），再启动本窗口（8081）。
echo  看到 "server is listening" 后，到工作台「AI 助手」右上角把模型切到千问即可。
echo  关闭本窗口即停止。
echo.

llama-cuda\llama-server.exe -m "model\qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf" -a qwen2.5-7b-instruct --host 127.0.0.1 --port 8081 -c 4096 -ngl 99
pause
