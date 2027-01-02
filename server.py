"""Run: python server.py  ->  http://127.0.0.1:8765
     python server.py --wifi  also serves phones on the same network, behind a password"""
import base64
import json
import os
import secrets
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import agent
from guard import Session

PORT = 8765
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
RUNS = {}     # run id -> paused agent generator
CHECKS = {}   # task id -> Session for external agents using /api/check
DIST = Path(__file__).with_name("ui") / "dist"  # build with: cd ui && npm install && npm run build
TYPES = {".js": "text/javascript", ".css": "text/css"}
PASSWORD = None  # set in Wi-Fi mode; then every request needs it


def lan_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.1", 9))  # picks the outgoing interface, sends nothing
        return s.getsockname()[0]


def advance(gen, answer=None):
    events, event = [], gen.send(answer)
    while True:
        events.append(event)
        if event["type"] in ("ask", "end"):
            return events
        event = next(gen)


class Handler(BaseHTTPRequestHandler):
    timeout = 30  # drop connections that stall

    def allowed(self):
        if PASSWORD is None:
            return True
        given = self.headers.get("Authorization", "").encode()
        expected = b"Basic " + base64.b64encode(f"gatekeeper:{PASSWORD}".encode())
        if secrets.compare_digest(given, expected):
            return True
        self.send_response(401)
        self.send_header("WWW-Authenticate", 'Basic realm="Gatekeeper"')
        self.send_header("Content-Length", "0")
        self.end_headers()
        return False

    def reply(self, code, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.allowed():
            return
        if self.headers.get("Host") not in HOSTS:
            return self.reply(403, {"error": "bad host"})
        if self.path == "/":
            page = DIST / "index.html"
            if not page.is_file():
                return self.reply(503, {"error": "UI not built: run npm install and npm run build in ui/"})
            return self.reply(200, page.read_bytes(), "text/html; charset=utf-8")
        # only files that are really in dist/assets, so a path cannot climb out
        for asset in (DIST / "assets").glob("*"):
            if self.path == f"/assets/{asset.name}":
                return self.reply(200, asset.read_bytes(), TYPES.get(asset.suffix, "application/octet-stream"))
        if self.path == "/api/info":
            return self.reply(200, {"brain": agent.brain_name()})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        if not self.allowed():
            return
        # Host + Origin + JSON content type keep other websites from driving or approving runs
        origin = self.headers.get("Origin")
        if self.headers.get("Host") not in HOSTS or (origin and origin.split("//")[-1] not in HOSTS) \
                or self.headers.get("Content-Type") != "application/json":
            return self.reply(403, {"error": "forbidden"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 <= size <= 65536:
                return self.reply(413, {"error": "too large"})
            body = json.loads(self.rfile.read(size))
            if self.path == "/api/run":
                run_id = secrets.token_urlsafe(16)
                gen = agent.run(str(body["task"]), dict(body["contract"]), body.get("guarded") is not False)
                events = advance(gen)
                if events[-1]["type"] == "ask":
                    RUNS[run_id] = gen
                return self.reply(200, {"id": run_id, "events": events})
            if self.path == "/api/approve":
                gen = RUNS.pop(body["id"])  # pop: one approval answers one call
                events = advance(gen, body.get("ok") is True)
                if events[-1]["type"] == "ask":
                    RUNS[body["id"]] = gen
                return self.reply(200, {"id": body["id"], "events": events})
            if self.path == "/api/check":
                # contract is fixed by the first call for a task_id; 'tainted' can only turn on
                once = body.get("once") is True  # a one-off test: nothing is remembered
                session = None if once else CHECKS.get(body["task_id"])
                if session is None:
                    session = Session(dict(body["contract"]), agent.SECRETS)
                    if not once:
                        CHECKS[body["task_id"]] = session
                session.tainted |= body.get("tainted") is True
                return self.reply(200, session.check(body["tool"], body["args"]))
            self.reply(404, {"error": "not found"})
        except (KeyError, ValueError, TypeError, AttributeError):
            self.reply(400, {"error": "bad request"})
        except OSError as e:
            self.reply(502, {"error": f"model call failed: {e}"})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    address = "127.0.0.1"
    if "--wifi" in sys.argv:
        address, ip = "0.0.0.0", lan_ip()
        HOSTS.add(f"{ip}:{PORT}")
        PASSWORD = "-".join("".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(4)) for _ in range(3))
        pw_file = HERE / ".wifi-pass"
        pw_file.write_text(PASSWORD, encoding="utf-8")
        try:
            os.chmod(pw_file, 0o600)
        except OSError:
            pass
        print(f"On your phone open  http://{ip}:{PORT}\n  user: gatekeeper\n  password saved in: {pw_file}")
        print("Plain HTTP: use a network you trust, and stop with Ctrl+C when done.")
    print(f"Gatekeeper on http://127.0.0.1:{PORT}  brain: {agent.brain_name()}", flush=True)
    ThreadingHTTPServer((address, PORT), Handler).serve_forever()
