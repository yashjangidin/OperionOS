import { AlarmClock, Building2, CheckCircle2, FolderKanban, Layers, Lock, Menu, Moon, Plus, Square, Sun, X } from "lucide-react";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { loadAll, part } from "./load";
import { signInWithEmail, signOutFirebase, signUpWithEmail } from "../services/firebaseAuth";
import { createWorkspace, deleteProject, switchTimer, updateProject, watchDays, watchTask, type Who } from "../services/workspace";
import { changeTask } from "./actions";
import { AppProvider, type AppValue, type Dialog, useApp } from "./AppContext";
import { AuthScreen } from "./AuthScreen";
import { WrapDialog } from "./Day";
import { InviteDialog, LoginMailDialog, MemberDialog, MessageDialog, TaskDialog } from "./Dialogs";
import { Helper } from "./Helper";
import { Home, Inbox, MyTasks, Projects } from "./Home";
import { type Nudge, nudges } from "./nudge";
import { ProjectView } from "./ProjectView";
import { go, goOver, leaveOver, parseRoute, type Route, useRoute } from "./route";
import { openSearch, Search } from "./Search";
import { Sidebar } from "./Sidebar";
import { FieldsDialog, ImportDialog, ReminderDialog, SpaceDialog, SpacePage, StagesDialog, Trash } from "./Spaces";
import { TaskDetail } from "./TaskDetail";
import type { Day, Reminder, Task } from "./types";
import { isDark, toggleTheme } from "./theme";
import { ErrorBoundary, Loading, Logo, Modal, useWatch } from "./ui";
import { type SessionData, useSession } from "./useSession";
import { canEditTask, errorText, field, isoDay, plural } from "./utils";
import { descendants, openBlockers } from "./work";

// Loaded when first opened, so the first screen stays fast.
const Clients = part(() => import("./Clients"));
const ClientDialog = part(() => import("./Clients").then((module) => ({ default: module.ClientDialog })));
const ProjectDialog = part(() => import("./ProjectDialog").then((module) => ({ default: module.ProjectDialog })));
const Templates = part(() => import("./Templates"));
const TemplateDialog = part(() => import("./Templates").then((module) => ({ default: module.TemplateDialog })));
const Articles = part(() => import("./Articles"));
const Reports = part(() => import("./Reports"));
const Time = part(() => import("./Reports").then((module) => ({ default: module.Time })));
const Settings = part(() => import("./Settings"));
const Team = part(() => import("./Team"));
const Chat = part(() => import("./Chat"));
const Goals = part(() => import("./Goals"));
const Dashboards = part(() => import("./Dashboards"));
const Automations = part(() => import("./Automations"));
const Forms = part(() => import("./Forms"));
const Whiteboards = part(() => import("./Whiteboards"));

export default function WorkspaceApp() {
  return (
    <ErrorBoundary>
      <Session />
    </ErrorBoundary>
  );
}

const DELETED = "Your employer has deleted this login.";
function Session() {
  const { signedOut, noAccess, deleted, erased, data, error } = useSession();
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setAuthError("");
    try {
      await action();
    } catch (reason) {
      setAuthError(errorText(reason, fallback));
    } finally {
      setBusy(false);
    }
  };
  const signup = (form: FormData) =>
    run(async () => {
      const companyName = field(form, "companyName");
      const name = field(form, "employerName");
      const email = field(form, "email").toLowerCase();
      if (!companyName || !name) throw new Error("Please fill in every field.");
      const login = await signUpWithEmail(name, email, String(form.get("password")));
      try {
        await createWorkspace({ id: login.uid, name, email, companyName });
      } catch (reason) {
        await login.delete(); // so the same email can try again
        throw reason;
      }
    }, "Could not create the account.");
  const login = (form: FormData) =>
    run(() => signInWithEmail(field(form, "email"), String(form.get("password"))), "Could not sign in.");

  if (signedOut || erased) return <AuthScreen error={authError || (erased ? DELETED : "")} busy={busy} onSignup={signup} onLogin={login} />;
  if (data) return <Workspace key={data.user.id} data={data} syncError={error} />;
  const problem = busy ? "" : error || (deleted ? DELETED : noAccess ? "This login has no active team. Ask your employer to add you again." : "");
  return (
    <main className="auth-shell">
      <section className="auth-card auth-loading">
        <Logo size={52} />
        <h1>{problem ? "Could not open your workspace" : "Loading your workspace..."}</h1>
        {problem && (
          <>
            <div className="banner error">{problem}</div>
            <button className="primary-button" type="button" onClick={() => void signOutFirebase()}>
              Sign out
            </button>
          </>
        )}
      </section>
    </main>
  );
}

