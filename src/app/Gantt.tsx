// Work on a time axis: the project plan (Gantt), who does what when (Timeline), and hours per person per day (Workload).
import { type PointerEvent, useState } from "react";
import { useApp } from "./AppContext";
import { People, StageDot } from "./pickers";
import { TaskTable } from "./TaskTable";
import type { Project, Task } from "./types";
import { Avatar, Modal, usePhone } from "./ui";
import { addDays, canEditTask, deadlineTone, formatDate, formatMonth, hours, parseDay, sortByDueDate, today } from "./utils";
import { criticalPath, daysBetween, makesLoop, nest, stageOf } from "./work";

const ZOOM = { day: 36, week: 15, month: 5 };
const FIT = { day: 14, week: 42, month: 182 }; // days that fill the width of a phone
type Zoom = keyof typeof ZOOM;
type Span = { from: string; to: string };
const ROW = 40;
const spanOf = (task: Task): Span | null => {
  const from = task.assignedDate || task.dueDate;
  const to = task.dueDate || task.assignedDate;
  return from ? { from: from < to ? from : to, to } : null;
};

function useAxis(tasks: Task[]) {
  const phone = usePhone();
  const [zoom, setZoom] = useState<Zoom>("day");
  const [page, setPage] = useState(0); // phone: how many screens before or after today
  const spans = tasks.flatMap((task) => spanOf(task) ?? []);
  const low = spans.map((span) => span.from).concat(today()).sort()[0];
  const high = spans.map((span) => span.to).concat(addDays(today(), 28)).sort().reverse()[0];
  // Never more than two years, so one wrong date cannot make an endless chart.
  const start = phone ? addDays(today(), page * FIT[zoom] - Math.round(FIT[zoom] / 5)) : addDays(low < addDays(today(), -365) ? addDays(today(), -365) : low, -5);
  const count = phone ? FIT[zoom] : Math.min(730, daysBetween(start, high) + 15);
  const width = phone ? (phone - 35) / count : ZOOM[zoom]; // 35: the edges of the page and the card
  const days = Array.from({ length: count }, (_, index) => addDays(start, index));
  const months = days.filter((day, index) => !index || day.endsWith("-01"));
  const head = (
    <div className="axis" style={{ width: count * width }}>
      {months.map((day, index) => (
        <strong key={day} style={{ left: daysBetween(start, day) * width, width: ((months[index + 1] ? daysBetween(day, months[index + 1]) : count - daysBetween(start, day)) * width) }}>
          <span className="axis-month">{phone ? parseDay(day).toLocaleDateString("en-IN", { month: "short", year: zoom === "month" ? undefined : "numeric" }) : formatMonth(day)}</span>
        </strong>
      ))}
      {days.map((day, index) =>
        zoom === "day" || (zoom === "week" && parseDay(day).getDay() === 1) ? (
          <span className={day === today() ? "today" : ""} key={day} style={{ left: index * width, width: zoom === "day" ? width : width * 7 }}>
            {Number(day.slice(-2))}
          </span>
        ) : null,
      )}
    </div>
  );
  const tools = (
    <>
      {phone > 0 && (
        <div className="calendar-month">
          <button type="button" aria-label="Earlier" onClick={() => setPage((value) => value - 1)}>
            ‹
          </button>
          <button type="button" onClick={() => setPage(0)}>
            Today
          </button>
          <button type="button" aria-label="Later" onClick={() => setPage((value) => value + 1)}>
            ›
          </button>
        </div>
      )}
      <select
        aria-label="Zoom"
        value={zoom}
        onChange={(event) => {
          setZoom(event.target.value as Zoom);
          setPage(0);
        }}
      >
        <option value="day">Days</option>
        <option value="week">Weeks</option>
        <option value="month">Months</option>
      </select>
    </>
  );
  // The chart opens at today.
  const scroll = (box: HTMLDivElement | null) => {
    if (!box || phone || box.dataset.zoom === zoom) return;
    box.dataset.zoom = zoom;
    box.scrollLeft = Math.max(0, (daysBetween(start, today()) - 3) * width);
  };
  return { phone, start, count, width, head, tools, scroll, x: (day: string) => daysBetween(start, day) * width, style: { width: count * width, "--day": `${width * (zoom === "day" ? 1 : 7)}px`, "--first": `${zoom === "day" ? 0 : ((8 - parseDay(start).getDay()) % 7) * width}px` } as React.CSSProperties };
}
type Axis = ReturnType<typeof useAxis>;

