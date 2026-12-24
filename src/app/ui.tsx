import { Bold, Eye, EyeOff, Italic, Link2, List, ListOrdered, Underline, X } from "lucide-react";
import { Component, type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type Inline, parseBlocks } from "./richText";
import type { Member } from "./types";
import { errorText, initials } from "./utils";

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const card = useDialog(onClose);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal-card ${className}`} role="dialog" aria-modal="true" aria-label={title} ref={card} tabIndex={-1}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

// Open dialogs, newest last: Escape and Tab belong to the top one only.
const openDialogs: HTMLElement[] = [];
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const card = ref.current;
    if (!card) return undefined;
    const before = document.activeElement as HTMLElement | null;
    openDialogs.push(card);
    document.body.style.overflow = "hidden";
    if (!card.contains(document.activeElement)) (card.querySelector<HTMLElement>("input:not([type=file]), textarea, select") ?? card).focus();
    const keys = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== card) return;
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const stops = [...card.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex='0']")];
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement !== edge && card.contains(document.activeElement)) return;
      event.preventDefault();
      (event.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
    };
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("keydown", keys);
      openDialogs.splice(openDialogs.indexOf(card), 1);
      if (!openDialogs.length) document.body.style.overflow = "";
      before?.focus();
    };
  }, []);
  return ref;
}

export function PasswordField({ name, placeholder, autoComplete = "current-password" }: { name: string; placeholder: string; autoComplete?: string }) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Hide password" : "Show password";
  return (
    <div className="password-field">
      <input name={name} type={visible ? "text" : "password"} placeholder={placeholder} aria-label={placeholder} autoComplete={autoComplete} minLength={6} required />
      <button type="button" className="password-toggle" onClick={() => setVisible((value) => !value)} aria-label={label} title={label}>
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}

export function Avatar({ person, className = "task-assignee-avatar", zIndex }: { person?: Member; className?: string; zIndex?: number }) {
  return (
    <span className={className} title={person?.name ?? "Former member"} style={zIndex ? { zIndex } : undefined}>
      {person ? initials(person.name) : "?"}
    </span>
  );
}

export function PageHead({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h2>{title}</h2>
        {note && <p>{note}</p>}
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <span className="meter" role="img" aria-label={`${label}: ${Math.round(value * 100)}%`}>
      <span style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
    </span>
  );
}

function InlineText({ parts }: { parts: Inline[] }) {
  return parts.map((part, index) => {
    if (part.href)
      return (
        <a href={part.href} target="_blank" rel="noreferrer" key={index}>
          {part.text}
        </a>
      );
    if (part.style === "bold") return <strong key={index}>{part.text}</strong>;
    if (part.style === "italic") return <em key={index}>{part.text}</em>;
    if (part.style === "underline") return <u key={index}>{part.text}</u>;
    return part.text;
  });
}
export function RichText({ text }: { text: string }) {
  return (
    <div className="rich-text">
      {parseBlocks(text).map((block, index) => {
        if (block.type === "ul" || block.type === "ol") {
          const Tag = block.type;
          return (
            <Tag key={index}>
              {block.lines.map((line, item) => (
                <li key={item}>
                  <InlineText parts={line} />
                </li>
              ))}
            </Tag>
          );
        }
        if (block.type === "h")
          return (
            <h4 key={index}>
              <InlineText parts={block.lines[0]} />
            </h4>
          );
        return (
          <p key={index}>
            {block.lines.map((line, item) => (
              <span key={item}>
                {item > 0 && <br />}
                <InlineText parts={line} />
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}

const TOOLS = [
  { label: "Bold", Icon: Bold, wrap: ["**", "**"] },
  { label: "Italic", Icon: Italic, wrap: ["_", "_"] },
  { label: "Underline", Icon: Underline, wrap: ["++", "++"] },
  { label: "Bullet list", Icon: List, line: () => "- " },
  { label: "Numbered list", Icon: ListOrdered, line: (index: number) => `${index + 1}. ` },
  { label: "Link", Icon: Link2, wrap: ["[", "](https://)"] },
];
export function RichEditor({ name, defaultValue = "", placeholder, rows = 5, maxLength, required }: { name: string; defaultValue?: string; placeholder: string; rows?: number; maxLength: number; required?: boolean }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const apply = (tool: (typeof TOOLS)[number]) => {
    const box = area.current;
    if (!box) return;
    let { selectionStart: start, selectionEnd: end } = box;
    let text = "";
    if (tool.line) {
      start = box.value.lastIndexOf("\n", start - 1) + 1;
      text = box.value.slice(start, end).split("\n").map((line, index) => tool.line(index) + line).join("\n");
    } else text = tool.wrap[0] + (box.value.slice(start, end) || "text") + tool.wrap[1];
    box.setRangeText(text, start, end, "end");
    box.focus();
  };
  return (
    <div className="task-description">
      <div className="description-tools">
        {TOOLS.map((tool) => (
          <button type="button" key={tool.label} aria-label={tool.label} title={tool.label} onClick={() => apply(tool)}>
            <tool.Icon size={16} />
          </button>
        ))}
      </div>
      <textarea name={name} ref={area} defaultValue={defaultValue} placeholder={placeholder} aria-label={placeholder} rows={rows} maxLength={maxLength} required={required} />
    </div>
  );
}

// Runs a form's save once at a time and shows why it failed inside the form.
export function useSubmit(save: (form: FormData, element: HTMLFormElement) => Promise<void>, fallback: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setError("");
    try {
      await save(form, element);
    } catch (reason) {
      setError(errorText(reason, fallback));
    } finally {
      setBusy(false);
    }
  };
  const errorBox = error && (
    <div className="banner error" role="alert">
      {error}
    </div>
  );
  return { busy, error: errorBox, onSubmit };
}

// Live list for one page. `start` gets the two callbacks and returns the stop function; `key` restarts it.
export function useWatch<T>(start: (onData: (data: T) => void, onError: (error: Error) => void) => () => void, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setData(null);
    setError("");
    return start(setData, (reason) => setError(errorText(reason, "Could not load this. Reload the page.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { data, error };
}
export function Loading({ error }: { error: string }) {
  return error ? (
    <div className="banner error" role="alert">
      {error}
    </div>
  ) : (
    <div className="empty-state">Loading...</div>
  );
}

export function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

// One broken screen shows a message instead of a blank page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <h1>Something went wrong</h1>
          <p className="auth-copy">Your saved work is safe. Reload the page to continue.</p>
          <button className="primary-button" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </section>
      </main>
    );
  }
}
