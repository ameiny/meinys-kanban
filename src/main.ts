import { MarkdownView, Notice, normalizePath, Plugin, TAbstractFile, TFile, TFolder, ViewState, WorkspaceLeaf } from "obsidian";
import { isBoard, isFileName, newBoard, newColumns } from "./board";
import { registerCodeBlocks, registerEmbeds } from "./embed";
import { defaultColumns, t } from "./i18n";
import { TextModal } from "./modals";
import { readSettings, Settings, SettingsTab } from "./settings";
import { BoardView, VIEW_TYPE } from "./view";

export default class MeinysKanban extends Plugin {
	settings: Settings = { columns: null };
	/** Tabs in which the user explicitly wants to see this file as Markdown */
	private asMarkdown = new WeakMap<WorkspaceLeaf, string>();
	private switching = new WeakSet<WorkspaceLeaf>();

	/** Columns for new boards */
	columns() { return this.settings.columns ?? defaultColumns(); }

	private async loadSettings() { this.settings = readSettings(await this.loadData()); }

	/** Changed on another device (sync) */
	async onExternalSettingsChange() { await this.loadSettings(); }

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new SettingsTab(this.app, this));
		this.registerView(VIEW_TYPE, (leaf) => new BoardView(leaf, (l, path) => this.showMarkdown(l, path)));
		this.addRibbonIcon("square-kanban", t.newBoard, () => this.create());
		this.addCommand({ id: "create", name: t.cmdCreate, callback: () => this.create() });
		this.addCommand({
			id: "toggle",
			name: t.cmdToggle,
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
		this.addCommand({
			id: "insert",
			name: t.cmdInsert,
			editorCallback: (editor) => {
				const { line, ch } = editor.getCursor();
				const before = editor.getLine(line).slice(0, ch).trim() ? "\n\n" : "";
				editor.replaceSelection(`${before}\`\`\`kanban\n${newColumns(this.columns())}\`\`\`\n\n`);
			},
		});
		registerCodeBlocks(this, () => this.columns());
		registerEmbeds(this);
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file, _source, leaf) => {
			if (file instanceof TFolder) {
				menu.addItem((i) => i.setTitle(t.newBoard).setIcon("square-kanban").setSection("action-primary")
					.onClick(() => this.create(file)));
			} else if (leaf?.view instanceof MarkdownView && file instanceof TFile && isBoard(leaf.view.getViewData())) {
				menu.addItem((i) => i.setTitle(t.openAsBoard).setIcon("square-kanban").setSection("pane")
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

	/** The name, with a number if it is taken */
	private freeName(parent: TFolder, name: string) {
		let free = name;
		for (let n = 1; this.app.vault.getAbstractFileByPath(normalizePath(`${parent.path}/${free}.md`)); n++) free = `${name} ${n}`;
		return free;
	}

	private create(folder?: TAbstractFile) {
		const active = this.app.workspace.getActiveFile();
		const parent = folder instanceof TFolder ? folder : this.app.fileManager.getNewFileParent(active?.path ?? "");
		new TextModal(this.app, {
			title: t.newBoard,
			label: t.boardName,
			error: t.boardNameError,
			button: t.create,
			value: this.freeName(parent, "Kanban"),
			submit: (name) => {
				if (!isFileName(name)) return false;
				void this.createFile(parent, name);
				return true;
			},
		}).open();
	}

	private async createFile(parent: TFolder, name: string) {
		try {
			const path = normalizePath(`${parent.path}/${this.freeName(parent, name)}.md`);
			const file = await this.app.vault.create(path, newBoard(this.columns()));
			await this.app.workspace.getLeaf("tab").setViewState({ type: VIEW_TYPE, state: { file: file.path }, active: true });
		} catch (e) {
			console.error(e);
			new Notice(t.createFailed + (e instanceof Error ? e.message : String(e)));
		}
	}
}
