@echo off
title RAINPACK 3D Product Showcase Server
cd /d "%~dp0"
echo ========================================================
echo   RAINPACK - Dang khoi dong may chu xem Web 3D...
echo   Truy cap: http://localhost:8080
echo   (Nhan Ctrl + C trong cua so nay de dung server)
echo ========================================================
start "" http://localhost:8080
python -m http.server 8080
pause
