"""GET /api/info — returns the active agent brain name."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import agent
from gatekeeper_web import JsonHandler


class handler(JsonHandler):
    def do_GET(self):
        self.reply(200, {"brain": agent.brain_name()})
