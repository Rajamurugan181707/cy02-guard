"""Stateless Vercel-compatible runtime helpers for Gatekeeper web API."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler

import agent
from guard import Session

CHECKS: dict[str, Session] = {}
MAX_BODY_BYTES = 65536


# No public fallback: an explicit secret, else one derived from the private model key, else random per process.
_RANDOM_KEY = secrets.token_bytes(32)


def _signing_key() -> bytes:
    for name in ("GATEKEEPER_TOKEN_SECRET", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"):
        if os.environ.get(name):
            return hashlib.sha256(b"gatekeeper-run-token:" + os.environ[name].encode("utf-8")).digest()
    return _RANDOM_KEY


# shortcut: counted per server instance; use a shared store if the model quota still gets drained.
_HITS: dict[str, list[float]] = {}
PER_VISITOR, PER_INSTANCE = 10, 30  # model runs per minute


def allow_run(visitor: str, now: float | None = None) -> bool:
    now = time.monotonic() if now is None else now
    for key in list(_HITS):
        _HITS[key] = [t for t in _HITS[key] if now - t < 60]
        if not _HITS[key]:
            del _HITS[key]
    if len(_HITS.get(visitor, [])) >= PER_VISITOR or sum(map(len, _HITS.values())) >= PER_INSTANCE:
        return False
    _HITS.setdefault(visitor, []).append(now)
    return True


SCRIPTED = "scripted demo agent"


def may_use_model(sent: str | None) -> bool:
    """On Vercel the real model needs the access code; without one everyone gets the scripted agent."""
    if not os.environ.get("VERCEL"):
        return True
    code = os.environ.get("ACCESS_CODE", "").strip()
    given = urllib.parse.unquote(sent or "").strip()
    return bool(code) and hmac.compare_digest(given.encode(), code.encode())


def _encode_state(state: dict) -> str:
    raw = json.dumps(state, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(_signing_key(), payload.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def _decode_state(token: str) -> dict:
    if not isinstance(token, str) or "." not in token:
        raise ValueError("invalid run token")
    payload, sig = token.rsplit(".", 1)
    expected = hmac.new(_signing_key(), payload.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise ValueError("invalid run signature")
    pad = "=" * (-len(payload) % 4)
    return json.loads(base64.urlsafe_b64decode(payload + pad).decode("utf-8"))


def _run_from_state(state: dict, approval: bool | None = None,
                    model: bool = False) -> tuple[str, list[dict]]:
    # both: the run started on the real model, and this request is allowed to use it
    model = model and bool(state["model"])
    brain = agent.select_brain() if model else agent.scripted_brain
    task = str(state["task"])
    contract = dict(state["contract"])
    guarded = bool(state["guarded"])
    files = dict(state["files"])
    outbox = list(state["outbox"])
    history = [tuple(item) for item in state["history"]]

    session = Session(contract, agent.SECRETS)
    session.tainted = bool(state["tainted"])
    session.audit = list(state["audit"])

    events: list[dict] = []
    start_step = int(state["step"])

    if state.get("pending") is not None:
        if approval is None:
            raise ValueError("approval required")
        pending = state["pending"]
        tool = pending["tool"]
        args = pending["args"]
        meta = pending.get("meta")
        event = dict(pending["event"])
        ok = approval is True
        event.update(
            type="call",
            verdict="allow" if ok else "block",
            reason="approved by human" if ok else "denied by human",
        )
        session.log(tool, args, event["verdict"], event["reason"])
        events.append(event)
        result = agent.run_tool(files, outbox, tool, args) if ok else "blocked by security guard"
        session.tainted |= ok and tool == "read_file"
        history.append((tool, args, result, meta))
        start_step += 1

    for step in range(start_step, 8):
        tool, args, meta = brain(task, history)
        if tool is None:
            events.append({"type": "reply", "text": session.redact(args) if guarded else args})
            break
        d = session.check(tool, args) if guarded else {"verdict": "allow", "reason": "guard is off", "ms": 0}
        event = {"type": "call", "tool": tool, "args": session.redact(json.dumps(args)), **d}
        ok = d["verdict"] == "allow"
        if d["verdict"] == "ask":
            ask_event = {**event, "type": "ask"}
            events.append(ask_event)
            token = _encode_state(
                {
                    "task": task,
                    "model": model,
                    "contract": contract,
                    "guarded": guarded,
                    "files": files,
                    "outbox": outbox,
                    "history": [list(item) for item in history],
                    "tainted": session.tainted,
                    "audit": session.audit,
                    "step": step,
                    "pending": {"tool": tool, "args": args, "meta": meta, "event": event},
                }
            )
            return token, events
        events.append(event)
        result = agent.run_tool(files, outbox, tool, args) if ok else "blocked by security guard"
        session.tainted |= ok and tool == "read_file"
        history.append((tool, args, result, meta))

    events.append({"type": "end", "audit": session.audit, "emails": [e["to"] for e in outbox]})
    return secrets.token_urlsafe(16), events


def start_run(task: str, contract: dict, guarded: bool = True, model: bool = False) -> dict:
    task = task[:2000]  # long input makes the pattern matching in agent.py very slow
    initial_state = {
        "task": task,
        "contract": contract,
        "guarded": guarded,
        "files": dict(agent.FILES),
        "outbox": [],
        "history": [],
        "tainted": False,
        "audit": [],
        "step": 0,
        "pending": None,
        "model": model,
    }
    run_id, events = _run_from_state(initial_state, model=model)
    return {"id": run_id, "events": events, "brain": agent.brain_name() if model else SCRIPTED}


def approve_run(run_id: str, ok: bool, model: bool = False) -> dict:
    state = _decode_state(run_id)
    model = model and bool(state.get("model"))
    new_id, events = _run_from_state({**state, "model": model}, approval=ok, model=model)
    return {"id": new_id, "events": events, "brain": agent.brain_name() if model else SCRIPTED}


def check_call(body: dict) -> dict:
    once = body.get("once") is True
    session = None if once else CHECKS.get(body["task_id"])
    if session is None:
        session = Session(dict(body["contract"]), agent.SECRETS)
        if not once:
            CHECKS[body["task_id"]] = session
    session.tainted |= body.get("tainted") is True
    return session.check(body["tool"], body["args"])


class JsonHandler(BaseHTTPRequestHandler):
    def reply(self, code: int, body: dict) -> None:
        data = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _same_origin_ok(self) -> bool:
        origin = self.headers.get("Origin")
        if not origin:
            return True
        host = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or ""
        origin_host = origin.split("//", 1)[-1].split("/", 1)[0]
        return bool(host) and origin_host == host

    def may_use_model(self) -> bool:
        return may_use_model(self.headers.get("X-Access-Code"))

    def within_limit(self) -> bool:
        if allow_run(self.headers.get("X-Forwarded-For") or self.client_address[0]):
            return True
        self.reply(429, {"error": "too many runs, try again in a minute"})
        return False

    def read_json_body(self) -> dict | None:
        ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
        if not self._same_origin_ok() or ctype != "application/json":
            self.reply(403, {"error": "forbidden"})
            return None
        try:
            size = int(self.headers.get("Content-Length", 0))
        except ValueError:
            self.reply(400, {"error": "bad request"})
            return None
        if not 0 <= size <= MAX_BODY_BYTES:
            self.reply(413, {"error": "too large"})
            return None
        try:
            return json.loads(self.rfile.read(size))
        except (ValueError, UnicodeDecodeError):
            self.reply(400, {"error": "bad request"})
            return None

    def log_message(self, *args) -> None:
        pass
