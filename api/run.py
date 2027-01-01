"""POST /api/run — starts an agent run and returns events up to ask/end."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from gatekeeper_web import JsonHandler, start_run


class handler(JsonHandler):
    def do_POST(self):
        body = self.read_json_body()
        if body is None or not self.within_limit():
            return
        try:
            result = start_run(
                str(body["task"]),
                dict(body["contract"]),
                body.get("guarded") is not False,
                self.may_use_model(),
            )
            self.reply(200, result)
        except (KeyError, ValueError, TypeError, AttributeError):
            self.reply(400, {"error": "bad request"})
        except OSError as exc:
            self.reply(502, {"error": f"model call failed: {exc}"})
