import { useState } from "react";
import { useApp } from "./AppContext";
import { StageDot } from "./pickers";
import { dragTask, droppedTask } from "./TaskTable";
import type { Project, Task } from "./types";
import { usePhone } from "./ui";
import { addDays, addMonth, canEditTask, deadlineTone, formatDate, formatMonth, today, weekDays, weekSpan } from "./utils";
import { daysBetween, stageOf } from "./work";

type Range = "month" | "week" | "day";
export function CalendarBoard({ tasks, project }: { tasks: Task[]; project?: Project }) {
  const { user, workspace, projects, manager, lookup, openTask, open, saveTask } = useApp();
  const [anchor, setAnchor] = useState(today);
  const [range, setRange] = useState<Range>("month");
  const [over, setOver] = useState("");
  const phone = usePhone() > 0;
  const shift = (by: number) => setAnchor((day) => (range === "month" ? addMonth(`${day.slice(0, 8)}01`, by) : addDays(day, by * (range === "week" ? 7 : 1))));
  const first = `${anchor.slice(0, 8)}01`;
  const days = range === "month" ? weekDays(first, 42) : weekDays(anchor).filter((day) => range === "week" || day.iso === anchor);
  const cells = range === "month" && days[35].iso.slice(0, 7) !== anchor.slice(0, 7) ? days.slice(0, 35) : days;
  const bars = range === "month" ? [] : tasks.flatMap((task) => {
    const span = weekSpan(task, days);
    return span ? [{ task, span }] : [];
  });
  const columns = `repeat(${days.length}, minmax(132px, 1fr))`;
  // Moving a task keeps its length: the start moves by as many days as the due date.
  const drop = (task: Task | undefined, day: string) => {
    if (!task || task.dueDate === day || !canEditTask(user, task, workspace.employerId)) return;
    const by = task.dueDate ? daysBetween(task.dueDate, day) : 0;
    saveTask(task, { dueDate: day, assignedDate: task.assignedDate && (task.dueDate ? addDays(task.assignedDate, by) : task.assignedDate > day ? day : task.assignedDate) });
  };
  const undated = tasks.filter((task) => !task.dueDate && task.status !== "completed");
  const stage = (task: Task) => <StageDot stage={stageOf(task, projects.find((item) => item.id === task.projectId))} />;
  // The phone has no room for seven columns of names: a month of dots, and the chosen day (or the whole week) as a list.
  const agenda = (range === "month" ? [anchor] : days.map((day) => day.iso)).map((iso) => {
    const own = tasks.filter((task) => task.dueDate === iso || (range !== "month" && task.dueDate && task.assignedDate && task.assignedDate <= iso && iso <= task.dueDate));
    return (
      <section key={iso}>
        <h4 className={iso === today() ? "now" : ""}>
          {formatDate(iso)}
          {iso === today() && ", today"}
          {manager && project && !project.archived && (
            <button className="link-button" type="button" aria-label={`Add a task due ${formatDate(iso)}`} onClick={() => open({ kind: "task", projectId: project.id, dueDate: iso })}>
              + Add
            </button>
          )}
        </h4>
        {own.map((task) => (
          <button className={`month-task ${deadlineTone(task)}`} type="button" key={task.id} onClick={() => openTask(task.id)}>
            {stage(task)}
            <span>{task.title}</span>
          </button>
        ))}
        {!own.length && <p className="muted">Nothing due.</p>}
      </section>
    );
  });
  return (
    <section className="panel week-calendar-panel">
      <div className="calendar-toolbar">
        <div className="calendar-month">
          <button type="button" aria-label="Earlier" onClick={() => shift(-1)}>
            ‹
          </button>
          <button type="button" onClick={() => setAnchor(today())}>
            Today
          </button>
          <button type="button" aria-label="Later" onClick={() => shift(1)}>
            ›
          </button>
          <strong>{range === "day" ? formatDate(anchor) : formatMonth(anchor)}</strong>
        </div>
        <div className="calendar-tools">
          <select aria-label="Time range" value={range} onChange={(event) => setRange(event.target.value as Range)}>
            <option value="month">Month</option>
            <option value="week">Week</option>
            <option value="day">Day</option>
          </select>
        </div>
      </div>
      {phone ? (
        <>
          {range === "month" && (
            <div className="month-grid">
              {weekDays(anchor).map((day) => (
                <strong key={day.label}>{day.label}</strong>
              ))}
              {cells.map(({ iso }) => {
                const own = tasks.filter((task) => task.dueDate === iso);
                return (
                  <button
                    className={`month-cell ${iso === today() ? "today" : ""} ${iso.slice(0, 7) === anchor.slice(0, 7) ? "" : "other"} ${iso === anchor ? "over" : ""}`}
                    type="button"
                    key={iso}
                    aria-pressed={iso === anchor}
                    aria-label={`${formatDate(iso)}, ${own.length} due`}
                    onClick={() => setAnchor(iso)}
                  >
                    <span>{Number(iso.slice(-2))}</span>
                    {own.length > 0 && (own.length > 2 ? <small className={own.some((task) => deadlineTone(task) === "late") ? "overdue" : ""}>{own.length}</small> : <span className="dots">{own.map((task) => <i className={deadlineTone(task)} key={task.id} />)}</span>)}
                  </button>
                );
              })}
            </div>
          )}
          <div className="agenda">{agenda}</div>
        </>
      ) : range === "month" ? (
        <div className="calendar-wrap">
          <div className="month-grid">
            {weekDays(anchor).map((day) => (
              <strong key={day.label}>{day.label}</strong>
            ))}
            {cells.map(({ iso }) => {
              const own = tasks.filter((task) => task.dueDate === iso);
              return (
                <div
                  className={`month-cell ${iso === today() ? "today" : ""} ${iso.slice(0, 7) === anchor.slice(0, 7) ? "" : "other"} ${over === iso ? "over" : ""}`}
                  key={iso}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setOver(iso);
                  }}
                  onDragLeave={() => setOver("")}
                  onDrop={(event) => {
                    setOver("");
                    drop(droppedTask(event, tasks).task, iso);
                  }}
                >
                  <span>
                    {Number(iso.slice(-2))}
                    {manager && project && !project.archived && (
                      <button type="button" aria-label={`Add a task due ${formatDate(iso)}`} title="Add a task" onClick={() => open({ kind: "task", projectId: project.id, dueDate: iso })}>
                        +
                      </button>
                    )}
                  </span>
                  {own.slice(0, 4).map((task) => (
                    <button className={`month-task ${deadlineTone(task)}`} type="button" title={task.title} key={task.id} draggable={canEditTask(user, task, workspace.employerId)} onDragStart={(event) => dragTask(event, task, iso)} onClick={() => openTask(task.id)}>
                      {stage(task)}
                      <span>{task.title}</span>
                    </button>
                  ))}
                  {own.length > 4 && (
                    <button className="link-button" type="button" onClick={() => { setAnchor(iso); setRange("day"); }}>
                      {own.length - 4} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="calendar-wrap week-calendar">
          <div className={`week-header ${range}`} style={{ gridTemplateColumns: columns }}>
            {days.map((day) => (
              <div className={`week-day-head ${day.iso === today() ? "today" : ""}`} key={day.iso}>
                <strong>{day.label}</strong>
                <span>{day.shortDate}</span>
              </div>
            ))}
          </div>
          {/* One row per task; the last row fills the rest so the day columns reach the bottom. */}
          <div className={`week-body ${range}`} style={{ gridTemplateColumns: columns, gridTemplateRows: `${"60px ".repeat(bars.length)}1fr` }}>
            {days.map((day, index) => (
              <div className="week-day-cell" key={day.iso} style={{ gridColumn: index + 1 }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(droppedTask(event, tasks).task, day.iso)} />
            ))}
            {bars.map(({ task, span }, index) => (
              <button
                className={`week-task-bar ${deadlineTone(task)}`}
                key={task.id}
                type="button"
                draggable={canEditTask(user, task, workspace.employerId)}
                onDragStart={(event) => dragTask(event, task, "")}
                style={{ gridRow: index + 1, gridColumn: `${span.first + 1} / ${span.last + 2}` }}
                title={`${task.title} · ${task.employeeIds.map((personId) => lookup.get(personId)?.name).filter(Boolean).join(", ") || "Unassigned"}`}
                onClick={() => openTask(task.id)}
              >
                <span>{task.title}</span>
                <small>
                  {formatDate(task.assignedDate)} - {formatDate(task.dueDate)}
                </small>
              </button>
            ))}
          </div>
        </div>
      )}
      {undated.length > 0 && (
        <div className="undated">
          <strong>No date ({undated.length})</strong>
          {undated.slice(0, 30).map((task) => (
            <button className="month-task track" type="button" key={task.id} draggable={canEditTask(user, task, workspace.employerId)} onDragStart={(event) => dragTask(event, task, "")} onClick={() => openTask(task.id)}>
              <span>{task.title}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
