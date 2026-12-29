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
export interface Board { preamble: string; columns: Column[] }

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

export const NEW_BOARD = "---\nkanban: true\n---\n\n## To do\n\n## In progress\n\n## Done\n";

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
	return { preamble: fm + preamble.join("\n"), columns };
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
	for (const column of board.columns) {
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
