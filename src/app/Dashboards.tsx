import { ArrowLeft, ArrowRight, Maximize2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { changeItem, deleteItem, saveItem, watchItems, watchTime } from "../services/workspace";
import { useApp } from "./AppContext";
import { useGoals } from "./Goals";
import { go, routeHash } from "./route";
import { TaskTable } from "./TaskTable";
import type { Card, Dashboard, Project, Task, TimeEntry } from "./types";
import { Loading, Meter, Modal, PageHead, RichText, useSubmit, useWatch } from "./ui";
import { addDays, COLUMNS, field, formatDate, hours, isOverdue, isoDay, newId, parseDay, plural, sortByDueDate, today } from "./utils";
import { columnsFor, daysBetween, goalProgress, PRIORITIES, stageOf } from "./work";

const CARDS: Record<string, string> = {
  open: "Number: open tasks",
  late: "Number: overdue",
  done: "Number: finished in 30 days",
  review: "Number: waiting for approval",
  free: "Number: nobody assigned",
  points: "Number: points open",
  status: "Chart: tasks by status",
  people: "Chart: open work by person",
  priority: "Chart: open work by priority",
  project: "Chart: open work by project",
  weekly: "Chart: finished per week",
  burndown: "Chart: burndown of a project or sprint",
  time: "Chart: time by person, 30 days",
  next: "List: next due",
  overdue: "List: overdue",
  goals: "Goals",
  text: "Note",
};
const STARTER = ["open", "late", "done", "review", "status", "people", "weekly", "next"];

export default function Dashboards({ id }: { id: string }) {
  const { who, manager, run, confirm } = useApp();
  const { data, error } = useWatch<Dashboard[]>((onData, onError) => watchItems<Dashboard>(who.ws, "dashboards", onData, onError), "dashboards");
  const [adding, setAdding] = useState<"dashboard" | "card" | null>(null);
  if (!data) return <Loading error={error} />;
  const board = data.find((item) => item.id === id);
  const saveCards = (cards: Card[]) => board && run(changeItem(who, "dashboards", board.id, { cards }));
  if (board)
    return (
      <>
        <p className="crumb">
          <a href={routeHash({ page: "dashboards" })}>Dashboards</a>
        </p>
        <PageHead title={board.name}>
          {manager && (
            <>
              <button className="primary-button" type="button" disabled={board.cards.length >= 40} onClick={() => setAdding("card")}>
                <Plus size={16} />
                Add card
              </button>
              <button
                className="icon-button"
                type="button"
                aria-label="Delete dashboard"
                title="Delete dashboard"
                onClick={() =>
                  confirm("Delete dashboard", `Delete ${board.name}? The tasks stay.`, () => {
                    go({ page: "dashboards" });
                    run(deleteItem(who, "dashboards", board.id), "Dashboard deleted.");
                  })
                }
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </PageHead>
        <div className="dash">
          {board.cards.map((card, index) => {
            const swap = (other: number) => saveCards(board.cards.map((item, at) => (at === index ? board.cards[other] : at === other ? card : item)));
            return (
              <section className={`card dash-card ${card.wide ? "wide" : ""} ${CARDS[card.kind]?.startsWith("Number") ? "small" : ""}`} key={card.id}>
                <div className="dash-head">
                  <h3>{card.title}</h3>
                  {manager && (
                    <span className="dash-tools">
                      <button className="row-action" type="button" aria-label={`Move ${card.title} earlier`} disabled={!index} onClick={() => swap(index - 1)}>
                        <ArrowLeft size={14} />
                      </button>
                      <button className="row-action" type="button" aria-label={`Move ${card.title} later`} disabled={index === board.cards.length - 1} onClick={() => swap(index + 1)}>
                        <ArrowRight size={14} />
                      </button>
                      <button className="row-action" type="button" aria-label={`Make ${card.title} ${card.wide ? "narrower" : "wider"}`} onClick={() => saveCards(board.cards.map((item) => (item.id === card.id ? { ...item, wide: !item.wide } : item)))}>
                        <Maximize2 size={14} />
                      </button>
                      <button className="row-action" type="button" aria-label={`Remove ${card.title}`} onClick={() => saveCards(board.cards.filter((item) => item.id !== card.id))}>
                        <Trash2 size={14} />
                      </button>
                    </span>
                  )}
                </div>
                <CardBody card={card} />
              </section>
            );
          })}
        </div>
        {!board.cards.length && <div className="empty-state">Add the first card.</div>}
        {adding === "card" && (
          <Modal title="Add card" onClose={() => setAdding(null)}>
            <CardForm
              onSave={async (card) => {
                await changeItem(who, "dashboards", board.id, { cards: [...board.cards, card] });
                setAdding(null);
              }}
            />
          </Modal>
        )}
      </>
    );
  return (
    <>
      <PageHead title="Dashboards" note={id ? "That dashboard does not exist any more." : "Numbers and charts of the work, live."}>
        {manager && (
          <button className="primary-button" type="button" onClick={() => setAdding("dashboard")}>
            <Plus size={16} />
            New dashboard
          </button>
        )}
      </PageHead>
      {data.length ? (
        <div className="card-grid">
          {data.map((item) => (
            <a className="item-card" href={routeHash({ page: "dashboards", id: item.id })} key={item.id}>
              <strong>{item.name}</strong>
              <small>{plural(item.cards.length, "card")}</small>
            </a>
          ))}
        </div>
      ) : (
        <div className="empty-state">No dashboards yet.</div>
      )}
      {adding === "dashboard" && (
        <Modal title="New dashboard" onClose={() => setAdding(null)}>
          <DashboardForm />
        </Modal>
      )}
    </>
  );
}

function DashboardForm() {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    const id = newId();
    const cards = form.get("starter") === "on" ? STARTER.map((kind) => ({ id: newId(), kind, title: CARDS[kind].replace(/^\w+: /, "").replace(/^./, (letter) => letter.toUpperCase()), projectId: "" })) : [];
    await saveItem(who, "dashboards", { id, name, cards, createdAt: Date.now() } as Dashboard);
    go({ page: "dashboards", id });
  }, "Could not save the dashboard.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="name" placeholder="Dashboard name" aria-label="Dashboard name" maxLength={80} required />
      <label className="check">
        <input name="starter" type="checkbox" defaultChecked />
        Start with the usual cards
      </label>
      {error}
      <button className="primary-button" type="submit" disabled={busy}>
        Create dashboard
      </button>
    </form>
  );
}

function CardForm({ onSave }: { onSave: (card: Card) => Promise<void> }) {
  const { projects } = useApp();
  const [kind, setKind] = useState("open");
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const projectId = field(form, "projectId");
    if (kind === "burndown" && !projectId) throw new Error("Choose the project for the burndown.");
    const text = field(form, "text");
    await onSave({ id: newId(), kind, projectId, title: field(form, "title") || CARDS[kind].replace(/^\w+: /, "").replace(/^./, (letter) => letter.toUpperCase()), ...(kind === "text" ? { text } : {}) });
  }, "Could not add the card.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <label>
        What it shows
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          {Object.entries(CARDS).map(([key, name]) => (
            <option value={key} key={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {!["text", "goals"].includes(kind) && (
        <label>
          Work of
          <select name="projectId" defaultValue="">
            <option value="">Every project</option>
            {projects
              .filter((project) => !project.archived)
              .map((project) => (
                <option value={project.id} key={project.id}>
                  {project.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <input name="title" placeholder="Title (optional)" aria-label="Title" maxLength={80} />
      {kind === "text" && <textarea name="text" placeholder="Your note" aria-label="Note" rows={5} maxLength={5000} />}
      {error}
      <button className="primary-button" type="submit" disabled={busy}>
        Add card
      </button>
    </form>
  );
}

function CardBody({ card }: { card: Card }) {
  const { tasks: all, projects, nameOf, manager } = useApp();
  const project = projects.find((item) => item.id === card.projectId);
  const tasks = all.filter((task) => !task.isPrivate && (!card.projectId || task.projectId === card.projectId));
  const open = tasks.filter((task) => task.status !== "completed");
  const since = addDays(today(), -30);
  const doneOn = (task: Task) => (task.completedAt ? isoDay(new Date(task.completedAt)) : "");
  const count = (value: number, bad = false) => <strong className={`dash-number ${bad && value ? "overdue" : ""}`}>{value.toLocaleString("en-IN")}</strong>;
  switch (card.kind) {
    case "open":
      return count(open.length);
    case "late":
      return count(open.filter(isOverdue).length, true);
    case "done":
      return count(tasks.filter((task) => task.status === "completed" && doneOn(task) >= since).length);
    case "review":
      return count(open.filter((task) => task.status === "review").length);
    case "free":
      return count(open.filter((task) => !task.employeeIds.length).length, true);
    case "points":
      return count(open.reduce((sum, task) => sum + (task.points ?? 0), 0));
    case "status":
      return <Bars rows={project ? columnsFor(tasks, project).map((stage) => ({ name: stage.name, value: tasks.filter((task) => stageOf(task, project).id === stage.id).length })) : COLUMNS.map((column) => ({ name: column.title, value: tasks.filter((task) => task.status === column.status).length }))} />;
    case "priority":
      return <Bars rows={PRIORITIES.map((priority) => ({ name: priority[0].toUpperCase() + priority.slice(1), value: open.filter((task) => task.priority === priority).length }))} />;
    case "people": {
      const ids = [...new Set(open.flatMap((task) => task.employeeIds))];
      return <Bars rows={ids.map((id) => ({ name: nameOf(id), value: open.filter((task) => task.employeeIds.includes(id)).length })).sort((a, b) => b.value - a.value).slice(0, 12)} />;
    }
    case "project":
      return <Bars rows={projects.map((item) => ({ name: item.name, value: open.filter((task) => task.projectId === item.id).length })).filter((row) => row.value).sort((a, b) => b.value - a.value).slice(0, 12)} />;
    case "weekly": {
      const monday = addDays(today(), -((parseDay(today()).getDay() + 6) % 7));
      const weeks = Array.from({ length: 8 }, (_, index) => addDays(monday, (index - 7) * 7));
      return <Columns rows={weeks.map((week) => ({ name: formatDate(week), value: tasks.filter((task) => task.status === "completed" && doneOn(task) >= week && doneOn(task) < addDays(week, 7)).length }))} label="Tasks finished in the week starting" />;
    }
    case "burndown":
      return project ? <Burndown project={project} tasks={tasks} /> : <p className="muted">This project does not exist any more.</p>;
    case "time":
      return manager ? <TimeBars projectId={card.projectId} since={since} /> : <p className="muted">Only managers see the time of the team.</p>;
    case "next":
      return <TaskTable showProject columns={["people", "due"]} groups={[{ id: card.id, name: "Next due", tasks: sortByDueDate(open.filter((task) => task.dueDate >= today())).slice(0, 8), empty: "Nothing due." }]} />;
    case "overdue":
      return <TaskTable showProject columns={["people", "due"]} groups={[{ id: card.id, name: "Overdue", tasks: sortByDueDate(open.filter(isOverdue)).slice(0, 8), empty: "Nothing is late." }]} />;
    case "goals":
      return <GoalBars />;
    default:
      return <RichText text={card.text ?? ""} />;
  }
}

type Row = { name: string; value: number; text?: string };
// One measure, one colour; every bar carries its own number.
function Bars({ rows }: { rows: Row[] }) {
  const most = Math.max(1, ...rows.map((row) => row.value));
  if (!rows.length) return <p className="muted">Nothing to show yet.</p>;
  return (
    <ul className="bars">
      {rows.map((row) => (
        <li key={row.name} title={`${row.name}: ${row.text ?? row.value}`}>
          <span>{row.name}</span>
          <i>
            <b style={{ width: `${(row.value / most) * 100}%` }} />
          </i>
          <strong>{row.text ?? row.value}</strong>
        </li>
      ))}
    </ul>
  );
}
function Columns({ rows, label }: { rows: Row[]; label: string }) {
  const most = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ul className="columns">
      {rows.map((row) => (
        <li key={row.name} title={`${label} ${row.name}: ${row.value}`}>
          <strong>{row.value}</strong>
          <i style={{ height: `${(row.value / most) * 120}px` }} />
          <small>{row.name}</small>
        </li>
      ))}
    </ul>
  );
}

function Burndown({ project, tasks }: { project: Project; tasks: Task[] }) {
  const [at, setAt] = useState<number | null>(null);
  const first = project.sprint?.start || isoDay(new Date(Math.min(project.createdAt, ...tasks.map((task) => task.createdAt))));
  const last = project.sprint?.end || project.dueDate || addDays(today(), 7);
  const length = Math.min(120, Math.max(1, daysBetween(first, last)));
  const days = Array.from({ length: length + 1 }, (_, index) => addDays(first, index));
  const usePoints = tasks.some((task) => task.points);
  const weight = (task: Task) => (usePoints ? (task.points ?? 0) : 1);
  const left = (day: string) => tasks.filter((task) => isoDay(new Date(task.createdAt)) <= (day < first ? first : day) && !(task.status === "completed" && task.completedAt && isoDay(new Date(task.completedAt)) <= day)).reduce((sum, task) => sum + weight(task), 0);
  const real = days.filter((day) => day <= today()).map(left);
  const top = Math.max(1, ...real);
  const [w, h] = [520, 170];
  const x = (index: number) => 34 + (index / length) * (w - 44);
  const y = (value: number) => 12 + (1 - value / top) * (h - 38);
  const word = usePoints ? "points" : "tasks";
  const shown = at ?? real.length - 1;
  if (!real.length) return <p className="muted">Starts on {formatDate(first)}.</p>;
  return (
    <div className="burndown">
      <p className="muted">
        {formatDate(days[Math.max(0, shown)])}: <strong>{`${real[shown] ?? 0} ${word} left`}</strong>
      </p>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${word} left per day`}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const index = Math.round(((((event.clientX - box.left) / box.width) * w - 34) / (w - 44)) * length);
          setAt(Math.min(real.length - 1, Math.max(0, index)));
        }}
        onPointerLeave={() => setAt(null)}
      >
        {[0, 0.5, 1].map((part) => (
          <g key={part}>
            <line className="grid" x1={34} x2={w - 10} y1={y(top * part)} y2={y(top * part)} />
            <text x={28} y={y(top * part) + 4} textAnchor="end">
              {Math.round(top * part)}
            </text>
          </g>
        ))}
        <line className="ideal" x1={x(0)} y1={y(real[0])} x2={x(length)} y2={y(0)} />
        <polyline points={real.map((value, index) => `${x(index)},${y(value)}`).join(" ")} />
        <circle cx={x(shown)} cy={y(real[shown] ?? 0)} r={5} />
        <text x={x(0)} y={h - 6}>
          {formatDate(first)}
        </text>
        <text x={x(length)} y={h - 6} textAnchor="end">
          {formatDate(days[length])}
        </text>
      </svg>
      <p className="legend">
        <span>
          <i /> Left
        </span>
        <span>
          <i className="dashed" /> Even pace
        </span>
      </p>
    </div>
  );
}

function TimeBars({ projectId, since }: { projectId: string; since: string }) {
  const { who, nameOf } = useApp();
  const { data, error } = useWatch<TimeEntry[]>((onData, onError) => watchTime(who, true, since, onData, onError), since);
  if (!data) return <Loading error={error} />;
  const own = data.filter((entry) => !projectId || entry.projectId === projectId);
  const ids = [...new Set(own.map((entry) => entry.by))];
  const rows = ids.map((id) => ({ name: nameOf(id), value: own.filter((entry) => entry.by === id).reduce((sum, entry) => sum + entry.minutes, 0) })).sort((a, b) => b.value - a.value);
  return <Bars rows={rows.map((row) => ({ ...row, text: hours(row.value) }))} />;
}

function GoalBars() {
  const { tasks } = useApp();
  const { data, error } = useGoals();
  if (!data) return <Loading error={error} />;
  if (!data.length) return <p className="muted">No goals yet.</p>;
  return (
    <>
      {data.map((goal) => (
        <a className="line-link" href={routeHash({ page: "goals", id: goal.id })} key={goal.id}>
          <span>{goal.name}</span>
          <Meter value={goalProgress(goal, tasks)} label={goal.name} />
        </a>
      ))}
    </>
  );
}