// A bar can be moved, stretched at both ends, and joined to the task that waits for it.
function Bar({ task, axis, top = 5, critical, onLink }: { task: Task; axis: Axis; top?: number; critical?: boolean; onLink?: (other: string) => void }) {
  const { user, workspace, openTask, saveTask } = useApp();
  const [drag, setDrag] = useState<{ mode: "move" | "from" | "to" | "link"; x: number; by: number } | null>(null);
  const span = spanOf(task);
  if (!span) return null;
  const free = !axis.phone && canEditTask(user, task, workspace.employerId); // a finger that scrolls must not move work
  const { mode, by = 0 } = drag ?? {};
  const from = mode === "move" || mode === "from" ? addDays(span.from, by) : span.from;
  const to = mode === "move" || mode === "to" ? addDays(span.to, by) : span.to;
  const grab = (next: "move" | "from" | "to" | "link") => (event: PointerEvent<HTMLElement>) => {
    if (!free || event.button) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ mode: next, x: event.clientX, by: 0 });
  };
  const slide = (event: PointerEvent) => {
    if (!drag || drag.mode === "link") return;
    const next = Math.round((event.clientX - drag.x) / axis.width);
    const length = daysBetween(span.from, span.to);
    setDrag({ ...drag, by: drag.mode === "from" ? Math.min(next, length) : drag.mode === "to" ? Math.max(next, -length) : next });
  };
  const release = (event: PointerEvent) => {
    if (!drag) return;
    setDrag(null);
    if (drag.mode === "link") {
      const other = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-task]")?.dataset.task;
      if (other && other !== task.id) onLink?.(other);
    } else if (drag.by) saveTask(task, { assignedDate: drag.mode === "to" && !task.assignedDate ? span.from : drag.mode === "move" && !task.assignedDate ? "" : from, dueDate: drag.mode === "from" && !task.dueDate ? span.to : drag.mode === "move" && !task.dueDate ? "" : to });
    else if (Math.abs(event.clientX - drag.x) < 4) openTask(task.id);
  };
  const milestone = task.type === "milestone";
  return (
    <div
      className={`gantt-bar ${deadlineTone(task)} ${milestone ? "milestone" : ""} ${critical ? "critical" : ""} ${drag ? "dragging" : ""}`}
      data-task={task.id}
      style={{ left: milestone ? axis.x(to) : axis.x(from), width: milestone ? 26 : Math.max(8, (daysBetween(from, to) + 1) * axis.width - 3), top }}
      title={`${task.title}: ${formatDate(from)} to ${formatDate(to)}`}
      onPointerDown={grab("move")}
      onPointerMove={slide}
      onPointerUp={release}
      onPointerCancel={() => setDrag(null)}
    >
      <button type="button" onClick={(event) => (!free || !event.detail) && openTask(task.id)}>
        {task.title}
      </button>
      {free && !milestone && (
        <>
          <i className="grip left" onPointerDown={grab("from")} />
          <i className="grip right" onPointerDown={grab("to")} />
        </>
      )}
      {free && onLink && <i className="join" title="Drag to the task that waits for this one" onPointerDown={grab("link")} />}
    </div>
  );
}

