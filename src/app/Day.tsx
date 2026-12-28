// The working day: plan it in the morning, say when you are stuck, wrap it up in the evening. Managers see the team's day.
import { Hand, Plus, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { addComment, notify, saveDay, setStuck, switchTimer } from "../services/workspace";
import { addTasks, newTask } from "./actions";
import { useApp } from "./AppContext";
import { type DayState, isDone, suggest, sumDay } from "./plan";
import { useNextStep } from "./Helper";
import { readLine } from "./quick";
import { routeHash } from "./route";
import type { Day, Task } from "./types";
import { Avatar, Meter, Modal, onBlank, useSubmit } from "./ui";
import { field, firstName, formatDate, hours, isOverdue, plural, statusLabel, today } from "./utils";

const dueNote = (task: Task) => (isOverdue(task) ? `Late, was due ${formatDate(task.dueDate)}` : task.dueDate === today() ? "Due today" : task.dueDate ? `Due ${formatDate(task.dueDate)}` : "No date");

export function MyDay() {
  const { user, who, workspace, days, tasks, projects, owner, open, run } = useApp();
  const day = days?.find((item) => item.by === user.id);
  const own = suggest(tasks, user.id, today());
  const [ticked, setTicked] = useState<string[] | null>(null);
  if (!days || (owner && !day?.startedAt && !own.open.length)) return null;
  const { plan, extra, done, total, stuck } = sumDay(day, tasks, user.id, today());

  if (day?.endedAt)
    return (
      <section className="card my-day">
        <div className="dash-head">
          <h3>Day closed</h3>
          <button className="link-button" type="button" onClick={() => run(saveDay(who, { endedAt: 0 }))}>
            Open it again
          </button>
        </div>
        <p className="muted">
          {plural(day.finished ?? 0, "task")} finished today. {own.open.length ? `${plural(own.open.length, "task")} waiting for another day.` : "Nothing left open."} See you tomorrow.
        </p>
      </section>
    );

  if (!day?.startedAt) {
    if (!own.open.length)
      return (
        <section className="card my-day">
          <h3>You have no open tasks</h3>
          <p className="muted">Tell your manager, so you get the next piece of work.</p>
          <button className="primary-button" type="button" onClick={() => run(Promise.all([saveDay(who, { startedAt: Date.now(), endedAt: 0, plan: [] }), notify(who, [workspace.employerId], "", "has no open tasks and can take more work")]), "Sent. Your manager knows you are free.")}>
            <Hand size={16} />
            Ask for work
          </button>
        </section>
      );
    const chosen = (ticked ?? own.picked).filter((id) => own.open.some((task) => task.id === id));
    const minutes = own.open.filter((task) => chosen.includes(task.id)).reduce((sum, task) => sum + (task.estimate ?? 0), 0);
    return (
      <section className="card my-day">
        <h3>Plan your day</h3>
        <p className="muted">Tick what you will do today. {owner ? "Your admins see it." : "Your manager sees it, so nobody has to ask."}</p>
        <div className="day-pick">
          {own.open.slice(0, 12).map((task) => (
            <label className="check" key={task.id}>
              <input type="checkbox" checked={chosen.includes(task.id)} onChange={(event) => setTicked(event.target.checked ? [...chosen, task.id] : chosen.filter((id) => id !== task.id))} />
              <span>
                <strong>{task.title}</strong>
                <small className={isOverdue(task) ? "overdue" : ""}>{[dueNote(task), projects.find((project) => project.id === task.projectId)?.name].filter(Boolean).join(" · ")}</small>
              </span>
            </label>
          ))}
        </div>
        {own.open.length > 12 && <p className="muted">The next {own.open.length - 12} are in My tasks. You can add them after you start.</p>}
        <div className="day-end">
          <button className="primary-button" type="button" disabled={!chosen.length} onClick={() => run(saveDay(who, { startedAt: Date.now(), endedAt: 0, plan: chosen.slice(0, 50) }), "Have a good day.")}>
            Start my day
          </button>
          <small className="muted">
            {plural(chosen.length, "task")}
            {minutes > 0 && `, about ${hours(minutes)}`}
          </small>
        </div>
      </section>
    );
  }

  const ids = day.plan ?? [];
  const rest = own.open.filter((task) => !ids.includes(task.id));
  return (
    <section className="card my-day">
      <div className="dash-head">
        <h3>My day</h3>
        <button className="secondary-button" type="button" onClick={() => open({ kind: "wrap" })}>
          Wrap up
        </button>
      </div>
      <div className="day-bar">
        <Meter value={total ? done / total : 0} label="My day" />
        <small>
          {done} of {total} done
        </small>
      </div>
      <ul>
        {[...plan, ...extra].map((task) => (
          <DayRow task={task} reason={stuck.find((item) => item.task === task)?.text} onRemove={ids.includes(task.id) && !isDone(task) ? () => run(saveDay(who, { plan: ids.filter((id) => id !== task.id) })) : undefined} key={task.id} />
        ))}
      </ul>
      {!total && <p className="muted">Nothing planned.</p>}
      {rest.length > 0 && ids.length < 50 && (
        <select aria-label="Add a task to my day" value="" onChange={(event) => run(saveDay(who, { plan: [...ids, event.target.value] }))}>
          <option value="">Add a task to my day</option>
          {rest.map((task) => (
            <option value={task.id} key={task.id}>
              {task.title} · {dueNote(task)}
            </option>
          ))}
        </select>
      )}
    </section>
  );
}

function DayRow({ task, reason, onRemove }: { task: Task; reason?: string; onRemove?: () => void }) {
  const { user, who, workspace, openTask, run } = useApp();
  const step = useNextStep(task);
  const [asking, setAsking] = useState(false);
  const done = isDone(task);
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = field(new FormData(event.currentTarget), "text");
    if (!text) return;
    setAsking(false);
    // The comment tells the manager and stays in the task's history.
    run(Promise.all([setStuck(who, task.id, text), addComment(who, task, `Stuck: ${text}`, { mentioned: [workspace.employerId] })]), "Sent to your manager.");
  };
  return (
    <li className={`nudge ${done ? "is-done" : reason ? "level-3" : task.status === "ongoing" ? "level-2" : ""}`}>
      <button type="button" onClick={() => openTask(task.id)}>
        <strong>{task.title}</strong>
        <small className={reason || isOverdue(task) ? "overdue" : ""}>{reason ? `Stuck: ${reason}` : done ? statusLabel(task.status) : `${statusLabel(task.status)}. ${dueNote(task)}`}</small>
      </button>
      {!done && step && (
        <button className="secondary-button" type="button" aria-label={`${step.label}: ${task.title}`} onClick={step.go}>
          {step.label}
        </button>
      )}
      {!done && !task.isPrivate && workspace.employerId !== user.id && (
        <button className="secondary-button" type="button" aria-expanded={asking} aria-label={`${reason ? "Not stuck any more" : "I am stuck"}: ${task.title}`} onClick={() => (reason ? run(setStuck(who, task.id, ""), "Good. Carry on.") : setAsking(!asking))}>
          {reason ? "Solved" : "Stuck"}
        </button>
      )}
      {onRemove && (
        <button className="icon-button" type="button" aria-label={`Take ${task.title} out of today`} title="Not today" onClick={onRemove}>
          <X size={16} />
        </button>
      )}
      {asking && !reason && (
        <form onSubmit={send}>
          <input name="text" autoFocus aria-label="What do you need?" placeholder="What do you need, and from whom?" maxLength={300} required />
          <button className="primary-button" type="submit">
            Tell my manager
          </button>
        </form>
      )}
    </li>
  );
}

