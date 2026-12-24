import { MessageCircle, Plus, UserPlus } from "lucide-react";
import { useState } from "react";
import { clearNotices, deleteItem, markAllRead, markRead, savePrefs, updateMember, watchDays } from "../services/workspace";
import { useApp } from "./AppContext";
import { MyDay, QuickTask, TeamDay } from "./Day";
import { NudgeRow } from "./Helper";
import { go, type Page, routeHash } from "./route";
import { type TaskGroup, TaskTable } from "./TaskTable";
import type { Day, Member, Project, Role, Task } from "./types";
import { Avatar, Loading, Meter, PageHead, ProjectDot, Squiggle, useWatch } from "./ui";
import { useProgress } from "./useProgress";
import { useTaskView } from "./views";
import { addDays, canEditTask, COLUMNS, firstName, formatDate, formatToday, greeting, isOverdue, memberUpdate, plural, sortByDueDate, timeAgo, today } from "./utils";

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

export function MyTasks() {
  const { user, tasks, open } = useApp();
  const { shown, bar, config } = useTaskView({ tasks: tasks.filter((task) => task.employeeIds.includes(user.id)), show: { columns: true } });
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
      <PageHead title="My tasks">
        <button className="primary-button" type="button" onClick={() => open({ kind: "task", projectId: null })}>
          <Plus size={16} />
          Private task
        </button>
      </PageHead>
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

function DeleteMember({ member }: { member: Member }) {
  const { who, tasks, confirm, run } = useApp();
  const left = tasks.filter((task) => task.status !== "completed" && task.employeeIds.includes(member.id)).length;
  return (
    <button
      className="secondary-button danger"
      type="button"
      aria-label={`Delete ${member.name}`}
      onClick={() =>
        confirm(
          "Delete employee",
          `Delete ${member.name} and their login? They lose access, chat and notifications now, and the login is erased when they next open OperionOS. ${left ? `${plural(left, "open task")} will need someone else. ` : ""}Finished work and messages stay under their name. This cannot be undone.`,
          () => run(updateMember(who, member.email, { active: false, deleted: true }, `Deleted ${member.name} (${member.email}) and their login`), `${member.name} deleted.`),
        )
      }
    >
      Delete
    </button>
  );
}

export function Team() {
  const { who, owner, members, people, tasks, open, confirm, run } = useApp();
  const paused = people.filter((person) => person.active === false && !person.deleted && person.role !== "employer");
  const [date, setDate] = useState(today);
  const { data: days, error } = useWatch<Day[]>((onData, onError) => watchDays(who, true, date, onData, onError), date);
  return (
    <>
      <PageHead title="Team" note={plural(members.length, "member")}>
        {owner && (
          <button className="primary-button" type="button" onClick={() => open({ kind: "invite" })}>
            <UserPlus size={16} />
            Add employee
          </button>
        )}
      </PageHead>
      {members.length > 0 && (
        <section className="card">
          <div className="dash-head">
            <h3>{date === today() ? "Today" : formatDate(date)}</h3>
            <input type="date" aria-label="Day" value={date} max={today()} onChange={(event) => event.target.value && setDate(event.target.value)} />
          </div>
          {days ? <TeamDay days={days} date={date} /> : <Loading error={error} />}
        </section>
      )}
      {members.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Access</th>
                {COLUMNS.slice(0, 3).map((column) => (
                  <th className="number" key={column.status}>
                    {column.title}
                  </th>
                ))}
                <th className="number">Overdue</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const own = tasks.filter((task) => task.employeeIds.includes(member.id));
                return (
                  <tr key={member.id}>
                    <td>
                      <span className="person-cell">
                        <Avatar person={member} className="person-avatar" />
                        <span>
                          <a href={routeHash({ page: "team", find: member.name })} title={`Tasks of ${member.name}`}>
                            {member.name}
                          </a>
                          <small>{[member.designation, member.email].filter(Boolean).join(" · ")}</small>
                        </span>
                      </span>
                    </td>
                    <td>
                      {owner ? (
                        <div className="access-cell">
                          <select
                            aria-label={`Access for ${member.name}`}
                            value={member.role}
                            onChange={(event) => {
                              const role = event.target.value as Role;
                              run(updateMember(who, member.email, { role }, `Gave ${member.name} ${role === "admin" ? "admin" : "team"} access`), `${member.name} updated.`);
                            }}
                          >
                            <option value="employee">Team</option>
                            <option value="admin">Admin</option>
                          </select>
                          <button
                            className="secondary-button"
                            type="button"
                            aria-label={`Pause ${member.name}`}
                            onClick={() =>
                              confirm("Pause access", `Pause ${member.name}? They cannot open OperionOS until you give access back. Their login, tasks and chats stay.`, () =>
                                run(updateMember(who, member.email, { active: false }, `Paused the access of ${member.name}`), `${member.name} paused.`),
                              )
                            }
                          >
                            Pause
                          </button>
                          <DeleteMember member={member} />
                        </div>
                      ) : member.role === "admin" ? (
                        "Admin"
                      ) : (
                        "Team"
                      )}
                    </td>
                    {COLUMNS.slice(0, 3).map((column) => (
                      <td className="number" key={column.status}>
                        {own.filter((task) => task.status === column.status).length}
                      </td>
                    ))}
                    <td className="number">{own.filter(isOverdue).length}</td>
                    <td className="row-buttons">
                      <button
                        type="button"
                        title="Task list for WhatsApp"
                        aria-label={`Message ${member.name} their tasks`}
                        onClick={() => open({ kind: "message", title: `Tasks for ${member.name}`, phone: member.phone ?? "", text: memberUpdate(member, tasks) })}
                      >
                        <MessageCircle size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">No team members yet.</div>
      )}
      {owner && paused.length > 0 && (
        <section className="card">
          <h3>Paused</h3>
          <ul className="paused-people">
            {paused.map((member) => (
              <li key={member.id}>
                <Avatar person={member} className="person-avatar" />
                <span>
                  <strong>{member.name}</strong>
                  <small>{member.email}</small>
                </span>
                <span className="access-cell">
                  <button className="secondary-button" type="button" aria-label={`Give access back to ${member.name}`} onClick={() => run(updateMember(who, member.email, { active: true }, `Gave ${member.name} access again`), `${member.name} is back. Their old password still works.`)}>
                    Give access back
                  </button>
                  <DeleteMember member={member} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="muted">
        Team: sees own tasks. Admin: sees and gives out all shared work. Only the owner can delete work and change access.{" "}
        <button className="link-button" type="button" onClick={() => go({ page: "reports" })}>
          See workload report
        </button>
      </p>
    </>
  );
}
