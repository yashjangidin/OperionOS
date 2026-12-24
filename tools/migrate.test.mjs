// npm test
import assert from "node:assert/strict";
import { convert } from "./migrate.mjs";

const old = {
  employerId: "boss",
  projects: [{ id: "p1", name: "P1", color: "#fff", attachments: [{ id: "f1", name: "a.png", kind: "image/png", url: "data:x" }, { id: "f2", name: "old" }] }],
  tasks: [
    { id: "new", title: "New", description: "d", employeeId: "e1", employeeIds: ["e1", "e2"], createdBy: "adm", projectId: "p1", status: "ongoing", priority: "high", assignedDate: "2026-12-01", dueDate: "2026-12-05" },
    { id: "plain", title: "Plain", description: "", employeeId: "e1", assignedDate: "", dueDate: undefined, status: "assigned" },
    { id: "gone", title: "Gone", employeeId: "e1", projectId: "deleted" },
    { id: "mine", title: "Mine", description: "x", employeeId: "e1", createdBy: "e1", isPrivate: true },
  ],
};
const { projects, files, tasks } = convert("ws", old, 1000);
const by = Object.fromEntries(tasks.map((task) => [task.id, task.data]));
assert.deepEqual(tasks.map((task) => task.id), ["new", "plain", "gone", "mine"]);
assert.deepEqual(projects.map((project) => project.id), ["p1", "ws-general"]);
assert.deepEqual(files.map((file) => [file.projectId, file.id, file.data.kind, file.data.url]), [["p1", "f1", "image/png", "data:x"], ["p1", "f2", "file", ""]]);
assert.deepEqual([by.new.employeeIds, by.new.status, by.new.projectId, by.new.dueDate], [["e1", "e2"], "ongoing", "p1", "2026-12-05"]);
assert.deepEqual([by.plain.createdBy, by.plain.employeeIds, by.plain.projectId, by.plain.priority, by.plain.dueDate], ["boss", ["e1"], "ws-general", "medium", ""]);
assert.equal(by.gone.projectId, "ws-general");
assert.deepEqual([by.mine.isPrivate, by.mine.projectId, by.mine.employeeIds], [true, "", ["e1"]]);
assert.ok(by.new.createdAt > by.plain.createdAt);
assert.deepEqual(convert("ws", { employerId: "boss" }).projects.map((project) => project.id), ["ws-general"]);
assert.deepEqual(convert("ws", { projects: old.projects, tasks: [old.tasks[0]] }).projects.map((project) => project.id), ["p1"]);
console.log("ALL PASSED");
