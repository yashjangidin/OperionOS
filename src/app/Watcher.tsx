// An easter egg: now and then a hooded figure rises out of the fog, watches, and is gone. It never takes a press.
// Typing "doom" outside a field calls it.
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppContext";
import { useLook } from "./Mascot";
import { watched } from "./remind";
import { dread } from "./sound";
import { plural, today } from "./utils";

const SPOTS = ["right", "edge", "left"] as const;
const FIRST = 45_000;
const STAYS = 9_000;
const LEAVES = 1_100;
const busy = () => document.hidden || Boolean(document.querySelector("[aria-modal=true], .remind-card, .helper-panel, .menu-open, .helper-bubble"));

export function Watcher() {
  const { user, manager, tasks, prefs } = useApp();
  const [visit, setVisit] = useState<{ spot: (typeof SPOTS)[number]; leaving: boolean } | null>(null);
  const off = prefs.watcher === false;
  const loud = useRef(true);
  loud.current = prefs.sounds !== false;
  const figure = useRef<SVGSVGElement>(null);
  useLook(figure, Boolean(visit));

  useEffect(() => {
    if (off) return undefined;
    let timer = 0;
    let turn = Math.floor(Math.random() * SPOTS.length);
    let typed = "";
    const wait = (work: () => void, ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(work, ms);
    };
    const leave = () => {
      setVisit((now) => now && { ...now, leaving: true });
      wait(() => (setVisit(null), wait(come, (5 + Math.random() * 4) * 60_000)), LEAVES);
    };
    const come = () => {
      if (busy()) return wait(come, 30_000);
      if (loud.current) dread();
      setVisit({ spot: SPOTS[turn++ % SPOTS.length], leaving: false });
      return wait(leave, STAYS);
    };
    const press = (event: PointerEvent) => {
      const box = figure.current?.getBoundingClientRect();
      if (box && event.clientX > box.left && event.clientX < box.right && event.clientY > box.top) leave();
    };
    const key = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
      typed = (typed + event.key).slice(-4).toLowerCase();
      if (typed === "doom") come();
    };
    wait(come, FIRST);
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", key);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", key);
    };
  }, [off]);

  if (!visit || off) return null;
  const open = watched(tasks, user.id, manager).filter((task) => task.dueDate <= today());
  const late = open.filter((task) => task.dueDate < today()).length;
  const line = late ? `${plural(late, "late task")}. I see everything.` : open.length ? `${plural(open.length, "task")} left. Time is running out.` : "Nothing is late. Yet.";
  return (
    <>
      <div className={`watcher-dark ${visit.leaving ? "leaving" : ""}`} aria-hidden="true" />
    <div className={`watcher ${visit.spot} ${visit.leaving ? "leaving" : ""}`} aria-hidden="true">
      <p>{line}</p>
      <svg ref={figure} viewBox="0 0 260 270" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <defs>
          <linearGradient id="w-cloak" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2f8a61" />
            <stop offset="0.3" stopColor="#0f4a30" />
            <stop offset="0.7" stopColor="#08251a" />
            <stop offset="1" stopColor="#06110c" />
          </linearGradient>
          <linearGradient id="w-cape" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#1b6a47" />
            <stop offset="0.35" stopColor="#0b3222" />
            <stop offset="1" stopColor="#040c08" />
          </linearGradient>
          <linearGradient id="w-iron" x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0" stopColor="#f3f8f5" />
            <stop offset="0.28" stopColor="#9fbdb0" />
            <stop offset="0.62" stopColor="#3f5c4e" />
            <stop offset="1" stopColor="#12241b" />
          </linearGradient>
          <linearGradient id="w-shade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#030806" stopOpacity="0.95" />
            <stop offset="0.45" stopColor="#030806" stopOpacity="0.25" />
            <stop offset="1" stopColor="#030806" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="w-fog">
            <stop offset="0" stopColor="#2f8a61" stopOpacity="0.6" />
            <stop offset="0.6" stopColor="#137247" stopOpacity="0.22" />
            <stop offset="1" stopColor="#137247" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="w-glow">
            <stop offset="0" stopColor="#e0302d" stopOpacity="1" />
            <stop offset="1" stopColor="#e0302d" stopOpacity="0" />
          </radialGradient>
          <pattern id="w-plates" width="17" height="15" patternUnits="userSpaceOnUse" patternTransform="skewY(-4)">
            <rect width="17" height="15" fill="#071a12" />
            <path d="M8.5 2L15 7.5 8.5 13 2 7.5Z" fill="#0f3a27" stroke="#1f6a49" strokeWidth="0.8" />
          </pattern>
          <linearGradient id="w-end" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.72" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id="w-fade">
            <rect width="260" height="270" fill="url(#w-end)" />
          </mask>
        </defs>
        <ellipse className="w-fog a" cx="130" cy="170" rx="128" ry="96" fill="url(#w-fog)" />
        <g mask="url(#w-fade)">
          <path className="w-cape left" d="M92 104C52 120 34 168 6 222q12 4 20 14 14-8 26 8 14-10 26 12l40 14V110Z" fill="url(#w-cape)" />
          <path className="w-cape right" d="M168 104c38 14 52 54 86 86-14 2-20 12-22 26-14-2-22 8-24 24-14-2-24 10-30 24l-40 6V110Z" fill="#050f0a" stroke="#0f3a27" />
          <g className="w-body">
            {/* arms, in ringed sleeves with iron at the wrist */}
            <path d="M74 142c-10 28-14 54-14 84l26 4c2-30 8-54 14-76Z" fill="#0a1a13" />
            <path d="M186 142c10 28 14 54 14 84l-26 4c-2-30-8-54-14-76Z" fill="#060f0b" />
            <path d="M69 164l25 6M65 178l26 5M63 192l25 4M191 164l-25 6M195 178l-26 5M197 192l-25 4" stroke="#1f4a37" strokeWidth="3" />
            <path d="M58 204l31 4-3 50-28-2Z" fill="url(#w-iron)" />
            <path d="M202 204l-31 4 3 50 28-2Z" fill="#24443a" stroke="#5f8574" strokeWidth="1" />
            <path d="M66 212l-2 38M194 212l2 38" stroke="#06110c" strokeWidth="2" />
            {/* coat of plates, belt */}
            <path d="M92 122h76l10 60-8 88H90l-8-88Z" fill="url(#w-plates)" />
            <path d="M92 122l18 148H90l-8-88ZM168 122l-18 148h20l8-88Z" fill="url(#w-cloak)" />
            <path d="M84 206q46 14 92 0l-1 20q-45 14-90 0Z" fill="#0a120e" stroke="#3f5c4e" strokeWidth="1.2" />
            <path d="M120 211h20l3 16h-26Z" fill="url(#w-iron)" />
            {/* shoulders */}
            <path d="M102 112c-22-2-40 10-46 34l34 12c0-18 4-32 12-46Z" fill="url(#w-iron)" />
            <path d="M60 136l32 12M66 126l30 11" stroke="#12241b" strokeWidth="2" />
            <path d="M158 112c22-2 40 10 46 34l-34 12c0-18-4-32-12-46Z" fill="#2b4c3f" stroke="#6f9484" strokeWidth="1" />
            <path d="M200 136l-32 12M194 126l-30 11" stroke="#0a1a13" strokeWidth="2" />
            {/* the collar of the cloak, with our tick as its clasp */}
            <path d="M80 118c12-16 32-22 50-22s38 6 50 22c-14 18-34 24-50 24s-36-6-50-24Z" fill="url(#w-cloak)" />
            <path d="M88 119q42 26 84 0M98 112q32 18 64 0" stroke="#06110c" strokeOpacity="0.6" strokeWidth="2" />
            <circle cx="130" cy="140" r="11" fill="#171717" stroke="#cfe2d9" strokeWidth="2" />
            <path d="M125 140l4 4 7-8" stroke="#a66bff" strokeWidth="2.6" />
          </g>
          <g className="w-head">
            <path d="M130 8C96 14 84 46 84 76c0 18-6 28-14 38 20 8 40 14 60 14s40-6 60-14c-8-10-14-20-14-38 0-30-12-62-46-68Z" fill="url(#w-cloak)" />
            <path d="M130 27c-24 5-33 28-32 52 0 20 10 38 32 44 22-6 32-24 32-44 1-24-8-47-32-52Z" fill="#030806" />
            {/* the mask: smooth, one ridge, two seams */}
            <path d="M107 64c6-8 14-11 23-11s17 3 23 11c2 18-1 34-9 44l-14 10-14-10c-8-10-11-26-9-44Z" fill="url(#w-iron)" />
            <path d="M130 53v36l-5 8h10l-5-8" stroke="#eaf3ee" strokeOpacity="0.55" strokeWidth="1.6" />
            <path d="M108 86l13 8-4 14M152 86l-13 8 4 14" stroke="#06110c" strokeOpacity="0.75" strokeWidth="1.6" />
            <path d="M120 106q10 3 20 0" stroke="#06110c" strokeWidth="2.4" />
            <path d="M107 72l19 5-3 7q-9 1-14-5ZM153 72l-19 5 3 7q9 1 14-5Z" fill="#030806" />
            <path d="M107 64c6-8 14-11 23-11s17 3 23 11c2 18-1 34-9 44l-14 10-14-10c-8-10-11-26-9-44Z" fill="url(#w-shade)" />
            <g className="w-eyes">
              <circle cx="117" cy="79" r="11" fill="url(#w-glow)" />
              <circle cx="143" cy="79" r="11" fill="url(#w-glow)" />
              <path d="M112.5 77.5l9 2.6M147.5 77.5l-9 2.6" stroke="#ffe1de" strokeWidth="2.6" />
            </g>
            {/* light along the hood, and its folds */}
            <path d="M126 9C97 17 86 48 86 76c0 17-5 27-12 36" stroke="#8fd1b0" strokeOpacity="0.85" strokeWidth="2" />
            <path d="M118 20c-18 12-24 36-24 58 0 16-4 26-9 36M150 22c14 14 18 34 18 56 0 16 3 24 8 34" stroke="#030806" strokeOpacity="0.55" strokeWidth="2.4" />
          </g>
        </g>
        <ellipse className="w-fog b" cx="80" cy="248" rx="100" ry="34" fill="url(#w-fog)" />
        <ellipse className="w-fog c" cx="190" cy="252" rx="96" ry="30" fill="url(#w-fog)" />
      </svg>
    </div>
    </>
  );
}
