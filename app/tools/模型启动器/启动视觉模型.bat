@echo off
title 视觉模型 Qwen2.5-VL-3B（柳月虹看图/看视频用）
cd /d "%~dp0"

if not exist "vision\ggml-model-q4_k_m.gguf" (
  echo.
  echo  视觉模型文件还没下载完（正在后台下载中），等它下好再双击一次。
  pause
  exit /b 1
)

echo.
echo  正在启动视觉模型（CPU 模式，占内存不占显卡）...
echo  看到 "server is listening" 后，回到工作台发图/发视频给柳月虹就能用了。
echo  关闭本窗口即停止视觉能力（聊天模型不受影响）。
echo.

llama\llama-server.exe -m "vision\ggml-model-q4_k_m.gguf" --mmproj "vision\mmproj-Qwen2.5-VL-3B-Instruct-f16.gguf" --host 127.0.0.1 --port 8083 -c 4096 -ngl 0
pause
