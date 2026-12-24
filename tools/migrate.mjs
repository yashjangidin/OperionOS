// Moves old workspaces (all tasks and projects inside one document) to one document per task, project and file.
//   node tools/migrate.mjs            looks only, changes nothing
//   node tools/migrate.mjs --write    saves a backup file first, then changes the data
//   node tools/migrate.mjs --restore FILE   puts the old lists back from a backup, for the old site. Newer work stays stored but the old site does not show it.
// Live needs OPERION_TOKEN (gcloud auth print-access-token). With --emulator it uses the local practice database.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { connect } from "./firestore-rest.mjs";

const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const date = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? "") ? value : "");

// Old workspace document -> { projects, files, tasks } in the new shape. Keeps every id.
export function convert(ws, data, now = Date.now()) {
  const generalId = `${ws}-general`; // the id the old app gave work without a project
  const oldTasks = data.tasks ?? [];
  const oldProjects = [...(data.projects ?? [])];
  const known = new Set(oldProjects.map((project) => project.id));
  const homeOf = (task) => (task.isPrivate ? "" : known.has(task.projectId) ? task.projectId : generalId);
  if (!oldProjects.length || oldTasks.some((task) => homeOf(task) === generalId && !known.has(generalId)))
    oldProjects.push({ id: generalId, name: "General work", description: "Tasks created before projects were added", color: "#e2e8f0" });
  const projects = oldProjects.map((project, index) => ({
    id: project.id,
    data: { name: (project.name || "Untitled project").slice(0, 120), description: project.description ?? "", color: project.color ?? "#d8f3dc", sections: [], createdAt: now + index },
  }));
  const files = oldProjects.flatMap((project) =>
    (project.attachments ?? []).map((file) => ({
      projectId: project.id, id: file.id, data: { name: file.name ?? "File", kind: file.kind || "file", url: file.url ?? "", createdAt: now },
    })));
  const tasks = oldTasks.map((task, index) => {
    const createdBy = task.createdBy || data.employerId;
    const people = task.employeeIds?.length ? task.employeeIds : [task.employeeId || createdBy];
    const title = task.title || "Untitled task";
    return {
      id: task.id,
      data: {
        title: title.slice(0, 200),
        description: title.length > 200 ? `${title}\n\n${task.description ?? ""}` : (task.description ?? ""),
        status: oneOf(task.status, ["assigned", "ongoing", "completed"], "assigned"),
        priority: oneOf(task.priority, ["low", "medium", "high"], "medium"),
        employeeIds: task.isPrivate ? [createdBy] : [...new Set(people)],
        isPrivate: Boolean(task.isPrivate),
        createdBy, projectId: homeOf(task), sectionId: "",
        assignedDate: date(task.assignedDate), dueDate: date(task.dueDate),
        createdAt: now - index, // the old list was newest first
        updatedAt: new Date(now - index), // lists are sorted by this; a task without it would not show
      },
    };
  });
  return { projects, files, tasks };
}

async function main() {
  const emulator = process.argv.includes("--emulator"), write = process.argv.includes("--write");
  if (!emulator && !process.env.OPERION_TOKEN) throw new Error("Set OPERION_TOKEN first, or use --emulator.");
  const db = emulator
    ? connect("demo-operionos", "http://127.0.0.1:8085", "owner")
    : connect("operionos", "https://firestore.googleapis.com", process.env.OPERION_TOKEN);
  const workspaces = await db.list("operionWorkspaces");
  if (process.argv.includes("--restore")) {
    const backup = JSON.parse(readFileSync(process.argv[process.argv.indexOf("--restore") + 1], "utf8"));
    for (const { id, data } of backup.workspaces) {
      const now = workspaces.find((workspace) => workspace.id === id);
      const old = Object.fromEntries(Object.entries({ tasks: data.tasks, projects: data.projects }).filter(([, list]) => list));
      if (!now || !Object.keys(old).length) { console.log(`${id}: nothing to put back`); continue; }
      await db.commit([db.patch(`operionWorkspaces/${id}`, old, [], now.updateTime)]);
      console.log(`${id}: put back`);
    }
    return;
  }
  const profiles = await db.list("operionUserProfiles");
  if (write) {
    const folder = fileURLToPath(new URL("../backups/", import.meta.url));
    mkdirSync(folder, { recursive: true });
    const file = `${folder}before-migration-${Date.now()}.json`;
    writeFileSync(file, JSON.stringify({ workspaces, profiles }), { flag: "wx" });
    console.log(`Backup: ${file}`);
  }
  for (const { id, data, updateTime } of workspaces) {
    if (!data.tasks && !data.projects) { console.log(`${id}: already new`); continue; }
    const { projects, files, tasks } = convert(id, data);
    const owner = data.ownerEmail || profiles.find((profile) => profile.data.id === data.employerId)?.id;
    console.log(`${id}: ${tasks.length} tasks, ${projects.length} projects, ${files.length} files${owner ? "" : ", NO OWNER EMAIL"}`);
    if (!owner) { console.log("  skipped: nobody could manage it. Check by hand."); continue; }
    if (!write) continue;
    const at = `operionWorkspaces/${id}`;
    const writes = [
      ...projects.map((item) => db.set(`${at}/projects/${item.id}`, item.data)),
      ...files.map((item) => db.set(`${at}/projects/${item.projectId}/files/${item.id}`, item.data)),
      ...tasks.map((item) => db.set(`${at}/tasks/${item.id}`, item.data)),
    ];
    // The old lists go last, so a stop half way loses nothing and a second run finishes the job.
    const last = db.patch(at, { ownerEmail: owner }, ["tasks", "projects"], updateTime);
    for (let start = 0; start + 499 < writes.length; start += 499) await db.commit(writes.slice(start, start + 499));
    await db.commit([...writes.slice(Math.floor(Math.max(0, writes.length - 1) / 499) * 499), last]);
    console.log("  moved");
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
