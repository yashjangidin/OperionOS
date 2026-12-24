import { useEffect, useState } from "react";
import { countCompleted } from "../services/workspace";
import { useApp } from "./AppContext";
import type { Project } from "./types";

// Done and total per project. Old completed tasks are not loaded, so when some are missing the database counts them.
export function useProgress(projects: Project[]) {
  const { who, manager, tasks, loadOlder } = useApp();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const loaded: Record<string, { done: number; open: number }> = {};
  for (const task of tasks) {
    if (task.isPrivate) continue;
    loaded[task.projectId] ??= { done: 0, open: 0 };
    loaded[task.projectId][task.status === "completed" ? "done" : "open"] += 1;
  }
  const ids = projects.map((project) => project.id);
  // Counts again only when one of these projects gains or loses open work.
  const key = loadOlder ? ids.map((id) => `${id}:${loaded[id]?.open ?? 0}`).join() : "";
  useEffect(() => {
    let current = true;
    if (key)
      Promise.all(ids.map(async (id) => [id, await countCompleted(who, manager, id)] as const)).then(
        (pairs) => current && setCounts(Object.fromEntries(pairs)),
        (reason: unknown) => console.warn("Could not count completed tasks.", reason), // the loaded ones are shown instead
      );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, who, manager]);
  return (id: string) => {
    const { done = 0, open = 0 } = loaded[id] ?? {};
    const all = key ? Math.max(done, counts[id] ?? 0) : done;
    return { done: all, total: all + open };
  };
}
