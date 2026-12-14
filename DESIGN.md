# Gatekeeper: a live security guard for AI agent tool calls (PS-CYB-02)

## Goal
An AI agent does a user's task with tools (read file, send email, delete file). Every tool call and every
reply passes through a deterministic guard. We never claim to stop prompt injection; we stop the harmful
actions it causes.

## Gaps in the original statement and how each is closed
| Gap | Answer |
|---|---|
| How does the guard know what is authorized? | A task contract set by the human in the UI before the run: allowed tools, readable paths, email recipients. The model cannot edit it. |
| Secrets leak in chat replies | Replies are scanned and redacted, not only tool calls. |
| "Stop injection" is untestable | Measured: attacks blocked and benign calls wrongly blocked, on a fixed case set. |
| "Milliseconds" unmeasured | Each decision records its latency. |
| Plugin turns malicious | Tool definitions are pinned by hash; a changed definition is blocked. Code inside a tool is NOT sandboxed (stated limit). |
| Protocol unnamed | Function-calling JSON: POST /api/check {task_id, tool, args}. |
| Human approval and roles | Decisions are allow / ask / block. Roles: viewer (read), operator (read, send, delete with approval). Block cannot be approved. |
| Audit logs storing secrets | Arguments are redacted first; entries are hash-chained. |

## Decision order (first match wins, default block)
1. Tool unknown, or definition hash changed: block.
2. Tool not in role or contract: block.
3. Path outside sandbox root, or not in contract: block.
4. Any argument holds a known secret, plain, base64, hex or with separators removed: block.
5. Email recipient not in contract: block.
6. Session has read untrusted content and the tool has side effects: ask.
7. Delete: ask. Otherwise allow.

## Parts
Python 3 standard library only. guard.py, agent.py, server.py (binds 127.0.0.1), index.html, test_guard.py.
Agent brain: Claude API if ANTHROPIC_API_KEY is set; otherwise a scripted gullible agent that obeys
instructions found in documents, labelled as scripted in the UI. Tools act on an in-memory fake
filesystem and mailbox; nothing real is sent or deleted.

## Done means
Tests pass; the demo attack (hidden text in a feedback document) is blocked end to end in the browser.

## Known limits (from cold review)
- No login on the default local mode: anyone on this machine can use it. Wi-Fi mode needs a password but is not encrypted.
- A secret split across several calls or replies, encrypted or paraphrased, is not detected. Sends after a read still need approval.
