@echo off
chcp 65001 >nul
title ZCode Optimize
setlocal
cd /d "%~dp0"

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (
    where py >nul 2>nul && set "PY=py"
)
if not defined PY (
    echo [ERROR] Python 3.10+ not found in PATH.
    pause
    exit /b 1
)

%PY% run.py %*
set "CODE=%ERRORLEVEL%"

if "%~1"=="" pause
exit /b %CODE%
