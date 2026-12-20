@echo off
chcp 65001 >nul
setlocal EnableExtensions
title AI 娘图谱 · 本地服务启动器
cd /d "%~dp0"

echo ================================================
echo   AI 娘图谱 · 本地独立服务启动器
echo ================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 2; if ($r -and $r.ok) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul
if %errorlevel%==0 goto :already_running

where node >nul 2>nul
if not %errorlevel%==0 goto :no_node

if not exist "scripts\local_server.mjs" goto :no_script

echo 正在后台启动本地服务（127.0.0.1:8765）...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath 'node' -ArgumentList 'scripts\local_server.mjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ok = $false; for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 200; try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:8765/api/health' -TimeoutSec 1; if ($r -and $r.ok) { $ok = $true; break } } catch {} }; if ($ok) { exit 0 } else { exit 1 }" >nul 2>nul
if not %errorlevel%==0 goto :start_failed

echo 本地服务已就绪，正在打开浏览器...
start "" "http://127.0.0.1:8765/"
goto :show_info

:already_running
echo 检测到 AI 娘图谱本地服务已在运行，正在打开浏览器...
start "" "http://127.0.0.1:8765/"
goto :show_info

:show_info
echo.
echo   图谱主页：http://127.0.0.1:8765/
echo   质检点修：http://127.0.0.1:8765/cutout-check.html
echo   健康检查：http://127.0.0.1:8765/api/health
echo   监听目录：assets\cutouts-manual
echo.
echo   服务已在后台独立运行，关闭本窗口或关闭 Antigravity 均不受影响。
echo   如需彻底停止服务，请双击本目录中的：停止AI娘图谱.bat
echo.
pause
exit /b 0

:no_node
echo [错误] 未检测到 Node.js，请先安装 Node.js 并确保 node 命令在系统 PATH 中。
echo.
pause
exit /b 1

:no_script
echo [错误] 未找到 scripts\local_server.mjs，请确认脚本位于项目根目录。
echo.
pause
exit /b 1

:start_failed
echo [错误] 端口 8765 启动超时或已被其他程序占用。
echo        可先运行 停止AI娘图谱.bat 清理旧服务后重试，或在终端运行 node scripts\local_server.mjs 查看日志。
echo.
pause
exit /b 1
