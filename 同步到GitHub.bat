@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title AI 娘图谱 - GitHub
node scripts\publish_github.mjs
set "result=%errorlevel%"
echo.
pause
exit /b %result%
