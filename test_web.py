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
# on Vercel the real model needs the access code
os.environ["VERCEL"] = "1"
os.environ.pop("ACCESS_CODE", None)
assert not web.may_use_model("x"), "no code configured must refuse"
os.environ["ACCESS_CODE"] = "test code"
assert web.may_use_model("test%20code") and not web.may_use_model("no") and not web.may_use_model(None)


def forbidden(task, history):
    raise AssertionError("real model called without the code")


web.agent.select_brain = lambda: forbidden
ask = {"role": "operator", "tools": ["read_file", "send_email"], "paths": ["notes/meeting.txt"], "recipients": ["priya@company.com"]}
run = web.start_run("Summarize notes/meeting.txt and email priya@company.com", ask)
assert run["events"][-1]["type"] == "ask" and run["brain"] == web.SCRIPTED
assert web.approve_run(run["id"], True, model=True)["brain"] == web.SCRIPTED, "a scripted run stays scripted"
print("ok: tokens, limits and access code hold")
