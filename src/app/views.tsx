// Every way to look at a set of tasks, for one project, a space, or everything. The address holds the view: #/project/ID/gantt
import { GripVertical, Plus, SlidersHorizontal } from "lucide-react";
import { type ReactNode, Suspense, useState } from "react";
import { part } from "./load";
import { changeItem, deleteItem, recentFeed, saveItem } from "../services/workspace";
import { addTasks, newTask } from "./actions";
import { useApp } from "./AppContext";
import { CalendarBoard } from "./CalendarBoard";
import { Files } from "./files";
import { Cell, COLUMNS_ALL, DEFAULT_COLUMNS, fieldColumn, People, StatusPick } from "./pickers";
import { go, type Page, routeHash } from "./route";
import { columnTotal, dragTask, droppedTask, type TaskGroup, TaskTable, useMove } from "./TaskTable";
import type { FeedItem, Project, SavedView, Section, Task } from "./types";
import { Avatar, download, Loading, Menu, Modal, onBlank, usePhone, useSubmit, useWatch } from "./ui";
import { readLine } from "./quick";
import { canChangeStatus, csv, field, formatDate, hours, isOverdue, isoDay, newId, plural, timeAgo, today } from "./utils";
import { columnsFor, DEFAULT_STAGES, fieldsFor, fieldText, filterTasks, type GroupBy, groupTasks, nest, NO_FILTER, NUMERIC, openBlockers, sortTasks, stageOf, type TaskFilter, type TaskSort, TYPES } from "./work";

const Gantt = part(() => import("./Gantt"));
const Timeline = part(() => import("./Gantt").then((module) => ({ default: module.Timeline })));
const Workload = part(() => import("./Gantt").then((module) => ({ default: module.Workload })));
const MindMap = part(() => import("./MindMap"));

export const KINDS = { list: "List", board: "Board", calendar: "Calendar", gantt: "Gantt", table: "Table", timeline: "Timeline", workload: "Workload", map: "Mind map", activity: "Activity", files: "Files" };
export type Kind = keyof typeof KINDS;
const FIRST: Kind[] = ["list", "board", "calendar", "gantt", "table"];

export type ViewConfig = { filter: TaskFilter; sort: TaskSort; group: GroupBy; columns: string[]; hideDone: boolean; mine: boolean };
const BASE: ViewConfig = { filter: NO_FILTER, sort: "due", group: "status", columns: DEFAULT_COLUMNS, hideDone: false, mine: false };
function readConfig(view: SavedView | undefined, start: ViewConfig): ViewConfig {
  try {
    const saved = view ? (JSON.parse(view.config) as Partial<ViewConfig>) : {};
    return { ...start, ...saved, filter: { ...NO_FILTER, ...saved.filter } };
  } catch {
    return start; // a damaged view opens as a plain one
  }
}

