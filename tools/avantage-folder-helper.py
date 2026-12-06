"""Avantage Folder Helper — локальный помощник для открытия папок Windows из чата CRM.

Запуск на компьютере пользователя Windows (достаточно установленного Python 3):
    py tools\\avantage-folder-helper.py
    или
    python tools\\avantage-folder-helper.py

Помощник слушает только 127.0.0.1:17531 и принимает единственную команду:
    GET /open?path=<windows-путь-к-папке>
Открывает папку в Проводнике, если она существует на этом компьютере,
и сообщает CRM, если путь не найден. Внешние сетевые подключения не принимаются.
"""

import json
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

HOST = "127.0.0.1"
PORT = 17531


def is_windows_folder_path(path: str) -> bool:
    if len(path) < 4 or len(path) > 400:
        return False
    drive = len(path) >= 3 and path[0].isalpha() and path[1] == ":" and path[2] in ("\\", "/")
    unc = path.startswith("\\\\") and len(path.strip("\\")) > 3
    if not (drive or unc):
        return False
    return not any(char in path for char in '\x00\r\n')


class Handler(BaseHTTPRequestHandler):
    server_version = "AvantageFolderHelper/1.0"

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802 — имя метода задано BaseHTTPRequestHandler
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/health":
            self.send_json(200, {"ok": True})
            return
        if parsed.path != "/open":
            self.send_json(404, {"opened": False, "error": "unknown endpoint"})
            return
        params = urllib.parse.parse_qs(parsed.query)
        raw = params.get("path", [""])[0].strip().strip('"')
        if not is_windows_folder_path(raw):
            self.send_json(200, {"opened": False, "exists": False})
            return
        path = os.path.normpath(raw)
        if not os.path.isdir(path):
            self.send_json(200, {"opened": False, "exists": False})
            return
        try:
            if sys.platform == "win32":
                os.startfile(path)  # type: ignore[attr-defined] — доступно только на Windows
            elif sys.platform == "darwin":
                import subprocess
                subprocess.Popen(["open", path])
            else:
                import subprocess
                subprocess.Popen(["xdg-open", path])
            self.send_json(200, {"opened": True})
        except OSError:
            self.send_json(200, {"opened": False, "exists": True})

    def log_message(self, format: str, *args: object) -> None:
        pass


def main() -> None:
    server = HTTPServer((HOST, PORT), Handler)
    print(f"Avantage Folder Helper запущен на http://{HOST}:{PORT}")
    print("Не закрывайте это окно, пока пользуетесь открытием папок из чата. Для остановки нажмите Ctrl+C.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
