@echo off
setlocal
powershell.exe -NoProfile -NoLogo -File "%~dp0tools\Start-Lab.ps1"
exit /b %errorlevel%
