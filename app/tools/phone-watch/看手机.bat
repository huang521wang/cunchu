@echo off
chcp 65001 >nul
title 月虹的手机眼睛（关掉本窗口=停止观看）
echo 用法：手机插数据线保持解锁，运行后自动每25秒看一眼、每10分钟整理一次。
echo 参数（可选）：设备序列号 间隔秒 会话分钟；试跑加 --once
node "D:\long.app\app\tools\phone-watch\watch.mjs" %*
pause
