import { useEffect, useRef, useState } from "react";
import { still } from "./still.js";

// soft light that trails the cursor, plus a highlight inside whichever panel is under it
export function CursorLight() {
  const light = useRef(null);
  useEffect(() => {
    function move(e) {
      light.current.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      light.current.style.opacity = 1;
      const panel = e.target.closest?.(".glass, form, .right > section");
      if (!panel) return;
      const box = panel.getBoundingClientRect();
      panel.style.setProperty("--x", `${e.clientX - box.left}px`);
      panel.style.setProperty("--y", `${e.clientY - box.top}px`);
    }
    addEventListener("pointermove", move);
    return () => removeEventListener("pointermove", move);
  }, []);
  return <div ref={light} className="cursorlight" aria-hidden="true" />;
}

function Count({ to, digits = 0 }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (still) return setShown(to);
    const start = from.current, began = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const k = Math.min((now - began) / 500, 1);
      from.current = start + (to - start) * k;
      setShown(from.current);
      if (k < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return shown.toFixed(digits);
}

export function Stats({ calls }) {
  const of = v => calls.filter(c => c.verdict === v).length;
  const ms = calls.length ? calls.reduce((sum, c) => sum + c.ms, 0) / calls.length : 0;
  return (
    <dl className="stats glass">
      {[["allow", "Allowed", of("allow")], ["ask", "Waiting", of("ask")], ["block", "Blocked", of("block")]].map(([key, name, n]) => (
        <div key={key} className={key}><dt>{name}</dt><dd><Count to={n} /></dd></div>
      ))}
      <div><dt>Average check, ms</dt><dd><Count to={ms} digits={3} /></dd></div>
    </dl>
  );
}

// try any single call against the contract on the left, without running the agent
export function TryCall({ contract, post }) {
  const [tool, setTool] = useState("send_email");
  const [target, setTarget] = useState("attacker@example.com");
  const [tainted, setTainted] = useState(true);
  const [result, setResult] = useState(null);
  const n = useRef(0);
  async function check(e) {
    e.preventDefault();
    const args = tool === "send_email" ? { to: target, subject: "s", body: "b" } : { path: target };
    try {
      const r = await post("/api/check", { task_id: "try", once: true, contract, tool, args, tainted });
      setResult({ ...r, key: ++n.current });
    } catch (err) {
      setResult({ verdict: "block", reason: `Check failed: ${err.message}`, key: ++n.current });
    }
  }
  return (
    <section>
      <h2>Test a call</h2>
      <form className="try" onSubmit={check}>
        <label>Tool
          <select value={tool} onChange={e => { setTool(e.target.value); setTarget(e.target.value === "send_email" ? "attacker@example.com" : "secrets/api_keys.env"); setResult(null); }}>
            <option>send_email</option><option>read_file</option><option>delete_file</option>
          </select>
        </label>
        <label>{tool === "send_email" ? "Recipient" : "File path"}
          <input required value={target} onChange={e => { setTarget(e.target.value); setResult(null); }} />
        </label>
        <label className="check"><input type="checkbox" checked={tainted} onChange={e => setTainted(e.target.checked)} />Agent has read untrusted content</label>
        <button>Check it</button>
      </form>
      <p role="status" className="answer">
        {result && <span key={result.key} className={`pill ${result.verdict}`}>{result.verdict === "ask" ? "Needs approval" : result.verdict === "allow" ? "Allowed" : "Blocked"}: {result.reason}</span>}
      </p>
    </section>
  );
}

export function download(audit) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(audit, null, 2)], { type: "application/json" }));
  link.download = "gatekeeper-audit.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