export function WrapDialog({ onClose, onDone }: { onClose: () => void; onDone: (message: string) => void }) {
  const { user, who, workspace, days, tasks, timer } = useApp();
  const day = days?.find((item) => item.by === user.id);
  const { plan, extra, done } = sumDay(day, tasks, user.id, today());
  const finished = [...plan.filter(isDone), ...extra];
  const left = plan.filter((task) => !isDone(task));
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const note = field(form, "note");
    if (timer) await switchTimer(who, timer, null);
    await saveDay(who, { endedAt: Date.now(), finished: done, note });
    if (note) await notify(who, [workspace.employerId], "", `closed the day: ${note}`);
    onDone("Day closed. Well done.");
  }, "Could not close the day.");
  return (
    <Modal title="Wrap up your day" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <div>
          <h4>Finished, {finished.length}</h4>
          <p>{finished.map((task) => task.title).join(", ") || "Nothing marked as done yet."}</p>
        </div>
        {left.length > 0 && (
          <div>
            <h4>Not finished, {left.length}</h4>
            <p>{left.map((task) => task.title).join(", ")}</p>
          </div>
        )}
        {timer && <p className="muted">Your timer on {timer.taskTitle} stops too, and the time is saved.</p>}
        <textarea name="note" aria-label="Note for your manager" placeholder="Anything your manager should know? You can leave this empty." rows={3} maxLength={300} defaultValue={day?.note} />
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Close my day
        </button>
      </form>
    </Modal>
  );
}

