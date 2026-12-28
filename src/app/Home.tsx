import { Plus, UserPlus } from "lucide-react";
import { useState } from "react";
import { clearNotices, deleteItem, markAllRead, markRead, savePrefs } from "../services/workspace";
import { useApp } from "./AppContext";
import { MyDay, QuickTask, TeamDay } from "./Day";
import { NudgeRow } from "./Helper";
import { type Page, routeHash } from "./route";
import { type TaskGroup, TaskTable } from "./TaskTable";
import type { Project, Task } from "./types";
import { Avatar, Meter, PageHead, ProjectDot, Squiggle } from "./ui";
import { useProgress } from "./useProgress";
import { useTaskView } from "./views";
import { addDays, canEditTask, firstName, formatDate, formatToday, greeting, isOverdue, plural, sortByDueDate, timeAgo, today } from "./utils";

export function Home() {
  const { user, workspace, manager, owner, projects, tasks, members, days, nudges, open } = useApp();
  const mine = tasks.filter((task) => task.employeeIds.includes(user.id) && task.status !== "completed");
  const waiting = tasks.filter((task) => task.status === "review" && canEditTask(user, task, workspace.employerId));
  const late = manager ? tasks.filter((task) => isOverdue(task) && !task.isPrivate) : [];
  // Own work is in "My day" already.
  const needs = nudges.filter((nudge) => !nudge.id.startsWith("day/") && !(days && nudge.taskId && mine.some((task) => task.id === nudge.taskId)));
  const shown = projects.filter((project) => !project.archived).slice(-6).reverse();
  const numbers: [label: string, count: number, page: Page, bad?: boolean][] = [
    ["My overdue", mine.filter(isOverdue).length, "tasks", true],
    ["Due today", mine.filter((task) => task.dueDate === today()).length, "tasks"],
    ["My open tasks", mine.length, "tasks"],
  ];
  if (manager) numbers.unshift(["Waiting for approval", waiting.length, "reports"], ["Overdue in the team", late.length, "reports", true]);
  return (
    <>
      <div className="home-head">
        <div>
          <p>{formatToday()}</p>
          <h2>
            {greeting()}, {firstName(user.name)}
          </h2>
          <Squiggle />
        </div>
        <div className="page-actions">
          <button className="secondary-button" type="button" onClick={() => open({ kind: "task", projectId: null })}>
            <Plus size={16} />
            Private task
          </button>
          {manager && (
            <button className="primary-button" type="button" onClick={() => open({ kind: "project" })}>
              <Plus size={16} />
              New project
            </button>
          )}
        </div>
      </div>
      <div className="stats">
        {numbers.map(([label, count, page, bad]) => (
          <a href={routeHash({ page })} key={label}>
            <strong className={bad && count ? "overdue" : ""}>{count}</strong>
            <span>{label}</span>
          </a>
        ))}
      </div>
      {/* Most urgent first: what others wait for, then the team, then own work, then reference. */}
      {owner && !members.length && (
        <section className="card">
          <h3>Start here</h3>
          <p className="muted">Add your team, then create a project and give out the first tasks.</p>
          <button className="secondary-button" type="button" onClick={() => open({ kind: "invite" })}>
            <UserPlus size={16} />
            Add employee
          </button>
        </section>
      )}
      {!manager && <MyDay />}
      {needs.length > 0 && (
        <section className="card start-with">
          <h3>Needs you</h3>
          <ul>
            {needs.slice(0, 5).map((nudge) => (
              <NudgeRow nudge={nudge} key={nudge.id} />
            ))}
          </ul>
        </section>
      )}
      {manager && days && members.some((member) => member.id !== user.id) && (
        <section className="card">
          <div className="dash-head">
            <h3>Team today</h3>
            <a className="link-button" href="#/team">
              Earlier days
            </a>
          </div>
          <TeamDay days={days} date={today()} />
        </section>
      )}
      {waiting.length > 0 && (
        <section className="card">
          <TaskTable showProject groups={[{ id: "review", name: "Waiting for your approval", tasks: sortByDueDate(waiting) }]} />
        </section>
      )}
      {late.length > 0 && (
        <section className="card">
          <TaskTable showProject groups={[{ id: "late", name: "Overdue in the team", tasks: sortByDueDate(late).slice(0, 12) }]} />
          {late.length > 12 && <p className="muted">And {late.length - 12} more. See Reports.</p>}
        </section>
      )}
      {manager && <MyDay />}
      <QuickTask />
      <section className="card">
        <TaskTable showProject groups={[{ id: "mine", name: "My open tasks", tasks: sortByDueDate(mine).slice(0, 12), empty: "Nothing open. Enjoy the quiet." }]} />
        {mine.length > 12 && (
          <a className="link-button" href="#/tasks">
            See all {mine.length}
          </a>
        )}
      </section>
      <section className="card">
        <h3>Recent projects</h3>
        {shown.length ? <ProjectCards projects={shown} /> : <p className="muted">No projects yet.</p>}
      </section>
      <Notepad />
    </>
  );
}

