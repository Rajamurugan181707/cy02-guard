# Gatekeeper

A security guard for AI agent tool calls (PS-CYB-02). The guard uses only the Python standard library. The web UI uses React, React Three Fiber and liquid-glass-react.

- Build the web UI once: `cd ui`, `npm install`, `npm run build`
- Web demo: `python server.py`, then open http://127.0.0.1:8765
- On your phone: `python server.py --wifi`, then open the printed address with the printed password. It is plain HTTP, so
  someone watching the network could read the password: use a trusted network only, not public Wi-Fi.
- Tests: `python test_guard.py`, `python test_mcp.py`, `python test_server.py` and `python bench.py`

## Guard any MCP tool server

    python mcp_proxy.py policy.json -- <command that starts the tool server>

Try it in Claude Code with the fake demo tools (run in PowerShell from this folder):

    claude mcp add gatekeeper -- python "$PWD\mcp_proxy.py" "$PWD\policy.json" -- python "$PWD\demo_tools.py"

Remove it again with `claude mcp remove gatekeeper`.

## Hosted access code
On Vercel the real model runs only for requests carrying `ACCESS_CODE`; everyone else gets the scripted agent. Set `ACCESS_CODE` (long) in the project settings and redeploy. The daily cron uses the model only if `CRON_SECRET` is set.

## policy.json
- `tools`: only these are shown to the agent.
  - `effect`: `read` (allowed), `write` (asks once the agent has read tool output), `delete` (always asks; the default).
  - `args`: every argument must be listed, with allowed patterns. `["*"]` means anything.
  - `targets`: arguments that name who or where. A value copied from tool output is blocked for writes and deletes, and asks for reads. An exact value written in `args` is trusted.
- `secrets_env`: names of environment variables whose values must never pass through.

- `description`: what the agent reads about a tool. The server's own descriptions are never passed on.
- After 3 blocked calls, writes and deletes are locked until the proxy restarts.

## Research behind these rules (abstracts only)
- Tool description poisoning: https://ieeexplore.ieee.org/document/11582512
- MCP server attacks, including poisoning and rug pulls: https://ieeexplore.ieee.org/document/11528180
- Runtime defence with provenance and cross-turn checks: https://ieeexplore.ieee.org/document/11779657
- Security versus usefulness: https://ieeexplore.ieee.org/document/11795046 and https://ieeexplore.ieee.org/document/11684636

## What it does not cover
- Text inside a schema's names or allowed values still reaches the agent.
- An attacker can trigger the lock on purpose to stop your agent's writes.
- Only tools from the proxied server. The agent's own built-in tools (shell, file access) bypass it.
- It cannot see the agent's chat replies.
- Approval needs a client that supports MCP elicitation; otherwise risky calls are blocked.
- Tool definitions are trusted the first time they are seen. Delete `policy.pins.json` to approve a change.
- stdio servers only. A tool that hangs will hang the proxy.
- Path patterns check the text of a path, not symlinks on disk.
