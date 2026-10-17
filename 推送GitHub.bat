@echo off
title 推送工作台代码（本地 + E盘备份 + GitHub）
cd /d "C:\Users\珑贝\Desktop\long.app"

echo.
echo  == 正在把最新代码推送到三处：本地仓库 / E盘备份 / GitHub ==
echo  网络不好的时候会自动重试，推完前别关窗口。
echo.

:push
git push backup --all >nul 2>&1
git push backup --tags >nul 2>&1
git push github main
if errorlevel 1 (
  echo.
  echo  GitHub 没推上去（网络抽风，或没登录）。5 秒后自动重试...
  ping -n 6 127.0.0.1 >nul
  goto push
)
git push github --tags >nul 2>&1
echo.
echo  OK 全部完成：本地 + E 盘备份 + GitHub 三份代码一致。
echo.
pause
