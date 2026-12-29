import { App, Component, Keymap, MarkdownRenderer, Menu, Modal, Platform, setIcon, TextFileView, WorkspaceLeaf } from "obsidian";
import Sortable from "sortablejs";
import { Board, Card, Column, newCard, parse, serialize } from "./board";

export const VIEW_TYPE = "meinys-kanban";

/** What is being edited. card === null: new card; column === null: new column */
type Edit =
	| { kind: "card"; column: Column; card: Card | null; draft: string }
	| { kind: "column"; column: Column | null; draft: string };

export class BoardView extends TextFileView {
	private board: Board = { preamble: "", columns: [] };
	private edit: Edit | null = null;
	private sortables: Sortable[] = [];
	private rendered: Component | null = null;
	private rendering = false;

	constructor(leaf: WorkspaceLeaf, private openMarkdown: (leaf: WorkspaceLeaf, path: string) => Promise<void>) {
		super(leaf);
	}

	getViewType() { return VIEW_TYPE; }
	getDisplayText() { return this.file?.basename ?? "Kanban"; }
	getIcon() { return "square-kanban"; }
	canAcceptExtension(ext: string) { return ext === "md"; }

	async onOpen() {
		this.contentEl.addClass("meinys-kanban");
		// Horizontal swipes should scroll the board, not open the sidebar
		this.contentEl.dataset.ignoreSwipe = "true";
		this.addAction("file-text", "Open as Markdown", () => this.toMarkdown());
	}

	async onClose() { this.teardown(); }

	async onUnloadFile(file: import("obsidian").TFile) {
		this.commit(); // don't lose unfinished input
		await super.onUnloadFile(file);
	}

	onPaneMenu(menu: Menu, source: string) {
		super.onPaneMenu(menu, source);
		menu.addItem((i) => i.setTitle("Open as Markdown").setIcon("file-text").setSection("pane").onClick(() => this.toMarkdown()));
	}

	private toMarkdown() {
		this.commit();
		if (this.file) void this.save().then(() => this.file && this.openMarkdown(this.leaf, this.file.path));
	}

	getViewData() { return this.data; }

	setViewData(data: string, clear: boolean) {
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
		const title = edit.column?.title;
		const at = this.board.columns[oldIndex];
		const column = (at?.title === title ? at : this.board.columns.find((c) => c.title === title)) ?? null;
		if (edit.kind === "column") return { ...edit, column };
		const original = edit.card;
		if (original) {
			for (const c of [...(column ? [column] : []), ...this.board.columns]) {
				const card = c.cards.find((x) => x.text === original.text);
				if (card) return { kind: "card", column: c, card, draft: edit.draft };
			}
		}
		const target = column ?? this.board.columns[0];
		return target
			? { kind: "card", column: target, card: null, draft: edit.draft }
			: { kind: "column", column: null, draft: edit.draft };
	}

	private changed() {
		this.data = serialize(this.board);
		this.render();
		void this.save(); // right away, since mobile systems may suspend the app at any time
	}

	/** Applies unfinished input to the board. Returns whether anything changed. */
	private apply(): boolean {
		const edit = this.edit;
		this.edit = null;
		if (!edit) return false;
		if (edit.kind === "column") {
			const title = edit.draft.replace(/\s+/g, " ").trim();
			if (!title || title === edit.column?.title) return false;
			if (edit.column) edit.column.title = title;
			else this.board.columns.push({ title, cards: [] });
			return true;
		}
		const text = edit.draft.replace(/\r\n?/g, "\n").trim();
		if (!text || text === edit.card?.text) return false;
		if (edit.card) edit.card.text = text;
		else edit.column.cards.push(newCard(text));
		return true;
	}

	private commit() {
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
		const root = this.contentEl;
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
		const input = root.querySelector<HTMLTextAreaElement>(".mk-input");
		if (input) {
			input.focus();
			input.setSelectionRange(input.value.length, input.value.length);
			this.grow(input);
			input.scrollIntoView({ block: "nearest", inline: "nearest" });
		}
	}

	private dragOptions(): Sortable.Options {
		return {
			animation: 150,
			forceFallback: true, // native drag and drop collides with Obsidian's own drop zones
			fallbackTolerance: 5,
			delay: 200, // touch: hold briefly, so scrolling keeps working
			delayOnTouchOnly: true,
			touchStartThreshold: 5,
			ghostClass: "mk-ghost",
			scrollSensitivity: 60,
			bubbleScroll: true,
		};
	}

