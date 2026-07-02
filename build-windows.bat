@echo off
REM ============================================================
REM  Gun LMS - Windows build script
REM  Run this ON A WINDOWS MACHINE to produce the .exe installer.
REM  Requirements: Node.js 22+ and pnpm (npm i -g pnpm).
REM ============================================================

echo [1/4] Installing dependencies...
call pnpm install
if errorlevel 1 goto :error

echo [2/4] Rebuilding native modules (better-sqlite3) for Windows...
call pnpm exec electron-builder install-app-deps
if errorlevel 1 goto :error

echo [3/4] Building app bundle...
call pnpm run build
if errorlevel 1 goto :error

echo [4/4] Packaging Windows installer (NSIS)...
call pnpm exec electron-builder --win --x64
if errorlevel 1 goto :error

echo.
echo ============================================================
echo  DONE. Installer is in the "release" folder:
echo    release\GunLMS-Setup-1.0.0.exe
echo ============================================================
goto :eof

:error
echo.
echo BUILD FAILED. See the error above.
exit /b 1
