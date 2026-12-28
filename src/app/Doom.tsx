// The doomsday clock in the corner: midnight is the next deadline. It burns once that has passed.
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { useApp } from "./AppContext";
import { useAside } from "./Helper";
import { doom } from "./remind";
import { go, parseRoute } from "./route";

const FLAMES = [[16, 0.9], [27, 1.25], [39, 1.5], [50, 1.7], [61, 1.45], [73, 1.2], [84, 0.85]];

export function Doom({ small = false }: { small?: boolean }) {
  const { user, manager, tasks, openTask } = useApp();
  const [now, setNow] = useState(Date.now);
  const box = useRef<HTMLButtonElement>(null);
  const aside = useAside(box, "left");
  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);
  const { task, stage, minutes, words } = doom(tasks, user.id, manager, now);
  const home = parseRoute(window.location.hash).page === "home"; // on other pages it keeps to the edge, off the words
  const about = task ? `${task.title}: ${words}` : "No deadline is near";
  return (
    <button className={`doom ${stage} ${small ? "small" : ""} ${small && (aside || !home) ? "aside" : ""}`} ref={box} type="button" title={about} aria-label={`Doomsday clock. ${task ? `Next deadline: ${task.title}` : about}`} onClick={() => (task ? openTask(task.id) : go({ page: "tasks" }))}>
      <span className="doom-sky" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <svg viewBox="0 0 100 100" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g className="doom-fire">
          {FLAMES.map(([x, high], index) => (
            <path key={x} d={`M${x - 11} 62Q${x - 10} 38 ${x} ${46 - high * 22}Q${x + 2} 40 ${x + 11} 62Z`} style={{ "--wait": `${index * -0.23}s` } as CSSProperties} />
          ))}
        </g>
        <circle className="doom-wave" cx="50" cy="54" r="34" />
        <g className="doom-clock">
          <circle className="doom-dial" cx="50" cy="54" r="34" />
          <path className="doom-zone" d="M50 54L22 54A28 28 0 0 1 50 26Z" />
          {Array.from({ length: 12 }, (_, n) => (
            <path className="doom-mark" key={n} d={n % 3 ? "M50 25v3" : "M50 25v6"} transform={`rotate(${n * 30} 50 54)`} />
          ))}
          <path className="doom-hour" d="M50 54V38" style={{ transform: `rotate(${-minutes / 2}deg)` }} />
          <g className="doom-minute" style={{ transform: `rotate(${-minutes * 6}deg)` }}>
            <path d="M50 58V29" />
          </g>
          <circle className="doom-pin" cx="50" cy="54" r="3" />
          <path className="doom-crack" d="M74 30l-9 9 3 6-10 5M30 78l6-9-4-5 7-5M80 66l-9-3-4 5" />
        </g>
      </svg>
      {!small && (
        <span className="doom-words" aria-hidden="true">
          <strong>{words}</strong>
          <small>{task?.title ?? "Nothing is due soon"}</small>
        </span>
      )}
    </button>
  );
}