export default function Gantt({ tasks, project }: { tasks: Task[]; project?: Project }) {
  const { user, workspace, projects, openTask, saveTask, run } = useApp();
  const [path, setPath] = useState(false);
  const axis = useAxis(tasks);
  const { top, children } = nest(tasks);
  const byStart = (list: Task[]) => [...list].sort((a, b) => (spanOf(a)?.from ?? "9999").localeCompare(spanOf(b)?.from ?? "9999"));
  const rows: { task: Task; depth: number }[] = [];
  const add = (task: Task, depth: number) => {
    rows.push({ task, depth });
    byStart(children.get(task.id) ?? []).forEach((item) => add(item, depth + 1));
  };
  const sections = project?.sections ?? [];
  byStart(top).sort((a, b) => sections.findIndex((item) => item.id === a.sectionId) - sections.findIndex((item) => item.id === b.sectionId)).forEach((task) => add(task, 0));
  const critical = path ? criticalPath(tasks) : new Set<string>();
  const at = new Map(rows.map((row, index) => [row.task.id, index]));
  const row = axis.phone ? 66 : ROW;
  const middle = axis.phone ? 49 : ROW / 2;
  const lines = rows.flatMap(({ task }, index) =>
    (task.blockedBy ?? []).flatMap((id) => {
      const from = at.get(id);
      const before = from === undefined ? null : spanOf(rows[from].task);
      const own = spanOf(task);
      if (from === undefined || !before || !own) return [];
      const x1 = axis.x(before.to) + axis.width;
      const x2 = axis.x(own.from);
      const y1 = from * row + middle;
      const y2 = index * row + middle;
      const bend = Math.max(x1 + 8, x2 - 10);
      return [{ key: `${id}${task.id}`, late: before.to >= own.from, hot: critical.has(id) && critical.has(task.id), d: x2 > x1 + 14 ? `M${x1} ${y1}H${bend}V${y2}H${x2}` : `M${x1} ${y1}h8V${(y1 + y2) / 2}H${x2 - 10}V${y2}H${x2}` }];
    }),
  );
  const link = (blocker: Task, waiting: string) => {
    const other = tasks.find((task) => task.id === waiting);
    if (!other || (other.blockedBy ?? []).includes(blocker.id)) return;
    if (!canEditTask(user, other, workspace.employerId)) return;
    if (makesLoop(other.id, blocker.id, tasks)) run(Promise.reject(new Error("These tasks would wait for each other.")));
    else saveTask(other, { blockedBy: [...(other.blockedBy ?? []), blocker.id] }, `${other.title} now waits for ${blocker.title}.`);
  };
  return (
    <section className="panel week-calendar-panel">
      <div className="calendar-toolbar">
        <label className="check">
          <input type="checkbox" checked={path} onChange={(event) => setPath(event.target.checked)} />
          Show the critical path
        </label>
        <div className="calendar-tools">{axis.tools}</div>
      </div>
      <div className="gantt" ref={axis.scroll}>
        <div className="gantt-head">
          <span className="gantt-name">Task</span>
          {axis.head}
        </div>
        <div className="gantt-body">
          {rows.map(({ task, depth }) => (
            <div className="gantt-row" key={task.id}>
              <button className="gantt-name" type="button" style={{ paddingLeft: 14 + depth * 18 }} onClick={() => openTask(task.id)}>
                <StageDot stage={stageOf(task, projects.find((item) => item.id === task.projectId))} />
                <span>{task.title}</span>
                {axis.phone ? <Dates task={task} /> : <People ids={task.employeeIds} max={2} />}
              </button>
              <div
                className="gantt-track"
                data-task={task.id}
                style={axis.style}
                onClick={(event) => {
                  if (spanOf(task) || !canEditTask(user, task, workspace.employerId)) return;
                  const day = addDays(axis.start, Math.floor((event.clientX - event.currentTarget.getBoundingClientRect().left) / axis.width));
                  saveTask(task, { assignedDate: day, dueDate: day });
                }}
              >
                {spanOf(task) ? <Bar task={task} axis={axis} critical={critical.has(task.id)} onLink={(other) => link(task, other)} /> : <small>{axis.phone ? "Tap a day to plan it" : "Click a day to plan it"}</small>}
              </div>
            </div>
          ))}
          <svg className="gantt-lines" width={axis.count * axis.width} height={rows.length * row} aria-hidden="true">
            <line className="now" x1={axis.x(today()) + axis.width / 2} x2={axis.x(today()) + axis.width / 2} y1={0} y2={rows.length * row} />
            {lines.map((line) => (
              <path d={line.d} className={line.late || line.hot ? "late" : ""} key={line.key} />
            ))}
          </svg>
        </div>
        {!rows.length && <p className="group-empty">No tasks.</p>}
      </div>
    </section>
  );
}

