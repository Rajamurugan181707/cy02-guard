"""Run: python test_server.py  -- the Wi-Fi password lock, on a throwaway local port."""
import base64
import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import server

server.PASSWORD = "test-only-password"
httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
host = f"127.0.0.1:{httpd.server_port}"
server.HOSTS.add(host)
threading.Thread(target=httpd.serve_forever, daemon=True).start()


def status(path, password=None, body=None, **headers):
    if password:
        headers["Authorization"] = "Basic " + base64.b64encode(f"gatekeeper:{password}".encode()).decode()
    if body is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(body).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(f"http://{host}{path}", body, headers), timeout=10) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code


good = server.PASSWORD
for path in ("/", "/api/info"):
    assert status(path) == 401 and status(path, "wrong") == 401
assert status("/api/info", good) == 200
for path in ("/api/run", "/api/approve", "/api/check"):
    assert status(path, body={}) == 401
assert status("/api/info", good, Host="evil.example") == 403
assert status("/api/approve", good, body={"id": "x"}, Origin="http://evil.example") == 403
httpd.shutdown()
print("ok: password, host and origin checks hold")
