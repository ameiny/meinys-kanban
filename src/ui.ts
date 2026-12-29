import { App, Component, Keymap, MarkdownRenderer, Menu, Modal, Platform, setIcon, Setting } from "obsidian";
import {
	addSubtask, Board, Card, changeSubtask, Color, colorOf, COLORS, Column, Meta, newCard, parse, PRIORITIES, readMeta, readSubtasks, serialize, sortCards, Subtask, toGroup, withColor, withoutColor, writeMeta,
} from "./board";
import { t } from "./i18n";
import Sortable from "./sortable";

/** What is being edited. card === null: new card; column === null: new column; index === null: new subtask */
type Edit =
	| { kind: "card"; column: Column; card: Card | null; draft: string }
	| { kind: "subtask"; column: Column; card: Card; index: number | null; draft: string }
	| { kind: "column"; column: Column | null; draft: string };

export interface BoardHost {
	sourcePath(): string;
	/** Called after every change with the complete new Markdown */
	save(data: string): void;
}

let uiCount = 0;

/** The interactive board. Used by the tab view, by ![[embeds]] and by code blocks. */
export class BoardUi extends Component {
	data = "";
	private board: Board = { preamble: "", columns: [] };
	private edit: Edit | null = null;
	private highlight: string | null = null;
	private sortables: Sortable[] = [];
	private rendered: Component | null = null;
	private rendering = false;
	private readonly dragGroup = `mk-cards-${uiCount++}`; // cards can't be dragged into another board

	constructor(private app: App, private root: HTMLElement, private host: BoardHost) {
		super();
		root.addClass("meinys-kanban");
		// Horizontal swipes should scroll the board, not open the sidebar
		root.dataset.ignoreSwipe = "true";
	}

	onunload() { this.teardown(); }

	/** Continue where a previous instance showing the same data left off, including unfinished input */
	takeOver(old: BoardUi) {
		this.data = old.data;
		this.board = old.board;
		this.edit = old.edit;
		this.highlight = old.highlight;
		const scroll = old.root.querySelector(".mk-board")?.scrollLeft ?? 0;
		old.edit = null;
		this.render();
		const board = this.root.querySelector(".mk-board");
		if (board) window.requestAnimationFrame(() => (board.scrollLeft = scroll));
	}

	/** Draws again, for example once the element has been attached to the page */
	refocus() { if (this.edit) this.focusInput(); }

	setData(data: string, clear: boolean) {
		const old = this.board;
		this.data = data;
		this.board = parse(data);
		if (clear) this.edit = null;
		else if (this.edit) this.edit = this.relocate(this.edit, old);
		this.render();
	}

	clear() {
		this.edit = null;
		this.board = { preamble: "", columns: [] };
	}

	/** File changed externally (sync) while typing: carry the input over to the new board */
	private relocate(edit: Edit, old: Board): Edit {
		const oldIndex = edit.column ? old.columns.indexOf(edit.column) : -1;
		const title = edit.column && withoutColor(edit.column.title);
		const at = this.board.columns[oldIndex];
		const column = (at && withoutColor(at.title) === title ? at : this.board.columns.find((c) => withoutColor(c.title) === title)) ?? null;
		if (edit.kind === "column") return { ...edit, column };
		const original = edit.card;
		if (original) {
			for (const c of [...(column ? [column] : []), ...this.board.columns]) {
				const card = c.cards.find((x) => x.text === original.text);
				if (card) return { ...edit, column: c, card };
			}
			if (edit.kind === "subtask") {
				// The card itself has changed: keep the input at the same subtask, or add it as a new one
				const titleOf = (x: Card) => readMeta(x.text).body.split("\n")[0];
				const name = edit.index === null ? null : readSubtasks(original.text).subtasks[edit.index]?.title;
				for (const c of [...(column ? [column] : []), ...this.board.columns]) {
					const card = c.cards.find((x) => x.marker && titleOf(x) === titleOf(original));
					if (!card) continue;
					const index = readSubtasks(card.text).subtasks.findIndex((s) => s.title === name);
					return { ...edit, column: c, card, index: index < 0 ? null : index };
				}
			}
		}
		const target = column ?? this.board.columns[0];
		return target
			? { kind: "card", column: target, card: null, draft: edit.draft }
			: { kind: "column", column: null, draft: edit.draft };
	}

