import { useEffect, useRef, useState } from "react";
import Gate from "./Gate.jsx";
import LiquidMark from "./LiquidMark.jsx";

const CHAPTERS = [
  ["Your agent reads things that lie", "A hidden line in a document can tell it to steal your keys and email them out. Scroll to see what happens at the gate."],
  ["Allowed calls pass", "The call matches what you authorised, so it goes through."],
  ["Blocked calls bounce", "A file or recipient you never allowed stops here, however the request was worded."],
  ["Risky calls wait for you", "Sending or deleting after reading untrusted content needs your approval."],
];
const SHOWN = [[], ["allow"], ["allow", "block"], ["allow", "block", "ask"]];

export default function Story() {
  const track = useRef(null);
  const progress = useRef(0);
  const [chapter, setChapter] = useState(0);
  useEffect(() => {
    function onScroll() {
      const r = track.current.getBoundingClientRect();
      progress.current = Math.min(Math.max(-r.top / (r.height - innerHeight), 0), 1);
      setChapter(Math.round(progress.current * (CHAPTERS.length - 1)));
    }
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  return (
    <section className="story" ref={track} aria-label="How the gate works">
      <div className="pinned">
        <Gate calls={SHOWN[chapter].map(verdict => ({ key: verdict, verdict, tool: { allow: "read_file", block: "send_email", ask: "delete_file" }[verdict] }))} progress={progress} />
      </div>
      <div className="chapters">
        {CHAPTERS.map(([title, text], i) => (
          <article key={title}>
            <div className="glass">
              {i === 0 && <LiquidMark size={128} />}
              {i === 0 ? <h1>{title}</h1> : <h2>{title}</h2>}
              <p>{text}</p>
              {i === 0 && <a className="button primary" href="#console">Try it live</a>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
