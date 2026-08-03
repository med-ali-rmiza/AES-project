@echo off
title Plateforme OBD Maintenance - Serveur local
cd /d "%~dp0"
echo.
echo   Demarrage de la plateforme OBD Maintenance...
echo.
start "" http://localhost:8080
node serveur\server.js
echo.
echo   Le serveur s'est arrete. Appuyez sur une touche pour fermer.
pause >nul
