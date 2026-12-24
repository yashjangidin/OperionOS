// A shared drawing board. Shapes are saved one by one, so several people can draw at the same time.
import { ArrowUpRight, Circle, Minus, MousePointer2, PenLine, Plus, Square, SquareCheckBig, StickyNote, Trash2, Type } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { changeItem, deleteItem, saveItem, saveShapes, watchItems } from "../services/workspace";
import { useApp } from "./AppContext";
import { QuickInput } from "./pickers";
import { go, routeHash } from "./route";
import { TONES } from "./Spaces";
import { FindTask } from "./TaskDetail";
import type { BoardItem, Whiteboard } from "./types";
import { Loading, Modal, PageHead, useSubmit, useWatch } from "./ui";
import { field, newId, plural } from "./utils";

export default function Whiteboards({ id }: { id: string }) {
  const { who, nameOf } = useApp();
  const { data, error } = useWatch<Whiteboard[]>((onData, onError) => watchItems<Whiteboard>(who.ws, "whiteboards", onData, onError), "whiteboards");
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} />;
  const board = data.find((item) => item.id === id);
  if (board) return <Canvas board={board} key={board.id} />;
  return (
    <>
      <PageHead title="Whiteboards" note={id ? "That whiteboard does not exist any more." : "Draw, stick notes and plan together."}>
        <button className="primary-button" type="button" onClick={() => setAdding(true)}>
          <Plus size={16} />
          New whiteboard
        </button>
      </PageHead>
      {data.length ? (
        <div className="card-grid">
          {data.map((item) => (
            <a className="item-card" href={routeHash({ page: "whiteboards", id: item.id })} key={item.id}>
              <strong>{item.name}</strong>
              <small>{`${plural(Object.keys(item.items).length, "shape")} · by ${nameOf(item.by)}`}</small>
            </a>
          ))}
        </div>
      ) : (
        <div className="empty-state">No whiteboards yet.</div>
      )}
      {adding && (
        <Modal title="New whiteboard" onClose={() => setAdding(false)}>
          <BoardForm />
        </Modal>
      )}
    </>
  );
}

function BoardForm() {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    const id = newId();
    await saveItem(who, "whiteboards", { id, name, by: who.id, items: {}, createdAt: Date.now() } as Whiteboard);
    go({ page: "whiteboards", id });
  }, "Could not make the whiteboard.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="name" placeholder="Name" aria-label="Name" maxLength={80} required />
      {error}
      <button className="primary-button" type="submit" disabled={busy}>
        Create whiteboard
      </button>
    </form>
  );
}

type Tool = "select" | BoardItem["kind"] | "task";
const TOOLS: { tool: Tool; name: string; Icon: typeof Square }[] = [
  { tool: "select", name: "Move and select", Icon: MousePointer2 },
  { tool: "note", name: "Sticky note", Icon: StickyNote },
  { tool: "box", name: "Box", Icon: Square },
  { tool: "oval", name: "Oval", Icon: Circle },
  { tool: "text", name: "Text", Icon: Type },
  { tool: "line", name: "Arrow, also between shapes", Icon: ArrowUpRight },
  { tool: "pen", name: "Pen", Icon: PenLine },
  { tool: "task", name: "Put a task on the board", Icon: SquareCheckBig },
];
const SIZE: Partial<Record<Tool, [number, number]>> = { note: [170, 130], box: [180, 90], oval: [170, 110], text: [220, 50], task: [230, 64] };
type Point = { x: number; y: number };
type Action = { mode: "pan" | "move" | "size" | "draw"; start: Point; id?: string; before?: BoardItem; view?: { x: number; y: number } };

