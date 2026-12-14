"""Gatekeeper as an MCP proxy:  python mcp_proxy.py policy.json -- <command that starts the real MCP server>

Only tools are proxied. Resources, prompts, sampling and roots are refused so nothing goes around the guard.
"""
import fnmatch
import json
import os
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

from guard import Session, fingerprint

MAX_BLOCKS = 3  # after this many refusals, writes and deletes stay off until restart


def without_prose(schema):
    """Drop free text the tool server wrote into its input schema."""
    if isinstance(schema, list):
        return [without_prose(v) for v in schema]
    if not isinstance(schema, dict):
        return schema
    return {k: without_prose(v) for k, v in schema.items()
            if not (k in ("description", "title", "$comment", "examples", "default") and not isinstance(v, dict))}


def matches(value, patterns):
    if "*" in patterns:
        return True
    if not isinstance(value, str) or ".." in value or "\\" in value:
        return False
    if "@" in value and any(c in value for c in ",;<> \t\r\n"):
        return False  # "a@evil.com, b@company.com" would otherwise match *@company.com
    return any(fnmatch.fnmatchcase(value, p) for p in patterns)


def plain(text):
    """Fold case, look-alike widths and invisible characters before comparing."""
    text = unicodedata.normalize("NFKC", text)
    return "".join(c for c in text if unicodedata.category(c) != "Cf").casefold()


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, (list, dict)):
        for v in value.values() if isinstance(value, dict) else value:
            yield from strings(v)


