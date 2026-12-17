@echo off
node "%~dp0plugins\quickbar\quickbar.mjs" panel && start "" "%USERPROFILE%\.codex\quickbar\QuickBar.html"
