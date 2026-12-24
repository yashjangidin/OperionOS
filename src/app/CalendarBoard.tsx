import { useState } from "react";
import { useApp } from "./AppContext";
import type { Task } from "./types";
import { addDays, deadlineGradient, formatDate, formatMonth, today, weekDays, weekSpan } from "./utils";

export function CalendarBoard({ tasks }: { tasks: Task[] }) {
  const { lookup, openTask } = useApp();
  const [anchor, setAnchor] = useState(today);
  const [count, setCount] = useState(7);
  const days = weekDays(anchor, count);
  const columns = `repeat(${count}, minmax(${count === 7 ? 132 : 38}px, 1fr))`;
  const bars = tasks.flatMap((task) => {
    const span = weekSpan(task, days);
    return span ? [{ task, span }] : [];
  });
  return (
    <section className="panel week-calendar-panel">
      <div className="calendar-toolbar">
        <div className="calendar-month">
          <button type="button" aria-label="Earlier" onClick={() => setAnchor((day) => addDays(day, -count))}>
            ‹
          </button>
          <button type="button" onClick={() => setAnchor(today())}>
            Today
          </button>
          <button type="button" aria-label="Later" onClick={() => setAnchor((day) => addDays(day, count))}>
            ›
          </button>
          <strong>{formatMonth(days[0].iso)}</strong>
        </div>
        <div className="calendar-tools">
          <select aria-label="Time range" value={count} onChange={(event) => setCount(Number(event.target.value))}>
            <option value={7}>Week</option>
            <option value={42}>Timeline, 6 weeks</option>
          </select>
          <span>No date ({tasks.filter((task) => !task.dueDate).length})</span>
        </div>
      </div>
      <div className={`calendar-wrap week-calendar ${count === 7 ? "" : "timeline"}`}>
        <div className="week-header" style={{ gridTemplateColumns: columns }}>
          {days.map((day) => (
            <div className={`week-day-head ${day.iso === today() ? "today" : ""}`} key={day.iso}>
              <strong>{count === 7 ? day.label : day.label[0]}</strong>
              <span>{count === 7 || day.iso.endsWith("-01") || day === days[0] ? day.shortDate : Number(day.iso.slice(-2))}</span>
            </div>
          ))}
        </div>
        {/* One row per task; the last row fills the rest so the day columns reach the bottom. */}
        <div className="week-body" style={{ gridTemplateColumns: columns, gridTemplateRows: `${"60px ".repeat(bars.length)}1fr` }}>
          {days.map((day, index) => (
            <div className="week-day-cell" key={day.iso} style={{ gridColumn: index + 1 }} />
          ))}
          {bars.map(({ task, span }, index) => {
            const names = task.employeeIds.map((personId) => lookup.get(personId)?.name).filter(Boolean).join(", ");
            return (
              <div
                className="week-task-bar"
                key={task.id}
                role="button"
                tabIndex={0}
                style={{
                  gridRow: index + 1,
                  gridColumn: `${span.first + 1} / ${span.last + 2}`,
                  background: deadlineGradient(task),
                  cursor: "pointer",
                }}
                title={`${task.title} · ${names || "Unassigned"}`}
                onClick={() => openTask(task.id)}
                onKeyDown={(event) => event.key === "Enter" && openTask(task.id)}
              >
                <span>{task.title}</span>
                <small>
                  {formatDate(task.assignedDate)} - {formatDate(task.dueDate)}
                </small>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
