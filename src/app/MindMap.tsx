import { Plus } from "lucide-react";
import { useApp } from "./AppContext";
import type { Project, Task } from "./types";
import { canChangeStatus } from "./utils";
import { nest, stageOf } from "./work";

type Node = { id: string; name: string; x: number; y: number; tone: string; task?: Task; add?: () => void; children: Node[] };
const STEP = { x: 270, y: 46 };

export default function MindMap({ tasks, project, projects }: { tasks: Task[]; project?: Project; projects: Project[] }) {
  const { user, workspace, manager, openTask, open } = useApp();
  const { top, children } = nest(tasks);
  let line = 0;
  const node = (id: string, name: string, depth: number, tone: string, kids: ((depth: number) => Node)[], extra: Partial<Node> = {}): Node => {
    const below = kids.map((kid) => kid(depth + 1));
    const y = below.length ? (below[0].y + below[below.length - 1].y) / 2 : line++ * STEP.y;
    return { id, name, x: depth * STEP.x, y, tone, children: below, ...extra };
  };
  const taskNode = (task: Task) => (depth: number): Node =>
    node(task.id, task.title, depth, `tone-${stageOf(task, projects.find((item) => item.id === task.projectId)).tone}`, (children.get(task.id) ?? []).map(taskNode), {
      task,
      add: canChangeStatus(user, task, workspace.employerId) && !task.isPrivate ? () => open({ kind: "task", projectId: task.projectId, parentId: task.id }) : undefined,
    });
  const projectNode = (item: Project) => (depth: number): Node => {
    const own = top.filter((task) => task.projectId === item.id);
    const inSection = (id: string) => own.filter((task) => (item.sections.some((section) => section.id === task.sectionId) ? task.sectionId : "") === id).map(taskNode);
    return node(item.id, item.name, depth, "root", [...inSection(""), ...item.sections.map((section) => (next: number) => node(section.id, section.name, next, "section", inSection(section.id)))], {
      add: manager && !item.archived ? () => open({ kind: "task", projectId: item.id }) : undefined,
    });
  };
  const root = project ? projectNode(project)(0) : node("all", "Projects", 0, "root", projects.map(projectNode));
  const all: Node[] = [];
  const collect = (item: Node) => {
    all.push(item);
    item.children.forEach(collect);
  };
  collect(root);
  const width = Math.max(...all.map((item) => item.x)) + STEP.x;
  const height = line * STEP.y + 10;
  return (
    <section className="card mind-map">
      <div style={{ width, height }}>
        <svg width={width} height={height} aria-hidden="true">
          {all.flatMap((item) => item.children.map((child) => <path key={child.id} d={`M${item.x + 214} ${item.y + 19}C${item.x + 245} ${item.y + 19} ${child.x - 31} ${child.y + 19} ${child.x} ${child.y + 19}`} />))}
        </svg>
        {all.map((item) => (
          <span className={`map-node ${item.task ? "" : item.tone}`} style={{ left: item.x, top: item.y }} key={item.id}>
            {item.task && <i className={`group-dot ${item.tone}`} />}
            <button type="button" className={item.task?.status === "completed" ? "done" : ""} title={item.name} disabled={!item.task} onClick={() => item.task && openTask(item.task.id)}>
              {item.name}
            </button>
            {item.add && (
              <button className="map-add" type="button" aria-label={`Add under ${item.name}`} title="Add below" onClick={item.add}>
                <Plus size={14} />
              </button>
            )}
          </span>
        ))}
      </div>
    </section>
  );
}
