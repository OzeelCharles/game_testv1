@echo off
title Raspoutitsa - fermez cette fenetre pour arreter le jeu
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js est requis : https://nodejs.org & pause & exit /b 1)
node server.mjs 8080 --jouer
if errorlevel 1 pause
