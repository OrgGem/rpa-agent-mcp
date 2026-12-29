@echo off
setlocal
powershell.exe -NoProfile -NoLogo -File "%~dp0tools\Invoke-Verification.ps1" -Mode Full
set "result=%errorlevel%"
echo Exit code %result%
pause
exit /b %result%
