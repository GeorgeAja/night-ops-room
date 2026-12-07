@echo off
cd /d "%~dp0"
echo Mode LAN: buka dari HP lewat http://^<ip-pc-ini^>:7788/  (satu Wi-Fi)
echo IP PC ini:
ipconfig | findstr /i "IPv4"
echo.
python server.py --host 0.0.0.0
pause
