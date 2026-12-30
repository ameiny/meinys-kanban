// Markdown <-> board. "## " is a column, a list item is a card.
// Everything else (paragraphs, code blocks ...) is kept as a "block" so nothing gets lost.

export interface Card {
	/** "-", "*" or "+"; empty for a free text block */
	marker: string;
	/** Character in "[x]"; null if the card is not a task */
	check: string | null;
	text: string;
	indent: string;
}
export interface Column { title: string; cards: Card[] }
export interface Board {
	preamble: string;
	columns: Column[];
	/** Hidden on the board; the last section of the file */
	archive: Column | null;
}

const FRONTMATTER = /^---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/;
const ITEM = /^([-*+])(?:[ \t]+(?:\[(.)\](?:[ \t]+|$))?|$)(.*)$/;
const COLUMN = /^##(?:[ \t]+(.*))?$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

const normalize = (s: string) => s.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

export function isBoard(source: string): boolean {
	const fm = FRONTMATTER.exec(normalize(source));
	return !!fm && /^kanban:[ \t]*true[ \t]*$/m.test(fm[1] ?? "");
}

export const newCard = (text: string): Card => ({ marker: "-", check: null, text, indent: "\t" });

/** Whether a note can have this name, on all systems and with links still working */
export const isFileName = (name: string): boolean => /^[^.\\/:*?"<>|#^[\]][^\\/:*?"<>|#^[\]]*$/.test(name);

/** Titles without a name are left out */
export const newColumns = (titles: string[]): string => titles.filter((t) => withoutColor(t).trim()).map((t) => `## ${t}\n`).join("\n");
export const newBoard = (titles: string[]): string => `---\nkanban: true\n---\n\n${newColumns(titles)}`;

export function parse(source: string): Board {
	const src = normalize(source);
	const fm = FRONTMATTER.exec(src)?.[0] ?? "";
	const preamble: string[] = [];
	const columns: Column[] = [];
	let card: Card | null = null;
	let fence: string | null = null; // only outside of list items
	let blanks = 0;

	for (const line of src.slice(fm.length).split("\n")) {
		const column = columns[columns.length - 1];
		const inBlock = !column || (card !== null && !card.marker);

		if (fence !== null) {
			const close = FENCE.exec(line);
			if (close && close[1].startsWith(fence) && !line.trim().replace(/^[`~]+/, "")) fence = null;
			if (column && card) card.text += "\n" + line;
			else preamble.push(line);
			continue;
		}

		const heading = COLUMN.exec(line);
		if (heading) {
			columns.push({ title: (heading[1] ?? "").trim(), cards: [] });
			card = null;
			blanks = 0;
			continue;
		}

		const opens = FENCE.exec(line)?.[1] ?? null;
		if (!column) {
			fence = opens;
			preamble.push(line);
			continue;
		}
		if (!line.trim()) {
			blanks++;
			continue;
		}

		const item = ITEM.exec(line);
		if (item) {
			card = { marker: item[1], check: item[2] ?? null, text: item[3].trimEnd(), indent: "\t" };
			column.cards.push(card);
		} else if (card?.marker && /^(\t| {2})/.test(line)) {
			if (!card.text.includes("\n")) card.indent = line.startsWith("\t") ? "\t" : "  ";
			const body = line.startsWith(card.indent) ? line.slice(card.indent.length) : line.trimStart();
			card.text += "\n".repeat(blanks + 1) + body;
		} else if (card && !opens && !/^#{1,6}\s/.test(line) && (inBlock || blanks === 0)) {
			card.text += "\n".repeat(blanks + 1) + line;
		} else {
			card = { marker: "", check: null, text: line, indent: "" };
			column.cards.push(card);
			fence = opens;
		}
		blanks = 0;
	}
	const archived = columns.filter((c) => ARCHIVE.test(c.title));
	return {
		preamble: fm + preamble.join("\n"),
		columns: columns.filter((c) => !archived.includes(c)),
		archive: archived.length ? { title: archived[0].title, cards: archived.flatMap((c) => c.cards) } : null,
	};
}

function cardToMarkdown(card: Card): string {
	if (!card.marker) return card.text;
	const [first, ...rest] = card.text.split("\n");
	const check = card.check === null ? "" : `[${card.check}] `;
	return [`${card.marker} ${check}${first}`, ...rest.map((l) => (l.trim() ? card.indent + l : ""))].join("\n");
}

export function serialize(board: Board): string {
	const parts: string[] = [];
	if (board.preamble.trim()) parts.push(board.preamble.trimEnd());
	for (const column of [...board.columns, ...(board.archive?.cards.length ? [board.archive] : [])]) {
		parts.push(`## ${column.title}`.trimEnd());
		let list: string[] = [];
		const flush = () => {
			if (list.length) parts.push(list.join("\n"));
			list = [];
		};
		for (const card of column.cards) {
			if (!card.marker) flush();
			list.push(cardToMarkdown(card));
			if (!card.marker) flush();
		}
		flush();
	}
	return parts.join("\n\n") + "\n";
}

// ---------- Priority and groups ----------
// Both live at the end of a card's first line: "Text ⏫ #group". Emojis of the Tasks plugin are understood as well.

export type Priority = "high" | "medium" | "low";
export interface Meta { body: string; priority: Priority | null; groups: string[] }

export const PRIORITIES: Record<Priority, string> = { high: "⏫", medium: "⏺\ufe0f", low: "🔽" };
const PRIORITY_OF: Record<string, Priority> = { "🔺": "high", "⏫": "high", "⏺": "medium", "🔼": "medium", "🔽": "low", "⏬": "low" };
const TAG_CHARS = "\\p{L}\\p{N}\\p{M}\\p{Extended_Pictographic}_/-";
const TRAILING = new RegExp(`(?:^|[ \\t]+)(?:(🔺|⏫|⏺|🔼|🔽|⏬)\\ufe0f?|#((?!\\p{N}+[ \\t]*$)(?:[${TAG_CHARS}]|\\u200d|\\ufe0f)+))[ \\t]*$`, "u");
const NOT_TAG = new RegExp(`[^${TAG_CHARS}]+`, "gu");

export function readMeta(text: string): Meta {
	const [first, ...rest] = text.split("\n");
	let head = first;
	let priority: Priority | null = null;
	const groups: string[] = [];
	for (let m = TRAILING.exec(head); m; m = TRAILING.exec(head)) {
		if (m[1]) priority ??= PRIORITY_OF[m[1]];
		else if (!groups.includes(m[2])) groups.unshift(m[2]);
		head = head.slice(0, m.index);
	}
	return { body: [head, ...rest].join("\n"), priority, groups };
}

export function writeMeta({ body, priority, groups }: Meta): string {
	const [first, ...rest] = body.split("\n");
	const head = [first.trimEnd(), priority ? PRIORITIES[priority] : "", ...groups.map((g) => "#" + g)].filter(Boolean).join(" ");
	return [head, ...rest].join("\n");
}

/** Turns free input into a valid tag; empty if nothing usable is left */
export function toGroup(input: string): string {
	const tag = input.trim().replace(/^#+/, "").trim().replace(/\s+/g, "-").replace(NOT_TAG, "");
	return /^\p{N}*$/u.test(tag) ? "" : tag;
}

/** Sorts the cards; free text blocks stay where they are */
export function sortCards(column: Column, by: "priority" | "group") {
	const rank = { high: 0, medium: 1, low: 2 };
	const cards = column.cards.filter((c) => c.marker).map((card) => ({ card, meta: readMeta(card.text) }));
	cards.sort((a, b) => {
		if (by === "priority") return (a.meta.priority ? rank[a.meta.priority] : 3) - (b.meta.priority ? rank[b.meta.priority] : 3);
		const [x, y] = [a.meta.groups[0], b.meta.groups[0]];
		return x && y ? x.localeCompare(y) : Number(!x) - Number(!y);
	});
	column.cards = column.cards.map((c) => (c.marker ? cards.shift()!.card : c));
}

// ---------- Subtasks ----------
// Task items below the first line of a card: "Card\n- [ ] Subtask". What is indented below one belongs to it.

export interface Subtask { start: number; end: number; check: string; title: string; details: string }

const SUBTASK = /^([-*+][ \t]+)\[(.)\](?:[ \t]+(.*))?$/;

/** Splits the text of a card into its subtasks and everything else */
export function readSubtasks(text: string): { rest: string; subtasks: Subtask[] } {
	const lines = text.split("\n");
	const rest = [lines[0]];
	const subtasks: Subtask[] = [];
	let fence: string | null = null;
	for (let i = 1; i < lines.length; i++) {
		const mark = FENCE.exec(lines[i])?.[1];
		const item = fence === null ? SUBTASK.exec(lines[i]) : null;
		if (!item) {
			if (fence === null) fence = mark ?? null;
			else if (mark?.startsWith(fence) && !lines[i].trim().replace(/^[`~]+/, "")) fence = null;
			rest.push(lines[i]);
			continue;
		}
		let end = i + 1;
		for (let j = end; j < lines.length && (!lines[j].trim() || /^(\t| {2})/.test(lines[j])); j++) {
			if (lines[j].trim()) end = j + 1;
		}
		const details = lines.slice(i + 1, end).map((l) => l.replace(/^(\t| {2,4})/, "")).join("\n");
		subtasks.push({ start: i, end, check: item[2], title: (item[3] ?? "").trim(), details });
		i = end - 1;
	}
	return { rest: subtasks.length ? rest.join("\n").trimEnd() : text, subtasks };
}

export function addSubtask(text: string, title: string): string {
	const lines = text.split("\n");
	const last = readSubtasks(text).subtasks.pop();
	lines.splice(last?.end ?? lines.length, 0, `- [ ] ${title}`);
	return lines.join("\n");
}

/** Changes the title or check of a subtask, or removes it (null) */
export function changeSubtask(text: string, index: number, change: { title?: string; check?: string } | null): string {
	const sub = readSubtasks(text).subtasks[index];
	if (!sub) return text;
	const lines = text.split("\n");
	if (change) {
		const bullet = SUBTASK.exec(lines[sub.start])![1];
		lines[sub.start] = `${bullet}[${change.check ?? sub.check}] ${change.title ?? sub.title}`;
	} else {
		lines.splice(sub.start, sub.end - sub.start);
	}
	return lines.join("\n").trimEnd();
}

// ---------- Archive ----------

// A column marked with a comment after its title: "## Archive %%archive%%"
const ARCHIVE = /[ \t]*%%[ \t]*archive[ \t]*%%[ \t]*$/;
export const withoutArchive = (title: string): string => title.replace(ARCHIVE, "");

/** Moves cards to the archive, the newest ones come first */
export function archiveCards(board: Board, column: Column, cards: Card[], title: string) {
	board.archive ??= { title: `${title} %%archive%%`, cards: [] };
	column.cards = column.cards.filter((c) => !cards.includes(c));
	board.archive.cards.unshift(...cards);
}

// ---------- Column colors ----------

// Stored as an Obsidian comment after the title, which is invisible when reading: "## Title %%blue%%"

export const COLORS = ["red", "orange", "yellow", "green", "cyan", "blue", "purple", "pink", "brown", "gray", "white", "black"] as const;
export type Color = (typeof COLORS)[number];

const COLOR = new RegExp(`[ \\t]*%%[ \\t]*(${COLORS.join("|")})[ \\t]*%%[ \\t]*$`);
/** An emoji before the title is understood as well */
const EMOJI_COLORS: Record<string, Color> = {
	"🔴": "red", "🟠": "orange", "🟡": "yellow", "🟢": "green", "🩵": "cyan", "🔵": "blue", "🟣": "purple", "🩷": "pink",
	"🟤": "brown", "🩶": "gray", "⚪": "white", "⚫": "black",
};
const EMOJI_COLOR = new RegExp(`^(${Object.keys(EMOJI_COLORS).join("|")})\\ufe0f?[ \\t]*`, "u");

export function colorOf(title: string): Color | null {
	const emoji = EMOJI_COLOR.exec(title);
	return (COLOR.exec(title)?.[1] as Color | undefined) ?? (emoji ? EMOJI_COLORS[emoji[1]] : null);
}

export const withoutColor = (title: string): string => title.replace(COLOR, "").replace(EMOJI_COLOR, "");

export function withColor(title: string, color: Color | null): string {
	const plain = withoutColor(title);
	return color ? `${plain} %%${color}%%`.trimStart() : plain;
}

// ---------- Code blocks in notes ----------

const OPEN = /^([ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?)(`{3,}|~{3,})[ \t]*kanban[ \t]*$/;

/**
 * Replaces the content of a ```kanban block. Only touches a block whose content is exactly `before`;
 * `line` picks the right one if there are several. Returns null if the block can't be identified.
 */
export function replaceBlock(text: string, line: number | null, before: string, after: string): string | null {
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	const body = (s: string) => (s.trim() ? s.replace(/\s+$/, "").split("\n") : []);
	const strip = (s: string[]) => s.join("\n").replace(/\s+$/, "");
	const found: { start: number; end: number; prefix: string; fence: string }[] = [];
	for (let i = 0; i < lines.length; i++) {
		const any = /^([ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?)(`{3,}|~{3,})/.exec(lines[i]);
		if (!any) continue;
		const fence = any[2];
		// Inside a list item the following lines are indented instead of repeating the bullet
		const prefix = any[1].replace(/[^ \t>]/g, " ");
		let end = i + 1;
		const closes = (s: string) => {
			const t = s.replace(/^[ \t>]*/, "").trimEnd();
			return t.length >= fence.length && t === fence[0].repeat(t.length);
		};
		while (end < lines.length && !closes(lines[end])) end++;
		if (end < lines.length && OPEN.test(lines[i])) {
			const inner = lines.slice(i + 1, end).map((l) => (l.startsWith(prefix) ? l.slice(prefix.length) : l.trim() === prefix.trim() ? "" : l));
			if (strip(inner.map((l) => l.trimEnd())) === strip(body(before).map((l) => l.trimEnd()))) found.push({ start: i, end, prefix, fence });
		}
		i = end;
	}
	const hit = found.find((f) => f.start === line) ?? (found.length === 1 ? found[0] : null);
	if (!hit) return null;
	// The fence must be longer than any fence inside a card
	const runs = after.match(hit.fence[0] === "`" ? /`{3,}/g : /~{3,}/g) ?? [];
	const fence = hit.fence[0].repeat(Math.max(hit.fence.length, ...runs.map((r) => r.length + 1)));
	const swap = (l: string) => l.replace(hit.fence, fence);
	lines.splice(hit.start, hit.end - hit.start + 1,
		swap(lines[hit.start]),
		...body(after).map((l) => (hit.prefix + l).trimEnd()),
		lines[hit.end].replace(/[`~]+/, fence));
	return lines.join(eol);
}
