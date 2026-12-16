@echo off
rem Dois cliques aqui removem a impressora virtual de etiquetas do Windows.
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\desinstalar-windows.ps1" %*
echo.
pause
