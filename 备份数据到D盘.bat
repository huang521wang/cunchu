@echo off
title 备份工作台数据到 D 盘
set SRC=D:\long.app\data
set DST=D:\工作台备份\数据备份

if not exist "%SRC%" (
  echo 没找到数据文件夹：%SRC%
  pause
  exit /b 1
)

echo 正在把工作台数据备份到 D 盘...
mkdir "%DST%" >nul 2>nul
robocopy "%SRC%" "%DST%" /MIR /R:1 /W:1 /NFL /NDL /NJH /NP

echo.
echo 完成！数据已镜像到：%DST%
echo （含每日自动快照、录音、素材、口令文件；以后每次双击就是最新一份）
echo.
pause