// Applies a view's settings to a list of tasks and draws the bar to change them.
export function useTaskView({ tasks, project, saved, start = {}, show = {}, extra }: { tasks: Task[]; project?: Project; saved?: SavedView; start?: Partial<ViewConfig>; show?: { group?: boolean; columns?: boolean }; extra?: (view: { shown: Task[]; config: ViewConfig; changed: boolean }) => ReactNode }) {
  const { user, nameOf, fields, projects, loadOlder } = useApp();
  const first = readConfig(saved, { ...BASE, ...start });
  const [config, setConfig] = useState(first);
  const [more, setMore] = useState(false);
  const { filter } = config;
  const set = (part: Partial<ViewConfig>) => setConfig((current) => ({ ...current, ...part }));
  const setFilter = (part: Partial<TaskFilter>) => set({ filter: { ...filter, ...part } });
  const own = project ? fieldsFor(fields, project.id) : fields;
  const people = [...new Set(tasks.flatMap((task) => task.employeeIds))].map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name));
  const tags = [...new Set(tasks.flatMap((task) => task.tags ?? []))].sort();
  const { text: _text, ...rest } = filter;
  const count = Object.entries(rest).filter(([key, value]) => value && key !== "value").length;
  const active = Boolean(filter.text) || count > 0 || config.mine;
  const picked = tasks.filter((task) => (!config.hideDone || task.status !== "completed") && (!config.mine || task.employeeIds.includes(user.id)));
  const shown = sortTasks(filterTasks(picked, filter), config.sort);
  const custom = own.find((item) => item.id === filter.field);
  const select = (label: string, key: keyof TaskFilter, options: [string, string][]) => (
    <select aria-label={label} value={filter[key]} onChange={(event) => setFilter({ [key]: event.target.value, ...(key === "field" ? { value: "" } : {}) })}>
      <option value="">{label}</option>
      {options.map(([value, name]) => (
        <option value={value} key={value}>
          {name}
        </option>
      ))}
    </select>
  );
  const changed = JSON.stringify(config) !== JSON.stringify(first);
  const bar = (
    <>
      <div className="filter-bar">
        <input type="search" placeholder="Find a task" aria-label="Find a task" value={filter.text} onChange={(event) => setFilter({ text: event.target.value })} />
        <button className={`secondary-button ${count ? "on" : ""}`} type="button" aria-expanded={more} onClick={() => setMore((value) => !value)}>
          <SlidersHorizontal size={15} />
          Filter{count ? ` (${count})` : ""}
        </button>
        {show.group && (
          <select aria-label="Group by" value={config.group} onChange={(event) => set({ group: event.target.value as GroupBy })}>
            <option value="status">Group: status</option>
            {project && <option value="section">Group: section</option>}
            {!project && projects.length > 0 && <option value="project">Group: project</option>}
            <option value="person">Group: person</option>
            <option value="priority">Group: priority</option>
            <option value="due">Group: due date</option>
            <option value="tag">Group: tag</option>
            <option value="type">Group: type</option>
            {own.filter((item) => item.type === "dropdown").map((item) => (
              <option value={`field:${item.id}`} key={item.id}>
                Group: {item.name}
              </option>
            ))}
            <option value="none">No groups</option>
          </select>
        )}
        <select aria-label="Sort by" value={config.sort} onChange={(event) => set({ sort: event.target.value as TaskSort })}>
          <option value="due">Sort: due date</option>
          <option value="start">Sort: start date</option>
          <option value="priority">Sort: priority</option>
          <option value="name">Sort: name</option>
          <option value="newest">Sort: newest</option>
          <option value="updated">Sort: last changed</option>
          <option value="manual">Sort: by hand</option>
        </select>
        {people.length > 1 && (
          <button className={`secondary-button ${config.mine ? "on" : ""}`} type="button" aria-pressed={config.mine} title="Only my tasks" onClick={() => set({ mine: !config.mine })}>
            Me
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={config.hideDone} onChange={(event) => set({ hideDone: event.target.checked })} />
          Hide completed
        </label>
        {active && (
          <button className="link-button" type="button" onClick={() => set({ filter: NO_FILTER, mine: false })}>
            Clear filters
          </button>
        )}
        {loadOlder && !config.hideDone && (
          <button className="link-button" type="button" onClick={loadOlder}>
            Load older completed tasks
          </button>
        )}
        {extra?.({ shown, config, changed })}
      </div>
      {more && (
        <div className="filter-bar filter-more">
          {select("Any person", "person", [...people.map((person) => [person.id, person.name] as [string, string]), ["none", "Unassigned"]])}
          {select("Any status", "status", (project ? columnsFor(tasks, project) : DEFAULT_STAGES).map((stage) => [stage.id, stage.name]))}
          {select("Any priority", "priority", [["urgent", "Urgent"], ["high", "High"], ["medium", "Medium"], ["low", "Low"]])}
          {select("Any date", "due", [["overdue", "Overdue"], ["today", "Due today"], ["week", "Next 7 days"], ["none", "No date"]])}
          {tags.length > 0 && select("Any tag", "tag", tags.map((tag) => [tag, tag]))}
          {select("Any type", "type", TYPES.map((type) => [type.value, type.label]))}
          {own.length > 0 && select("Any field", "field", own.filter((item) => item.type !== "formula").map((item) => [item.id, item.name]))}
          {custom &&
            (custom.options?.length ? (
              select("Any value", "value", custom.options.map((option) => [option.id, option.name]))
            ) : (
                <input type="search" placeholder={`${custom.name} contains`} aria-label={`${custom.name} contains`} value={filter.value} onChange={(event) => setFilter({ value: event.target.value })} />
              ))}
            {show.columns && (
              <fieldset className="column-picker">
                <legend>Columns</legend>
                {[...COLUMNS_ALL.filter((column) => column.id !== "project" || !project), ...own.map(fieldColumn)].map((column) => (
                  <label className="check" key={column.id}>
                    <input type="checkbox" checked={config.columns.includes(column.id)} onChange={() => set({ columns: config.columns.includes(column.id) ? config.columns.filter((id) => id !== column.id) : [...config.columns, column.id] })} />
                    {column.name}
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}
      </>
    );
    return { shown, bar, active, config };
  }

  type Scope = { page: Page; id: string; tab: string; tasks: Task[]; projects: Project[]; project?: Project; onDeleteSection?: (section: Section) => void; children?: ReactNode };
  export function TaskViews(props: Scope) {
    const { views, fields } = useApp();
    const { page, id, tab, project } = props;
    const scope = `${page}/${id}`;
    const list = views.filter((view) => view.scope === scope && view.kind in KINDS);
    const saved = list.find((view) => view.id === tab);
    const kind: Kind = saved ? (saved.kind as Kind) : tab in KINDS && (project || tab !== "files") ? (tab as Kind) : "list";
    const link = (key: string) => routeHash({ page, id, tab: key });
    const others = (Object.keys(KINDS) as Kind[]).filter((key) => !FIRST.includes(key) && (project || key !== "files"));
    const active = saved?.id ?? kind;
    const phone = usePhone();
    const item = (key: string, name: string) => (
      <a className={active === key ? "active" : ""} aria-current={active === key ? "page" : undefined} href={link(key)} key={key}>
        {name}
      </a>
    );
    return (
      <>
        {phone ? (
          <select className="view-pick" aria-label="View" value={active} onChange={(event) => go({ page, id, tab: event.target.value })}>
            {[...FIRST, ...others].map((key) => (
              <option value={key} key={key}>
                View: {KINDS[key]}
              </option>
            ))}
            {list.map((view) => (
              <option value={view.id} key={view.id}>
                View: {view.name}
              </option>
            ))}
          </select>
        ) : (
        <div className="view-tabs">
          <nav className="project-tabs" aria-label="Views">
            {FIRST.map((key) => item(key, KINDS[key]))}
            {others.includes(kind) && !saved && item(kind, KINDS[kind])}
            {list.map((view) => item(view.id, view.shared ? view.name : `${view.name} ·`))}
          </nav>
          <select aria-label="More views" value="" onChange={(event) => go({ page, id, tab: event.target.value })}>
            <option value="" disabled>
              More views
            </option>
            {others.map((key) => (
              <option value={key} key={key}>
                {KINDS[key]}
              </option>
            ))}
          </select>
        </div>
      )}
      {/* A new custom field gets its column in the table right away. */}
      <View {...props} kind={kind} saved={saved} scope={scope} key={kind === "table" ? `${active} ${fields.map((item) => item.id).join()}` : active} />
    </>
  );
}

function View({ kind, saved, scope, tasks, projects, project, page, id, onDeleteSection, children }: Scope & { kind: Kind; saved?: SavedView; scope: string }) {
  const app = useApp();
  const { who, user, people, manager, fields, members, nameOf, run, confirm } = app;
  const canGroup = kind === "list" || kind === "board" || kind === "table";
  const mayChange = saved && (saved.by === user.id || manager);
  const [toSave, setToSave] = useState<ViewConfig | null>(null);
  const { shown, bar, active, config } = useTaskView({
    tasks,
    project,
    saved,
    start: { group: kind === "list" && project?.sections.length ? "section" : kind === "table" ? "none" : "status", ...(kind === "table" ? { columns: ["people", "priority", "start", "due", "estimate", "points", ...(project ? fieldsFor(fields, project.id).map((item) => `field:${item.id}`) : [])] } : {}) },
    show: { group: canGroup, columns: kind === "list" || kind === "table" },
    extra: ({ shown, config, changed }) => (
      <Menu label="View options">
        <button type="button" onClick={() => setToSave(config)}>
          Save as a new view
        </button>
        {mayChange && (
          <>
            <button type="button" disabled={!changed} onClick={() => run(changeItem(who, "views", saved.id, { config: JSON.stringify(config) }), "View saved.")}>
              Update “{saved.name}”
            </button>
            <button
              type="button"
              onClick={() =>
                confirm("Delete view", `Delete the view ${saved.name}? The tasks stay.`, () => {
                  go({ page, id });
                  run(deleteItem(who, "views", saved.id), "View deleted.");
                })
              }
            >
              Delete this view
            </button>
          </>
        )}
        <button type="button" onClick={() => download(`tasks-${today()}.csv`, "text/csv", taskCsv(shown, app))}>
          Download as CSV
        </button>
      </Menu>
    ),
  });
  const groups: TaskGroup[] = groupTasks(shown, config.group, { project, projects, fields, people: kind === "board" ? members : [], nameOf })
    .filter((group) => group.tasks.length || (["status", "section"].includes(config.group) && !active) || kind === "board")
    .map((group) => ({
      ...group,
      empty: active ? "Nothing matches." : manager ? "Drop tasks here." : "No tasks for you here yet.",
      onDelete: onDeleteSection && config.group === "section" && group.id ? () => onDeleteSection(group) : undefined,
    }));
  const onAdd =
    manager && (project || config.group === "project") && !project?.archived
      ? (title: string, group: TaskGroup) => {
          const { custom, ...patch } = group.patch?.() ?? {};
          const line = readLine(title, { people: people.filter((person) => person.active !== false), projects: [], userId: user.id });
          if (line.title) Object.assign(patch, { title: line.title }, line.dueDate && { dueDate: line.dueDate }, line.priority && { priority: line.priority }, line.employeeIds.length && { employeeIds: line.employeeIds });
          return addTasks(app, [newTask(app, { title, projectId: project?.id ?? "", ...patch, ...(custom && Object.values(custom).some((value) => value !== null) ? { custom } : {}) })]);
        }
      : undefined;
  const tools = { tasks: shown, project };
  return (
    <>
      {kind === "files" && project ? <Files owner="projects" id={project.id} canAdd={manager} canDeleteAny={manager} /> : bar}
      <Suspense fallback={<Loading error="" />}>
        {kind === "list" && (
          <section className="card">
            <TaskTable groups={groups} columns={config.columns} showProject={!project} manual={config.sort === "manual"} onAdd={onAdd} />
            {config.group === "section" && children}
          </section>
        )}
        {kind === "board" && <Board groups={groups} project={project} onAdd={onAdd} />}
        {kind === "table" && <Sheet groups={groups} columns={config.columns} />}
        {kind === "calendar" && <CalendarBoard {...tools} />}
        {kind === "gantt" && <Gantt {...tools} />}
        {kind === "timeline" && <Timeline {...tools} />}
        {kind === "workload" && <Workload {...tools} />}
        {kind === "map" && <MindMap {...tools} projects={projects} />}
        {kind === "activity" && <Activity tasks={tasks} />}
      </Suspense>
      {toSave && (
        <Modal title="Save view" onClose={() => setToSave(null)}>
          <ViewForm
            onSave={async (name, shared) => {
              const view: SavedView = { id: newId(), name, kind, scope, shared, by: user.id, config: JSON.stringify(toSave), createdAt: Date.now() };
              await saveItem(who, "views", view);
              setToSave(null);
              go({ page, id, tab: view.id });
            }}
          />
        </Modal>
      )}
    </>
  );
}

function ViewForm({ onSave }: { onSave: (name: string, shared: boolean) => Promise<void> }) {
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    await onSave(name, form.get("shared") === "on");
  }, "Could not save the view.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="name" placeholder="Name, such as Late this week" aria-label="View name" maxLength={80} required />
      <label className="check">
        <input name="shared" type="checkbox" />
        Share with the team
      </label>
      {error}
      <button className="primary-button" type="submit" disabled={busy}>
        Save view
      </button>
    </form>
  );
}

export function taskCsv(tasks: Task[], { projects, fields, nameOf }: Pick<ReturnType<typeof useApp>, "projects" | "fields" | "nameOf">) {
  const used = fields.filter((item) => tasks.some((task) => fieldText(task, item, fields, nameOf)));
  return csv([
    ["Task name", "Task ID", "Project", "Status", "Priority", "Type", "Assignees", "Start date", "Due date", "Completed", "Estimate", "Points", "Tags", "Parent", ...used.map((item) => item.name)],
    ...tasks.map((task) => {
      const project = projects.find((item) => item.id === task.projectId);
      return [
        task.title, task.id.slice(0, 8), project?.name ?? "", stageOf(task, project).name, task.priority, task.type ?? "task", task.employeeIds.map(nameOf).join("; "), task.assignedDate, task.dueDate,
        task.completedAt ? isoDay(new Date(task.completedAt)) : "", task.estimate ? hours(task.estimate) : "", task.points ?? "", (task.tags ?? []).join("; "), tasks.find((item) => item.id === task.parentId)?.title ?? "",
        ...used.map((item) => fieldText(task, item, fields, nameOf)),
      ];
    }),
  ]);
}

function Board({ groups, project, onAdd }: { groups: TaskGroup[]; project?: Project; onAdd?: (title: string, group: TaskGroup) => Promise<unknown> }) {
  const { user, workspace, projects, tasks: all, openTask, run } = useApp();
  const move = useMove();
  const [over, setOver] = useState("");
  const tasks = groups.flatMap((group) => group.tasks);
  return (
    <div className="board" style={{ "--count": groups.length } as React.CSSProperties}>
      {groups.map((group) => {
        const full = group.limit ? group.tasks.length > group.limit : false;
        return (
          <section
            className={`board-column ${over === group.id ? "over" : ""}`}
            key={group.id}
            aria-label={group.name}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(group.id);
            }}
            onDragLeave={() => setOver("")}
            onDrop={(event) => {
              const { task, from } = droppedTask(event, tasks);
              setOver("");
              if (from !== group.id) move(task, group.patch?.(task, from));
            }}
          >
            <h3>
              {group.tone !== undefined && <span className={`group-dot tone-${group.tone}`} />}
              {group.name}
              <small className={full ? "overdue" : ""} title={group.limit ? `Limit ${group.limit}` : undefined}>
                {group.tasks.length}
                {group.limit ? ` / ${group.limit}` : ""}
              </small>
            </h3>
            {group.tasks.map((task) => {
              const steps = task.subtasks ?? [];
              const place = project ? undefined : projects.find((item) => item.id === task.projectId);
              return (
                <article className="board-card" key={task.id} draggable={canChangeStatus(user, task, workspace.employerId)} onDragStart={(event) => dragTask(event, task, group.id)} onClick={onBlank(() => openTask(task.id))}>
                  <button type="button" onClick={() => openTask(task.id)}>
                    {task.title}
                  </button>
                  <GripVertical size={15} />
                  {place && <small className="board-place">{place.name}</small>}
                  {(task.tags ?? []).length > 0 && (
                    <div>
                      {task.tags?.map((tag) => (
                        <small className="tag" key={tag}>
                          {tag}
                        </small>
                      ))}
                    </div>
                  )}
                  <div>
                    <StatusPick task={task} />
                    <span className={`chip ${task.priority}`}>{task.priority}</span>
                    {steps.length > 0 && <small>{`${steps.filter((step) => step.done).length}/${plural(steps.length, "step")}`}</small>}
                    {task.points ? <small>{plural(task.points, "point")}</small> : null}
                    {task.status !== "completed" && openBlockers(task, all).length > 0 && <small className="overdue">Waiting</small>}
                    {task.dueDate && <small className={isOverdue(task) ? "overdue" : ""}>{formatDate(task.dueDate)}</small>}
                    <People ids={task.employeeIds} max={3} />
                  </div>
                </article>
              );
            })}
            {!group.tasks.length && <p className="group-empty">No tasks here</p>}
            {onAdd && (
              <form
                className="quick-add"
                onSubmit={(event) => {
                  event.preventDefault();
                  const title = field(new FormData(event.currentTarget), "title");
                  if (!title) return;
                  event.currentTarget.reset();
                  run(onAdd(title, group));
                }}
              >
                <Plus size={15} />
                <input name="title" placeholder="Add a task" aria-label={`Add a task to ${group.name}`} maxLength={200} />
              </form>
            )}
          </section>
        );
      })}
    </div>
  );
}

// The spreadsheet: every chosen column and field, editable in place, with totals.
function Sheet({ groups, columns }: { groups: TaskGroup[]; columns: string[] }) {
  const { fields, openTask } = useApp();
  const shown = [...COLUMNS_ALL, ...fields.map(fieldColumn)].filter((column) => columns.includes(column.id));
  const all = groups.flatMap((group) => group.tasks);
  const { top, children } = nest(all);
  const line = (task: Task, depth: number): ReactNode[] => [
    <tr key={`${task.id}-${depth}`}>
      <td style={{ paddingLeft: 14 + depth * 22 }}>
        <span className="sheet-name">
          <StatusPick task={task} />
          <button type="button" onClick={() => openTask(task.id)}>
            {task.title}
          </button>
        </span>
      </td>
      {shown.map((column) => (
        <td key={column.id} data-label={column.name} style={{ minWidth: column.width + 24 }}>
          <Cell task={task} column={column} />
        </td>
      ))}
    </tr>,
    ...(children.get(task.id) ?? []).flatMap((item) => line(item, depth + 1)),
  ];
  const tops = new Set(top.map((task) => task.id));
  return (
    <div className="table-wrap">
      <table className="data-table sheet">
        <thead>
          <tr>
            <th>Name</th>
            {shown.map((column) => (
              <th key={column.id}>{column.name}</th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.id}>
            {groups.length > 1 && (
              <tr className="sheet-group">
                <th colSpan={shown.length + 1}>
                  {group.name} ({group.tasks.length})
                </th>
              </tr>
            )}
            {group.tasks.filter((task) => tops.has(task.id)).flatMap((task) => line(task, 0))}
          </tbody>
        ))}
        {all.length > 0 && (
          <tfoot>
            <tr>
              <th>{plural(all.length, "task")}</th>
              {shown.map((column) => (
                <th key={column.id} data-label={column.name}>{["estimate", "points"].includes(column.id) || (column.field && NUMERIC.includes(column.field.type)) ? columnTotal(all, column, fields) : ""}</th>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {!all.length && <p className="group-empty">No tasks.</p>}
    </div>
  );
}

// What happened lately: the newest lines of the 20 tasks changed last.
function Activity({ tasks }: { tasks: Task[] }) {
  const { who, lookup, nameOf, openTask } = useApp();
  const latest = sortTasks(tasks, "updated").slice(0, 20);
  const { data, error } = useWatch<(FeedItem & { taskId: string })[]>((onData, onError) => {
    let current = true;
    recentFeed(who.ws, latest.map((task) => task.id)).then((items) => current && onData(items), onError);
    return () => {
      current = false;
    };
  }, latest.map((task) => `${task.id}${task.updatedAt}`).join());
  if (!data) return <Loading error={error} />;
  return (
    <section className="card">
      {data.length ? (
        <ul className="feed">
          {data.map((item) => (
            <li key={item.id}>
              <Avatar person={lookup.get(item.by)} />
              <div>
                <strong>{nameOf(item.by)}</strong> {item.kind === "comment" ? "commented" : item.text} <small>{timeAgo(item.createdAt)}</small>
                <br />
                <button className="link-button" type="button" onClick={() => openTask(item.taskId)}>
                  {tasks.find((task) => task.id === item.taskId)?.title}
                </button>
                {item.kind === "comment" && <p>{item.text}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nothing has happened here yet.</p>
      )}
    </section>
  );
}
