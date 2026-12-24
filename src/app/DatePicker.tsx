import { useState } from "react";
import { useApp } from "./AppContext";
import type { Task } from "./types";
import { formatMonth, isoDay, parseDay, today } from "./utils";

export function DatePicker({ task, onClose }: { task: Task; onClose: () => void }) {
  const { saveTask } = useApp();
  const [tab, setTab] = useState<"start" | "due">("due");
  const [month, setMonth] = useState(() => parseDay(task.dueDate || task.assignedDate || today()));
  const selected = tab === "start" ? task.assignedDate : task.dueDate;
  const offset = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= days ? isoDay(new Date(month.getFullYear(), month.getMonth(), day)) : "";
  });
  const save = (value: string) => {
    const patch: Partial<Task> = tab === "start" ? { assignedDate: value } : { dueDate: value };
    const { assignedDate, dueDate } = { ...task, ...patch };
    if (assignedDate && dueDate && dueDate < assignedDate) Object.assign(patch, { assignedDate: value, dueDate: value }); // never due before it starts
    if (task.repeat && !assignedDate && !dueDate) patch.repeat = ""; // nothing left to repeat from
    saveTask(task, patch);
    if (tab === "start" && value) setTab("due");
    else onClose();
  };
  const shift = (amount: number) => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + amount, 1));
  return (
    <div className="task-date-picker" onClick={(event) => event.stopPropagation()}>
      <div className="date-picker-tabs">
        <button className={tab === "start" ? "active" : ""} type="button" onClick={() => setTab("start")}>
          Start date
        </button>
        <button className={tab === "due" ? "active" : ""} type="button" onClick={() => setTab("due")}>
          Due date
        </button>
      </div>
      <div className="date-picker-month">
        <button type="button" onClick={() => shift(-1)} aria-label="Previous month">
          ‹
        </button>
        <strong>{formatMonth(isoDay(month))}</strong>
        <button type="button" onClick={() => shift(1)} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="date-picker-weekdays">
        {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => (
          <span key={`${day}-${index}`}>{day}</span>
        ))}
      </div>
      <div className="date-picker-days">
        {cells.map((value, index) => (
          <button
            className={value && value === selected ? "selected" : ""}
            type="button"
            key={`${value}-${index}`}
            disabled={!value}
            onClick={() => save(value)}
          >
            {value ? Number(value.slice(-2)) : ""}
          </button>
        ))}
      </div>
      <div className="date-picker-footer">
        <button type="button" onClick={() => save("")}>
          Clear
        </button>
      </div>
    </div>
  );
}