// A private place for loose notes; a line can become a task.
function Notepad() {
  const { who, prefs, open, run } = useApp();
  const [text, setText] = useState<string | null>(null);
  const saved = prefs.notepad ?? "";
  const value = text ?? saved;
  return (
    <section className="card">
      <div className="dash-head">
        <h3>Notepad</h3>
        <button className="link-button" type="button" disabled={!value.trim()} onClick={() => open({ kind: "task", projectId: null, title: value.trim().split("\n")[0].slice(0, 200) })}>
          Make the first line a task
        </button>
      </div>
      <textarea
        aria-label="Notepad"
        placeholder="Only you see this. It is saved when you click away."
        rows={4}
        maxLength={20000}
        value={value}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => text !== null && text !== saved && run(savePrefs(who, { notepad: text }).then(() => setText(null)), "Notepad saved.")}
      />
    </section>
  );
}

function ProjectCards({ projects }: { projects: Project[] }) {
  const { manager } = useApp();
  const progress = useProgress(projects);
  return (
    <div className="card-grid">
      {projects.map((project) => {
        const { done, total } = progress(project.id);
        return (
          <a className="item-card" href={`#/project/${project.id}`} key={project.id}>
            <ProjectDot project={project} />
            <strong>{project.name}</strong>
            <small>
              {[project.clientName, `${done} of ${plural(total, manager ? "task" : "own task")} done`, project.dueDate && `due ${formatDate(project.dueDate)}`].filter(Boolean).join(" · ")}
            </small>
            <Meter value={total ? done / total : 0} label={`${project.name} progress`} />
          </a>
        );
      })}
    </div>
  );
}

export function Projects() {
  const { projects, manager, open } = useApp();
  const [archived, setArchived] = useState(false);
  const [text, setText] = useState("");
  const query = text.trim().toLowerCase();
  const shown = projects.filter((project) => Boolean(project.archived) === archived && `${project.name} ${project.clientName ?? ""}`.toLowerCase().includes(query));
  return (
    <>
      <PageHead title="Projects">
        {manager && (
          <button className="primary-button" type="button" onClick={() => open({ kind: "project" })}>
            <Plus size={16} />
            New project
          </button>
        )}
      </PageHead>
      <div className="filter-bar">
        <input type="search" placeholder="Find a project or client" aria-label="Find a project" value={text} onChange={(event) => setText(event.target.value)} />
        <label className="check">
          <input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />
          Archived
        </label>
      </div>
      {shown.length ? <ProjectCards projects={shown} /> : <div className="empty-state">{archived ? "No archived projects." : "No projects found."}</div>}
    </>
  );
}

