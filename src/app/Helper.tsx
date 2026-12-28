// Opi, the helper in the corner: watches the deadlines, says what needs attention and cheers for finished work.
import { Bell, BellOff, Check, Clock3, X } from "lucide-react";
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react";
import { notify, switchTimer } from "../services/workspace";
import { finishReminder } from "./actions";
import { turnAlerts, useAlertState, useChatAlerts, useDesktopAlerts } from "./alerts";
import { useApp } from "./AppContext";
import { counts, doneToday, type Kind, type Nudge, reason, sumUp } from "./nudge";
import { go, routeHash } from "./route";
import type { Task } from "./types";
import { canChangeStatus, canSetStatus, firstName, formatDate, plural } from "./utils";
import { firstStage, toStage } from "./work";

type Mood = "calm" | "alert" | "urgent" | "cheer";
const MOUTHS: Record<Mood, string> = { calm: "M29 50q7 6 14 0", alert: "M31 51h10", urgent: "M31 53q5-6 10 0", cheer: "M28 48q8 12 16 0z" };

// The eyes follow the pointer: `--look` on the drawing says where to.
export function useLook(ref: RefObject<SVGSVGElement | null>, on = true) {
  useEffect(() => {
    if (!on) return undefined;
    let frame = 0;
    const look = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = ref.current?.getBoundingClientRect();
        if (!box?.width) return;
        const x = event.clientX - box.left - box.width / 2;
        const y = event.clientY - box.top - box.height * 0.55;
        const far = Math.max(60, Math.hypot(x, y));
        ref.current?.style.setProperty("--look", `translate(${((x / far) * 3.2).toFixed(1)}px, ${((y / far) * 2.6).toFixed(1)}px)`);
      });
    };
    window.addEventListener("pointermove", look, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", look);
    };
  }, [ref, on]);
}

export function Mascot({ mood, size = 72 }: { mood: Mood; size?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useLook(ref);
  return (
    <svg className={`mascot ${mood}`} ref={ref} width={size} height={size} viewBox="0 0 72 76" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse className="m-shadow" cx="36" cy="73" rx="17" ry="2.5" />
      <g className="m-all">
        <path className="m-foot" d="M28 68v3M44 68v3" />
        <path className="m-arm left" d={mood === "cheer" ? "M12 37q-6-4-7-12" : "M12 47q-5 3-6 8"} />
        <path className="m-arm right" d={mood === "cheer" ? "M60 37q6-4 7-12" : "M60 47q5 3 6 8"} />
        <path className="m-tick" d="M29 11l6 6L49 3" />
        <circle className="m-head" cx="36" cy="43" r="26" />
        <circle className="m-face" cx="36" cy="43" r="19.5" />
        <path className="m-cheek" d="M24.5 47h2.5M45 47h2.5" />
        <g className="m-eyes">
          <g className="m-blink">
            <ellipse cx="29.5" cy="40" rx="3" ry="4.4" />
            <ellipse cx="42.5" cy="40" rx="3" ry="4.4" />
          </g>
        </g>
        {mood === "urgent" && <path className="m-line" d="M25 34.5l6-3M47 34.5l-6-3" />}
        <path className={`m-line ${mood === "cheer" ? "full" : ""}`} d={MOUTHS[mood]} />
      </g>
      {mood === "cheer" && (
        <g className="m-party">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
            <circle className={`p${n % 3}`} cx="36" cy="40" r="2.4" key={n} style={{ "--go": `rotate(${n * 45}deg) translateY(-38px)` } as CSSProperties} />
          ))}
        </g>
      )}
    </svg>
  );
}

// The one button that moves someone's own task on.
export function useNextStep(task?: Task) {
  const { user, workspace, projects, saveTask } = useApp();
  if (!task || !canChangeStatus(user, task, workspace.employerId)) return null;
  const project = projects.find((item) => item.id === task.projectId);
  const move = (group: "ongoing" | "review" | "completed", label: string, done: string) => ({ label, go: () => saveTask(task, toStage(firstStage(project, group)), done) });
  if (task.status === "review") return move("completed", "Approve", "Approved.");
  if (task.status === "assigned") return move("ongoing", "Start", "Started. Good luck.");
  return canSetStatus(user, task, workspace.employerId, "completed") ? move("completed", "Done", "Finished.") : move("review", "Hand in", "Sent for approval.");
}

