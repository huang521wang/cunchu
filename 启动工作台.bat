@echo off
chcp 65001 >nul
title 我的工作台
cd /d "%~dp0app"
node server\server.js
echo.
echo 工作台已退出。数据都已实时保存在 data 文件夹里，不受影响。
pause
