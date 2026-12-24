import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { saveAnswer, saveServices } from "../services/workspace";
import { useApp } from "./AppContext";
import { answered, askText, missing, type Question, sectionsFor, SERVICES } from "./questions.ts";
import type { Client } from "./types";
import { Meter } from "./ui";
import { safeUrl } from "./utils";

export function ServicePicks({ chosen, onChange }: { chosen: string[]; onChange: (services: string[]) => void }) {
  return <Checks label="What do you do for them?" options={SERVICES} chosen={chosen} onChange={onChange} />;
}

function Checks({ label, options, chosen, onChange }: { label: string; options: { id: string; name: string }[]; chosen: string[]; onChange: (chosen: string[]) => void }) {
  return (
    <div className="answer-checks" role="group" aria-label={label}>
      {options.map((option) => (
        <label className="check" key={option.id}>
          <input type="checkbox" checked={chosen.includes(option.id)} onChange={(event) => onChange(event.target.checked ? [...chosen, option.id] : chosen.filter((id) => id !== option.id))} />
          {option.name}
        </label>
      ))}
    </div>
  );
}

// Everything to know about a client. Each answer is saved when you leave its field.
export function Onboarding({ client }: { client: Client }) {
  const { who, workspace, open, run } = useApp();
  const brief = client.brief;
  const sections = sectionsFor(client.services);
  const [first] = useState(() => sections.find((section) => missing(brief, section.questions).length)?.id);
  const [only, setOnly] = useState<Set<string> | null>(null); // the gaps when it was switched on, so nothing jumps away while you type
  const { done, total } = answered(client);
  return (
    <section className="card onboarding">
      <div className="panel-heading">
        <h3>Onboarding</h3>
        <label className="check">
          <input type="checkbox" checked={Boolean(only)} onChange={(event) => setOnly(event.target.checked ? new Set(missing(brief, sections.flatMap((section) => section.questions)).map((question) => question.id)) : null)} />
          Only what is missing
        </label>
      </div>
      <ServicePicks chosen={client.services ?? []} onChange={(services) => run(saveServices(who, client.id, services))} />
      <div className="onboarding-progress">
        <Meter value={total ? done / total : 0} label="Onboarding progress" />
        <small>{`${done} of ${total} answered`}</small>
      </div>
      {!client.services?.length && <p className="muted">Pick a service above to get its questions too.</p>}
      {sections.map((section, index) => {
        const shown = only ? section.questions.filter((question) => only.has(question.id)) : section.questions;
        const gaps = missing(brief, section.questions).length;
        if (!shown.length) return null;
        return (
          <div key={section.id}>
            {section.service && section.service !== sections[index - 1]?.service && <h4>{section.service}</h4>}
            <details open={section.id === first}>
              <summary>
                {section.title}
                <span className={`chip ${gaps ? "" : "good"}`}>{`${section.questions.length - gaps} of ${section.questions.length}`}</span>
              </summary>
              {section.note && <p className="muted">{section.note}</p>}
              <div className="answers">
                {shown.map((question) => (
                  <Answer question={question} value={brief?.[question.id] ?? ""} onSave={(value) => run(saveAnswer(who, client.id, question.id, value))} key={question.id} />
                ))}
              </div>
              {!section.own && gaps > 0 && (
                <button className="secondary-button" type="button" onClick={() => open({ kind: "message", title: `Ask ${client.name}`, phone: client.phone, text: askText(client, section, workspace.companyName) })}>
                  <MessageCircle size={16} />
                  {`Ask the client for ${gaps === 1 ? "the missing one" : `these ${gaps}`}`}
                </button>
              )}
            </details>
          </div>
        );
      })}
    </section>
  );
}

function Answer({ question, value, onSave }: { question: Question; value: string; onSave: (value: string) => void }) {
  const { id, label, kind, options = [], hint } = question;
  if (kind === "many")
    return (
      <div className="answer wide">
        <span>{label}</span>
        <Checks label={label} options={options.map((name) => ({ id: name, name }))} chosen={value ? value.split(", ") : []} onChange={(chosen) => onSave(chosen.join(", "))} />
      </div>
    );
  const field = {
    id: `answer-${id}`,
    key: value, // shows what someone else saved
    defaultValue: value,
    placeholder: hint,
    onBlur: (event: { target: HTMLInputElement | HTMLTextAreaElement }) => event.target.value.trim() !== value && event.target.validity.valid && onSave(event.target.value.trim()),
  };
  const { key, ...rest } = field;
  const link = kind === "url" ? safeUrl(value) : "";
  return (
    <div className="answer">
      <span>
        <label htmlFor={field.id}>{label}</label>
        {link && (
          <a href={link} target="_blank" rel="noreferrer">
            Open
          </a>
        )}
      </span>
      {kind === "pick" ? (
        <select id={field.id} value={value} onChange={(event) => onSave(event.target.value)}>
          <option value="">Not known yet</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : kind === "long" ? (
        <textarea key={key} {...rest} rows={2} maxLength={5000} />
      ) : (
        <input key={key} {...rest} type={kind === "date" ? "date" : "text"} maxLength={500} />
      )}
    </div>
  );
}