// One thing that needs attention, with the next step as a button. `first` is the large one on top.
export function NudgeRow({ nudge, onOpen, first }: { nudge: Nudge; onOpen?: () => void; first?: boolean }) {
  const { who, user, tasks, projects, reminders, timer, run, open, openTask, later } = useApp();
  const task = tasks.find((item) => item.id === nudge.taskId);
  const step = useNextStep(task);
  const act = (() => {
    if (nudge.reminderId) return { label: "Done", go: () => run(finishReminder(who, reminders.find((item) => item.id === nudge.reminderId)!), "Reminder done.") };
    if (nudge.id === "timer") return { label: "Stop", go: () => run(switchTimer(who, timer, null), "Time saved.") };
    if (nudge.id === "day/start") return { label: "Plan", go: () => (onOpen?.(), go({ page: "home" }), window.scrollTo(0, 0)) };
    if (nudge.id === "day/end") return { label: "Wrap up", go: () => (onOpen?.(), open({ kind: "wrap" })) };
    if (nudge.id === "clients") return { label: "See", go: () => (onOpen?.(), go({ page: "clients" })) };
    if (nudge.people)
      return {
        label: "Remind",
        go: () => {
          run(notify(who, nudge.people!, "", "asks you to plan your day"), "Reminder sent.");
          later(nudge, 20);
        },
      };
    if (!task) return null;
    if (nudge.stuck) return { label: "Answer", go: () => (onOpen?.(), openTask(task.id)) };
    if (task.status === "review" || task.employeeIds.includes(user.id)) return step;
    if (!task.employeeIds.length) return { label: "Give out", go: () => (onOpen?.(), openTask(task.id)) };
    return {
      label: "Remind",
      go: () => {
        run(notify(who, task.employeeIds, task.id, `asks about ${task.title}${task.dueDate ? `, due ${formatDate(task.dueDate)}` : ""}`), "Reminder sent.");
        later(nudge, 20);
      },
    };
  })();
  const text = (
    <>
      <span className="nudge-tag">{nudge.tag}</span>
      <strong>{nudge.title}</strong>
      <small>{[nudge.detail, projects.find((item) => item.id === task?.projectId)?.name].filter(Boolean).join(" · ")}</small>
    </>
  );
  return (
    <li className={`nudge kind-${nudge.kind} ${first ? "is-first" : ""}`}>
      {nudge.projectId ? (
        <a href={routeHash({ page: "project", id: nudge.projectId })} onClick={onOpen}>
          {text}
        </a>
      ) : nudge.taskId ? (
        <button type="button" onClick={() => (onOpen?.(), openTask(nudge.taskId!))}>
          {text}
        </button>
      ) : (
        <span>{text}</span>
      )}
      {act && (
        <button className={first ? "primary-button" : "secondary-button"} type="button" aria-label={`${act.label}: ${nudge.title}`} onClick={act.go}>
          {act.label}
        </button>
      )}
      <button className="icon-button" type="button" aria-label={`Hide ${nudge.title} for 3 hours`} title="Hide for 3 hours" onClick={() => later(nudge, 3)}>
        <Clock3 size={16} />
        {first && "Later"}
      </button>
    </li>
  );
}

export function DesktopAlerts() {
  const state = useAlertState();
  if (state === "missing") return <p className="muted">This browser has no desktop alerts. Chrome, Edge, Firefox and Safari on a computer do.</p>;
  if (state === "blocked") return <p className="muted">Desktop alerts are blocked in this browser. Click the icon left of the web address, allow notifications, then reload.</p>;
  return (
    <button className={state === "on" ? "link-button" : "primary-button"} type="button" onClick={() => void turnAlerts(state !== "on")}>
      {state === "on" ? <BellOff size={15} /> : <Bell size={16} />}
      {state === "on" ? "Turn desktop alerts off" : "Show these on my desktop"}
    </button>
  );
}

const FEW = 4; // under the first one, so the list stays short
// Is something to press under the helper, where it stands when it is fully out?
function covers(box: HTMLElement, side: "left" | "right") {
  const { left, right, bottom } = box.getBoundingClientRect();
  const size = window.innerWidth <= 820 ? 58 : 72;
  return [4, size / 2, size - 4].some((x) =>
    [4, size / 2, size - 4].some((y) => document.elementsFromPoint(side === "right" ? right - x : left + x, bottom - y).some((item) => !box.contains(item) && item.closest("button, a, input, select, textarea, label"))),
  );
}
// Steps aside when it would cover a button, and comes back when the place is free.
export function useAside(box: RefObject<HTMLElement | null>, side: "left" | "right") {
  const [aside, setAside] = useState(false);
  useEffect(() => {
    let timer = 0;
    const look = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => box.current && setAside(covers(box.current, side)), 160);
    };
    const own = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest(".helper, .doom");
    const watch = new MutationObserver((changes) => changes.some((change) => !own(change.target)) && look());
    watch.observe(document.body, { childList: true, subtree: true });
    look();
    window.addEventListener("scroll", look, { passive: true, capture: true });
    window.addEventListener("resize", look);
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
      window.removeEventListener("scroll", look, { capture: true });
      window.removeEventListener("resize", look);
    };
  }, [box, side]);
  return aside;
}
let greeted = ""; // who was, once per visit

