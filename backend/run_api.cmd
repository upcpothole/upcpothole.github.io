@echo off
cd /d "D:\Opencode\PotholeWebsite\upcpothole.github.io\backend"
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
