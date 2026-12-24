import { ArrowDown, ArrowUp, Link2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { deleteItem, saveItem, watchItems } from "../services/workspace";
import { addTasks, newTask } from "./actions";
import { useApp } from "./AppContext";
import { PeoplePick } from "./pickers";
import { go, routeHash } from "./route";
import type { Form, Question, TaskPriority } from "./types";
import { Loading, PageHead, RichText, useSubmit, useWatch } from "./ui";
import { field, newId, plural } from "./utils";

const KINDS: Record<Question["type"], string> = { text: "Short text", long: "Long text", choice: "Choice", date: "Date", number: "Number", email: "Email", phone: "Phone" };
const INTO: Record<string, string> = { "": "In the description", title: "Task name", dueDate: "Due date", priority: "Priority" };

export default function Forms({ id, editing }: { id: string; editing: boolean }) {
  const { who, manager, projects, run } = useApp();
  const { data, error } = useWatch<Form[]>((onData, onError) => watchItems<Form>(who.ws, "forms", onData, onError), "forms");
  if (!data) return <Loading error={error} />;
  const form = data.find((item) => item.id === id);
  if (id && editing && manager) return <FormBuilder id={id} form={form} key={id} />;
  if (form) return <FillForm form={form} key={id} />;
  const shown = data.filter((item) => manager || item.active);
  return (
    <>
      <PageHead title="Forms" note={id ? "That form does not exist any more." : "Ask for work the same way every time. Each answer becomes a task."}>
        {manager && (
          <button className="primary-button" type="button" onClick={() => go({ page: "forms", id: newId(), tab: "edit" })}>
            <Plus size={16} />
            New form
          </button>
        )}
      </PageHead>
      {shown.length ? (
        <div className="card-grid">
          {shown.map((item) => (
            <div className="item-card" key={item.id}>
              <a href={routeHash({ page: "forms", id: item.id })}>
                <strong>{item.name}</strong>
              </a>
              <small>{[plural(item.questions.length, "question"), projects.find((project) => project.id === item.projectId)?.name, !item.active && "closed"].filter(Boolean).join(" · ")}</small>
              <span className="page-actions">
                <a className="link-button" href={routeHash({ page: "forms", id: item.id })}>
                  Fill in
                </a>
                <button className="link-button" type="button" onClick={() => run(navigator.clipboard.writeText(`${window.location.href.split("#")[0]}${routeHash({ page: "forms", id: item.id })}`), "Link copied. It works for everyone in the team.")}>
                  <Link2 size={13} /> Copy link
                </button>
                {manager && (
                  <a className="link-button" href={routeHash({ page: "forms", id: item.id, tab: "edit" })}>
                    <Pencil size={13} /> Edit
                  </a>
                )}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state">No forms yet.</div>
      )}
    </>
  );
}

function FillForm({ form }: { form: Form }) {
  const app = useApp();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);
  const shown = form.questions.filter((question) => !question.showIf || answers[question.showIf.id] === question.showIf.value);
  const { busy, error, onSubmit } = useSubmit(async () => {
    const into = (name: string) => shown.filter((question) => question.into === name).map((question) => (answers[question.id] ?? "").trim()).find(Boolean) ?? "";
    const rest = shown.filter((question) => !["title", "dueDate", "priority"].includes(question.into) && answers[question.id]?.trim());
    const priority = into("priority").toLowerCase();
    await addTasks(app, [
      newTask(app, {
        title: (into("title") || form.name).slice(0, 200),
        description: rest.map((question) => `**${question.label}**\n${answers[question.id].trim()}`).join("\n\n").slice(0, 10000),
        dueDate: into("dueDate"),
        priority: ["urgent", "high", "medium", "low"].includes(priority) ? (priority as TaskPriority) : "medium",
        projectId: form.projectId,
        employeeIds: form.assigneeIds,
        type: "request",
        formId: form.id,
      }),
    ]);
    setSent(true);
  }, "Could not send the form.");
  if (!form.active) return <div className="empty-state">This form is closed.</div>;
  if (sent)
    return (
      <div className="empty-state">
        <p>Sent. The team has it now.</p>
        <button className="link-button" type="button" onClick={() => { setAnswers({}); setSent(false); }}>
          Send another one
        </button>
      </div>
    );
  return (
    <>
      <p className="crumb">
        <a href={routeHash({ page: "forms" })}>Forms</a>
      </p>
      <PageHead title={form.name} />
      <section className="card form-fill">
        {form.description && <RichText text={form.description} />}
        <form className="stack" onSubmit={onSubmit}>
          {shown.map((question) => {
            const props = { required: question.required, value: answers[question.id] ?? "", onChange: (event: { target: { value: string } }) => setAnswers((all) => ({ ...all, [question.id]: event.target.value })) };
            return (
              <label key={question.id}>
                {question.label}
                {question.required && " *"}
                {question.type === "long" ? (
                  <textarea rows={4} maxLength={5000} {...props} />
                ) : question.type === "choice" ? (
                  <select {...props}>
                    <option value="" disabled={question.required}>
                      Choose
                    </option>
                    {question.options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                ) : (
                  <input type={question.type === "phone" ? "tel" : question.type} step={question.type === "number" ? "any" : undefined} maxLength={500} {...props} />
                )}
              </label>
            );
          })}
          {error}
          <button className="primary-button" type="submit" disabled={busy}>
            Send
          </button>
        </form>
      </section>
    </>
  );
}

function FormBuilder({ id, form }: { id: string; form?: Form }) {
  const { who, projects, confirm, run } = useApp();
  const [questions, setQuestions] = useState<Question[]>(form?.questions ?? [{ id: newId(), label: "What do you need?", type: "text", required: true, options: [], into: "title" }]);
  const [assigneeIds, setAssigneeIds] = useState(form?.assigneeIds ?? []);
  const set = (index: number, part: Partial<Question>) => setQuestions((list) => list.map((question, at) => (at === index ? { ...question, ...part } : question)));
  const swap = (index: number, other: number) => setQuestions((list) => list.map((question, at) => (at === index ? list[other] : at === other ? list[index] : question)));
  const { busy, error, onSubmit } = useSubmit(async (data) => {
    const name = field(data, "name");
    const projectId = field(data, "projectId");
    if (!name) throw new Error("Add a name.");
    if (!projectId) throw new Error("Choose the project the answers go to.");
    if (!questions.length || questions.some((question) => !question.label.trim())) throw new Error("Every question needs a text.");
    if (questions.some((question) => question.type === "choice" && !question.options.length)) throw new Error("A choice question needs its choices.");
    await saveItem(who, "forms", { id, name, description: field(data, "description"), projectId, assigneeIds, questions, active: data.get("active") === "on", createdAt: form?.createdAt ?? Date.now() } as Form);
    go({ page: "forms", id });
  }, "Could not save the form.");
  return (
    <>
      <p className="crumb">
        <a href={routeHash({ page: "forms" })}>Forms</a>
      </p>
      <PageHead title={form ? "Edit form" : "New form"}>
        {form && (
          <button
            className="icon-button"
            type="button"
            aria-label="Delete form"
            onClick={() =>
              confirm("Delete form", `Delete ${form.name}? Tasks made with it stay.`, () => {
                go({ page: "forms" });
                run(deleteItem(who, "forms", id), "Form deleted.");
              })
            }
          >
            <Trash2 size={16} />
          </button>
        )}
      </PageHead>
      <section className="card">
        <form className="stack" onSubmit={onSubmit}>
          <input name="name" placeholder="Form name" aria-label="Form name" defaultValue={form?.name} maxLength={120} required />
          <textarea name="description" placeholder="What should people know before they fill it in?" aria-label="Introduction" defaultValue={form?.description} rows={2} maxLength={2000} />
          <div className="form-grid">
            <label>
              Answers become tasks in
              <select name="projectId" defaultValue={form?.projectId ?? ""} required>
                <option value="" disabled>
                  Choose a project
                </option>
                {projects.filter((project) => !project.archived).map((project) => (
                  <option value={project.id} key={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="field-block">
              <span>Given to</span>
              <div className="field-button">
                <PeoplePick label="Who gets the tasks" ids={assigneeIds} onChange={setAssigneeIds} />
              </div>
            </div>
          </div>
          {questions.map((question, index) => {
            const choices = questions.slice(0, index).filter((other) => other.type === "choice");
            const source = choices.find((other) => other.id === question.showIf?.id);
            return (
              <fieldset className="template-task" key={question.id}>
                <div className="question-line">
                  <input aria-label={`Question ${index + 1}`} placeholder="Question" value={question.label} maxLength={200} onChange={(event) => set(index, { label: event.target.value })} />
                  <button className="row-action" type="button" aria-label="Move up" disabled={!index} onClick={() => swap(index, index - 1)}>
                    <ArrowUp size={15} />
                  </button>
                  <button className="row-action" type="button" aria-label="Move down" disabled={index === questions.length - 1} onClick={() => swap(index, index + 1)}>
                    <ArrowDown size={15} />
                  </button>
                  <button className="row-action" type="button" aria-label={`Remove question ${index + 1}`} onClick={() => setQuestions((list) => list.filter((_, at) => at !== index).map((other) => (other.showIf?.id === question.id ? { ...other, showIf: undefined } : other)))}>
                    <X size={15} />
                  </button>
                </div>
                <div className="form-grid">
                  <select aria-label="Kind of answer" value={question.type} onChange={(event) => set(index, { type: event.target.value as Question["type"] })}>
                    {Object.entries(KINDS).map(([key, name]) => (
                      <option value={key} key={key}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <select aria-label="Where the answer goes" value={question.into} onChange={(event) => set(index, { into: event.target.value })}>
                    {Object.entries(INTO).filter(([key]) => key !== "dueDate" || question.type === "date").map(([key, name]) => (
                      <option value={key} key={key}>
                        {name}
                      </option>
                    ))}
                  </select>
                  {choices.length > 0 && (
                    <select aria-label="Only ask when" value={question.showIf?.id ?? ""} onChange={(event) => set(index, { showIf: event.target.value ? { id: event.target.value, value: choices.find((other) => other.id === event.target.value)?.options[0] ?? "" } : undefined })}>
                      <option value="">Always ask</option>
                      {choices.map((other) => (
                        <option value={other.id} key={other.id}>
                          Only when “{other.label}” is
                        </option>
                      ))}
                    </select>
                  )}
                  {source && (
                    <select aria-label="This answer" value={question.showIf?.value} onChange={(event) => set(index, { showIf: { id: source.id, value: event.target.value } })}>
                      {source.options.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  )}
                </div>
                {question.type === "choice" && (
                  <input
                    aria-label="Choices, separated by commas"
                    placeholder={question.into === "priority" ? "Urgent, High, Medium, Low" : "Choices, separated by commas"}
                    defaultValue={question.options.join(", ")}
                    maxLength={1000}
                    onChange={(event) => set(index, { options: [...new Set(event.target.value.split(",").map((option) => option.trim()).filter(Boolean))] })}
                  />
                )}
                <label className="check">
                  <input type="checkbox" checked={question.required} onChange={(event) => set(index, { required: event.target.checked })} />
                  Must be answered
                </label>
              </fieldset>
            );
          })}
          {questions.length < 40 && (
            <button className="link-button" type="button" onClick={() => setQuestions((list) => [...list, { id: newId(), label: "", type: "text", required: false, options: [], into: "" }])}>
              Add a question
            </button>
          )}
          <label className="check">
            <input name="active" type="checkbox" defaultChecked={form?.active ?? true} />
            Open for answers
          </label>
          {error}
          <button className="primary-button" type="submit" disabled={busy}>
            Save form
          </button>
        </form>
      </section>
    </>
  );
}
