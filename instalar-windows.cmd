@echo off
rem Dois cliques aqui instalam a impressora virtual de etiquetas no Windows.
chcp 65001 >nul
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\instalar-windows.ps1" %*
echo.
pause