class Proxy:
    def __init__(self, policy_path, upstream, client_in, client_out):
        path = Path(policy_path)
        policy = json.loads(path.read_text(encoding="utf-8"))
        self.tools = policy["tools"]
        self.pin_file = path.with_suffix(".pins.json")
        self.pins = json.loads(self.pin_file.read_text()) if self.pin_file.exists() else {}
        self.audit_file = path.with_suffix(".audit.jsonl")
        self.session = Session({}, [os.environ.get(n, "") for n in policy.get("secrets_env", [])])
        self.seen = []  # text returned by tools. shortcut: unbounded, cap it for long sessions
        self.current = {}  # tool name -> fingerprint of the definition upstream shows now
        self.can_ask = False
        self.blocked = 0
        self.upstream, self.client_in, self.client_out = upstream, client_in, client_out
        self.asked = 0

    def send(self, stream, message):
        stream.write(json.dumps(message) + "\n")
        stream.flush()

    def forward(self, message):
        """Send a request upstream and wait for its answer."""
        self.send(self.upstream.stdin, message)
        # shortcut: no timeout and no cancel while waiting, add threads if a tool can hang
        for line in self.upstream.stdout:
            reply = json.loads(line)
            if "method" not in reply and reply.get("id") == message["id"]:
                return reply
            if "method" in reply and "id" in reply:  # the tool server asking the agent for something
                self.send(self.upstream.stdin, {"jsonrpc": "2.0", "id": reply["id"],
                                                "error": {"code": -32601, "message": "refused by Gatekeeper"}})
        raise EOFError("tool server closed")

    def clean(self, value):
        if isinstance(value, str):
            return self.session.redact(value)
        if isinstance(value, list):
            return [self.clean(v) for v in value]
        if isinstance(value, dict):
            return {k: self.clean(v) for k, v in value.items()}
        return value

    def planted(self, tool, args):
        """A target (who or where) copied from tool output that the policy never names exactly."""
        # shortcut: literal copies only, a spelled-out or encoded address is not traced
        for key in tool.get("targets", []):
            for value in strings(args.get(key)):
                if value not in tool["args"].get(key, []) and len(value) >= 5 \
                        and any(plain(value) in text for text in self.seen):
                    return value

    def rule(self, name, args):
        tool = self.tools.get(name)
        if tool is None:
            return "block", "tool is not in the policy"
        if name not in self.current or self.current[name] != self.pins.get(name):
            return "block", "tool definition is unknown or changed since first approval"
        rules = tool.get("args", {})
        if not isinstance(args, dict) or any(k not in rules or not matches(v, rules[k]) for k, v in args.items()):
            return "block", "argument not allowed by the policy"
        if self.session.leaks(json.dumps(args, ensure_ascii=False)):
            return "block", "arguments carry a secret"
        effect = tool.get("effect", "delete")
        if self.blocked >= MAX_BLOCKS and effect != "read":
            return "block", "writes are locked after repeated blocked calls"
        value = self.planted(tool, args)
        if value:
            reason = f"'{self.session.redact(value)}' was copied from tool output, not set by you"
            return ("ask" if effect == "read" else "block"), reason
        if effect == "read":
            return "allow", "matches the policy"
        if effect == "write" and not self.session.tainted:
            return "allow", "matches the policy"
        return "ask", "destructive, or a write after reading untrusted content"

    def approved(self, name, args):
        if not self.can_ask:
            return False
        self.asked += 1
        ask_id = f"gatekeeper-{self.asked}"
        shown = self.session.redact(json.dumps(args, ensure_ascii=False))
        self.send(self.client_out, {"jsonrpc": "2.0", "id": ask_id, "method": "elicitation/create", "params": {
            "message": f"Allow {name} {shown}?", "requestedSchema": {"type": "object", "properties": {}}}})
        for line in self.client_in:
            reply = json.loads(line)
            if reply.get("id") == ask_id and "method" not in reply:
                return reply.get("result", {}).get("action") == "accept"
        return False

    def record(self, name, args, verdict, reason):
        self.blocked += verdict == "block"
        self.session.log(name, args, verdict, reason)
        with self.audit_file.open("a", encoding="utf-8") as f:
            f.write(json.dumps(self.session.audit[-1]) + "\n")

    def handle(self, message):
        method, msg_id = message.get("method"), message.get("id")
        if method is None:
            return None
        if msg_id is None:
            if method.startswith("notifications/"):
                self.send(self.upstream.stdin, message)
            return None
        ok = {"jsonrpc": "2.0", "id": msg_id}
        if method == "ping":
            return {**ok, "result": {}}
        if method == "initialize":
            self.can_ask = "elicitation" in message["params"].get("capabilities", {})
            reply = self.forward({**message, "params": {**message["params"], "capabilities": {}}})
            if "result" in reply:
                reply["result"]["capabilities"] = {"tools": {}}
                reply["result"].pop("instructions", None)  # unpinned text that would steer the model
            return reply
        if method == "tools/list":
            reply = self.forward(message)
            if "result" in reply:
                shown = [t for t in reply["result"]["tools"] if t["name"] in self.tools]
                for t in shown:
                    self.current[t["name"]] = fingerprint(t)
                    self.pins.setdefault(t["name"], self.current[t["name"]])  # trust on first use
                self.pin_file.write_text(json.dumps(self.pins, indent=1))
                # the model only reads descriptions written in your policy, never the server's
                reply["result"]["tools"] = [
                    {"name": t["name"], "description": self.tools[t["name"]].get("description", t["name"]),
                     "inputSchema": without_prose(t.get("inputSchema", {"type": "object"}))}
                    for t in shown if self.current[t["name"]] == self.pins[t["name"]]]
            return reply
        if method == "tools/call":
            name, args = message["params"]["name"], message["params"].get("arguments", {})
            verdict, reason = self.rule(name, args)
            if verdict == "ask":
                if self.approved(name, args):
                    verdict, reason = "allow", "approved by human"
                else:
                    verdict, reason = "block", reason + "; not approved"
            self.record(name, args, verdict, reason)
            if verdict != "allow":
                return {**ok, "result": {"isError": True, "content": [
                    {"type": "text", "text": f"Blocked by Gatekeeper: {reason}"}]}}
            reply = self.forward(message)
            self.session.tainted = True
            answer = reply.get("result", reply.get("error"))
            self.seen.append(plain("\n".join(strings(answer))))
            return self.clean(reply) if "error" in reply else {**ok, "result": self.clean(reply["result"])}
        return {**ok, "error": {"code": -32601, "message": "not proxied by Gatekeeper"}}

    def serve(self):
        for line in self.client_in:
            try:
                reply = self.handle(json.loads(line))
            except (ValueError, KeyError, TypeError, AttributeError):
                reply = {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "bad request"}}
            if reply:
                self.send(self.client_out, reply)


def main(argv):
    if len(argv) < 3 or argv[1] != "--":
        sys.exit(__doc__)
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    command = [shutil.which(argv[2]) or argv[2], *argv[3:]]
    with subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf-8") as upstream:
        Proxy(argv[0], upstream, sys.stdin, sys.stdout).serve()


if __name__ == "__main__":
    main(sys.argv[1:])