function Dates({ task }: { task: Task }) {
  const span = spanOf(task);
  return <small className={deadlineTone(task) === "late" ? "overdue" : ""}>{!span ? "No date" : span.from === span.to ? formatDate(span.to) : `${formatDate(span.from)} – ${formatDate(span.to)}`}</small>;
}

function usePeople(tasks: Task[]) {
  const { lookup, nameOf } = useApp();
  const ids = [...new Set(tasks.flatMap((task) => task.employeeIds))].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  return [...ids.map((id) => ({ id, name: nameOf(id), person: lookup.get(id), own: tasks.filter((task) => task.employeeIds.includes(id)) })), { id: "none", name: "Unassigned", person: undefined, own: tasks.filter((task) => !task.employeeIds.length) }].filter((row) => row.own.length);
}

export function Timeline({ tasks }: { tasks: Task[] }) {
  const axis = useAxis(tasks);
  const people = usePeople(tasks);
  const { openTask } = useApp();
  const end = addDays(axis.start, axis.count - 1);
  return (
    <section className="panel week-calendar-panel">
      <div className="calendar-toolbar">
        {!axis.phone && <span className="muted">Drag a bar to move work, or its end to make it longer.</span>}
        <div className="calendar-tools">{axis.tools}</div>
      </div>
      <div className="gantt" ref={axis.scroll}>
        <div className="gantt-head">
          <span className="gantt-name">Person</span>
          {axis.head}
        </div>
        {people.map(({ id, name, person, own }) => {
          if (axis.phone) {
            const here = sortByStart(own).filter((task) => {
              const span = spanOf(task);
              return span && span.from <= end && span.to >= axis.start;
            });
            return (
              <section key={id}>
                <h4 className="person-cell">
                  <Avatar person={person} />
                  {name}
                </h4>
                {here.map((task) => (
                  <div className="gantt-row" key={task.id}>
                    <button className="gantt-name" type="button" onClick={() => openTask(task.id)}>
                      <span>{task.title}</span>
                      <Dates task={task} />
                    </button>
                    <div className="gantt-track" style={axis.style}>
                      <Bar task={task} axis={axis} />
                    </div>
                  </div>
                ))}
                {!here.length && <p className="muted">Nothing in these days.</p>}
              </section>
            );
          }
          // Each bar goes into the first lane that is free on its days.
          const lanes: string[] = [];
          const placed = sortByStart(own).flatMap((task) => {
            const span = spanOf(task);
            if (!span) return [];
            let lane = lanes.findIndex((end) => end < span.from);
            if (lane < 0) lane = lanes.length;
            lanes[lane] = span.to;
            return [{ task, lane }];
          });
          return (
            <div className="gantt-row" key={id} style={{ height: Math.max(1, lanes.length) * 34 + 10 }}>
              <span className="gantt-name">
                <Avatar person={person} />
                <span>{name}</span>
              </span>
              <div className="gantt-track" style={axis.style}>
                {placed.map(({ task, lane }) => (
                  <Bar task={task} axis={axis} top={lane * 34 + 6} key={task.id} />
                ))}
              </div>
            </div>
          );
        })}
        {!people.length && <p className="group-empty">No tasks.</p>}
      </div>
    </section>
  );
}
const sortByStart = (tasks: Task[]) => sortByDueDate(tasks).sort((a, b) => (spanOf(a)?.from ?? "").localeCompare(spanOf(b)?.from ?? ""));

