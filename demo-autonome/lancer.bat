@echo off
rem Demo autonome Kapture : double-cliquer sur ce fichier.
rem Lance le serveur (Node.js) et ouvre le navigateur sur http://localhost:5050
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js est introuvable. Installe-le depuis https://nodejs.org ^(version 18 ou plus^), puis relance ce fichier.
  echo.
  pause
  exit /b 1
)
node serveur.js --ouvrir %*
pause
