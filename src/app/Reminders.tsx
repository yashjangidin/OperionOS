// Reminders: the window that sets one, the list in the inbox, and the card that comes in from the side with what is left.
import { Bell, Clock3, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { changeItem, deleteItem, markRead, saveItem } from "../services/workspace";
import { finishReminder } from "./actions";
import { turnAlerts } from "./alerts";
import { useApp } from "./AppContext";
import type { DialogProps } from "./Dialogs";
import { Mascot } from "./Helper";
import { dueWords, isAsk, leftOf, leftToday, quickTimes, readReminder, whenText } from "./remind";
import { go } from "./route";
import { chime } from "./sound";
import type { Notice, Reminder, Task } from "./types";
import { Meter, Modal, useSubmit } from "./ui";
import { addDays, canChangeStatus, field, newId, plural, REPEATS, today } from "./utils";

const forField = (at: number) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function ReminderDialog({ taskId = "", text = "", reminder, onClose, onDone }: DialogProps & { taskId?: string; text?: string; reminder?: Reminder }) {
  const { who, tasks } = useApp();
  const first = reminder?.text ?? text;
  const [words, setWords] = useState(first);
  const [picked, setPicked] = useState(reminder ? reminder.base || reminder.at : 0);
  const [soon] = useState(() => new Date(Date.now() + 1_800_000).setMinutes(60, 0, 0));
  const linked = tasks.find((task) => task.id === (reminder?.taskId ?? taskId));
  // The name of a task may hold a date; only what someone types is read as a time.
  const read = (value: string) => (value === first ? { text: value, at: 0 } : readReminder(value));
  const typed = read(words);
  const at = picked || typed.at || soon;
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const about = picked ? words.trim() : typed.text;
    if (!about) throw new Error("Write what it is about.");
    if (at <= Date.now()) throw new Error("This time has passed. Pick a later one.");
    if ("Notification" in window && Notification.permission === "default") void turnAlerts(true);
    const { id, taskId: task, createdAt } = reminder ?? { id: newId(), taskId, createdAt: Date.now() };
    await saveItem(who, "reminders", { id, text: about, at, taskId: task, by: who.id, createdAt, repeat: field(form, "repeat") } as never);
    onDone(`I will remind you: ${whenText(at)}.`);
  }, "Could not save the reminder.");
  return (
    <Modal title={reminder ? "Change reminder" : "Remind me"} subtitle={linked && `About the task ${linked.title}`} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input
          name="text"
          placeholder="Call Rao tomorrow 4pm"
          aria-label="What about, and when"
          value={words}
          maxLength={300}
          required
          onChange={(event) => {
            const next = read(event.target.value).at;
            if (next && next !== typed.at) setPicked(0);
            setWords(event.target.value);
          }}
        />
        <p className="remind-when" role="status">
          <Bell size={18} />
          {whenText(at)}
        </p>
        <div className="chips">
          {quickTimes(linked?.dueDate).map((item) => (
            <button key={item.label} type="button" onClick={() => setPicked(item.at)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="remind-row">
          <label>
            Or pick a time
            <input type="datetime-local" value={forField(at)} onChange={(event) => setPicked(new Date(event.target.value).getTime() || 0)} />
          </label>
          <label>
            Repeat
            <select name="repeat" defaultValue={reminder?.repeat ?? ""}>
              {REPEATS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          {reminder ? "Save" : "Remind me"}
        </button>
      </form>
    </Modal>
  );
}

export function ReminderList() {
  const { who, reminders, open, openTask, run } = useApp();
  if (!reminders.length) return null;
  return (
    <section className="card">
      <h3>Reminders</h3>
      <ul className="reminder-list">
        {[...reminders].sort((a, b) => a.at - b.at).map((reminder) => {
          const due = reminder.at <= Date.now();
          return (
            <li key={reminder.id} className={due ? "due" : ""}>
              <Bell size={18} />
              <span>
                {reminder.taskId ? (
                  <button className="link-button" type="button" onClick={() => openTask(reminder.taskId)}>
                    {reminder.text}
                  </button>
                ) : (
                  <strong>{reminder.text}</strong>
                )}
                <small>{[whenText(reminder.at), reminder.repeat && REPEATS.find((item) => item.value === reminder.repeat)?.label].filter(Boolean).join(" · ")}</small>
              </span>
              {due && (
                <button className="secondary-button" type="button" onClick={() => run(finishReminder(who, reminder), "Reminder done.")}>
                  Done
                </button>
              )}
              <button className="link-button" type="button" onClick={() => open({ kind: "reminder", reminder })}>
                Change
              </button>
              <button className="icon-button" type="button" title="Remove" aria-label={`Remove the reminder ${reminder.text}`} onClick={() => run(deleteItem(who, "reminders", reminder.id), "Reminder removed.")}>
                <X size={16} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Reminders whose time has come. Wakes up at the moment of the next one.
export function useDueReminders(reminders: Reminder[]) {
  const [now, setNow] = useState(Date.now);
  const waiting = reminders.filter((item) => item.at > now).sort((a, b) => a.at - b.at)[0];
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(3_600_000, Math.max(0, waiting.at - Date.now()) + 50));
    return () => window.clearTimeout(timer);
  }, [waiting?.id, waiting?.at, now]);
  return reminders.filter((item) => item.at <= now);
}

// A new task of one's own, no matter who made it. A list that arrives at once makes one sound.
export function useTaskSound(tasks: Task[], userId: string, on: boolean) {
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const own = tasks.filter((task) => task.employeeIds.includes(userId) || task.createdBy === userId);
    const before = known.current;
    known.current = new Set([...(before ?? []), ...own.map((task) => task.id)]);
    if (on && before && own.some((task) => task.status !== "completed" && !before.has(task.id))) chime("task");
  }, [tasks, userId, on]);
}

export function ReminderCards({ due }: { due: Reminder[] }) {
  const { notices, prefs } = useApp();
  const [closed, setClosed] = useState<string[]>([]); // until the next visit; the inbox keeps them
  const cards = [
    ...due.map((reminder) => ({ key: `${reminder.id}/${reminder.at}`, reminder, notice: undefined })),
    ...notices.filter((notice) => isAsk(notice)).map((notice) => ({ key: notice.id, reminder: undefined, notice })),
  ].filter((card) => !closed.includes(card.key));
  const told = useRef(new Set<string>());
  useEffect(() => {
    const news = cards.filter((card) => !told.current.has(card.key));
    news.forEach((card) => told.current.add(card.key));
    if (news.length && prefs.sounds !== false) chime("reminder");
  });
  if (!cards.length) return null;
  const room = window.innerWidth <= 820 ? 1 : 3;
  return (
    <aside className="remind-side" aria-label="Reminders">
      {cards.slice(0, room).map((card, index) => (
        <Card key={card.key} reminder={card.reminder} notice={card.notice} full={index === 0} onClose={() => setClosed([...closed, card.key])} />
      ))}
      {cards.length > room && (
        <button className="secondary-button" type="button" onClick={() => (setClosed([...closed, ...cards.map((card) => card.key)]), go({ page: "inbox" }))}>
          {plural(cards.length - room, "more reminder")} in the inbox
        </button>
      )}
    </aside>
  );
}

function Card({ reminder, notice, full, onClose }: { reminder?: Reminder; notice?: Notice; full: boolean; onClose: () => void }) {
  const { who, user, tasks, projects, nameOf, openTask, run } = useApp();
  const taskId = reminder?.taskId || notice?.taskId;
  const task = tasks.find((item) => item.id === taskId);
  const snooze = (at: number) => run(changeItem(who, "reminders", reminder!.id, { at, ...(reminder!.repeat ? { base: reminder!.base || reminder!.at } : {}) }), `I will remind you again: ${whenText(at)}.`);
  const finish = () => (reminder ? run(finishReminder(who, reminder), reminder.repeat ? "Done. It comes back next time." : "Reminder done.") : run(markRead(who, notice!.id)));
  const done = task?.status === "completed";
  return (
    <section className="remind-card" role="alert">
      <header>
        <Mascot mood={done ? "cheer" : "alert"} size={46} />
        <span>
          <small>{notice ? `${nameOf(notice.from)} ${taskId ? "asks about" : "asks you"}` : `Reminder · ${whenText(reminder!.at)}`}</small>
          <strong>{reminder?.text ?? task?.title ?? (taskId ? notice!.text.replace("asks about ", "") : "Plan your day")}</strong>
        </span>
        <button className="icon-button" type="button" aria-label="Close, keep it in the inbox" title="Close, keep it in the inbox" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      {full && (task ? <TaskLeft task={task} project={projects.find((item) => item.id === task.projectId)?.name} /> : !taskId && <DayLeft tasks={leftToday(tasks, user.id, today())} onOpen={openTask} />)}
      <footer>
        {taskId ? (
          <button className="primary-button" type="button" onClick={() => (onClose(), openTask(taskId))}>
            Open task
          </button>
        ) : (
          notice && (
            <button className="primary-button" type="button" onClick={() => (finish(), go({ page: "home" }), window.scrollTo(0, 0))}>
              Plan my day
            </button>
          )
        )}
        <button className={taskId || notice ? "secondary-button" : "primary-button"} type="button" onClick={finish}>
          {taskId || notice ? "Got it" : "Done"}
        </button>
        {reminder && (
          <span className="remind-later">
            <Clock3 size={15} />
            <button className="link-button" type="button" onClick={() => snooze(Date.now() + 600_000)}>
              10 min
            </button>
            <button className="link-button" type="button" onClick={() => snooze(Date.now() + 3_600_000)}>
              1 hour
            </button>
            <button className="link-button" type="button" onClick={() => snooze(new Date(`${addDays(today(), 1)}T09:00:00`).getTime())}>
              Tomorrow
            </button>
          </span>
        )}
      </footer>
    </section>
  );
}

function Left({ words, late, children }: { words: string; late?: boolean; children?: ReactNode }) {
  return (
    <div className="remind-left">
      <p className={late ? "late" : ""}>{words}</p>
      {children}
    </div>
  );
}

function TaskLeft({ task, project }: { task: Task; project?: string }) {
  const { user, workspace, tasks, saveTask, openTask } = useApp();
  if (task.status === "completed") return <Left words="Nothing left. This task is finished." />;
  const left = leftOf(task, tasks);
  const rest = left.steps.length + left.parts.length;
  const steps = left.steps.slice(0, 4);
  const parts = left.parts.slice(0, 4 - steps.length);
  const canTick = canChangeStatus(user, task, workspace.employerId);
  return (
    <Left words={[dueWords(task.dueDate, today()), rest ? `${rest} of ${left.total} left` : left.total ? "All parts are done" : "", project].filter(Boolean).join(" · ")} late={Boolean(task.dueDate) && task.dueDate < today()}>
      {left.total > 0 && <Meter value={left.done / left.total} label="Done" />}
      {rest > 0 && (
        <ul>
          {steps.map((step) => (
            <li key={step.id}>
              <label className="check">
                <input type="checkbox" checked={false} disabled={!canTick} onChange={() => saveTask(task, { subtasks: (task.subtasks ?? []).map((item) => (item.id === step.id ? { ...item, done: true } : item)) })} />
                {step.title}
              </label>
            </li>
          ))}
          {parts.map((part) => (
            <li key={part.id}>
              <button className="link-button" type="button" onClick={() => openTask(part.id)}>
                {part.title}
              </button>
            </li>
          ))}
          {rest > steps.length + parts.length && <li>{`and ${rest - steps.length - parts.length} more`}</li>}
        </ul>
      )}
    </Left>
  );
}

function DayLeft({ tasks, onOpen }: { tasks: Task[]; onOpen: (id: string) => void }) {
  if (!tasks.length) return <Left words="Nothing else is due today." />;
  return (
    <Left words={`${plural(tasks.length, "task")} left for today`}>
      <ul>
        {tasks.slice(0, 3).map((task) => (
          <li key={task.id}>
            <button className="link-button" type="button" onClick={() => onOpen(task.id)}>
              {task.title}
            </button>
            <small className={task.dueDate < today() ? "late" : ""}>{dueWords(task.dueDate, today())}</small>
          </li>
        ))}
        {tasks.length > 3 && <li>{`and ${tasks.length - 3} more`}</li>}
      </ul>
    </Left>
  );
}
