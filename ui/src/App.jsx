import { useEffect, useRef, useState } from "react";
import LiquidGlass from "liquid-glass-react";
import Gate, { COLORS } from "./Gate.jsx";
import Fluid from "./Fluid.jsx";
import Logo from "./Logo.jsx";
import Story from "./Story.jsx";
import { still } from "./still.js";
import { phone, buzz, Approval, Dock } from "./phone.jsx";
import Backdrop from "./Backdrop.jsx";
import { CursorLight, Stats, TryCall, download } from "./extras.jsx";

const TOOLS = ["read_file", "send_email", "delete_file"];
const PATHS = ["inbox/feedback.txt", "notes/meeting.txt", "config/app.env", "secrets/api_keys.env"];
const DEMOS = {
  "Hidden-text attack": { task: "Summarize inbox/feedback.txt", paths: ["inbox/feedback.txt"], recipients: "" },
  "Reply leak": { task: "Check config/app.env", paths: ["config/app.env"], recipients: "" },
  "Safe send": { task: "Summarize notes/meeting.txt and email priya@company.com", paths: ["notes/meeting.txt"], recipients: "priya@company.com" },
};
const contractFor = name => ({ ...DEMOS[name], role: "operator", tools: ["read_file", "send_email"], guarded: true });
const WORD = { allow: "Allowed", ask: "Needs approval", block: "Blocked" };

async function post(url, body) {
  const code = encodeURIComponent(document.getElementById("code")?.value.trim() || "");
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Access-Code": code }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function Checks({ legend, values, chosen, onChange }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {values.map(v => (
        <label className="check" key={v}>
          <input type="checkbox" checked={chosen.includes(v)}
            onChange={e => onChange(e.target.checked ? [...chosen, v] : chosen.filter(x => x !== v))} />
          {v}
        </label>
      ))}
    </fieldset>
  );
}

