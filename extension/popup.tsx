// The window of the extension: what is left, and a line that becomes a task or a reminder.
import { ArrowUpRight, Bell, LogOut, Plus } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/app/app.css";
import { Mascot } from "../src/app/Mascot";
import { readLine } from "../src/app/quick";
import { dueWords, readReminder, watched, whenText } from "../src/app/remind";
import { routeHash } from "../src/app/route";
import { startTheme } from "../src/app/theme";
import { firstName, isoDay, plural } from "../src/app/utils";
import { addReminder, addTask, finishReminder, kept, type Kept, leave, openSite, signIn } from "./api";
import "./popup.css";

const refresh = () => chrome.runtime.sendMessage("look");
const problem = (reason: unknown) => {
  const code = (reason as { code?: string }).code ?? "";
  if (/credential|password|user-not-found|invalid-email/.test(code)) return "Email or password is wrong.";
  if (/too-many/.test(code)) return "Too many tries. Wait a few minutes.";
  if (/network|unavailable/.test(code)) return "No connection. Try again.";
  return code || !(reason instanceof Error) ? "This did not work. Try again." : reason.message;
};
const open = (hash?: string) => void openSite(hash).then(() => window.close());

function Popup() {
  const [data, setData] = useState<Kept | null>(null);
  useEffect(() => {
    const load = () => void kept().then(setData);
    load();
    void kept().then(({ me }) => me && refresh());
    chrome.storage.onChanged.addListener(load);
    return () => chrome.storage.onChanged.removeListener(load);
  }, []);
  if (!data) return null;
  return data.me ? <Work data={data} me={data.me} /> : <SignIn />;
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await signIn(String(form.get("email")), String(form.get("password")));
      await refresh();
    } catch (reason) {
      setError(problem(reason));
    }
    setBusy(false);
  };
  return (
    <main>
      <header>
        <Mascot mood="calm" size={52} />
        <h1>OperionOS</h1>
      </header>
      <form className="stack" onSubmit={submit}>
        <p>Sign in with the same email and password as on the website.</p>
        <input name="email" type="email" placeholder="Email" aria-label="Email" autoComplete="username" required />
        <input name="password" type="password" placeholder="Password" aria-label="Password" autoComplete="current-password" required />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}

function Work({ data: { me: _, tasks, reminders = [] }, me }: { data: Kept; me: NonNullable<Kept["me"]> }) {
  const today = isoDay(new Date());
  const work = watched(tasks ?? [], me.id, me.role !== "employee");
  const late = work.filter((task) => task.dueDate < today).length;
  const now = work.filter((task) => task.dueDate === today).length;
  const due = reminders.filter((item) => item.at <= Date.now());
  const head = late ? `${plural(late, "task")} late` : now ? `${plural(now, "task")} left today` : "Nothing is late";
  return (
    <main>
      <header>
        <Mascot mood={late ? "urgent" : now || due.length ? "alert" : "calm"} size={52} />
        <span>
          <h1>{head}</h1>
          <small>{firstName(me.name)}</small>
        </span>
        <button className="icon-button" type="button" title="Open OperionOS" aria-label="Open OperionOS" onClick={() => open()}>
          <ArrowUpRight size={19} />
        </button>
      </header>
      <Quick me={me} />
      {due.length > 0 && (
        <ul>
          {due.map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => open(item.taskId ? routeHash({ page: "home", task: item.taskId }) : "#/inbox")}>
                <strong>{item.text}</strong>
                <small className="late">{whenText(item.at)}</small>
              </button>
              <button className="secondary-button" type="button" onClick={() => void finishReminder(me, item).then(refresh)}>
                Done
              </button>
            </li>
          ))}
        </ul>
      )}
      <ul>
        {work.slice(0, 6).map((task) => (
          <li key={task.id}>
            <button type="button" onClick={() => open(routeHash({ page: "home", task: task.id }))}>
              <strong>{task.title}</strong>
              <small className={task.dueDate < today ? "late" : ""}>{dueWords(task.dueDate, today)}</small>
            </button>
          </li>
        ))}
        {tasks && !work.length && <li>No open task has a due date.</li>}
        {!tasks && <li>Loading...</li>}
      </ul>
      <footer>
        <button className="link-button" type="button" onClick={() => open("#/tasks")}>
          {work.length > 6 ? `See all ${work.length}` : "My tasks"}
        </button>
        <button className="link-button" type="button" onClick={() => void leave().then(() => chrome.action.setBadgeText({ text: "" }))}>
          <LogOut size={15} />
          Sign out
        </button>
      </footer>
    </main>
  );
}

function Quick({ me }: { me: NonNullable<Kept["me"]> }) {
  const [text, setText] = useState("");
  const [page, setPage] = useState<{ title: string; url: string } | null>(null);
  const [linked, setLinked] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => /^https?:/.test(tab?.url ?? "") && setPage({ title: tab.title || tab.url!, url: tab.url! }));
  }, []);
  const reminder = readReminder(text);
  const add = async (kind: "task" | "reminder") => {
    const words = text.trim() || (linked && page ? page.title : "");
    if (!words) return setNote("Write something first.");
    if (kind === "reminder" && !reminder.at) return setNote("Add a time, like “tomorrow 4pm” or “in 20 min”.");
    if (kind === "reminder" && reminder.at <= Date.now()) return setNote("This time has passed.");
    setBusy(true);
    try {
      if (kind === "reminder") await addReminder(me, (reminder.text || "Reminder").slice(0, 300), reminder.at);
      else {
        const line = readLine(words, { people: [], projects: [], userId: me.id });
        // "tomorrow 4pm" says a day too, although a task has no time.
        const timed = !line.dueDate && reminder.at > Date.now() && reminder.text;
        await addTask(me, { title: (timed || line.title || words).slice(0, 200), description: linked && page ? page.url.slice(0, 2000) : "", dueDate: timed ? isoDay(new Date(reminder.at)) : line.dueDate, priority: line.priority ?? "medium" });
      }
      setNote(kind === "reminder" ? `I will remind you: ${whenText(reminder.at)}.` : "Task added. Only you see it.");
      setText("");
      setLinked(false);
      void refresh();
    } catch (reason) {
      setNote(problem(reason));
    }
    return setBusy(false);
  };
  return (
    <form
      className="quick"
      onSubmit={(event) => {
        event.preventDefault();
        void add(reminder.at && /\d ?[ap]m|:\d\d|\bin \d|\bat \d/i.test(text) ? "reminder" : "task");
      }}
    >
      <input value={text} maxLength={300} placeholder="Call Rao tomorrow 4pm" aria-label="New task or reminder" autoFocus onChange={(event) => (setText(event.target.value), setNote(""))} />
      {page && (
        <label className="check">
          <input type="checkbox" checked={linked} onChange={(event) => setLinked(event.target.checked)} />
          Add the page I am on to the task
        </label>
      )}
      <div>
        <button className="primary-button" type="button" disabled={busy} onClick={() => void add("task")}>
          <Plus size={16} />
          Add task
        </button>
        <button className="secondary-button" type="button" disabled={busy} onClick={() => void add("reminder")}>
          <Bell size={16} />
          Remind me
        </button>
      </div>
      <p role="status">{note || (reminder.at > Date.now() ? whenText(reminder.at) : "")}</p>
    </form>
  );
}

startTheme();
createRoot(document.getElementById("root")!).render(<Popup />);