const ORDER: DayState[] = ["stuck", "waiting", "free", "working", "closed"];
const STATES: Record<DayState, string> = { stuck: "Stuck", waiting: "Not started", free: "Free", working: "Working", closed: "Day closed" };

// Everyone's day in one look, the ones who need something first.
export function TeamDay({ days, date, only = "" }: { days: Day[]; date: string; only?: string }) {
  const { who, user, members, tasks, open, openTask, run } = useApp();
  const live = date === today();
  const rows = members
    .filter((person) => (only ? person.id === only : person.id !== user.id))
    .map((person) => {
      const day = days.find((item) => item.by === person.id);
      return { person, day, ...sumDay(day, tasks, person.id, date) };
    })
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.person.name.localeCompare(b.person.name));
  return (
    <ul className="team-day">
      {rows.map(({ person, day, state, stuck, now, done, total }) => (
        <li key={person.id}>
          <Avatar person={person} className="person-avatar" />
          <div>
            <a href={routeHash({ page: "team", id: person.id })}>{person.name}</a>
            {state === "stuck" ? (
              stuck.map((item) => (
                <button className="link-button danger" type="button" onClick={() => openTask(item.task.id)} key={item.task.id}>
                  {item.task.title}: {item.text}
                </button>
              ))
            ) : (
              <small>{state === "closed" ? day?.note || "Nothing to report" : state === "waiting" ? "No plan for the day" : state === "free" ? "Everything done, can take more" : now.map((task) => task.title).join(", ") || "Private task"}</small>
            )}
          </div>
          <span className={`chip ${state === "stuck" ? "high" : state === "closed" ? "good" : ""}`}>{STATES[state]}</span>
          <small className="number">{total > 0 && `${done} of ${total}`}</small>
          {live && state === "waiting" && (
            <button className="secondary-button" type="button" aria-label={`Remind ${person.name} to plan the day`} onClick={() => run(notify(who, [person.id], "", "asks you to plan your day"), `${firstName(person.name)} gets a message.`)}>
              Remind
            </button>
          )}
          {live && state !== "waiting" && (
            <button className="secondary-button" type="button" aria-label={`Give ${person.name} a task`} onClick={() => open({ kind: "task", projectId: undefined, employeeIds: [person.id] })}>
              Give task
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// One line is enough for a task. What was understood shows below while typing.
export function QuickTask() {
  const app = useApp();
  const { user, manager, people, projects, tasks, nameOf, run } = app;
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<string | null>(null); // the project picked by hand, "" = private
  const active = projects.filter((project) => !project.archived);
  const line = readLine(text, { people: manager ? people.filter((person) => person.active !== false) : [], projects: manager ? active : [], userId: user.id });
  const last = tasks.filter((task) => task.createdBy === user.id && active.some((project) => project.id === task.projectId)).sort((a, b) => b.createdAt - a.createdAt)[0]?.projectId;
  const projectId = manager ? line.projectId || (chosen ?? last ?? active[0]?.id ?? "") : "";
  const ids = projectId && line.employeeIds.length ? line.employeeIds : [user.id];
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!line.title) return;
    setText("");
    const { title, dueDate, priority = "medium" } = line;
    run(addTasks(app, [newTask(app, { title: title.slice(0, 200), dueDate, priority, assignedDate: today(), employeeIds: ids, projectId, isPrivate: !projectId })]), `Added for ${ids.map((id) => (id === user.id ? "you" : firstName(nameOf(id)))).join(", ")}.`);
  };
  return (
    <form className="card quick-task" onSubmit={add} onClick={onBlank(() => document.getElementById("quick-line")?.focus())}>
      <div>
        <Plus size={18} />
        <input id="quick-line" aria-label="Add a task in one line" placeholder={manager ? "Logo for Acme tomorrow @meera #website !high" : "A task for yourself: Call the printer tomorrow"} value={text} maxLength={400} onChange={(event) => setText(event.target.value)} />
        <button className="primary-button" type="submit" disabled={!line.title}>
          Add task
        </button>
      </div>
      {text.trim() && (
        <p>
          <span className="chip">{ids.map((id) => (id === user.id ? "You" : firstName(nameOf(id)))).join(", ")}</span>
          <span className="chip">{line.dueDate ? formatDate(line.dueDate) : "No date"}</span>
          {line.priority && <span className={`chip ${line.priority}`}>{line.priority}</span>}
          {manager ? (
            <select aria-label="Project" value={projectId} onChange={(event) => (setChosen(event.target.value), setText(text.replace(/(^|\s)#\S+/g, "").trimStart()))}>
              <option value="">Private, only me</option>
              {active.map((project) => (
                <option value={project.id} key={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="chip">Only you see it</span>
          )}
        </p>
      )}
    </form>
  );
}
