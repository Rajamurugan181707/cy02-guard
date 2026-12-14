import { useEffect, useRef, useState } from "react";

export const phone = matchMedia("(max-width:800px)").matches;
// shortcut: Android browsers vibrate, iPhone has no web vibration
export const buzz = verdict => navigator.vibrate?.({ allow: 20, ask: [40, 60, 40], block: [90, 50, 90] }[verdict]);

// approval card: on a phone it is a bottom sheet you can also swipe (right approves, left denies)
export function Approval({ pending, decide }) {
  const from = useRef(null);
  const [dx, setDx] = useState(0);
  const drag = e => { if (from.current !== null) setDx(e.clientX - from.current); };
  const end = () => {
    if (from.current === null) return;
    from.current = null;
    if (Math.abs(dx) > 110) decide(dx > 0); // a deliberate swipe, not a brush while scrolling
    setDx(0);
  };
  return (
    <div className="approval" role="alertdialog" aria-label="Approval needed"
      style={dx ? { transform: `translateX(${dx}px) rotate(${dx / 40}deg)` } : undefined}
      onPointerDown={e => { if (phone && !e.target.closest("button")) from.current = e.clientX; }}
      onPointerMove={drag} onPointerUp={end} onPointerCancel={() => { from.current = null; setDx(0); }}>
      <p><b>Allow {pending.tool}?</b> {pending.reason}</p>
      <code>{pending.args}</code>
      {phone && <small>{dx > 110 ? "Release to approve" : dx < -110 ? "Release to deny" : "Swipe right to approve, left to deny"}</small>}
      <div className="row">
        <button type="button" className="primary" autoFocus={!phone} onClick={() => decide(true)}>Approve once</button>
        <button type="button" onClick={() => decide(false)}>Deny</button>
      </div>
    </div>
  );
}

// thumb bar: scenarios and Run stay in reach while the console is on screen
export function Dock({ names, current, busy, pick }) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting));
    watch.observe(document.getElementById("console"));
    return () => watch.disconnect();
  }, []);
  if (!seen) return null;
  return (
    <nav className="dock glass" aria-label="Quick run">
      <select aria-label="Scenario" value={current} disabled={busy} onChange={e => pick(e.target.value)}>
        {names.map(n => <option key={n}>{n}</option>)}
      </select>
      <button className="primary" form="contract" disabled={busy}>{busy ? "Running" : "Run agent"}</button>
    </nav>
  );
}
