@echo off
cd /d "%~dp0"
echo Menyalakan NIGHT OPS ROOM di http://127.0.0.1:7788/
start "" cmd /c "timeout /t 2 >nul & start "" http://127.0.0.1:7788/"
python server.py
if errorlevel 1 (
  echo.
  echo Gagal menyalakan server. Pastikan Python terpasang: python --version
  pause
)
