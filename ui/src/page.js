import "./page.css";
import { still } from "./still.js";

// in-page links open the next view in a circle growing from where you clicked
addEventListener("click", e => {
  const link = e.target.closest?.('a[href^="#"]');
  const target = link && document.querySelector(link.getAttribute("href"));
  if (!target || still || !document.startViewTransition) return;
  e.preventDefault();
  const root = document.documentElement;
  root.style.setProperty("--cx", `${e.clientX || innerWidth / 2}px`);
  root.style.setProperty("--cy", `${e.clientY || innerHeight / 2}px`);
  root.style.scrollBehavior = "auto"; // jump behind the wipe instead of scrolling under it
  document.startViewTransition(() => target.scrollIntoView()).finished.finally(() => { root.style.scrollBehavior = ""; });
});