	private changed() {
		// Always save colors the same way, even if they were typed as an emoji
		for (const c of this.board.columns) c.title = withColor(c.title, colorOf(c.title));
		this.data = serialize(this.board);
		this.render();
		this.host.save(this.data); // right away, since mobile systems may suspend the app at any time
	}

	/** Applies unfinished input to the board. Returns whether anything changed. */
	private apply(): boolean {
		const edit = this.edit;
		this.edit = null;
		if (!edit) return false;
		if (edit.kind === "column") {
			const draft = edit.draft.replace(/\s+/g, " ").trim();
			if (!draft) return false;
			const title = withColor(draft, colorOf(draft) ?? (edit.column ? colorOf(edit.column.title) : null));
			if (title === edit.column?.title) return false;
			if (edit.column) edit.column.title = title;
			else this.board.columns.push({ title, cards: [] });
			return true;
		}
		if (edit.kind === "subtask") {
			const title = edit.draft.replace(/\s+/g, " ").trim();
			if (!title) return false;
			const text = edit.index === null ? addSubtask(edit.card.text, title) : changeSubtask(edit.card.text, edit.index, { title });
			if (text === edit.card.text) return false;
			edit.card.text = text;
			return true;
		}
		const text = edit.draft.replace(/\r\n?/g, "\n").trim();
		if (!text || text === edit.card?.text) return false;
		if (edit.card) edit.card.text = text;
		else edit.column.cards.push(newCard(text));
		return true;
	}

	commit() {
		if (!this.edit) return;
		if (this.apply()) this.changed();
		else this.render();
	}

	private startEdit(edit: Edit) {
		const dirty = this.apply();
		this.edit = edit;
		if (dirty) this.changed();
		else this.render();
	}

	// ---------- Rendering ----------

	private teardown() {
		this.sortables.forEach((s) => s.destroy());
		this.sortables = [];
		if (this.rendered) this.removeChild(this.rendered);
		this.rendered = null;
	}

	private render() {
		this.rendering = true; // removing a focused input fires blur
		const root = this.root;
		const left = root.querySelector(".mk-board")?.scrollLeft ?? 0;
		const tops = Array.from(root.querySelectorAll(".mk-cards")).map((e) => e.scrollTop);
		this.teardown();
		root.empty();
		this.rendered = this.addChild(new Component());

		const boardEl = root.createDiv("mk-board");
		const columnsEl = boardEl.createDiv("mk-columns");
		this.board.columns.forEach((c, i) => this.renderColumn(columnsEl, c, i));
		this.renderNewColumn(boardEl);

		this.sortables.push(Sortable.create(columnsEl, {
			...this.dragOptions(),
			handle: ".mk-column-head",
			draggable: ".mk-column",
			filter: ".mk-input, .clickable-icon",
			preventOnFilter: false,
			onEnd: (e) => {
				if (e.oldDraggableIndex === undefined || e.newDraggableIndex === undefined || e.oldDraggableIndex === e.newDraggableIndex) return;
				const [moved] = this.board.columns.splice(e.oldDraggableIndex, 1);
				this.board.columns.splice(e.newDraggableIndex, 0, moved);
				this.changed();
			},
		}));

		boardEl.scrollLeft = left;
		root.querySelectorAll(".mk-cards").forEach((e, i) => (e.scrollTop = tops[i] ?? 0));
		this.rendering = false;
		this.focusInput();
	}

