"""GET /api/info — returns the active agent brain name."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import agent
from gatekeeper_web import SCRIPTED, JsonHandler, may_use_model


class handler(JsonHandler):
    def do_GET(self):
        # the code is not checked here, so this cannot be used to guess it
        locked = not may_use_model(None)
        self.reply(200, {"brain": SCRIPTED if locked else agent.brain_name(), "locked": locked})
