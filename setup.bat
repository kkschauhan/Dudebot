@echo off
cd /d "%~dp0"
node test-env.js || exit /b 1
node --test tests/assistant.test.js || exit /b 1
echo Run node server/index.js to start DudeBot.