	private focusInput() {
		const input = this.root.querySelector<HTMLTextAreaElement>(".mk-input");
		if (input) {
			input.focus({ preventScroll: true });
			input.setSelectionRange(input.value.length, input.value.length);
			this.grow(input);
			input.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
	}

	private dragOptions(): Sortable.Options {
		return {
			animation: 150,
			forceFallback: true, // native drag and drop collides with Obsidian's own drop zones
			fallbackOnBody: true, // tabs have their own coordinate system, which would shift the dragged card
			fallbackTolerance: 5,
			delay: 200, // touch: hold briefly, so scrolling keeps working
			delayOnTouchOnly: true,
			touchStartThreshold: 5,
			ghostClass: "mk-ghost",
			scrollSensitivity: 60,
			bubbleScroll: true,
			onStart: () => this.root.addClass("mk-dragging"),
			onUnchoose: () => this.root.removeClass("mk-dragging"),
		};
	}

	private renderColumn(parent: HTMLElement, column: Column, index: number) {
		const el = parent.createDiv("mk-column");
		const color = colorOf(column.title);
		if (color) el.dataset.color = color;
		const head = el.createDiv("mk-column-head");
		if (this.edit?.kind === "column" && this.edit.column === column) this.renderInput(head, t.columnName);
		else {
			if (color) head.createSpan({ cls: "mk-dot", attr: { "data-color": color } });
			const title = head.createDiv({ cls: "mk-column-title", text: withoutColor(column.title) || t.untitled });
			title.addEventListener("dblclick", () => this.startEdit({ kind: "column", column, draft: withoutColor(column.title) }));
			head.createSpan({ cls: "mk-count", text: String(column.cards.length) });
			this.iconButton(head, "more-vertical", t.columnMenu, (e) => this.columnMenu(e, column));
		}

		const list = el.createDiv("mk-cards");
		list.dataset.column = String(index);
		for (const card of column.cards) this.renderCard(list, column, card);
		this.sortables.push(Sortable.create(list, {
			...this.dragOptions(),
			group: this.dragGroup,
			draggable: ".mk-card",
			filter: ".mk-input, .clickable-icon, .mk-check, .mk-done, .mk-group, .mk-add-subtask",
			preventOnFilter: false,
			onEnd: (e) => {
				const from = this.board.columns[Number(e.from.dataset.column)];
				const to = this.board.columns[Number(e.to.dataset.column)];
				if (!from || !to || e.oldDraggableIndex === undefined || e.newDraggableIndex === undefined) return;
				if (from === to && e.oldDraggableIndex === e.newDraggableIndex) return;
				const [moved] = from.cards.splice(e.oldDraggableIndex, 1);
				to.cards.splice(e.newDraggableIndex, 0, moved);
				this.changed();
			},
		}));

		const foot = el.createDiv("mk-column-foot");
		if (this.edit?.kind === "card" && this.edit.column === column && !this.edit.card) this.renderInput(foot, t.newCard);
		else {
			const add = foot.createEl("button", { cls: "mk-add", text: t.addCard });
			add.addEventListener("click", () => this.startEdit({ kind: "card", column, card: null, draft: "" }));
		}
	}

	private renderNewColumn(parent: HTMLElement) {
		const el = parent.createDiv("mk-new-column");
		if (this.edit?.kind === "column" && !this.edit.column) this.renderInput(el, t.columnName);
		else {
			// Just an icon, since columns are rarely added. Only an empty board spells it out.
			const empty = !this.board.columns.length;
			const add = el.createEl("button", empty ? { cls: "mk-add", text: t.addColumn } : { cls: "clickable-icon mk-add-column", attr: { "aria-label": t.newColumn } });
			el.toggleClass("mk-icon-only", !empty);
			if (!empty) setIcon(add, "plus");
			add.addEventListener("click", () => this.startEdit({ kind: "column", column: null, draft: "" }));
		}
	}

	private renderCard(parent: HTMLElement, column: Column, card: Card) {
		const el = parent.createDiv("mk-card");
		if (this.edit?.kind === "card" && this.edit.card === card) {
			this.renderInput(el, t.card);
			return;
		}
		if (card.check !== null) {
			const box = el.createEl("input", { type: "checkbox", cls: "mk-check task-list-item-checkbox" });
			box.checked = card.check !== " ";
			box.addEventListener("change", () => {
				card.check = box.checked ? "x" : " ";
				this.changed();
			});
			el.toggleClass("mk-is-done", box.checked);
		}
		const meta = card.marker ? readMeta(card.text) : { body: card.text, priority: null, groups: [] };
		if (meta.priority) el.dataset.priority = meta.priority;
		el.toggleClass("mk-dimmed", this.highlight !== null && !meta.groups.includes(this.highlight));
		const main = el.createDiv("mk-card-main");
		const body = main.createDiv("mk-card-body markdown-rendered");
		if (meta.priority || meta.groups.length) this.renderMeta(main, meta);
		const { rest, subtasks } = card.marker ? readSubtasks(meta.body) : { rest: meta.body, subtasks: [] };
		const adding = this.edit?.kind === "subtask" && this.edit.card === card && this.edit.index === null;
		void MarkdownRenderer.render(this.app, rest, body, this.host.sourcePath(), this.rendered!);
		this.iconButton(el, "more-vertical", t.cardMenu, (e) => this.cardMenu(e, column, card));
		if (subtasks.length || adding) this.renderSubtasks(el, column, card, subtasks, adding);

		main.addEventListener("click", (e) => {
			if (!this.followLink(e)) this.startEdit({ kind: "card", column, card, draft: card.text });
		});
		el.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			// On touch a long press starts dragging; use the menu button there
			if (!Platform.isMobile) this.cardMenu(e, column, card);
		});
	}

	/** Returns whether a link was clicked */
	private followLink(e: MouseEvent): boolean {
		const link = (e.target as HTMLElement).closest("a");
		if (link?.hasClass("internal-link")) {
			e.preventDefault();
			const href = link.dataset.href ?? link.getAttribute("href");
			if (href) void this.app.workspace.openLinkText(href, this.host.sourcePath(), Keymap.isModEvent(e));
		}
		return link !== null;
	}

	private renderSubtasks(parent: HTMLElement, column: Column, card: Card, subtasks: Subtask[], adding: boolean) {
		const el = parent.createDiv("mk-subtasks");
		if (subtasks.length) {
			const done = subtasks.filter((s) => s.check !== " ").length;
			const progress = el.createDiv({ cls: "mk-progress", attr: { "aria-label": t.progress(done, subtasks.length) } });
			progress.createDiv("mk-progress-bar").createDiv().setCssProps({ "--mk-progress": `${(done / subtasks.length) * 100}%` });
			progress.createSpan({ text: `${done}/${subtasks.length}` });
		}
		subtasks.forEach((sub, index) => {
			const row = el.createDiv("mk-subtask");
			const box = row.createEl("input", { type: "checkbox", cls: "mk-check task-list-item-checkbox" });
			box.checked = sub.check !== " ";
			box.addEventListener("change", () => {
				card.text = changeSubtask(card.text, index, { check: box.checked ? "x" : " " });
				this.changed();
			});
			if (this.edit?.kind === "subtask" && this.edit.card === card && this.edit.index === index) {
				this.renderInput(row, t.subtask);
				return;
			}
			row.toggleClass("mk-is-done", box.checked);
			const text = row.createDiv("mk-card-body markdown-rendered");
			void MarkdownRenderer.render(this.app, sub.details ? `${sub.title}\n${sub.details}` : sub.title, text, this.host.sourcePath(), this.rendered!);
			text.addEventListener("click", (e) => {
				if (!this.followLink(e)) this.startEdit({ kind: "subtask", column, card, index, draft: sub.title });
			});
			this.iconButton(row, "x", t.deleteSubtask, () => {
				this.apply(); // first, because this changes the numbering
				card.text = changeSubtask(card.text, index, null);
				this.changed();
			});
		});
		if (adding) {
			const row = el.createDiv("mk-subtask");
			row.createEl("input", { type: "checkbox", cls: "mk-check task-list-item-checkbox" }).disabled = true;
			this.renderInput(row, t.subtask);
		}
		else {
			el.createEl("button", { cls: "mk-add mk-add-subtask", text: t.addSubtask })
				.addEventListener("click", () => this.startEdit({ kind: "subtask", column, card, index: null, draft: "" }));
		}
	}

	private renderMeta(parent: HTMLElement, meta: Meta) {
		const el = parent.createDiv("mk-meta");
		if (meta.priority) el.createSpan({ cls: "mk-priority", text: `${PRIORITIES[meta.priority]} ${t[meta.priority]}` });
		for (const group of meta.groups) {
			const chip = el.createEl("button", { cls: "mk-group", text: group, attr: { "aria-label": t.highlightGroup } });
			chip.toggleClass("is-active", this.highlight === group);
			chip.addEventListener("click", (e) => {
				e.stopPropagation();
				this.highlight = this.highlight === group ? null : group;
				this.render();
			});
		}
	}

	private renderInput(parent: HTMLElement, placeholder: string) {
		const edit = this.edit!;
		parent.addClass("mk-editing");
		const input = parent.createEl("textarea", { cls: "mk-input", attr: { placeholder, rows: "1" } });
		input.value = edit.draft;
		input.addEventListener("input", () => {
			edit.draft = input.value;
			this.grow(input);
		});
		const submit = (again: boolean) => {
			let next: Edit | null = null;
			if (again && edit.draft.trim()) {
				if (edit.kind === "card" && !edit.card) next = { ...edit, draft: "" };
				if (edit.kind === "subtask" && edit.index === null) next = { ...edit, draft: "" };
			}
			if (next) this.startEdit(next);
			else this.commit();
		};
		input.addEventListener("keydown", (e) => {
			if (e.isComposing) return;
			if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				this.edit = null;
				this.render();
			} else if (e.key === "Enter" && !e.shiftKey && (!Platform.isMobile || edit.kind !== "card")) {
				e.preventDefault();
				submit(true);
			}
		});
		input.addEventListener("blur", () => {
			// Keep the input open when switching to another window
			if (!this.rendering && this.edit === edit && input.ownerDocument.hasFocus()) {
				// re-render after the click, otherwise its target disappears
				window.setTimeout(() => { if (this.edit === edit) this.commit(); }, 150);
			}
		});
		if (Platform.isMobile) {
			const done = parent.createEl("button", { cls: "mk-done mod-cta", text: t.finish });
			done.addEventListener("pointerdown", (e) => e.preventDefault());
			done.addEventListener("click", () => submit(false));
		}
	}

	private grow(input: HTMLTextAreaElement) {
		input.style.removeProperty("--mk-input-height"); // measure the natural height
		input.setCssProps({ "--mk-input-height": `${input.scrollHeight + 2}px` });
	}

	private iconButton(parent: HTMLElement, icon: string, label: string, onClick: (e: MouseEvent) => void) {
		const b = parent.createDiv({ cls: "clickable-icon mk-menu", attr: { "aria-label": label } });
		setIcon(b, icon);
		b.addEventListener("click", (e) => {
			e.stopPropagation();
			onClick(e);
		});
	}

	// ---------- Menus ----------

	private cardMenu(e: MouseEvent, column: Column, card: Card) {
		const menu = new Menu();
		menu.addItem((i) => i.setTitle(t.edit).setIcon("pencil")
			.onClick(() => this.startEdit({ kind: "card", column, card, draft: card.text })));
		if (card.marker) {
			menu.addItem((i) => i.setTitle(t.newSubtask).setIcon("list-plus")
				.onClick(() => this.startEdit({ kind: "subtask", column, card, index: null, draft: "" })));
			menu.addItem((i) => i.setTitle(t.priority).setIcon("signal").onClick(() => this.priorityMenu(e, card)));
			menu.addItem((i) => i.setTitle(t.groups).setIcon("tags").onClick(() => this.groupMenu(e, card)));
			// Only for cards that got one in the Markdown; the columns already show what is done
			if (card.check !== null) {
				menu.addItem((i) => i.setTitle(t.removeCheckbox).setIcon("check-square").onClick(() => {
					card.check = null;
					this.changed();
				}));
			}
		}
		menu.addSeparator();
		for (const target of this.board.columns) {
			if (target === column) continue;
			menu.addItem((i) => i.setTitle(t.moveTo(withoutColor(target.title) || t.untitled)).setIcon("arrow-right").onClick(() => {
				const at = column.cards.indexOf(card);
				if (at < 0) return;
				column.cards.splice(at, 1);
				target.cards.push(card);
				this.changed();
			}));
		}
		menu.addSeparator();
		menu.addItem((i) => i.setTitle(t.delete).setIcon("trash-2").setWarning(true).onClick(() => {
			const at = column.cards.indexOf(card);
			if (at < 0) return;
			column.cards.splice(at, 1);
			this.changed();
		}));
		menu.showAtMouseEvent(e);
	}

	/** Opens where the previous menu was */
	private showSubMenu(menu: Menu, e: MouseEvent) {
		menu.showAtPosition({ x: e.clientX, y: e.clientY }, this.root.ownerDocument);
	}

	private setMeta(card: Card, change: Partial<Meta>) {
		card.text = writeMeta({ ...readMeta(card.text), ...change });
		this.changed();
	}

	private priorityMenu(e: MouseEvent, card: Card) {
		const menu = new Menu();
		const current = readMeta(card.text).priority;
		for (const p of ["high", "medium", "low"] as const) {
			menu.addItem((i) => i.setTitle(`${PRIORITIES[p]} ${t[p]}`).setChecked(current === p)
				.onClick(() => this.setMeta(card, { priority: p })));
		}
		menu.addItem((i) => i.setTitle(t.none).setChecked(current === null).onClick(() => this.setMeta(card, { priority: null })));
		this.showSubMenu(menu, e);
	}

	private groupMenu(e: MouseEvent, card: Card) {
		const menu = new Menu();
		const mine = readMeta(card.text).groups;
		const all = new Set(this.board.columns.flatMap((c) => c.cards).filter((c) => c.marker).flatMap((c) => readMeta(c.text).groups));
		for (const group of [...all].sort((a, b) => a.localeCompare(b))) {
			const has = mine.includes(group);
			menu.addItem((i) => i.setTitle(group).setChecked(has)
				.onClick(() => this.setMeta(card, { groups: has ? mine.filter((g) => g !== group) : [...mine, group] })));
		}
		menu.addSeparator();
		menu.addItem((i) => i.setTitle(t.newGroup + "…").setIcon("plus").onClick(() => new GroupModal(this.app, (group) => {
			if (!mine.includes(group)) this.setMeta(card, { groups: [...mine, group] });
		}).open()));
		this.showSubMenu(menu, e);
	}

	private colorMenu(e: MouseEvent, column: Column) {
		const menu = new Menu().setUseNativeMenu(false); // native menus can't show the dots
		const current = colorOf(column.title);
		const set = (color: Color | null) => {
			column.title = withColor(column.title, color);
			this.changed();
		};
		for (const color of COLORS) {
			const title = createFragment((f) => {
				f.createSpan({ cls: "mk-dot", attr: { "data-color": color } });
				f.appendText(t[color]);
			});
			menu.addItem((i) => i.setTitle(title).setChecked(current === color).onClick(() => set(color)));
		}
		menu.addItem((i) => i.setTitle(t.none).setChecked(current === null).onClick(() => set(null)));
		this.showSubMenu(menu, e);
	}

	private columnMenu(e: MouseEvent, column: Column) {
		const menu = new Menu();
		const move = (by: number) => {
			const at = this.board.columns.indexOf(column);
			if (at < 0) return;
			this.board.columns.splice(at, 1);
			this.board.columns.splice(at + by, 0, column);
			this.changed();
		};
		const at = this.board.columns.indexOf(column);
		menu.addItem((i) => i.setTitle(t.rename).setIcon("pencil")
			.onClick(() => this.startEdit({ kind: "column", column, draft: withoutColor(column.title) })));
		menu.addItem((i) => i.setTitle(t.color).setIcon("palette").onClick(() => this.colorMenu(e, column)));
		if (column.cards.length > 1) {
			for (const by of ["priority", "group"] as const) {
				menu.addItem((i) => i.setTitle(by === "priority" ? t.sortPriority : t.sortGroup).setIcon("arrow-down-wide-narrow").onClick(() => {
					sortCards(column, by);
					this.changed();
				}));
			}
		}
		menu.addSeparator();
		if (at > 0) menu.addItem((i) => i.setTitle(t.moveLeft).setIcon("arrow-left").onClick(() => move(-1)));
		if (at < this.board.columns.length - 1) menu.addItem((i) => i.setTitle(t.moveRight).setIcon("arrow-right").onClick(() => move(1)));
		menu.addSeparator();
		menu.addItem((i) => i.setTitle(t.delete).setIcon("trash-2").setWarning(true).onClick(() => {
			const remove = () => {
				const index = this.board.columns.indexOf(column);
				if (index < 0) return;
				this.board.columns.splice(index, 1);
				this.changed();
			};
			if (column.cards.length) new ConfirmModal(this.app, column, remove).open();
			else remove();
		}));
		menu.showAtMouseEvent(e);
	}
}