type Confirm = { title: string; message: string; action: () => void; calm?: boolean };

function Workspace({ data, syncError }: { data: SessionData; syncError: string }) {
  const { user, workspace, people, notices } = data;
  const route = useRoute();
  const owner = user.role === "employer";
  const manager = owner || user.role === "admin";
  const who = useMemo<Who>(() => ({ ws: workspace.id, id: user.id }), [workspace.id, user.id]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [confirming, setConfirming] = useState<Confirm | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false); // phone menu
  const [collapsed, setCollapsed] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const online = useOnline();
  const lookup = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const members = useMemo(
    () =>
      people
        .filter((person) => person.role !== "employer" && person.active !== false)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [people],
  );
  const nameOf = (id: string) => lookup.get(id)?.name ?? "Former member";
  const now = useMinute();
  const { hidden, hide, showAll } = useHidden(user.id);
  const date = isoDay(new Date(now));
  const { data: days } = useWatch<Day[]>((onData, onError) => watchDays(who, manager, date, onData, onError), `${manager}/${date}`);
  const pressing = useMemo(
    () => nudges({ user, employerId: workspace.employerId, tasks: data.tasks, projects: data.projects, reminders: data.reminders, timer: data.timer, nameOf, now: Date.now(), days, members, clients: data.clients }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, workspace, data.tasks, data.projects, data.reminders, data.timer, data.clients, days, members, lookup, now],
  );
  const urgent = useMemo(() => pressing.filter((item) => !(hidden[`${item.id}/${item.level}`] > Date.now())), [pressing, hidden]);
  useEffect(() => {
    const timer = window.setTimeout(loadAll, 2500);
    return () => window.clearTimeout(timer);
  }, []);
  const [room, setRoom] = useState<HTMLElement | null>(null);
  const finding = route.find !== null;
  // Search covers the page without closing it; afterwards the page is where it was.
  const place = useRef(0);
  useLayoutEffect(() => {
    window.scrollTo(0, finding ? 0 : place.current);
  }, [finding]);
  useEffect(() => {
    const keep = () => !finding && (place.current = window.scrollY);
    window.addEventListener("scroll", keep, { passive: true });
    return () => window.removeEventListener("scroll", keep);
  }, [finding]);
  const due = useDueReminders(data.reminders, (reminder) => setMessage(`Reminder: ${reminder.text}`));
  const unread = notices.filter((notice) => !notice.read).length + due.length;

  useEffect(() => {
    document.title = `${unread ? `(${unread}) ` : ""}${workspace.companyName} | OperionOS`;
    return () => {
      document.title = "OperionOS"; // signed out
    };
  }, [unread, workspace.companyName]);
  useEffect(() => {
    setMenuOpen(false);
    setError("");
    window.scrollTo(0, 0);
  }, [route.page, route.id]);
  useEffect(() => {
    if (!message) return undefined;
    const timer = window.setTimeout(() => setMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest(".create-wrap")) setCreateOpen(false);
    };
    const keys = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        openSearch();
      }
      if (event.key === "Escape") {
        setCreateOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", keys);
    };
  }, []);

  // The live listeners show the change; this only reports the result.
  const run = (write: Promise<unknown>, done = "") => {
    setError("");
    write.then(
      () => done && setMessage(done),
      (reason: unknown) => setError(errorText(reason, "Could not save this change. Please check your connection and try again.")),
    );
  };
  const confirm = (title: string, text: string, action: () => void) => setConfirming({ title, message: text, action });
  const open = (next: Dialog) => {
    setCreateOpen(false);
    setMenuOpen(false);
    setDialog(next.kind === "task" && !manager ? { ...next, projectId: null } : next);
  };
  const finish = (text: string) => {
    setDialog(null);
    setMessage(text);
  };
  const close = () => setDialog(null);
  // From the address, not from `route`: the words being searched may be newer there.
  const openTask = (task: string) => goOver({ ...parseRoute(window.location.hash), task });
  const closeTask = () => leaveOver({ ...parseRoute(window.location.hash), task: "" });

  const app: AppValue = {
    ...data,
    who,
    manager,
    owner,
    members,
    lookup,
    nameOf,
    open,
    openTask,
    run,
    confirm,
    writeTask: async (task, patch) => void (await changeTask(app, task, patch)),
    saveTask: (task, patch, done = "") => {
      const save = () =>
        run(
          changeTask(app, task, patch).then((note) => {
            if (done || note) setMessage([done, note].filter(Boolean).join(" "));
          }),
        );
      // Finishing something that still waits, or still has open parts, is allowed after a question.
      const waits = openBlockers(task, data.tasks);
      const parts = descendants(task.id, data.tasks).filter((item) => item.status !== "completed").length;
      const steps = (task.subtasks ?? []).filter((step) => !step.done).length;
      if (patch.status !== "completed" || task.status === "completed" || (!waits.length && !parts && !steps)) return save();
      const reasons = [waits.length && `It waits for ${waits.map((item) => item.title).join(", ")}.`, parts && `${plural(parts, "subtask")} still open.`, steps && `${plural(steps, "checklist step")} not ticked.`].filter(Boolean).join(" ");
      return setConfirming({ title: "Complete anyway", message: `${reasons} Complete ${task.title} anyway?`, action: save, calm: true });
    },
    askDeleteTask: (task) => {
      const family = descendants(task.id, data.tasks).filter((item) => canEditTask(user, item, workspace.employerId));
      confirm("Move to trash", `Move ${task.title}${family.length ? ` and ${plural(family.length, "subtask")}` : ""} to the trash? You can restore it from there.`, () => {
        if (route.task === task.id) closeTask();
        run(
          (async () => {
            for (const item of [task, ...family]) await changeTask(app, item, { status: "trashed", trashedFrom: item.status });
          })(),
          "Moved to the trash.",
        );
      });
    },
    askDeleteProject: (item) =>
      confirm("Delete project", `Delete ${item.name} and all of its tasks and files? This cannot be undone.`, () => {
        go({ page: "projects" });
        run(deleteProject(who, item), "Project deleted.");
      }),
    days,
    nudges: urgent,
    later: hide,
    putOff: pressing.length - urgent.length,
    showPutOff: showAll,
    saveSections: (item, sections) => run(updateProject(who, item.id, { sections })),
  };

  return (
    <AppProvider value={app}>
      <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""} ${menuOpen ? "menu-open" : ""}`}>
        <Sidebar route={route} unread={unread} onHide={() => (menuOpen ? setMenuOpen(false) : setCollapsed(true))} onLeave={() => setMenuOpen(false)} />
        <button className="menu-shade" type="button" tabIndex={-1} aria-label="Close menu" onClick={() => setMenuOpen(false)} />
        <main className="workspace-content">
          <header className={`topbar ${finding ? "finding" : ""}`}>
            <button
              className={`sidebar-toggle-button ${collapsed ? "" : "phone-only"}`}
              type="button"
              aria-label="Open menu"
              onClick={() => {
                setCollapsed(false);
                setMenuOpen(true);
              }}
            >
              <Menu size={19} />
            </button>
            <a className="topbar-company" href="#/home" title="Home">
              {workspace.companyName}
            </a>
            <Search route={route} room={room} />
            <TimerChip />
            <ThemeButton />
            <div className="create-wrap">
              <button className="create-button" type="button" aria-expanded={createOpen} onClick={() => setCreateOpen((value) => !value)}>
                <Plus size={17} />
                Create
              </button>
              {createOpen && (
                <div className="create-menu">
                  <button type="button" onClick={() => open({ kind: "task", projectId: route.page === "project" ? route.id : undefined })}>
                    {manager ? <CheckCircle2 size={17} /> : <Lock size={17} />}
                    {manager ? "Task" : "Private task"}
                  </button>
                  {manager && (
                    <>
                      <button type="button" onClick={() => open({ kind: "task", projectId: null })}>
                        <Lock size={17} />
                        Private task
                      </button>
                      <button type="button" onClick={() => open({ kind: "project" })}>
                        <FolderKanban size={17} />
                        Project
                      </button>
                      <button type="button" onClick={() => open({ kind: "space" })}>
                        <Layers size={17} />
                        Space
                      </button>
                      <button type="button" onClick={() => open({ kind: "client" })}>
                        <Building2 size={17} />
                        Client
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => open({ kind: "reminder" })}>
                    <AlarmClock size={17} />
                    Reminder
                  </button>
                </div>
              )}
            </div>
          </header>
          {!online && <div className="banner error">You are offline. Keep this page open; changes are saved when the connection is back.</div>}
          {syncError && (
            <div className="banner error" role="alert">
              {syncError}
            </div>
          )}
          <div ref={setRoom} />
          <div hidden={finding}>
            <Suspense fallback={<Loading error="" />}>
              {/* One broken page keeps the menu usable; opening another page starts fresh. */}
              <ErrorBoundary at={`${route.page}/${route.id}/${route.tab}`}>
                <div className="page" key={route.id}>
                  <PageBody route={route} data={data} manager={manager} />
                </div>
              </ErrorBoundary>
            </Suspense>
          </div>
        </main>
        <Helper now={now} />
        {/* Above every window, so a failed save is never hidden behind one. */}
        <div className="toast">
          {error ? (
            <span className="bad" role="alert">
              {error}
              <button type="button" aria-label="Close message" onClick={() => setError("")}>
                <X size={17} />
              </button>
            </span>
          ) : (
            <span role="status" hidden={!message}>
              {message}
            </span>
          )}
        </div>
        <ErrorBoundary at={`${route.task}/${dialog?.kind}`}>
          {route.task && <OpenTask taskId={route.task} key={route.task} tasks={data.tasks} ws={who.ws} onClose={closeTask} />}
          <Suspense fallback={null}>
            {dialog?.kind === "invite" && <InviteDialog onClose={close} onDone={finish} />}
            {dialog?.kind === "member" && <MemberDialog {...dialog} onClose={close} onDone={finish} />}
            {dialog?.kind === "login" && <LoginMailDialog {...dialog} onClose={close} onDone={finish} />}
            {dialog?.kind === "message" && <MessageDialog {...dialog} onClose={close} />}
            {dialog?.kind === "wrap" && <WrapDialog onClose={close} onDone={finish} />}
            {dialog?.kind === "client" && <ClientDialog client={dialog.client} onClose={close} onDone={finish} />}
            {dialog?.kind === "template" && <TemplateDialog template={dialog.template} onClose={close} onDone={finish} />}
            {dialog?.kind === "project" && <ProjectDialog {...dialog} onClose={close} onDone={finish} />}
            {dialog?.kind === "task" && <TaskDialog {...dialog} onClose={close} onDone={finish} />}
            {dialog?.kind === "space" && <SpaceDialog space={dialog.space} onClose={close} onDone={finish} />}
            {dialog?.kind === "stages" && <StagesDialog project={dialog.project} onClose={close} onDone={finish} />}
            {dialog?.kind === "fields" && <FieldsDialog projectId={dialog.projectId} onClose={close} />}
            {dialog?.kind === "import" && <ImportDialog project={dialog.project} onClose={close} onDone={finish} />}
            {dialog?.kind === "reminder" && <ReminderDialog {...dialog} onClose={close} onDone={finish} />}
          </Suspense>
        </ErrorBoundary>
        {confirming && (
          <Modal title={confirming.title} onClose={() => setConfirming(null)}>
            <p className="confirm-message">{confirming.message}</p>
            <div className="confirm-actions">
              <button className="secondary-button" type="button" onClick={() => setConfirming(null)}>
                Cancel
              </button>
              <button
                className={confirming.calm ? "primary-button" : "danger-button"}
                type="button"
                onClick={() => {
                  setConfirming(null);
                  confirming.action();
                }}
              >
                {confirming.title}
              </button>
            </div>
          </Modal>
        )}
      </div>
    </AppProvider>
  );
}

function PageBody({ route, data, manager }: { route: Route; data: SessionData; manager: boolean }) {
  switch (route.page) {
    case "inbox":
      return <Inbox />;
    case "tasks":
      return <MyTasks />;
    case "projects":
      return <Projects />;
    case "project": {
      const project = data.projects.find((item) => item.id === route.id);
      return project ? <ProjectView project={project} tab={route.tab} key={project.id} /> : <div className="empty-state">This project does not exist any more.</div>;
    }
    case "articles":
    case "article":
      return <Articles id={route.id} editing={route.tab.startsWith("edit")} key={route.id} />;
    case "space":
      return <SpacePage id={route.id || "all"} tab={route.tab} />;
    case "trash":
      return <Trash />;
    case "chat":
      return <Chat id={route.id} />;
    case "goals":
      return <Goals id={route.id} />;
    case "dashboards":
      return <Dashboards id={route.id} />;
    case "forms":
      return <Forms id={route.id} editing={route.tab === "edit"} />;
    case "whiteboards":
      return <Whiteboards id={route.id} />;
    case "time":
      return <Time />;
    case "settings":
      return <Settings />;
  }
  if (route.page === "team" && (manager || route.id)) return <Team id={route.id} />;
  if (manager) {
    switch (route.page) {
      case "clients":
      case "client":
        return <Clients id={route.id} />;
      case "templates":
        return <Templates />;
      case "automations":
        return <Automations />;
      case "reports":
        return <Reports />;
    }
  }
  return <Home />;
}

// The task window. A task that is not in the loaded lists (an old completed one from a link, or one just moving between
// the open and completed lists) is watched by itself; the window stays open meanwhile, with what is typed in it.
function OpenTask({ taskId, tasks, ws, onClose }: { taskId: string; tasks: Task[]; ws: string; onClose: () => void }) {
  const loaded = tasks.find((task) => task.id === taskId);
  const { data, error } = useWatch<{ task: Task | null }>(
    (onData, onError) => (loaded ? () => undefined : watchTask(ws, taskId, (task) => onData({ task }), onError)),
    `${taskId}/${Boolean(loaded)}`,
  );
  const last = useRef<Task | null>(null);
  const task = loaded ?? data?.task ?? last.current;
  last.current = task;
  // A refusal wins over a copy still in memory, e.g. when the task was just given to someone else.
  if (!loaded && (error || (data && !data.task)))
    return (
      <Modal title="Task not available" onClose={onClose}>
        <p className="confirm-message">It was deleted, or it is not shared with you.</p>
      </Modal>
    );
  return task && <TaskDetail task={task} onClose={onClose} />;
}

// Reminders whose time has come; each is announced once per visit.
const announced = new Set<string>();
export function useDueReminders(reminders: Reminder[], announce: (reminder: Reminder) => void) {
  const [now, setNow] = useState(Date.now);
  const waiting = reminders.filter((item) => item.at > now).sort((a, b) => a.at - b.at)[0];
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(3_600_000, Math.max(0, waiting.at - Date.now()) + 50));
    return () => window.clearTimeout(timer);
  }, [waiting?.id, waiting?.at, now]);
  const due = reminders.filter((item) => item.at <= now);
  useEffect(() => {
    for (const item of due) {
      if (announced.has(item.id)) continue;
      announced.add(item.id);
      announce(item);
    }
  });
  return due;
}

// Moves on by itself, so "today" and "late" stay right in a window that is open all day.
function useMinute() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

// What someone put off for a few hours, on this device.
function useHidden(userId: string) {
  const key = `operion-later-${userId}`;
  const [hidden, setHidden] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
    } catch {
      return {};
    }
  });
  const save = (next: Record<string, number>) => {
    setHidden(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Only this visit then.
    }
  };
  const hide = (nudge: Nudge, hours: number) => save({ ...Object.fromEntries(Object.entries(hidden).filter(([, until]) => until > Date.now())), [`${nudge.id}/${nudge.level}`]: Date.now() + hours * 3_600_000 });
  return { hidden, hide, showAll: () => save({}) };
}

function TimerChip() {
  const { who, timer, run, openTask } = useApp();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!timer) return undefined;
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [timer?.startedAt, Boolean(timer)]);
  if (!timer) return null;
  const seconds = Math.max(0, Math.floor((now - timer.startedAt) / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  return (
    <span className="timer-chip">
      <button type="button" title={timer.taskTitle} onClick={() => openTask(timer.taskId)}>
        <span>{timer.taskTitle}</span>
        <strong>{`${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`}</strong>
      </button>
      <button type="button" aria-label="Stop timer and save the time" title="Stop and save" onClick={() => run(switchTimer(who, timer, null), "Time saved.")}>
        <Square size={13} />
      </button>
    </span>
  );
}

function ThemeButton() {
  const [dark, setDark] = useState(isDark);
  const label = dark ? "Use light theme" : "Use dark theme";
  return (
    <button className="icon-button" type="button" aria-label={label} title={label} onClick={() => setDark(toggleTheme())}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}
