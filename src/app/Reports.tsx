import { Download, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteTime, watchTime } from "../services/workspace";
import { useApp } from "./AppContext";
import { routeHash } from "./route";
import type { Task, TimeEntry } from "./types";
import { download, Loading, Meter, PageHead, useWatch } from "./ui";
import { useProgress } from "./useProgress";
import { addDays, csv, formatDate, hours, isOverdue, isoDay, statusLabel, today } from "./utils";

const RANGES = [7, 30, 90, 365];
const total = (entries: TimeEntry[]) => entries.reduce((sum, entry) => sum + entry.minutes, 0);

function useTime(everyone: boolean, days: number) {
  const { who } = useApp();
  const from = addDays(today(), 1 - days);
  return useWatch<TimeEntry[]>((onData, onError) => watchTime(who, everyone, from, onData, onError), `${everyone}/${from}`);
}
function RangeSelect({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  return (
    <select aria-label="Period" value={days} onChange={(event) => onChange(Number(event.target.value))}>
      {RANGES.map((range) => (
        <option value={range} key={range}>
          Last {range} days
        </option>
      ))}
    </select>
  );
}

export default function Reports() {
  const { tasks: all, projects, members, lookup, nameOf, loadOlder, workspace } = useApp();
  const [days, setDays] = useState(30);
  const { data: time, error } = useTime(true, days);
  const from = addDays(today(), 1 - days);
  const tasks = all.filter((task) => !task.isPrivate);
  // Work finished before completion times were recorded has no known day, so it is left out.
  const finished = (task: Task) => task.status === "completed" && Boolean(task.completedAt) && isoDay(new Date(task.completedAt ?? 0)) >= from;
  const open = tasks.filter((task) => task.status !== "completed");
  const done = tasks.filter(finished);
  // On time = finished on or before the due date. Tasks without a due date are left out.
  const dated = done.filter((task) => task.dueDate && task.completedAt);
  const onTime = dated.filter((task) => isoDay(new Date(task.completedAt ?? 0)) <= task.dueDate).length;
  const ids = [...new Set([workspace.employerId, ...members.map((member) => member.id), ...open.flatMap((task) => task.employeeIds), ...(time ?? []).map((entry) => entry.by)])];
  const people = ids
    .map((id) => {
      const own = open.filter((task) => task.employeeIds.includes(id));
      return { id, name: nameOf(id), open: own.length, late: own.filter(isOverdue).length, done: done.filter((task) => task.employeeIds.includes(id)).length, minutes: total((time ?? []).filter((entry) => entry.by === id)) };
    })
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  const most = Math.max(1, ...people.map((person) => person.open));
  const active = projects.filter((project) => !project.archived);
  const progress = useProgress(active);
  const work = active.map((project) => {
      const own = open.filter((task) => task.projectId === project.id);
      return { project, ...progress(project.id), late: own.filter(isOverdue).length, minutes: total((time ?? []).filter((entry) => entry.projectId === project.id)) };
    });
  const saveTasks = () =>
    download(
      `tasks-${today()}.csv`,
      "text/csv",
      csv([
        ["Task", "Project", "Client", "People", "Status", "Priority", "Start", "Due", "Completed", "Tags"],
        ...tasks.map((task) => {
          const project = projects.find((item) => item.id === task.projectId);
          return [task.title, project?.name ?? "", project?.clientName ?? "", task.employeeIds.map(nameOf).join("; "), statusLabel(task.status), task.priority, task.assignedDate, task.dueDate, task.completedAt ? isoDay(new Date(task.completedAt)) : "", (task.tags ?? []).join("; ")];
        }),
      ]),
    );
  const saveTime = () =>
    download(
      `time-${today()}.csv`,
      "text/csv",
      csv([["Day", "Person", "Project", "Task", "Minutes", "Note"], ...(time ?? []).map((entry) => [entry.date, nameOf(entry.by), projects.find((item) => item.id === entry.projectId)?.name ?? "", entry.taskTitle, entry.minutes, entry.note])]),
    );
  return (
    <>
      <PageHead title="Reports">
        <RangeSelect days={days} onChange={setDays} />
        <button className="secondary-button" type="button" onClick={saveTasks}>
          <Download size={16} />
          Tasks
        </button>
        <button className="secondary-button" type="button" onClick={saveTime} disabled={!time?.length}>
          <Download size={16} />
          Time
        </button>
      </PageHead>
      {loadOlder && (
        <div className="banner">
          Completed work and the task file include only the newest completed tasks.{" "}
          <button className="link-button" type="button" onClick={loadOlder}>
            Load older ones
          </button>
        </div>
      )}
      <dl className="stats">
        <div>
          <dt>Open now</dt>
          <dd>{open.length}</dd>
        </div>
        <div>
          <dt>Overdue now</dt>
          <dd>{open.filter(isOverdue).length}</dd>
        </div>
        <div>
          <dt>Waiting for approval</dt>
          <dd>{open.filter((task) => task.status === "review").length}</dd>
        </div>
        <div>
          <dt>Completed</dt>
          <dd>{done.length}</dd>
        </div>
        <div>
          <dt>Finished on time</dt>
          <dd>{dated.length ? `${Math.round((onTime / dated.length) * 100)}%` : "–"}</dd>
        </div>
        <div>
          <dt>Time logged</dt>
          <dd>{time ? hours(total(time)) : "…"}</dd>
        </div>
      </dl>
      {error && <Loading error={error} />}
      <h3>People</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Open work</th>
              <th className="number">Overdue</th>
              <th className="number">Completed</th>
              <th className="number">Time</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr key={person.id}>
                <td>
                  <a href={routeHash({ page: "team", id: person.id })}>{person.name}</a>
                  {lookup.get(person.id)?.active === false && " (no access)"}
                </td>
                <td data-label="Open work">
                  <span className="meter-cell">
                    <Meter value={person.open / most} label={`Open work of ${person.name}`} />
                    {person.open}
                  </span>
                </td>
                <td className="number" data-label="Overdue">{person.late}</td>
                <td className="number" data-label="Completed">{person.done}</td>
                <td className="number" data-label="Time">{person.minutes ? hours(person.minutes) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Projects</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Project</th>
              <th>Client</th>
              <th>Done, all time</th>
              <th className="number">Overdue</th>
              <th className="number">Due</th>
              <th className="number">Time</th>
            </tr>
          </thead>
          <tbody>
            {work.map((row) => (
              <tr key={row.project.id}>
                <td>
                  <a href={`#/project/${row.project.id}`}>{row.project.name}</a>
                </td>
                <td data-label="Client">{row.project.clientName || "–"}</td>
                <td data-label="Done">
                  <span className="meter-cell">
                    <Meter value={row.total ? row.done / row.total : 0} label={`${row.project.name} progress`} />
                    {row.done}/{row.total}
                  </span>
                </td>
                <td className="number" data-label="Overdue">{row.late}</td>
                <td className="number" data-label="Due">{row.project.dueDate ? formatDate(row.project.dueDate) : "–"}</td>
                <td className="number" data-label="Time">{row.minutes ? hours(row.minutes) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Time() {
  const { user, who, owner, manager, nameOf, projects, openTask, confirm, run } = useApp();
  const [everyone, setEveryone] = useState(false);
  const [days, setDays] = useState(30);
  const { data: entries, error } = useTime(everyone, days);
  return (
    <>
      <PageHead title="Time" note={entries ? `${hours(total(entries))} in the last ${days} days` : undefined}>
        <RangeSelect days={days} onChange={setDays} />
        {manager && (
          <label className="check">
            <input type="checkbox" checked={everyone} onChange={(event) => setEveryone(event.target.checked)} />
            Whole team
          </label>
        )}
      </PageHead>
      {!entries ? (
        <Loading error={error} />
      ) : entries.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Day</th>
                {everyone && <th>Person</th>}
                <th>Task</th>
                <th>Project</th>
                <th>Note</th>
                <th className="number">Time</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDate(entry.date)}</td>
                  {everyone && <td data-label="Person">{nameOf(entry.by)}</td>}
                  <td data-label="Task">
                    <button className="link-button" type="button" onClick={() => openTask(entry.taskId)}>
                      {entry.taskTitle}
                    </button>
                  </td>
                  <td data-label="Project">{projects.find((project) => project.id === entry.projectId)?.name ?? "–"}</td>
                  <td data-label="Note">{entry.note}</td>
                  <td className="number" data-label="Time">{hours(entry.minutes)}</td>
                  <td className="row-buttons">
                    {(owner || entry.by === user.id) && (
                      <button type="button" aria-label={`Delete ${hours(entry.minutes)} on ${entry.taskTitle}`} title="Delete" onClick={() => confirm("Delete time", `Delete ${hours(entry.minutes)} on ${entry.taskTitle}?`, () => run(deleteTime(who, entry.id), "Time deleted."))}>
                        <Trash2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">No time logged. Open one of your tasks and use Log time.</div>
      )}
    </>
  );
}
