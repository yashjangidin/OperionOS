import { GripVertical, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { saveTemplate, updateProject } from "../services/workspace";
import { useApp } from "./AppContext";
import { CalendarBoard } from "./CalendarBoard";
import { Files } from "./files";
import { routeHash } from "./route";
import { droppedTask, type TaskGroup, TaskTable, useTaskFilter } from "./TaskTable";
import type { Project, Task, TaskStatus } from "./types";
import { Avatar, Meter, Modal, ProjectDot, RichText, useSubmit } from "./ui";
import { useProgress } from "./useProgress";
import { canChangeStatus, canSetStatus, COLUMNS, field, formatDate, isOverdue, newId, plural, templateFromTasks } from "./utils";

const TABS = { list: "List", board: "Board", calendar: "Calendar", files: "Files" };
type Tab = keyof typeof TABS;
type GroupBy = "section" | "person" | "priority" | "status";

export function ProjectView({ project, tab: wanted }: { project: Project; tab: string }) {
  const { who, manager, owner, clients, tasks: allTasks, open, run, askDeleteProject } = useApp();
  const tab: Tab = wanted in TABS ? (wanted as Tab) : "list";
  const [menuOpen, setMenuOpen] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupBy>("section");
  const tasks = allTasks.filter((task) => !task.isPrivate && task.projectId === project.id);
  const { shown, bar, active } = useTaskFilter(
    tasks,
    tab === "list" && (
      <select aria-label="Group by" value={groupBy} onChange={(event) => setGroupBy(event.target.value as GroupBy)}>
        <option value="section">Group: section</option>
        <option value="person">Group: person</option>
        <option value="priority">Group: priority</option>
        <option value="status">Group: status</option>
      </select>
    ),
  );
  const { done, total } = useProgress([project])(project.id);
  const client = clients.find((item) => item.id === project.clientId);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element).closest(".project-menu-wrap")) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);
  const pick = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };
  return (
    <>
      <div className="project-top">
        <ProjectDot project={project} size="large" />
        <div>
          <h2>{project.name}</h2>
          <p className="muted">
            {client ? <a href={routeHash({ page: "client", id: client.id })}>{client.name}</a> : project.clientName}
            {project.clientName && " · "}
            {[`${done} of ${total} done`, project.dueDate && `due ${formatDate(project.dueDate)}`, project.archived && "archived"].filter(Boolean).join(" · ")}
          </p>
          <Meter value={total ? done / total : 0} label="Project progress" />
        </div>
        <div className="page-actions">
          {manager && (
            <button className="primary-button" type="button" onClick={() => open({ kind: "task", projectId: project.id })}>
              <Plus size={16} />
              Add task
            </button>
          )}
          {manager && (
            <div className="project-menu-wrap">
              <button className="more-button" type="button" aria-label="Project actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>
                •••
              </button>
              {menuOpen && (
                <div className="project-actions-menu">
                  <button type="button" onClick={pick(() => open({ kind: "project", project }))}>
                    Edit project
                  </button>
                  <button
                    type="button"
                    disabled={!tasks.length}
                    onClick={pick(() =>
                      run(
                        saveTemplate(who, { id: newId(), name: project.name, description: project.description.slice(0, 1000), tasks: templateFromTasks(tasks), createdAt: Date.now() }),
                        "Saved in Templates.",
                      ),
                    )}
                  >
                    Save as template
                  </button>
                  <button
                    type="button"
                    onClick={pick(() =>
                      run(
                        updateProject(who, project.id, { archived: !project.archived }, `${project.archived ? "Restored" : "Archived"} the project "${project.name}"`),
                        project.archived ? "Project restored." : "Project archived. Find it under Projects.",
                      ),
                    )}
                  >
                    {project.archived ? "Restore" : "Archive"}
                  </button>
                  {owner && (
                    <button className="delete-project-button" type="button" onClick={pick(() => askDeleteProject(project))}>
                      Delete project
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {project.description && (
        <div className="project-about">
          <RichText text={project.description} />
        </div>
      )}
      <nav className="project-tabs" aria-label="Project views">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <a className={tab === key ? "active" : ""} aria-current={tab === key ? "page" : undefined} href={routeHash({ page: "project", id: project.id, tab: key })} key={key}>
            {TABS[key]}
          </a>
        ))}
      </nav>
      {tab !== "files" && bar}
      {tab === "list" && <ProjectList project={project} tasks={shown} groupBy={groupBy} filtering={active} />}
      {tab === "board" && <TaskColumns tasks={shown} />}
      {tab === "calendar" && <CalendarBoard tasks={shown} />}
      {tab === "files" && <Files owner="projects" id={project.id} canAdd={manager} canDeleteAny={manager} />}
    </>
  );
}

function ProjectList({ project, tasks, groupBy, filtering }: { project: Project; tasks: Task[]; groupBy: GroupBy; filtering: boolean }) {
  const { manager, nameOf, saveTask, saveSections, confirm } = useApp();
  const [adding, setAdding] = useState(false);
  const sections = [{ id: "", name: "Tasks" }, ...project.sections];
  // Tasks of a deleted section fall back to the first one.
  const sectionOf = (task: Task) => (sections.some((section) => section.id === task.sectionId) ? task.sectionId : "");
  let groups: TaskGroup[];
  if (groupBy === "person") {
    const ids = [...new Set(tasks.flatMap((task) => task.employeeIds))];
    groups = ids.map((id) => ({ id, name: nameOf(id), tasks: tasks.filter((task) => task.employeeIds.includes(id)) })).sort((a, b) => a.name.localeCompare(b.name));
  } else if (groupBy === "priority") {
    groups = (["high", "medium", "low"] as const).map((priority) => ({ id: priority, name: `${priority[0].toUpperCase()}${priority.slice(1)}`, tasks: tasks.filter((task) => task.priority === priority) }));
  } else if (groupBy === "status") {
    groups = COLUMNS.map((column) => ({ id: column.status, name: column.title, tasks: tasks.filter((task) => task.status === column.status) }));
  } else {
    groups = sections.map((section) => ({
      id: section.id,
      name: section.name,
      tasks: tasks.filter((task) => sectionOf(task) === section.id),
      empty: filtering ? "Nothing matches." : section.id ? "Drop tasks here." : manager ? "Add a task to this project." : "No tasks for you here yet.",
      onDrop: (task) => sectionOf(task) !== section.id && saveTask(task, { sectionId: section.id }),
      onDelete:
        section.id && manager
          ? () =>
              confirm("Delete section", `Delete ${section.name}? Its tasks move to the first section.`, () =>
                saveSections(project, project.sections.filter((item) => item.id !== section.id)),
              )
          : undefined,
    }));
  }
  return (
    <section className="card">
      <TaskTable groups={groups} />
      {manager && groupBy === "section" && (
        <button className="add-section-button" type="button" onClick={() => setAdding(true)}>
          <Plus size={17} />
          Add section
        </button>
      )}
      {adding && (
        <Modal title="Add section" onClose={() => setAdding(false)}>
          <SectionForm project={project} onDone={() => setAdding(false)} />
        </Modal>
      )}
    </section>
  );
}

function SectionForm({ project, onDone }: { project: Project; onDone: () => void }) {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "sectionName");
    if (!name) throw new Error("Add a name.");
    await updateProject(who, project.id, { sections: [...project.sections, { id: newId(), name }] });
    onDone();
  }, "Could not add the section.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="sectionName" placeholder="Section name" aria-label="Section name" maxLength={80} required />
      {error}
      <button className="primary-button" type="submit" disabled={busy || project.sections.length >= 50}>
        Add section
      </button>
    </form>
  );
}