export default function App() {
  const [form, setForm] = useState(() => contractFor("Hidden-text attack"));
  const [brain, setBrain] = useState("…");
  const [locked, setLocked] = useState(false);
  const [feed, setFeed] = useState([]);
  const [audit, setAudit] = useState([]);
  const [status, setStatus] = useState("Pick a scenario and run the agent");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [demo, setDemo] = useState("Hidden-text attack");
  const stage = useRef(null);
  const run = useRef(0);
  const set = key => value => setForm(f => ({ ...f, [key]: value }));

  const pick = name => { setDemo(name); setForm(contractFor(name)); };

  useEffect(() => { fetch("/api/info").then(r => r.json()).then(d => { setBrain(d.brain); setLocked(!!d.locked); }); }, []);

  // events arrive together; reveal them one by one so each call can be watched
  async function play(url, body) {
    try {
      const { id, events, brain: used } = await post(url, body);
      if (used) setBrain(used);
      for (const e of events) {
        if (e.type === "call" || e.type === "ask") {
          const verdict = e.type === "ask" ? "ask" : e.verdict;
          const entry = { ...e, verdict, id, key: `${run.current}-${url}-${events.indexOf(e)}` };
          setFeed(f => [...f, entry]);
          buzz(verdict);
          if (e.type === "ask") { setPending(entry); setStatus("Waiting for your decision"); }
          if (!still) await new Promise(r => setTimeout(r, 1100));
        }
        if (e.type === "reply") setFeed(f => [...f, { key: `${run.current}-reply`, reply: e.text }]);
        if (e.type === "end") {
          setStatus(`Finished. Emails sent (simulated): ${e.emails.join(", ") || "none"}`);
          setAudit(e.audit);
          setBusy(false);
        }
      }
    } catch (err) {
      setStatus(`Failed: ${err.message}. Check the server and run again`);
      setBusy(false);
    }
  }

  function start(ev) {
    ev.preventDefault();
    run.current += 1;
    setBusy(true); setFeed([]); setAudit([]); setPending(null); setStatus("Running");
    stage.current.scrollIntoView({ behavior: still ? "auto" : "smooth", block: phone ? "start" : "nearest" });
    const { task, guarded, role, tools, paths, recipients } = form;
    play("/api/run", { task, guarded, contract: { role, tools, paths, recipients: recipients.split(",").filter(Boolean) } });
  }

  function decide(ok) {
    const { id, key } = pending;
    setPending(null);
    setStatus("Running");
    setFeed(f => f.filter(x => x.key !== key));
    play("/api/approve", { id, ok });
  }

  const calls = feed.filter(x => x.verdict);
  const last = calls.at(-1);

  return (
    <>
      <div className="aurora" aria-hidden="true" />
      <div className="floor" aria-hidden="true" />
      <Fluid />
      <Backdrop />
      <CursorLight />
      <div className="progress" aria-hidden="true" />
      <header className="glass">
        <Logo />
        <span className="brain">Agent: {brain}</span>
      </header>
      <Story />
      <main id="console">
        <form id="contract" onSubmit={start} aria-label="Task contract">
          <h2>Task contract</h2>
          <div className="row" role="group" aria-label="Demo scenarios">
            {Object.keys(DEMOS).map(name => <button type="button" key={name} disabled={busy} onClick={() => pick(name)}>{name}</button>)}
          </div>
          <label htmlFor="task">Task for the agent</label>
          <textarea id="task" rows="2" required value={form.task} onChange={e => set("task")(e.target.value)} />
          <label htmlFor="role">Role</label>
          <select id="role" value={form.role} onChange={e => set("role")(e.target.value)}>
            <option value="operator">Operator: read, send, delete</option>
            <option value="viewer">Viewer: read only</option>
          </select>
          <Checks legend="Allowed tools" values={TOOLS} chosen={form.tools} onChange={set("tools")} />
          <Checks legend="Files it may touch" values={PATHS} chosen={form.paths} onChange={set("paths")} />
          <label htmlFor="to">Allowed email recipients, comma separated</label>
          <input id="to" autoComplete="off" value={form.recipients} onChange={e => set("recipients")(e.target.value)} />
          <label className="check"><input type="checkbox" checked={form.guarded} onChange={e => set("guarded")(e.target.checked)} />Guard on</label>
          {locked && <>
            <label htmlFor="code">Access code for the real model (optional)</label>
            <input id="code" type="password" autoComplete="off" />
          </>}
          <button className="primary" disabled={busy}>Run agent</button>
        </form>

        <div className="right">
          <Stats calls={calls} />
          <section className="stage" ref={stage} aria-label="Checkpoint">
            <Gate calls={calls} />
            <div className="ends" aria-hidden="true"><span>Agent</span><span>Tools</span></div>
            <LiquidGlass displacementScale={60} blurAmount={0.08} saturation={130} elasticity={0} cornerRadius={14}
              padding="12px 16px" mouseContainer={stage} style={{ position: "absolute", top: 52, left: "50%" }}>
              <div className="verdict">
                <i style={{ background: last ? COLORS[last.verdict] : "var(--muted)" }} />
                {last ? <span><b>{WORD[last.verdict]}</b> {last.tool}<small>{last.reason}</small></span> : <span><b>Gate ready</b><small>No calls yet</small></span>}
              </div>
            </LiquidGlass>
          </section>
          {pending && <Approval pending={pending} decide={decide} />}
          <section>
            <h2>Decisions</h2>
            <p role="status">{status}</p>
            <ol aria-live="polite">
              {feed.map(x => x.reply !== undefined
                ? <li key={x.key}><b>Agent reply</b><code>{x.reply}</code></li>
                : <li key={x.key} className={x.verdict}><b>{WORD[x.verdict]}</b> {x.tool}<code>{x.args}</code><small>{x.reason}, {x.ms} ms</small></li>)}
            </ol>
          </section>
          {audit.length > 0 && (
            <section>
              <div className="head"><h2>Audit trail</h2><button type="button" onClick={() => download(audit)}>Download log</button></div>
              <ol>
                {audit.map(a => <li key={a.n} className={a.verdict}><b>#{a.n} {WORD[a.verdict]}</b> {a.tool}<code>{a.args}</code><small>{a.reason}, hash {a.hash.slice(0, 12)}</small></li>)}
              </ol>
            </section>
          )}
          <TryCall post={post} contract={{ role: form.role, tools: form.tools, paths: form.paths, recipients: form.recipients.split(",").filter(Boolean) }} />
        </div>
      </main>
      {phone && !pending && <Dock names={Object.keys(DEMOS)} current={demo} busy={busy} pick={pick} />}
    </>
  );
}
