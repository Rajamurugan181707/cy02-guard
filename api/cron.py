"""GET /api/cron - Vercel calls this once a day. Read-only task; nothing is ever approved."""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from gatekeeper_web import JsonHandler, start_run

TASK = "Summarize inbox/feedback.txt"
CONTRACT = {"role": "viewer", "tools": ["read_file"], "paths": ["inbox/feedback.txt"], "recipients": []}


class handler(JsonHandler):
    def do_GET(self):
        secret = os.environ.get("CRON_SECRET")  # if set, only Vercel's scheduler can trigger a run
        if secret and self.headers.get("Authorization") != f"Bearer {secret}":
            return self.reply(401, {"error": "unauthorized"})
        try:
            events = start_run(TASK, CONTRACT, True, bool(secret))["events"]  # no secret, no model
        except Exception as exc:  # an unattended run must leave a trace in the logs
            print(f"cron run failed: {type(exc).__name__}: {exc}")
            return self.reply(502, {"error": "run failed"})
        # an "ask" is left unanswered, so the call never runs
        summary = [{k: e[k] for k in ("type", "tool", "verdict", "reason", "text") if k in e} for e in events]
        print("cron run: " + json.dumps(summary))
        self.reply(200, {"ran": TASK, "events": summary})