function Canvas({ board }: { board: Whiteboard }) {
  const { who, user, manager, tasks, openTask, confirm, run } = useApp();
  const [tool, setTool] = useState<Tool>("select");
  const [tone, setTone] = useState(1);
  const [view, setView] = useState({ x: 40, y: 40, zoom: 1 });
  const [picked, setPicked] = useState("");
  const [writing, setWriting] = useState("");
  const [finding, setFinding] = useState(false);
  const [draft, setDraft] = useState<Record<string, BoardItem>>({}); // what is being drawn or moved right now
  const action = useRef<Action | null>(null);
  const area = useRef<SVGSVGElement>(null);
  const items: Record<string, BoardItem> = { ...board.items, ...draft };
  const top = Math.max(0, ...Object.values(items).map((item) => item.z)) + 1;
  const save = (change: Record<string, BoardItem | null>) =>
    run(
      saveShapes(who, board.id, change).finally(() =>
        // The live copy has it now; a newer drag of the same shape stays.
        setDraft((current) => Object.fromEntries(Object.entries(current).filter(([id, item]) => !(id in change) || item !== change[id]))),
      ),
    );
  const at = (event: { clientX: number; clientY: number }): Point => {
    const box = area.current?.getBoundingClientRect();
    return { x: Math.round((event.clientX - (box?.left ?? 0) - view.x) / view.zoom), y: Math.round((event.clientY - (box?.top ?? 0) - view.y) / view.zoom) };
  };
  const shapeAt = (point: Point, skip = "") =>
    Object.entries(items)
      .filter(([id, item]) => id !== skip && item.kind !== "line" && item.kind !== "pen" && point.x >= item.x && point.x <= item.x + item.w && point.y >= item.y && point.y <= item.y + item.h)
      .sort((a, b) => b[1].z - a[1].z)[0]?.[0];
  const add = (item: BoardItem) => {
    const id = newId();
    setDraft((current) => ({ ...current, [id]: item }));
    save({ [id]: item });
    setPicked(id);
    return id;
  };
  const remove = (id: string) => {
    setPicked("");
    setWriting("");
    const joined = Object.entries(items).filter(([, item]) => item.from === id || item.to === id).map(([key]) => key);
    save(Object.fromEntries([id, ...joined].map((key) => [key, null])));
  };
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [role=dialog]")) return;
      if ((event.key === "Delete" || event.key === "Backspace") && picked) remove(picked);
      if (event.key === "Escape") {
        setPicked("");
        setTool("select");
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });
  // React listens passively, so the page would scroll along.
  useEffect(() => {
    const box = area.current;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      setView((current) => {
        if (!event.ctrlKey && !event.metaKey) return { ...current, x: current.x - event.deltaX, y: current.y - event.deltaY };
        const zoom = Math.min(3, Math.max(0.2, current.zoom * (event.deltaY > 0 ? 0.9 : 1.1)));
        const rect = (event.currentTarget as Element).getBoundingClientRect();
        const [px, py] = [event.clientX - rect.left, event.clientY - rect.top];
        return { zoom, x: px - ((px - current.x) / current.zoom) * zoom, y: py - ((py - current.y) / current.zoom) * zoom };
      });
    };
    box?.addEventListener("wheel", wheel, { passive: false });
    return () => box?.removeEventListener("wheel", wheel);
  }, []);
  const down = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button > 1 || (event.target as Element).closest("textarea")) return;
    const start = at(event);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // saves the text being written
    setWriting("");
    event.currentTarget.setPointerCapture(event.pointerId);
    const hit = (event.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    if (tool === "select" || event.button === 1) {
      if (hit && event.button === 0) {
        const before = items[hit];
        setPicked(hit);
        action.current = { mode: (event.target as Element).closest("[data-corner]") ? "size" : "move", start, id: hit, before };
      } else {
        setPicked("");
        action.current = { mode: "pan", start: { x: event.clientX, y: event.clientY }, view: { x: view.x, y: view.y } };
      }
      return;
    }
    if (tool === "line" || tool === "pen") {
      const id = newId();
      const from = tool === "line" ? shapeAt(start) : undefined;
      const item: BoardItem = { kind: tool, x: start.x, y: start.y, w: 0, h: 0, tone, z: top, ...(tool === "pen" ? { points: [0, 0] } : {}), ...(from ? { from } : {}) };
      action.current = { mode: "draw", start, id, before: item };
      setDraft((current) => ({ ...current, [id]: item }));
      return;
    }
    if (tool === "task") return;
    const [w, h] = SIZE[tool] ?? [160, 100];
    const id = add({ kind: tool, x: start.x - w / 2, y: start.y - h / 2, w, h, tone, text: "", z: top });
    setTool("select");
    setWriting(id);
  };
  const moveTo = (event: PointerEvent<SVGSVGElement>) => {
    const now = action.current;
    if (!now) return;
    if (now.mode === "pan" && now.view) {
      const { x, y } = now.view;
      return setView((current) => ({ ...current, x: x + event.clientX - now.start.x, y: y + event.clientY - now.start.y }));
    }
    const { id, before, start } = now;
    if (!id || !before) return;
    const point = at(event);
    const [dx, dy] = [point.x - start.x, point.y - start.y];
    setDraft((current) => {
      const item = current[id] ?? before;
      const next: BoardItem =
        now.mode === "move"
          ? { ...before, x: before.x + dx, y: before.y + dy }
          : now.mode === "size"
            ? { ...before, w: Math.max(40, before.w + dx), h: Math.max(30, before.h + dy) }
            : before.kind === "pen"
              ? { ...item, points: (item.points ?? []).length < 3000 ? [...(item.points ?? []), dx, dy] : item.points }
              : { ...before, w: dx, h: dy };
      return { ...current, [id]: next };
    });
  };
  const up = (event: PointerEvent<SVGSVGElement>) => {
    const now = action.current;
    action.current = null;
    if (!now?.id || !now.before || now.mode === "pan") return;
    const item = draft[now.id];
    if (!item || item === now.before) return;
    if (now.mode === "draw") {
      const to = item.kind === "line" ? shapeAt(at(event), item.from) : undefined;
      const small = item.kind === "line" ? Math.hypot(item.w, item.h) < 8 : (item.points ?? []).length < 6;
      if (small && !(item.from && to)) return setDraft(({ [now.id as string]: _, ...rest }) => rest);
      if (item.kind === "line") setTool("select");
      const final = to ? { ...item, to } : item;
      setDraft((current) => ({ ...current, [now.id as string]: final }));
      return void save({ [now.id]: final });
    }
    save({ [now.id]: item });
  };
  const chosen = items[picked];
  // An arrow joined to shapes follows them: it runs from edge to edge between their middles.
  const ends = (item: BoardItem) => {
    const a = item.from ? items[item.from] : undefined;
    const b = item.to ? items[item.to] : undefined;
    const middle = (shape: BoardItem): Point => ({ x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 });
    const start = a ? middle(a) : { x: item.x, y: item.y };
    const end = b ? middle(b) : { x: item.x + item.w, y: item.y + item.h };
    const edge = (shape: BoardItem | undefined, from: Point, to: Point): Point => {
      if (!shape) return from;
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const part = Math.min(1, 1 / Math.max(Math.abs(dx) / (shape.w / 2 + 5), Math.abs(dy) / (shape.h / 2 + 5), 0.001));
      return { x: from.x + dx * part, y: from.y + dy * part };
    };
    return [edge(a, start, end), edge(b, end, start)];
  };
  return (
    <>
      <p className="crumb">
        <a href={routeHash({ page: "whiteboards" })}>Whiteboards</a>
      </p>
      <div className="board-tools">
        <QuickInput label="Whiteboard name" value={board.name} maxLength={80} onSave={(name) => name && run(changeItem(who, "whiteboards", board.id, { name }))} />
        <div role="toolbar" aria-label="Drawing tools">
          {TOOLS.map(({ tool: key, name, Icon }) => (
            <button className={tool === key ? "active" : ""} type="button" aria-label={name} title={name} aria-pressed={tool === key} key={key} onClick={() => (key === "task" ? setFinding(true) : setTool(key))}>
              <Icon size={18} />
            </button>
          ))}
        </div>
        <select
          aria-label="Colour"
          value={chosen?.tone ?? tone}
          onChange={(event) => {
            const next = Number(event.target.value);
            setTone(next);
            if (chosen) save({ [picked]: { ...chosen, tone: next } });
          }}
        >
          {TONES.map((name, index) => (
            <option value={index} key={name}>
              {name}
            </option>
          ))}
        </select>
        <button className="icon-button" type="button" aria-label="Delete the chosen shape" title="Delete" disabled={!chosen} onClick={() => remove(picked)}>
          <Trash2 size={17} />
        </button>
        <span className="page-actions">
          <button className="icon-button" type="button" aria-label="Zoom out" onClick={() => setView((current) => ({ ...current, zoom: Math.max(0.2, current.zoom / 1.2) }))}>
            <Minus size={16} />
          </button>
          <button className="link-button" type="button" title="Back to the start" onClick={() => setView({ x: 40, y: 40, zoom: 1 })}>
            {Math.round(view.zoom * 100)}%
          </button>
          <button className="icon-button" type="button" aria-label="Zoom in" onClick={() => setView((current) => ({ ...current, zoom: Math.min(3, current.zoom * 1.2) }))}>
            <Plus size={16} />
          </button>
          {(board.by === user.id || manager) && (
            <button
              className="link-button"
              type="button"
              onClick={() =>
                confirm("Delete whiteboard", `Delete ${board.name} for everyone? This cannot be undone.`, () => {
                  go({ page: "whiteboards" });
                  run(deleteItem(who, "whiteboards", board.id), "Whiteboard deleted.");
                })
              }
            >
              Delete board
            </button>
          )}
        </span>
      </div>
      <svg className={`canvas tool-${tool}`} ref={area} onMouseDown={(event) => !(event.target as Element).closest("textarea") && event.preventDefault()} onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={() => { action.current = null; setDraft({}); }}>
        <defs>
          <pattern id="dots" width={24 * view.zoom} height={24 * view.zoom} x={view.x} y={view.y} patternUnits="userSpaceOnUse">
            <circle cx={1.5} cy={1.5} r={1.2} />
          </pattern>
          <marker id="tip" viewBox="0 0 10 10" refX={8} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" />
          </marker>
        </defs>
        <rect className="canvas-back" width="100%" height="100%" fill="url(#dots)" />
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          {Object.entries(items)
            .sort((a, b) => a[1].z - b[1].z)
            .map(([id, item]) => {
              if (item.kind === "line") {
                const [a, b] = ends(item);
                return (
                  <g className={`shape ${picked === id ? "picked" : ""}`} data-shape={id} key={id}>
                    <line className="fat" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                    <line className="ink" x1={a.x} y1={a.y} x2={b.x} y2={b.y} markerEnd="url(#tip)" />
                  </g>
                );
              }
              if (item.kind === "pen") {
                const points = (item.points ?? []).reduce<string[]>((list, value, index, all) => (index % 2 ? list : [...list, `${item.x + value},${item.y + all[index + 1]}`]), []).join(" ");
                return (
                  <g className={`shape ${picked === id ? "picked" : ""}`} data-shape={id} key={id}>
                    <polyline className="fat" points={points} />
                    <polyline className={`pen pen-${item.tone}`} points={points} />
                  </g>
                );
              }
              const task = item.taskId ? tasks.find((other) => other.id === item.taskId) : undefined;
              return (
                <g className={`shape ${picked === id ? "picked" : ""}`} data-shape={id} key={id} onDoubleClick={() => (item.taskId ? task && openTask(task.id) : setWriting(id))}>
                  <foreignObject x={item.x} y={item.y} width={item.w} height={item.h}>
                    <div className={`shape-body ${item.taskId ? "board-task" : item.kind} ${item.kind === "text" ? "" : `tone-${item.tone}`}`}>
                      {writing === id ? (
                        <textarea
                          autoFocus
                          aria-label="Text"
                          defaultValue={item.text}
                          maxLength={2000}
                          onBlur={(event) => {
                            setWriting("");
                            if (event.target.value !== (item.text ?? "")) save({ [id]: { ...item, text: event.target.value } });
                          }}
                          onKeyDown={(event) => event.key === "Escape" && event.currentTarget.blur()}
                        />
                      ) : (
                        <span>{item.taskId ? (task?.title ?? "A task you cannot see") : item.text || (item.kind === "text" ? "Text" : "")}</span>
                      )}
                    </div>
                  </foreignObject>
                  {picked === id && <rect className="corner" data-corner x={item.x + item.w - 6} y={item.y + item.h - 6} width={12} height={12} rx={4} />}
                </g>
              );
            })}
        </g>
      </svg>
      <p className="muted">Double-click a shape to write in it. Drag the empty board to look around; Ctrl + wheel zooms.</p>
      {finding && (
        <FindTask
          title="Put a task on the board"
          only={(task) => !task.isPrivate}
          onClose={() => setFinding(false)}
          onPick={(task) => {
            setFinding(false);
            add({ kind: "box", x: Math.round((220 - view.x) / view.zoom), y: Math.round((140 - view.y) / view.zoom), w: 230, h: 64, tone, taskId: task.id, z: top });
          }}
        />
      )}
    </>
  );
}