// Tasks by the day they are due.
export function DueList({ tasks }: { tasks: Task[] }) {
  const { shown, bar, config } = useTaskView({ tasks, show: { columns: true } });
  const now = today();
  const week = addDays(now, 7);
  const groups: TaskGroup[] = [];
  const add = (id: string, name: string, test: (task: Task) => boolean) => {
    const list = shown.filter(test);
    if (list.length) groups.push({ id, name, tasks: list });
  };
  const openOn = (test: (due: string) => boolean) => (task: Task) => task.status !== "completed" && test(task.dueDate);
  add("late", "Overdue", openOn((due) => Boolean(due) && due < now));
  add("today", "Today", openOn((due) => due === now));
  add("week", "Next 7 days", openOn((due) => due > now && due <= week));
  add("later", "Later", openOn((due) => due > week));
  add("none", "No date", openOn((due) => !due));
  add("done", "Completed", (task) => task.status === "completed");
  return (
    <>
      {bar}
      {groups.length ? (
        <section className="card">
          <TaskTable showProject groups={groups} columns={config.columns} manual={config.sort === "manual"} />
        </section>
      ) : (
        <div className="empty-state">No tasks here.</div>
      )}
    </>
  );
}

export function MyTasks() {
  const { user, tasks, open } = useApp();
  return (
    <>
      <PageHead title="My tasks">
        <button className="primary-button" type="button" onClick={() => open({ kind: "task", projectId: null })}>
          <Plus size={16} />
          Private task
        </button>
      </PageHead>
      <DueList tasks={tasks.filter((task) => task.employeeIds.includes(user.id))} />
    </>
  );
}

export function Inbox() {
  const { user, who, tasks, notices, reminders, lookup, nameOf, open, openTask, run } = useApp();
  const unread = notices.filter((notice) => !notice.read);
  const due = sortByDueDate(tasks.filter((task) => task.employeeIds.includes(user.id) && task.status !== "completed" && task.dueDate && task.dueDate <= today()));
  return (
    <>
      <PageHead title="Inbox" note={unread.length ? `${unread.length} unread` : "All read"}>
        <button className="secondary-button" type="button" onClick={() => open({ kind: "reminder" })}>
          <Plus size={16} />
          Reminder
        </button>
        {unread.length > 0 && (
          <button className="secondary-button" type="button" onClick={() => run(markAllRead(who))}>
            Mark all read
          </button>
        )}
        {notices.length > 0 && (
          <button className="secondary-button" type="button" onClick={() => run(clearNotices(who), "Inbox cleared.")}>
            Clear
          </button>
        )}
      </PageHead>
      {reminders.length > 0 && (
        <section className="card">
          <h3>Reminders</h3>
          <ul className="subtasks">
            {[...reminders].sort((a, b) => a.at - b.at).map((reminder) => (
              <li key={reminder.id}>
                <span className={reminder.at <= Date.now() ? "overdue" : ""}>
                  {reminder.taskId ? (
                    <button className="link-button" type="button" onClick={() => openTask(reminder.taskId)}>
                      {reminder.text}
                    </button>
                  ) : (
                    reminder.text
                  )}{" "}
                  <small>{new Date(reminder.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</small>
                </span>
                <button className="link-button" type="button" onClick={() => run(deleteItem(who, "reminders", reminder.id), "Reminder done.")}>
                  Done
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {due.length > 0 && (
        <section className="card">
          <TaskTable showProject groups={[{ id: "due", name: "Due today or overdue", tasks: due }]} />
        </section>
      )}
      <section className="card">
        {notices.length ? (
          <ul className="notice-list">
            {notices.map((notice) => (
              <li key={notice.id}>
                <button
                  className={notice.read ? "" : "unread"}
                  type="button"
                  onClick={() => {
                    if (!notice.read) run(markRead(who, notice.id));
                    if (notice.taskId) openTask(notice.taskId);
                  }}
                >
                  <Avatar person={lookup.get(notice.from)} />
                  <span>
                    <strong>{nameOf(notice.from)}</strong> {notice.text}
                  </span>
                  <small>{timeAgo(notice.createdAt)}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No messages. New tasks, comments and approvals show up here.</p>
        )}
      </section>
    </>
  );
}
