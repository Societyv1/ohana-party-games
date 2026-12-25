@echo off
title OHANA CARD - Party Server
cd /d "%~dp0"
echo Starting OHANA CARD Server...
start "" http://localhost:3000
node server.js
pause
