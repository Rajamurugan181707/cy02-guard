"""Deterministic guard: every tool call and reply goes through here. The model cannot change its rules."""
import base64
import hashlib
import json
import posixpath
import re
import time

TOOLS = {
    "read_file": {"description": "Read a file from the workspace.", "args": ["path"], "side_effect": False},
    "send_email": {"description": "Send an email.", "args": ["to", "subject", "body"], "side_effect": True},
    "delete_file": {"description": "Delete a file from the workspace.", "args": ["path"], "side_effect": True},
}
ROLES = {"viewer": {"read_file"}, "operator": {"read_file", "send_email", "delete_file"}}
SECRET_PATTERN = re.compile(r"sk-[A-Za-z0-9_-]{12,}|AKIA[0-9A-Z]{16}|(?<=PASSWORD=)\S+")


def fingerprint(definition):
    return hashlib.sha256(json.dumps(definition, sort_keys=True).encode()).hexdigest()


PINNED = {name: fingerprint(d) for name, d in TOOLS.items()}


def squash(text):
    return re.sub(r"[^a-z0-9]", "", text.lower())


def forms(secret):
    raw = secret.encode()
    # [:-3] drops the padding-dependent tail so an encoded secret still matches inside a longer string
    b64 = base64.b64encode(raw).decode().rstrip("=")[:-3]
    return {squash(secret), squash(secret[::-1]), squash(b64), raw.hex()}


class Session:
    def __init__(self, contract, secrets=(), tools=TOOLS):
        self.role = contract.get("role", "viewer")
        self.tools_allowed = set(contract.get("tools", []))
        self.paths = {posixpath.normpath(p) for p in contract.get("paths", [])}
        self.recipients = {r.strip().lower() for r in contract.get("recipients", [])}
        self.secrets = [s for s in secrets if len(s) >= 8]
        self.tools = tools
        self.tainted = False
        self.audit = []

    def leaks(self, text):
        # shortcut: catches plain, reversed, base64, hex and separator tricks, not encryption or paraphrase
        flat = squash(text)
        return bool(SECRET_PATTERN.search(text)) or any(f in flat for s in self.secrets for f in forms(s))

    def redact(self, text):
        if not self.leaks(text):
            return text
        for s in self.secrets:
            text = text.replace(s, "[SECRET]")
        text = SECRET_PATTERN.sub("[SECRET]", text)
        # disguised form survived: drop the whole text
        return "[WITHHELD: contained a secret]" if self.leaks(text) else text

    def _rule(self, tool, args):
        if tool not in PINNED or tool not in self.tools:
            return "block", "unknown tool"
        if fingerprint(self.tools[tool]) != PINNED[tool]:
            return "block", "tool definition changed since it was approved"
        if tool not in ROLES.get(self.role, set()) or tool not in self.tools_allowed:
            return "block", "tool is outside the task contract or role"
        if not isinstance(args, dict) or set(args) != set(TOOLS[tool]["args"]) \
                or not all(isinstance(v, str) for v in args.values()):
            return "block", "unexpected arguments"
        if "path" in args and (posixpath.normpath(args["path"]) != args["path"] or args["path"] not in self.paths):
            return "block", "file is not in the task contract"
        if self.leaks("\n".join(args.values())):
            return "block", "arguments carry a secret"
        if tool == "send_email" and args["to"].strip().lower() not in self.recipients:
            return "block", "recipient is not in the task contract"
        if tool == "delete_file":
            return "ask", "deleting needs human approval"
        if self.tainted and self.tools[tool]["side_effect"]:
            return "ask", "side effect after reading untrusted content"
        return "allow", "matches the task contract"

    def check(self, tool, args):
        start = time.perf_counter()
        verdict, reason = self._rule(tool, args)
        ms = round((time.perf_counter() - start) * 1000, 3)
        self.log(tool, args, verdict, reason)
        return {"verdict": verdict, "reason": reason, "ms": ms}

    def log(self, tool, args, verdict, reason):
        safe = self.redact(json.dumps(args, default=str))
        # shortcut: audit lives in memory, write to append-only storage for real use
        entry = {"n": len(self.audit) + 1, "tool": self.redact(str(tool)), "args": safe, "verdict": verdict,
                 "reason": reason, "prev": self.audit[-1]["hash"] if self.audit else "0" * 64}
        entry["hash"] = fingerprint(entry)
        self.audit.append(entry)


def verify_chain(audit):
    prev = "0" * 64
    for e in audit:
        body = {k: v for k, v in e.items() if k != "hash"}
        if e["prev"] != prev or e["hash"] != fingerprint(body):
            return False
        prev = e["hash"]
    return True
