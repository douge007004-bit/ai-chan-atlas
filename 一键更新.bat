@echo off
chcp 65001 >nul
setlocal EnableExtensions
title AI 娘图谱 · 本地与线上同时一键更新
cd /d "%~dp0"

where node >nul 2>nul
if not %errorlevel%==0 (
  echo.
  echo [错误] 未检测到 Node.js，请先安装 Node.js 并确保 node 命令在系统 PATH 中。
  echo.
  set /p "_wait=按回车键关闭窗口..."
  exit /b 1
)

if not exist "scripts\one_click_update.mjs" (
  echo.
  echo [错误] 未找到 scripts\one_click_update.mjs，请确认在项目根目录运行本脚本。
  echo.
  set /p "_wait=按回车键关闭窗口..."
  exit /b 1
)

node "scripts\one_click_update.mjs" %*
set "RESULT=%errorlevel%"

echo.
if %RESULT%==0 (
  echo 全部流程已顺利结束！如刚完成推送，请等待约 1 分钟让 GitHub Pages 自动生效。
) else (
  echo 运行过程中出现异常（退出码 %RESULT%），请检查上方红色或中文提示信息。
)
echo.
set /p "_wait=按回车键关闭窗口..."
exit /b %RESULT%