const CAPACITY = 8 * 60; // minutes of work in a day
export function Workload({ tasks }: { tasks: Task[] }) {
  const [start, setStart] = useState(() => addDays(today(), -((parseDay(today()).getDay() + 6) % 7))); // Monday
  const [open, setOpen] = useState<{ title: string; tasks: Task[] } | null>(null);
  const people = usePeople(tasks.filter((task) => task.status !== "completed"));
  const days = Array.from({ length: 14 }, (_, index) => addDays(start, index)).filter((day) => parseDay(day).getDay() % 6);
  // An estimate is spread evenly over the working days of a task.
  const share = (task: Task) => {
    const span = spanOf(task);
    if (!span) return { minutes: 0, on: () => false };
    const length = Math.min(400, daysBetween(span.from, span.to) + 1);
    const work = Array.from({ length }, (_, index) => addDays(span.from, index)).filter((day) => parseDay(day).getDay() % 6);
    const list = work.length ? work : [span.from];
    return { minutes: (task.estimate ?? 0) / list.length / Math.max(1, task.employeeIds.length), on: (day: string) => list.includes(day) };
  };
  const without = tasks.filter((task) => task.status !== "completed" && !task.estimate).length;
  return (
    <section className="panel week-calendar-panel">
      <div className="calendar-toolbar">
        <div className="calendar-month">
          <button type="button" aria-label="Earlier" onClick={() => setStart((day) => addDays(day, -7))}>
            ‹
          </button>
          <button type="button" onClick={() => setStart(addDays(today(), -((parseDay(today()).getDay() + 6) % 7)))}>
            Today
          </button>
          <button type="button" aria-label="Later" onClick={() => setStart((day) => addDays(day, 7))}>
            ›
          </button>
          <strong>{formatMonth(start)}</strong>
        </div>
        <span className="muted">{without ? `${without} open without an estimate, counted as 0h.` : "8 hours a day is full."}</span>
      </div>
      <div className="table-wrap flat">
        <table className="data-table workload">
          <thead>
            <tr>
              <th>Person</th>
              {days.map((day) => (
                <th className={day === today() ? "today" : ""} key={day}>
                  {parseDay(day).toLocaleDateString("en-IN", { weekday: "short" })} {Number(day.slice(-2))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map(({ id, name, person, own }) => {
              const shares = own.map((task) => ({ task, ...share(task) }));
              return (
                <tr key={id}>
                  <td>
                    <span className="person-cell">
                      <Avatar person={person} />
                      {name}
                    </span>
                  </td>
                  {days.map((day) => {
                    const here = shares.filter((item) => item.on(day));
                    const minutes = Math.round(here.reduce((sum, item) => sum + item.minutes, 0));
                    return (
                      <td key={day} data-label={`${parseDay(day).toLocaleDateString("en-IN", { weekday: "short" })} ${Number(day.slice(-2))}`}>
                        {here.length > 0 && (
                          <button className={`load ${minutes > CAPACITY ? "over" : ""}`} type="button" title={here.map((item) => item.task.title).join("\n")} onClick={() => setOpen({ title: `${name}, ${formatDate(day)}`, tasks: here.map((item) => item.task) })}>
                            <span style={{ height: `${Math.min(100, (minutes / CAPACITY) * 100)}%` }} />
                            <strong>{hours(minutes)}</strong>
                            <small>{here.length}</small>
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!people.length && <p className="group-empty">No open tasks.</p>}
      </div>
      {open && (
        <Modal title={open.title} className="wide" onClose={() => setOpen(null)}>
          <TaskTable showProject groups={[{ id: "day", name: "Work on this day", tasks: open.tasks }]} columns={["estimate", "due"]} />
        </Modal>
      )}
    </section>
  );
}
