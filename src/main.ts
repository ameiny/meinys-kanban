import { MarkdownView, Notice, normalizePath, Plugin, TAbstractFile, TFile, TFolder, ViewState, WorkspaceLeaf } from "obsidian";
import { isBoard, NEW_BOARD } from "./board";
import { BoardView, VIEW_TYPE } from "./view";

export default class MeinysKanban extends Plugin {
	/** Tabs in which the user explicitly wants to see this file as Markdown */
	private asMarkdown = new WeakMap<WorkspaceLeaf, string>();
	private switching = new WeakSet<WorkspaceLeaf>();

	async onload() {
		this.registerView(VIEW_TYPE, (leaf) => new BoardView(leaf, (l, path) => this.showMarkdown(l, path)));
		this.addRibbonIcon("square-kanban", "New Kanban board", () => void this.create());
		this.addCommand({ id: "create", name: "Create new board", callback: () => void this.create() });
		this.addCommand({
			id: "toggle",
			name: "Toggle between board and Markdown",
			checkCallback: (checking) => {
				const board = this.app.workspace.getActiveViewOfType(BoardView);
				const md = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (board?.file) {
					if (!checking) void this.showMarkdown(board.leaf, board.file.path);
					return true;
				}
				if (md?.file && isBoard(md.getViewData())) {
					if (!checking) void this.showBoard(md.leaf, md.file.path);
					return true;
				}
				return false;
			},
		});
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file, _source, leaf) => {
			if (file instanceof TFolder) {
				menu.addItem((i) => i.setTitle("New Kanban board").setIcon("square-kanban").setSection("action-primary")
					.onClick(() => void this.create(file)));
			} else if (leaf?.view instanceof MarkdownView && file instanceof TFile && isBoard(leaf.view.getViewData())) {
				menu.addItem((i) => i.setTitle("Open as board").setIcon("square-kanban").setSection("pane")
					.onClick(() => void this.showBoard(leaf, file.path)));
			}
		}));

		const check = () => this.app.workspace.iterateAllLeaves((leaf) => this.checkLeaf(leaf));
		this.app.workspace.onLayoutReady(() => {
			check();
			this.registerEvent(this.app.workspace.on("file-open", check));
			this.registerEvent(this.app.workspace.on("active-leaf-change", check));
			this.registerEvent(this.app.workspace.on("layout-change", check));
		});
	}

	private checkLeaf(leaf: WorkspaceLeaf) {
		const view = leaf.view;
		if (view instanceof MarkdownView && view.file) {
			const keep = this.asMarkdown.get(leaf);
			if (keep === view.file.path) return;
			if (keep) this.asMarkdown.delete(leaf);
			if (isBoard(view.getViewData())) void this.showBoard(leaf, view.file.path);
		} else if (view instanceof BoardView && view.file && view.data && !isBoard(view.data)) {
			void this.setView(leaf, "markdown", view.file.path);
		}
	}

	private async setView(leaf: WorkspaceLeaf, type: string, path: string) {
		if (this.switching.has(leaf)) return;
		this.switching.add(leaf);
		try {
			// popstate: no separate history entry, otherwise "back" gets stuck
			await leaf.setViewState({ type, state: { file: path }, popstate: true } as ViewState);
		} finally {
			this.switching.delete(leaf);
		}
	}

	private showBoard(leaf: WorkspaceLeaf, path: string) {
		this.asMarkdown.delete(leaf);
		return this.setView(leaf, VIEW_TYPE, path);
	}

	private showMarkdown(leaf: WorkspaceLeaf, path: string) {
		this.asMarkdown.set(leaf, path);
		return this.setView(leaf, "markdown", path);
	}

	private async create(folder?: TAbstractFile) {
		try {
			const active = this.app.workspace.getActiveFile();
			const parent = folder instanceof TFolder ? folder : this.app.fileManager.getNewFileParent(active?.path ?? "");
			let path: string;
			let n = 0;
			do {
				path = normalizePath(`${parent.path}/Kanban${n ? ` ${n}` : ""}.md`);
				n++;
			} while (this.app.vault.getAbstractFileByPath(path));
			const file = await this.app.vault.create(path, NEW_BOARD);
			await this.app.workspace.getLeaf("tab").setViewState({ type: VIEW_TYPE, state: { file: file.path }, active: true });
		} catch (e) {
			console.error(e);
			new Notice("Could not create board: " + (e instanceof Error ? e.message : String(e)));
		}
	}
}
