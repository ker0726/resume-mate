@echo off
cd /d "%~dp0"
set "NODE=C:\Users\15282\.local\node\node.exe"

if /i "%~1"=="run" goto run

rem 已经在运行就直接打开浏览器，避免端口冲突
powershell -NoProfile -Command "try { (Invoke-WebRequest 'http://localhost:3000/api/health' -UseBasicParsing -TimeoutSec 2) | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 goto open

echo 正在启动 ResumeMate 本地服务…
start "ResumeMate Server" cmd /k call "%~f0" run
timeout /t 5 >nul

:open
start "" "http://localhost:3000"
goto :eof

rem 服务窗口：进程退出后 3 秒自动重启，关闭这个窗口才会真正停止
:run
:loop
"%NODE%" --env-file-if-exists=.env server/index.js
echo.
echo [ResumeMate] 服务已退出，3 秒后自动重启…（关闭本窗口即可停止服务）
timeout /t 3 >nul
goto loop
