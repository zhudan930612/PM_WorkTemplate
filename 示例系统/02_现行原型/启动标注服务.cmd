@echo off
chcp 65001 >nul
node "%~dp0..\..\.agents\tools\review-watch.cjs" --start
if errorlevel 1 pause
