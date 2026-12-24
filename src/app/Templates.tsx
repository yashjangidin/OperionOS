import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteTemplate, saveTemplate, watchTemplates } from "../services/workspace";
import { useApp } from "./AppContext";
import type { DialogProps } from "./Dialogs";
import { sectionsFor, serviceName, SERVICES } from "./questions.ts";
import { STARTER_TEMPLATES } from "./starterTemplates";
import type { Template } from "./types";
import { Loading, Modal, PageHead, useSubmit, useWatch } from "./ui";
import { field, newId, plural } from "./utils";

export default function Templates() {
  const { who, open, confirm, run } = useApp();
  const { data, error } = useWatch<Template[]>((onData, onError) => watchTemplates(who.ws, onData, onError), "templates");
  const card = (template: Omit<Template, "createdAt">, own?: Template) => (
    <article className="item-card" key={template.id}>
      {template.service && <span className="chip">{serviceName(template.service)}</span>}
      <strong>{template.name}</strong>
      <small>{template.description || "No description."}</small>
      <details>
        <summary>{plural(template.tasks.length, "task")}</summary>
        <ol>
          {template.tasks.map((task, index) => (
            <li key={index}>
              {task.title} <small>day {task.days}</small>
            </li>
          ))}
        </ol>
      </details>
      {template.service && (
        <details>
          <summary>{plural(sectionsFor([template.service]).reduce((sum, section) => sum + section.questions.length, 0), "question")} for the client</summary>
          <ol>
            {sectionsFor([template.service]).map((section) => (
              <li key={section.id}>
                {section.title} <small>{section.questions.length}</small>
              </li>
            ))}
          </ol>
        </details>
      )}
      <div className="page-actions">
        <button className="secondary-button" type="button" onClick={() => open({ kind: "project", templateId: template.id })}>
          Use
        </button>
        <button className="icon-button" type="button" title={own ? "Edit" : "Copy and edit"} aria-label={`${own ? "Edit" : "Copy and edit"} ${template.name}`} onClick={() => open({ kind: "template", template: own ?? { ...template, id: "", createdAt: 0 } })}>
          <Pencil size={15} />
        </button>
        {own && (
          <button className="icon-button" type="button" title="Delete" aria-label={`Delete ${template.name}`} onClick={() => confirm("Delete template", `Delete ${template.name}? Projects made from it stay.`, () => run(deleteTemplate(who, own.id), "Template deleted."))}>
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </article>
  );
  return (
    <>
      <PageHead title="Templates" note="Start a project with its tasks already planned.">
        <button className="primary-button" type="button" onClick={() => open({ kind: "template" })}>
          <Plus size={16} />
          New template
        </button>
      </PageHead>
      {data ? data.length > 0 && <div className="card-grid">{data.map((template) => card(template, template))}</div> : <Loading error={error} />}
      <h3>Ready-made</h3>
      <div className="card-grid">{STARTER_TEMPLATES.map((template) => card(template))}</div>
    </>
  );
}

type Draft = { key: string; title: string; description: string; days: string; steps: string };

export function TemplateDialog({ template, onClose, onDone }: DialogProps & { template?: Template }) {
  const { who } = useApp();
  const blank = (): Draft => ({ key: newId(), title: "", description: "", days: "1", steps: "" });
  const [tasks, setTasks] = useState<Draft[]>(
    () => template?.tasks.map((task) => ({ key: newId(), title: task.title, description: task.description, days: String(task.days), steps: task.subtasks.join("\n") })) ?? [blank()],
  );
  const change = (key: string, part: Partial<Draft>) => setTasks((list) => list.map((task) => (task.key === key ? { ...task, ...part } : task)));
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    const filled = tasks.filter((task) => task.title.trim());
    if (!name || !filled.length) throw new Error("Add a name and at least one task.");
    await saveTemplate(who, {
      id: template?.id || newId(),
      name,
      description: field(form, "description"),
      service: field(form, "service"),
      createdAt: template?.createdAt || Date.now(),
      tasks: filled.map((task) => ({
        title: task.title.trim(),
        description: task.description.trim(),
        days: Math.min(3650, Math.max(0, Math.round(Number(task.days) || 0))),
        subtasks: task.steps.split("\n").map((step) => step.trim().slice(0, 200)).filter(Boolean).slice(0, 50),
      })),
    });
    onDone("Template saved.");
  }, "Could not save the template.");
  return (
    <Modal title={template?.id ? "Edit template" : "New template"} onClose={onClose} className="wide">
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Template name" aria-label="Template name" defaultValue={template?.name} maxLength={120} required />
        <input name="description" placeholder="When to use it" aria-label="Description" defaultValue={template?.description} maxLength={1000} />
        <label>
          Service, so a new client gets its questions
          <select name="service" defaultValue={template?.service ?? ""}>
            <option value="">Any</option>
            {SERVICES.map((service) => (
              <option value={service.id} key={service.id}>
                {service.name}
              </option>
            ))}
          </select>
        </label>
        {tasks.map((task, index) => (
          <fieldset className="template-task" key={task.key}>
            <legend>Task {index + 1}</legend>
            <div className="template-line">
              <input placeholder="Task name" aria-label={`Task ${index + 1} name`} value={task.title} maxLength={200} onChange={(event) => change(task.key, { title: event.target.value })} />
              <label>
                Due on day
                <input type="number" min={0} max={3650} value={task.days} onChange={(event) => change(task.key, { days: event.target.value })} />
              </label>
              <button className="row-action" type="button" aria-label={`Remove task ${index + 1}`} onClick={() => setTasks((list) => list.filter((item) => item.key !== task.key))}>
                <Trash2 size={15} />
              </button>
            </div>
            <textarea placeholder="Details" aria-label={`Task ${index + 1} details`} rows={2} value={task.description} maxLength={5000} onChange={(event) => change(task.key, { description: event.target.value })} />
            <textarea placeholder="Subtasks, one per line" aria-label={`Task ${index + 1} subtasks`} rows={2} value={task.steps} onChange={(event) => change(task.key, { steps: event.target.value })} />
          </fieldset>
        ))}
        {tasks.length < 60 && (
          <button className="secondary-button" type="button" onClick={() => setTasks((list) => [...list, blank()])}>
            <Plus size={16} />
            Add task
          </button>
        )}
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save template
        </button>
      </form>
    </Modal>
  );
}
