import { Menu, Scope, TextFileView, TFile, WorkspaceLeaf } from "obsidian";
import { t } from "./i18n";
import { BoardUi } from "./ui";

export const VIEW_TYPE = "meinys-kanban";

/** A board file in its own tab */
export class BoardView extends TextFileView {
	private ui: BoardUi;

	constructor(leaf: WorkspaceLeaf, private openMarkdown: (leaf: WorkspaceLeaf, path: string) => Promise<void>) {
		super(leaf);
		this.ui = this.addChild(new BoardUi(this.app, this.contentEl, {
			sourcePath: () => this.file?.path ?? "",
			save: (data) => {
				this.data = data;
				void this.save();
			},
		}));
		this.scope = new Scope(this.app.scope);
		const onKey = (e: KeyboardEvent) => (this.ui.handleKey(e) ? false : undefined);
		this.scope.register(["Mod"], "z", onKey);
		this.scope.register(["Mod", "Shift"], "z", onKey);
		this.scope.register(["Mod"], "y", onKey);
	}

	getViewType() { return VIEW_TYPE; }
	getDisplayText() { return this.file?.basename ?? "Kanban"; }
	getIcon() { return "square-kanban"; }
	canAcceptExtension(ext: string) { return ext === "md"; }

	async onOpen() {
		this.addAction("file-text", t.openAsMarkdown, () => this.toMarkdown());
	}

	async onUnloadFile(file: TFile) {
		this.ui.commit(); // don't lose unfinished input
		await super.onUnloadFile(file);
	}

	onPaneMenu(menu: Menu, source: string) {
		super.onPaneMenu(menu, source);
		for (const [to, icon] of [["undo", "undo-2"], ["redo", "redo-2"]] as const) {
			menu.addItem((i) => i.setTitle(t[to]).setIcon(icon).setSection("pane").setDisabled(!this.ui.canStep(to)).onClick(() => this.ui.step(to)));
		}
		menu.addItem((i) => i.setTitle(t.openAsMarkdown).setIcon("file-text").setSection("pane").onClick(() => this.toMarkdown()));
	}

	private toMarkdown() {
		this.ui.commit();
		if (this.file) void this.save().then(() => this.file && this.openMarkdown(this.leaf, this.file.path));
	}

	getViewData() { return this.data; }

	setViewData(data: string, clear: boolean) {
		this.data = data;
		this.ui.setData(data, clear);
	}

	clear() { this.ui.clear(); }
}
