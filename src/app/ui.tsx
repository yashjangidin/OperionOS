import { Bold, Eye, EyeOff, FolderKanban, Italic, Link2, List, ListOrdered, SmilePlus, Underline, X } from "lucide-react";
import { Component, type FormEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { type Inline, parseBlocks } from "./richText";
import type { Member, Project } from "./types";
import { COLORS, errorText, initials } from "./utils";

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
  const { card, close, backdrop, ask } = useDialog(onClose);
  return (
    <div className="modal-backdrop" {...backdrop}>
      <section className={`modal-card ${className}`} role="dialog" aria-modal="true" aria-label={title} ref={card} tabIndex={-1}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          <button className="icon-button" type="button" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
        {ask}
      </section>
    </div>
  );
}

// Open dialogs, newest last: Escape and Tab belong to the top one only.
const openDialogs: HTMLElement[] = [];
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  const typed = useRef(new Set<HTMLFormElement>()); // forms someone wrote in
  const [asking, setAsking] = useState(false);
  // Text that is not saved yet is never thrown away without a question.
  const leave = () => {
    const unsaved = [...typed.current].some((form) => form.isConnected && [...new FormData(form).values()].some((value) => value !== "" && !(value instanceof File && !value.size)));
    if (unsaved) setAsking(true);
    else onClose();
  };
  const close = useRef(leave);
  close.current = leave;
  useEffect(() => {
    const card = ref.current;
    if (!card) return undefined;
    const before = document.activeElement as HTMLElement | null;
    openDialogs.push(card);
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
    const typing = ({ target }: Event) => {
      const form = target instanceof Element && !target.matches("[type=search]") && target.closest("form");
      if (form) typed.current.add(form);
    };
    const cleared = ({ target }: Event) => typed.current.delete(target as HTMLFormElement);
    card.addEventListener("input", typing);
    card.addEventListener("reset", cleared);
    document.addEventListener("keydown", keys);
    return () => {
      card.removeEventListener("input", typing);
      card.removeEventListener("reset", cleared);
      document.removeEventListener("keydown", keys);
      openDialogs.splice(openDialogs.indexOf(card), 1);
      before?.focus();
    };
  }, []);
  return {
    card: ref,
    close: leave,
    // A press on the page around the card closes it; a press on that page's scrollbar does not.
    backdrop: {
      role: "presentation",
      onMouseDown: (event: MouseEvent<HTMLElement>) => event.target === event.currentTarget && event.clientX < event.currentTarget.clientWidth && leave(),
    },
    ask: asking && (
      <div className="leave-bar" role="alertdialog" aria-label="Unsaved text">
        <strong>You wrote something that is not saved.</strong>
        <button className="secondary-button" type="button" autoFocus onClick={() => setAsking(false)}>
          Keep writing
        </button>
        <button className="danger-button" type="button" onClick={onClose}>
          Discard
        </button>
      </div>
    ),
  };
}

// On a phone a menu may start left of the screen: move it in.
const keepInView = (panel: HTMLElement | null) => {
  const left = panel?.getBoundingClientRect().left ?? 8;
  if (panel && left < 8) panel.style.translate = `${8 - left}px`;
};