export function Helper({ now }: { now: number }) {
  const { user, tasks, notices, channels, prefs, nudges, putOff, showPutOff, nameOf } = useApp();
  const [open, setOpen] = useState(false);
  const [bubble, setBubble] = useState<{ text: string; cheer?: boolean } | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [all, setAll] = useState(false);
  const alerts = useAlertState();
  const box = useRef<HTMLDivElement>(null);
  const aside = useAside(box, "right");
  useDesktopAlerts(user.id, nudges, notices, nameOf, now);
  useChatAlerts(user.id, channels, nameOf, prefs);

  const groups = counts(nudges);
  const [top] = groups;
  const bad = top?.[0] === "stuck" || top?.[0] === "late";
  const picked = groups.some(([name]) => name === kind) ? kind : null;
  const list = picked ? nudges.filter((item) => item.kind === picked) : nudges;
  const rest = list.slice(1, all ? 40 : 1 + FEW);
  const done = doneToday(tasks, user.id, now);
  const left = nudges.filter((item) => item.level > 1).length;
  const mood: Mood = bubble?.cheer ? "cheer" : nudges[0]?.level === 3 ? "urgent" : left ? "alert" : "calm";
  const summary = nudges.length ? sumUp(nudges) : "Nothing urgent";

  // Speaks up when something new becomes pressing, and when work gets finished.
  const known = useRef<Set<string> | null>(null);
  const before = useRef(done);
  useEffect(() => {
    const pressing = nudges.filter((item) => item.level > 1 && !item.reminderId); // those have a card of their own
    const news = pressing.filter((item) => known.current && !known.current.has(`${item.id}/${item.level}`));
    known.current = new Set([...(known.current ?? []), ...pressing.map((item) => `${item.id}/${item.level}`)]);
    if (done > before.current) setBubble({ text: left ? `Nice. ${plural(done, "task")} done today.` : `Nice. ${plural(done, "task")} done today, and nothing urgent left.`, cheer: true });
    else if (news.length) setBubble({ text: news.length === 1 ? `${news[0].tag}: ${news[0].title}` : `${plural(news.length, "new thing")} to look at` });
    else if (greeted !== user.id) setBubble({ text: `Hi ${firstName(user.name)}. ${nudges.length ? `Start with “${nudges[0].title}”. ${reason(nudges[0])}.` : "Nothing urgent right now."}` });
    greeted = user.id;
    before.current = done;
  }, [nudges, done]);
  useEffect(() => {
    if (!bubble) return undefined;
    const timer = window.setTimeout(() => setBubble(null), bubble.cheer ? 4500 : 8000);
    return () => window.clearTimeout(timer);
  }, [bubble]);
  useEffect(() => {
    if (!open) return undefined;
    const press = (event: PointerEvent) => event.target instanceof Element && !event.target.closest(".helper, .modal-backdrop, .toast") && setOpen(false);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[aria-modal=true]")) return;
      setOpen(false);
      box.current?.querySelector<HTMLElement>(".helper-button")?.focus();
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="helper" ref={box}>
      {open && (
        <section className="helper-panel" role="dialog" aria-label="What needs attention">
          <div className="dash-head">
            <h3>{list.length ? "Do this first" : putOff ? "Nothing new" : "All under control"}</h3>
            <button className="icon-button" type="button" aria-label="Close" onClick={() => setOpen(false)}>
              <X size={17} />
            </button>
          </div>
          {groups.length > 0 && (
            <div className="helper-counts" role="group" aria-label="Show only">
              {groups.map(([name, label, count]) => (
                <button className={`kind-${name}`} type="button" aria-pressed={picked === name} onClick={() => (setKind(picked === name ? null : name), setAll(false))} key={name}>
                  <strong>{count}</strong>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
          <div className="helper-list">
            {list.length > 0 ? (
              <ul>
                <NudgeRow first nudge={list[0]} onOpen={() => setOpen(false)} key={list[0].id} />
                {rest.length > 0 && <li className="helper-then">Then</li>}
                {rest.map((nudge) => (
                  <NudgeRow nudge={nudge} onOpen={() => setOpen(false)} key={nudge.id} />
                ))}
              </ul>
            ) : (
              !putOff && <p className="muted">No deadlines close by and nothing waiting for you. I will tell you when that changes.</p>
            )}
            {!all && list.length > 1 + FEW && (
              <button className="link-button" type="button" onClick={() => setAll(true)}>
                Show {list.length - 1 - FEW} more
              </button>
            )}
            {all && list.length > 40 && <p className="muted">And {list.length - 40} more. See Reports.</p>}
          </div>
          {done > 0 && (
            <p className="helper-done">
              <Check size={15} />
              {plural(done, "task")} done today
            </p>
          )}
          {putOff > 0 && (
            <button className="link-button put-off" type="button" onClick={showPutOff}>
              Show {plural(putOff, "thing")} put off for later
            </button>
          )}
          {alerts === "off" && <DesktopAlerts />}
        </section>
      )}
      {bubble && !open && (
        <button className={`helper-bubble ${bubble.cheer ? "cheer" : ""}`} type="button" onClick={() => (setBubble(null), setOpen(true))}>
          <span role="status">{bubble.text}</span>
        </button>
      )}
      <button className={`helper-button ${aside && !open ? "aside" : ""}`} type="button" aria-expanded={open} aria-label={`What needs attention: ${summary}`} title={summary} onClick={() => (setBubble(null), setOpen(!open))}>
        <Mascot mood={mood} />
        {left > 0 && (
          <span className={`helper-count ${bad ? "bad" : ""}`}>
            {top[2]} <span>{top[1]}</span>
          </span>
        )}
      </button>
    </div>
  );
}
