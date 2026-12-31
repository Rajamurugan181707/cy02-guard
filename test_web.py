"""Run: python test_web.py  -- run tokens cannot be forged with a public key, and runs are rate limited."""
import base64
import hashlib
import hmac
import os

import gatekeeper_web as web

for name in ("GATEKEEPER_TOKEN_SECRET", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"):
    os.environ.pop(name, None)

token = web._encode_state({"a": 1})
assert web._decode_state(token) == {"a": 1}
payload = base64.urlsafe_b64encode(b'{"a":2}').decode().rstrip("=")
forged = payload + "." + hmac.new(b"gatekeeper-vercel-demo-signing-key", payload.encode(), hashlib.sha256).hexdigest()
try:
    web._decode_state(forged)
    raise AssertionError("forged token accepted")
except ValueError:
    pass

assert all(web.allow_run("a", 0) for _ in range(web.PER_VISITOR)) and not web.allow_run("a", 1)
assert all(web.allow_run(str(i), 1) for i in range(web.PER_INSTANCE - web.PER_VISITOR)) and not web.allow_run("z", 2)
assert web.allow_run("a", 100)
print("ok: tokens and limits hold")
