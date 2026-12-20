@echo off
chcp 65001 >nul
setlocal EnableExtensions
title AI 娘图谱 · 停止本地服务
cd /d "%~dp0"

echo ================================================
echo   AI 娘图谱 · 停止本地服务（端口 8765）
echo ================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command "$pids = @(); try { $pids = @(Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique) } catch {}; if ($pids.Count -eq 0) { $lines = netstat -ano | Select-String ':8765\s+.*LISTENING\s+(\d+)$'; foreach ($m in $lines) { $pids += [int]$m.Matches[0].Groups[1].Value }; $pids = @($pids | Select-Object -Unique) }; if ($pids.Count -eq 0) { Write-Host '未检测到正在监听 8765 端口的本地服务。'; exit 0 }; $stopped = 0; foreach ($p in $pids) { if ($p -le 0) { continue }; $proc = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $p) -ErrorAction SilentlyContinue; $name = if ($proc) { $proc.Name } else { '' }; $cmd = if ($proc) { $proc.CommandLine } else { '' }; if ($name -match '^node(\.exe)?$' -or $cmd -match 'local_server\.mjs|serve\.ps1|watch_manual_cutouts\.mjs') { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue; Write-Host ('已结束本地服务进程 PID=' + $p + ' (' + $name + ')'); $stopped++ } else { Write-Host ('跳过非图谱服务进程 PID=' + $p + ' (' + $name + ')') } }; if ($stopped -gt 0) { Start-Sleep -Milliseconds 300; Write-Host 'AI 娘图谱本地服务已成功关闭。' }"

echo.
pause
exit /b 0