	private renderColumn(parent: HTMLElement, column: Column, index: number) {
		const el = parent.createDiv("mk-column");
		const head = el.createDiv("mk-column-head");
		if (this.edit?.kind === "column" && this.edit.column === column) this.renderInput(head, "Column name");
		else {
			const title = head.createDiv({ cls: "mk-column-title", text: column.title || "Untitled" });
			title.addEventListener("dblclick", () => this.startEdit({ kind: "column", column, draft: column.title }));
			head.createSpan({ cls: "mk-count", text: String(column.cards.length) });
			this.iconButton(head, "more-vertical", "Column menu", (e) => this.columnMenu(e, column));
		}

		const list = el.createDiv("mk-cards");
		list.dataset.column = String(index);
		for (const card of column.cards) this.renderCard(list, column, card);
		this.sortables.push(Sortable.create(list, {
			...this.dragOptions(),
			group: "mk-cards",
			draggable: ".mk-card",
			filter: ".mk-input, .clickable-icon, .mk-check, .mk-done",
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
		if (this.edit?.kind === "card" && this.edit.column === column && !this.edit.card) this.renderInput(foot, "New card");
		else {
			const add = foot.createEl("button", { cls: "mk-add", text: "+ Card" });
			add.addEventListener("click", () => this.startEdit({ kind: "card", column, card: null, draft: "" }));
		}
	}

	private renderNewColumn(parent: HTMLElement) {
		const el = parent.createDiv("mk-new-column");
		if (this.edit?.kind === "column" && !this.edit.column) this.renderInput(el, "Column name");
		else el.createEl("button", { cls: "mk-add", text: "+ Column" })
			.addEventListener("click", () => this.startEdit({ kind: "column", column: null, draft: "" }));
	}

	private renderCard(parent: HTMLElement, column: Column, card: Card) {
		const el = parent.createDiv("mk-card");
		if (this.edit?.kind === "card" && this.edit.card === card) {
			this.renderInput(el, "Card");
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
		const body = el.createDiv("mk-card-body markdown-rendered");
		void MarkdownRenderer.render(this.app, card.text, body, this.file?.path ?? "", this.rendered!);
		this.iconButton(el, "more-vertical", "Card menu", (e) => this.cardMenu(e, column, card));

		body.addEventListener("click", (e) => {
			const link = (e.target as HTMLElement).closest("a");
			if (!link) {
				this.startEdit({ kind: "card", column, card, draft: card.text });
			} else if (link.hasClass("internal-link")) {
				e.preventDefault();
				const href = link.dataset.href ?? link.getAttribute("href");
				if (href) void this.app.workspace.openLinkText(href, this.file?.path ?? "", Keymap.isModEvent(e));
			}
		});
		el.addEventListener("contextmenu", (e) => {
			e.preventDefault();
			// On touch a long press starts dragging; use the menu button there
			if (!Platform.isMobile) this.cardMenu(e, column, card);
		});
	}

	private renderInput(parent: HTMLElement, placeholder: string) {
		const edit = this.edit!;
		const input = parent.createEl("textarea", { cls: "mk-input", attr: { placeholder, rows: "1" } });
		input.value = edit.draft;
		input.addEventListener("input", () => {
			edit.draft = input.value;
			this.grow(input);
		});
		const submit = (again: boolean) => {
			const next: Edit | null = again && edit.kind === "card" && !edit.card && edit.draft.trim()
				? { kind: "card", column: edit.column, card: null, draft: "" } : null;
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
			} else if (e.key === "Enter" && !e.shiftKey && (!Platform.isMobile || edit.kind === "column")) {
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
			const done = parent.createEl("button", { cls: "mk-done mod-cta", text: "Done" });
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
		menu.addItem((i) => i.setTitle("Edit").setIcon("pencil")
			.onClick(() => this.startEdit({ kind: "card", column, card, draft: card.text })));
		if (card.marker) {
			menu.addItem((i) => i.setTitle(card.check === null ? "Add checkbox" : "Remove checkbox").setIcon("check-square")
				.onClick(() => {
					card.check = card.check === null ? " " : null;
					this.changed();
				}));
		}
		menu.addSeparator();
		for (const target of this.board.columns) {
			if (target === column) continue;
			menu.addItem((i) => i.setTitle(`Move to "${target.title || "Untitled"}"`).setIcon("arrow-right").onClick(() => {
				const at = column.cards.indexOf(card);
				if (at < 0) return;
				column.cards.splice(at, 1);
				target.cards.push(card);
				this.changed();
			}));
		}
		menu.addSeparator();
		menu.addItem((i) => i.setTitle("Delete").setIcon("trash-2").setWarning(true).onClick(() => {
			const at = column.cards.indexOf(card);
			if (at < 0) return;
			column.cards.splice(at, 1);
			this.changed();
		}));
		menu.showAtMouseEvent(e);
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
		menu.addItem((i) => i.setTitle("Rename").setIcon("pencil")
			.onClick(() => this.startEdit({ kind: "column", column, draft: column.title })));
		if (at > 0) menu.addItem((i) => i.setTitle("Move left").setIcon("arrow-left").onClick(() => move(-1)));
		if (at < this.board.columns.length - 1) menu.addItem((i) => i.setTitle("Move right").setIcon("arrow-right").onClick(() => move(1)));
		menu.addSeparator();
		menu.addItem((i) => i.setTitle("Delete").setIcon("trash-2").setWarning(true).onClick(() => {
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
		this.titleEl.setText(`Delete "${this.column.title || "Untitled"}"?`);
		this.contentEl.createEl("p", { text: `This also deletes the ${n === 1 ? "card" : `${n} cards`} in this column.` });
		const row = this.contentEl.createDiv("modal-button-container");
		row.createEl("button", { text: "Delete", cls: "mod-warning" }).addEventListener("click", () => {
			this.close();
			this.confirm();
		});
		row.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
	}
}
