@echo off
chcp 65001 >nul
node "%~dp0launcher.mjs" stop
pause