// A "•••" button with a list of actions; any press closes it.
export function Menu({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className={`project-menu-wrap ${className}`} ref={box}>
      <button className="more-button" type="button" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        •••
      </button>
      {open && (
        <div className="project-actions-menu" ref={keepInView} onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

export const EMOJI = ["👍", "❤️", "🎉", "✅", "👀", "🙏"];
export function react(reactions: Record<string, string[]> = {}, emoji: string, me: string) {
  const ids = reactions[emoji] ?? [];
  const next = { ...reactions, [emoji]: ids.includes(me) ? ids.filter((id) => id !== me) : [...ids, me] };
  return Object.fromEntries(Object.entries(next).filter(([, list]) => list.length));
}
export function Reactions({ reactions = {}, me, nameOf, onChange }: { reactions?: Record<string, string[]>; me: string; nameOf: (id: string) => string; onChange: (reactions: Record<string, string[]>) => void }) {
  const toggle = (emoji: string) => onChange(react(reactions, emoji, me));
  return (
    <span className="reactions">
      {EMOJI.filter((emoji) => reactions[emoji]?.length).map((emoji) => (
        <button className={reactions[emoji].includes(me) ? "mine" : ""} type="button" key={emoji} title={reactions[emoji].map(nameOf).join(", ")} onClick={() => toggle(emoji)}>
          {emoji} {reactions[emoji].length}
        </button>
      ))}
      <label className="pick" title="React">
        <SmilePlus size={16} className="muted" />
        <select aria-label="React" value="" onChange={(event) => toggle(event.target.value)}>
          <option value="" disabled>
            React
          </option>
          {EMOJI.map((emoji) => (
            <option key={emoji}>{emoji}</option>
          ))}
        </select>
      </label>
    </span>
  );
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

// The same person always gets the same colour.
export const toneOf = (id: string) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 0) % COLORS.length;
export function ProjectDot({ project, size }: { project: Project; size?: "small" | "large" }) {
  return (
    <span className={`project-dot ${size ?? ""} tone-${Math.max(0, COLORS.indexOf(project.color))}`}>
      <FolderKanban size={size === "large" ? 21 : size ? 13 : 17} />
    </span>
  );
}
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="16" cy="16" r="16" />
      <path d="M20.6 8.7A8.6 8.6 0 1 0 24.6 16" />
      <path className="logo-tick" d="M12.6 15.4l3.8 3.8L25.4 9.6" />
    </svg>
  );
}
// The wavy line under headlines.
export function Squiggle() {
  return (
    <svg className="squiggle" width="84" height="10" viewBox="0 0 84 10" aria-hidden="true">
      <path d="M2 5q5-7 10 0t10 0 10 0 10 0 10 0 10 0 10 0 10 0" />
    </svg>
  );
}

export function Avatar({ person, className = "task-assignee-avatar", zIndex }: { person?: Member; className?: string; zIndex?: number }) {
  return (
    <span className={`${className} tone-${toneOf(person?.id ?? "")}`} title={person?.name ?? "Former member"} style={zIndex ? { zIndex } : undefined}>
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
        <Squiggle />
      </div>
      <div className="page-actions">{children}</div>
    </div>
  );
}

// A click on the empty parts of a row or card counts as a click on its name. Its own buttons and fields keep theirs.
export const onBlank = (open: () => void) => (event: MouseEvent) => {
  if (event.target instanceof Element && !event.target.closest("button, a, input, select, textarea, label, summary") && !window.getSelection()?.toString()) open();
};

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
export function RichEditor({ name, defaultValue = "", placeholder, rows = 5, maxLength, required, people = [] }: { name: string; defaultValue?: string; placeholder: string; rows?: number; maxLength: number; required?: boolean; people?: Pick<Member, "id" | "name">[] }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [typing, setTyping] = useState<string | null>(null); // the name being written after an @
  const names = typing === null ? [] : people.filter((person) => person.name.toLowerCase().startsWith(typing.toLowerCase()) && person.name !== typing).slice(0, 6);
  const readName = () => {
    const box = area.current;
    if (people.length) setTyping(box?.value.slice(0, box.selectionStart).match(/(?:^|\s)@([^@\n]{0,40})$/)?.[1] ?? null);
  };
  const mention = (person: Pick<Member, "name">) => {
    const box = area.current;
    if (!box || typing === null) return;
    box.setRangeText(`${person.name} `, box.selectionStart - typing.length, box.selectionStart, "end");
    box.dispatchEvent(new Event("input", { bubbles: true }));
    setTyping(null);
    box.focus();
  };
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
      <textarea
        name={name}
        ref={area}
        defaultValue={defaultValue}
        placeholder={placeholder}
        aria-label={placeholder}
        rows={rows}
        maxLength={maxLength}
        required={required}
        onInput={readName}
        onKeyDown={(event) => {
          if (!names.length || (event.key !== "Enter" && event.key !== "Tab")) return;
          event.preventDefault();
          event.stopPropagation();
          mention(names[0]);
        }}
      />
      {names.length > 0 && (
        <div className="mention-list" role="listbox" aria-label="People">
          {names.map((person, index) => (
            <button type="button" role="option" aria-selected={!index} key={person.id} onMouseDown={(event) => event.preventDefault()} onClick={() => mention(person)}>
              {person.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Runs a form's save once at a time and shows why it failed inside the form.
export function useSubmit(save: (form: FormData, element: HTMLFormElement) => Promise<void>, fallback: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false); // `busy` disables the button only after the next draw, too late for a double click
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving.current) return;
    if (!navigator.onLine) return setError("You are offline. Your text stays here; save it when the connection is back.");
    saving.current = true;
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setError("");
    try {
      await save(form, element);
    } catch (reason) {
      setError(errorText(reason, fallback));
    } finally {
      saving.current = false;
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
    <div className="spinner" role="status" aria-label="Loading" />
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

// The width of the page on a phone or small tablet, else 0. The same limit as in app.css.
const watchWidth = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};
export const usePhone = () => useSyncExternalStore(watchWidth, () => (window.innerWidth <= 820 ? document.documentElement.clientWidth : 0));

// One broken screen shows a message instead of a blank page.
export class ErrorBoundary extends Component<{ children: ReactNode; at?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  // Going somewhere else gets out of the broken screen.
  componentDidUpdate(before: { at?: string }) {
    if (this.state.failed && before.at !== this.props.at) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <h1>Something went wrong</h1>
          <p className="auth-copy">Your saved work is safe. Check your internet, then reload.</p>
          <button className="primary-button" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </section>
      </main>
    );
  }
}