function TaskColumns({ tasks }: { tasks: Task[] }) {
  const { user, workspace, lookup, saveTask, openTask, run } = useApp();
  const [over, setOver] = useState<TaskStatus | null>(null);
  return (
    <div className="board">
      {COLUMNS.map(({ status, title }) => {
        const items = tasks.filter((task) => task.status === status);
        return (
          <section
            className={`board-column ${status} ${over === status ? "over" : ""}`}
            key={status}
            aria-label={title}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(status);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(event) => {
              const task = droppedTask(event, tasks);
              setOver(null);
              if (!task || task.status === status) return;
              if (canSetStatus(user, task, workspace.employerId, status)) saveTask(task, { status }, `Moved to ${title}.`);
              else run(Promise.reject(new Error("This work needs approval. Move it to In review.")));
            }}
          >
            <h3>
              {title} <small>{items.length}</small>
            </h3>
            {items.length ? (
              items.map((task) => {
                const steps = task.subtasks ?? [];
                return (
                  <article
                    className="board-card"
                    key={task.id}
                    draggable={canChangeStatus(user, task, workspace.employerId)}
                    onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)}
                  >
                    <button type="button" onClick={() => openTask(task.id)}>
                      {task.title}
                    </button>
                    <GripVertical size={15} />
                    <div>
                      <span className={`chip ${task.priority}`}>{task.priority}</span>
                      {steps.length > 0 && <small>{`${steps.filter((step) => step.done).length}/${plural(steps.length, "step")}`}</small>}
                      <small className={isOverdue(task) ? "overdue" : ""}>{formatDate(task.dueDate)}</small>
                      <span className="task-people">
                        {task.employeeIds.slice(0, 3).map((id) => (
                          <Avatar person={lookup.get(id)} key={id} />
                        ))}
                      </span>
                    </div>
                  </article>
                );
              })
            ) : (
              <p className="group-empty">Drop tasks here</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