class ConfirmModal extends Modal {
	constructor(app: App, private column: Column, private confirm: () => void) { super(app); }

	onOpen() {
		const n = this.column.cards.length;
		this.titleEl.setText(t.deleteTitle(withoutColor(this.column.title) || t.untitled));
		this.contentEl.createEl("p", { text: t.deleteText(n) });
		const row = this.contentEl.createDiv("modal-button-container");
		row.createEl("button", { text: t.delete, cls: "mod-warning" }).addEventListener("click", () => {
			this.close();
			this.confirm();
		});
		row.createEl("button", { text: t.cancel }).addEventListener("click", () => this.close());
	}
}

class GroupModal extends Modal {
	constructor(app: App, private submit: (group: string) => void) { super(app); }

	onOpen() {
		this.titleEl.setText(t.newGroup);
		let value = "";
		const done = () => {
			const group = toGroup(value);
			if (!group) return;
			this.close();
			this.submit(group);
		};
		new Setting(this.contentEl).setName(t.newGroup).setDesc(t.newGroupHint).addText((text) => {
			text.onChange((v) => (value = v));
			text.inputEl.addEventListener("keydown", (e) => {
				if (e.key !== "Enter" || e.isComposing) return;
				e.preventDefault();
				done();
			});
			window.setTimeout(() => text.inputEl.focus());
		});
		new Setting(this.contentEl).addButton((b) => b.setButtonText(t.add).setCta().onClick(done));
	}
}
