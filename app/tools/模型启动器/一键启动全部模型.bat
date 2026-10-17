@echo off
title 一键启动：千问（日常大脑）+ 视觉模型
cd /d "%~dp0"

echo  正在启动柳月虹的模型组（默认用快的千问）...
echo.

if exist "model\qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf" (
  start "千问-日常大脑" /min cmd /c "llama-cuda\llama-server.exe -m model\qwen2.5-7b-instruct-q4_k_m-00001-of-00002.gguf -a qwen2.5-7b-instruct --host 127.0.0.1 --port 8081 -c 4096 -ngl 99"
) else (
  echo  千问模型文件还没下载完，改用 DeepSeek-R1 启动...
  start "DeepSeek-R1-深度思考" /min cmd /c "llama-cuda\llama-server.exe -m model\DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf -a deepseek-r1-7b --host 127.0.0.1 --port 8080 -c 4096 -ngl 99"
)

if exist "vision\ggml-model-q4_k_m.gguf" (
  start "视觉模型-QwenVL" /min cmd /c "llama\llama-server.exe -m vision\ggml-model-q4_k_m.gguf --mmproj vision\mmproj-Qwen2.5-VL-3B-Instruct-f16.gguf --host 127.0.0.1 --port 8083 -c 4096 -ngl 0"
) else (
  echo  视觉模型文件还没下载完，这次先只启动聊天模型。
)

echo.
echo  已启动：千问（8081，日常大脑）+ 视觉（8083，若有）。
echo  想用深度思考（数学/逻辑）再双击「启动模型.bat」开 DeepSeek-R1（8080），
echo  工作台的"自动调度"会自动按问题切模型。
echo  语音识别是录音时自动调用的，不用常驻。
echo  关掉对应最小化窗口 = 停止那个模型。
echo.
pause
