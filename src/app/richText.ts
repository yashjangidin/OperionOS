// Small safe formatting for descriptions, comments and articles: **bold**, _italic_, ++underline++, [text](https://...), - and 1. lists.
export type Inline = { text: string; style?: "bold" | "italic" | "underline"; href?: string };
export type Block = { type: "p" | "h" | "ul" | "ol"; lines: Inline[][] };

const TOKEN = /\*\*(.+?)\*\*|(?<!\w)_(.+?)_(?!\w)|\+\+(.+?)\+\+|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/g;

export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const match of line.matchAll(TOKEN)) {
    if (match.index > at) out.push({ text: line.slice(at, match.index) });
    const [whole, bold, italic, underline, label, link, url] = match;
    if (bold) out.push({ text: bold, style: "bold" });
    else if (italic) out.push({ text: italic, style: "italic" });
    else if (underline) out.push({ text: underline, style: "underline" });
    else out.push({ text: label ?? url, href: link ?? url });
    at = match.index + whole.length;
  }
  if (at < line.length) out.push({ text: line.slice(at) });
  return out;
}

// The same text without the marks, for one-line places such as the inbox.
export function plainText(text: string) {
  return parseInline(text.replace(/\s+/g, " ").trim()).map((part) => part.text).join("");
}

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  for (const line of text.split(/\r?\n/)) {
    const last = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ type: "p", lines: [] });
      continue;
    }
    const [, mark, rest] = /^\s*(#{1,3}|[-*•]|\d+[.)])\s+(.*)$/.exec(line) ?? [];
    const type = !mark ? "p" : mark[0] === "#" ? "h" : /\d/.test(mark) ? "ol" : "ul";
    const content = parseInline(mark ? rest : line);
    if (last?.type === type && type !== "h" && last.lines.length) last.lines.push(content);
    else blocks.push({ type, lines: [content] });
  }
  return blocks.filter((block) => block.lines.length);
}
