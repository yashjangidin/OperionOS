import { Building2, CheckCircle2, FolderKanban, Lock, Menu, Moon, Plus, Search, Sun, X } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { signInWithEmail, signOutFirebase, signUpWithEmail } from "../services/firebaseAuth";
import { createWorkspace, deleteProject, deleteTask, updateProject, updateTask, watchTask, type Who } from "../services/workspace";
import { AppProvider, type AppValue, type Dialog } from "./AppContext";
import { AuthScreen } from "./AuthScreen";
import { InviteDialog, MessageDialog, ProjectDialog, SearchDialog, TaskDialog } from "./Dialogs";
import { Home, Inbox, MyTasks, Projects, Team } from "./Home";
import { ProjectView } from "./ProjectView";
import { go, goOver, leaveOver, type Route, useRoute } from "./route";
import { Sidebar } from "./Sidebar";
import { TaskDetail } from "./TaskDetail";
import type { Task } from "./types";
import { isDark, toggleTheme } from "./theme";
import { ErrorBoundary, Loading, Logo, Modal, useWatch } from "./ui";
import { type SessionData, useSession } from "./useSession";
import { canEditTask, changeNotices, describeChange, errorText, field, nextRound } from "./utils";

// Loaded when first opened, so the first screen stays fast.
const Clients = lazy(() => import("./Clients"));
const ClientDialog = lazy(() => import("./Clients").then((module) => ({ default: module.ClientDialog })));
const Templates = lazy(() => import("./Templates"));
const TemplateDialog = lazy(() => import("./Templates").then((module) => ({ default: module.TemplateDialog })));
const Articles = lazy(() => import("./Articles"));
const Reports = lazy(() => import("./Reports"));
const Time = lazy(() => import("./Reports").then((module) => ({ default: module.Time })));
const Settings = lazy(() => import("./Settings"));

export default function WorkspaceApp() {
  return (
    <ErrorBoundary>
      <Session />
    </ErrorBoundary>
  );
}

function Session() {
  const { signedOut, noAccess, data, error } = useSession();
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

  if (signedOut) return <AuthScreen error={authError} busy={busy} onSignup={signup} onLogin={login} />;
  if (data) return <Workspace key={data.user.id} data={data} syncError={error} />;
  const problem = busy ? "" : error || (noAccess ? "This login has no active team. Ask your employer to add you again." : "");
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

type Confirm = { title: string; message: string; action: () => void };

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
  const unread = notices.filter((notice) => !notice.read).length;

  useEffect(() => {
    document.title = `${unread ? `(${unread}) ` : ""}${workspace.companyName} | OperionOS`;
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
        setDialog((current) => current ?? { kind: "search" });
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
  const openTask = (task: string) => goOver({ ...route, task });
  const closeTask = () => leaveOver({ ...route, task: "" });

  const writeTask = async (task: Task, patch: Partial<Task>) => {
    const change = patch.status ? { ...patch, completedAt: patch.status === "completed" ? Date.now() : 0 } : patch;
    const next = patch.status === "completed" && task.status !== "completed" ? nextRound(task) : null;
    await updateTask(who, task.id, change, { event: describeChange(task, patch, nameOf), notices: changeNotices(task, patch, canEditTask(user, task, workspace.employerId)), next });
  };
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
    writeTask,
    saveTask: (task, patch, done) => run(writeTask(task, patch), done),
    askDeleteTask: (task) =>
      confirm("Delete task", `Delete ${task.title}, with its comments and files? This cannot be undone.`, () => {
        if (route.task === task.id) closeTask();
        run(deleteTask(who, task), "Task deleted.");
      }),
    askDeleteProject: (item) =>
      confirm("Delete project", `Delete ${item.name} and all of its tasks and files? This cannot be undone.`, () => {
        go({ page: "projects" });
        run(deleteProject(who, item), "Project deleted.");
      }),
    saveSections: (item, sections) => run(updateProject(who, item.id, { sections })),
  };

  return (
    <AppProvider value={app}>
      <div className={`app-shell ${collapsed ? "sidebar-collapsed" : ""} ${menuOpen ? "menu-open" : ""}`}>
        <Sidebar route={route} unread={unread} onHide={() => (menuOpen ? setMenuOpen(false) : setCollapsed(true))} />
        <button className="menu-shade" type="button" tabIndex={-1} aria-label="Close menu" onClick={() => setMenuOpen(false)} />
        <main className="workspace-content">
          <header className="topbar">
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
            <strong className="topbar-company">{workspace.companyName}</strong>
            <button className="search-button" type="button" onClick={() => open({ kind: "search" })}>
              <Search size={16} />
              <span>Search</span>
              <kbd>Ctrl K</kbd>
            </button>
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
                      <button type="button" onClick={() => open({ kind: "client" })}>
                        <Building2 size={17} />
                        Client
                      </button>
                    </>
                  )}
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
          <Suspense fallback={<Loading error="" />}>
            {/* One broken page keeps the menu usable; opening another page starts fresh. */}
            <ErrorBoundary key={route.page}>
              <div className="page" key={route.id}>
                <PageBody route={route} data={data} manager={manager} />
              </div>
            </ErrorBoundary>
          </Suspense>
        </main>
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
        {route.task && <OpenTask taskId={route.task} key={route.task} tasks={data.tasks} ws={who.ws} onClose={closeTask} />}
        <Suspense fallback={null}>
          {dialog?.kind === "invite" && <InviteDialog onClose={close} onDone={finish} />}
          {dialog?.kind === "search" && <SearchDialog onClose={close} />}
          {dialog?.kind === "message" && <MessageDialog {...dialog} onClose={close} />}
          {dialog?.kind === "client" && <ClientDialog client={dialog.client} onClose={close} onDone={finish} />}
          {dialog?.kind === "template" && <TemplateDialog template={dialog.template} onClose={close} onDone={finish} />}
          {dialog?.kind === "project" && <ProjectDialog {...dialog} onClose={close} onDone={finish} />}
          {dialog?.kind === "task" && <TaskDialog projectId={dialog.projectId} onClose={close} onDone={finish} />}
        </Suspense>
        {confirming && (
          <Modal title={confirming.title} onClose={() => setConfirming(null)}>
            <p className="confirm-message">{confirming.message}</p>
            <div className="confirm-actions">
              <button className="secondary-button" type="button" onClick={() => setConfirming(null)}>
                Cancel
              </button>
              <button
                className="danger-button"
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
      return <Articles id={route.id} editing={route.tab === "edit"} key={route.id} />;
    case "time":
      return <Time />;
    case "settings":
      return <Settings />;
  }
  if (manager) {
    switch (route.page) {
      case "clients":
      case "client":
        return <Clients id={route.id} />;
      case "templates":
        return <Templates />;
      case "team":
        return <Team />;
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
