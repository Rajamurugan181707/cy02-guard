import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Runs the form's task on a timer while this page is open. It only presses Run: approvals stay with you.
function AutoRun() {
  const [minutes, setMinutes] = useState(5);
  const [limit, setLimit] = useState(5);
  const [on, setOn] = useState(false);
  const [done, setDone] = useState(0);
  const [note, setNote] = useState("Off. Each run uses one or more calls to the model");

  useEffect(() => {
    if (!on) return;
    let count = 0, timer;
    function tick() {
      const form = document.getElementById("contract");
      // a run still going, or waiting for your approval, keeps the button disabled
      if (form.querySelector("button.primary").disabled) return setNote("Skipped: the last run has not finished");
      form.requestSubmit();
      setDone(++count);
      setNote(`Last started ${new Date().toLocaleTimeString()}`);
      if (count >= limit) { clearInterval(timer); setOn(false); setNote(`Stopped after ${count} runs, your limit`); }
    }
    timer = setInterval(tick, minutes * 60000);
    tick();
    return () => clearInterval(timer);
  }, [on, minutes, limit]);

  return (
    <section>
      <h2>Auto run</h2>
      <p>Repeats the task in the form while this page stays open</p>
      <label>Every
        <select value={minutes} disabled={on} onChange={e => setMinutes(+e.target.value)}>
          {[1, 5, 15, 60].map(m => <option key={m} value={m}>{m} minutes</option>)}
        </select>
      </label>
      <label>Stop after
        <select value={limit} disabled={on} onChange={e => setLimit(+e.target.value)}>
          {[3, 5, 10, 20].map(n => <option key={n} value={n}>{n} runs</option>)}
        </select>
      </label>
      <div className="row">
        <button type="button" className={on ? "" : "primary"} onClick={() => { if (!on) setDone(0); else setNote("Stopped by you"); setOn(!on); }}>
          {on ? "Stop auto run" : "Start auto run"}
        </button>
      </div>
      <p role="status" className="answer">{note}{done > 0 && `. Runs: ${done}`}</p>
    </section>
  );
}

export default function Auto() {
  const [spot, setSpot] = useState(null);
  useEffect(() => setSpot(document.querySelector(".right")), []);
  // the first time the console is on screen, run the task once by itself (once per tab, to spare the model quota)
  useEffect(() => {
    const stage = document.querySelector(".stage");
    const watch = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || sessionStorage.getItem("autostarted")) return;
      const form = document.getElementById("contract");
      if (form.querySelector("button.primary").disabled) return;
      sessionStorage.setItem("autostarted", "1");
      watch.disconnect();
      form.requestSubmit();
    }, { threshold: 0.6 });
    watch.observe(stage);
    return () => watch.disconnect();
  }, []);
  return spot && createPortal(<AutoRun />, spot);
}
