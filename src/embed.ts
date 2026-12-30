import { App, Component, Keymap, MarkdownPostProcessorContext, MarkdownRenderChild, MarkdownView, Notice, Plugin, setIcon, TFile } from "obsidian";
import { newColumns, replaceBlock } from "./board";
import { t } from "./i18n";
import { BoardUi } from "./ui";

// ---------- ```kanban code blocks ----------

/** Saving makes Obsidian draw the block again. The new instance picks up the state of the old one here. */
const handover = new Map<string, BoardUi>();

class BoardBlock extends MarkdownRenderChild {
	private ui: BoardUi;
	private queue: Promise<void> = Promise.resolve();

	constructor(private app: App, el: HTMLElement, private source: string, private ctx: MarkdownPostProcessorContext, private columns: () => string[]) {
		super(el);
		el.addClass("mk-embedded");
		this.ui = this.addChild(new BoardUi(app, el, {
			sourcePath: () => ctx.sourcePath,
			save: (data) => this.save(data.trimEnd()),
		}));
		this.ui.listenForKeys();
	}

	onload() {
		const old = handover.get(this.ctx.sourcePath);
		if (old && old.data.trimEnd() === this.source.trimEnd()) {
			handover.delete(this.ctx.sourcePath);
			this.ui.takeOver(old);
			window.requestAnimationFrame(() => this.ui.refocus()); // the element is attached only now
		} else {
			this.ui.setData(this.source.trim() ? this.source : newColumns(this.columns()), true);
		}
	}

	onunload() {
		// Don't lose unfinished input. Later, because the editor may be in the middle of an update.
		window.setTimeout(() => this.ui.commit());
	}

	private save(data: string) {
		handover.set(this.ctx.sourcePath, this.ui);
		this.queue = this.queue.then(() => this.write(data)).catch((e) => {
			console.error(e);
			handover.delete(this.ctx.sourcePath);
			new Notice(t.saveFailed);
		});
	}

	private async write(data: string) {
		const line = this.ctx.getSectionInfo(this.containerEl)?.lineStart ?? null;
		const replace = (text: string) => {
			const next = replaceBlock(text, line, this.source, data);
			if (next === null) throw new Error("Code block not found");
			return next;
		};
		const editor = this.findEditor();
		if (editor) {
			// Through the editor, so that unsaved text around the block is kept and undo works
			const old = editor.getValue();
			const next = replace(old);
			let from = 0;
			while (from < old.length && old[from] === next[from]) from++;
			let end = 0;
			while (end < Math.min(old.length, next.length) - from && old[old.length - 1 - end] === next[next.length - 1 - end]) end++;
			editor.replaceRange(next.slice(from, next.length - end), editor.offsetToPos(from), editor.offsetToPos(old.length - end));
		} else {
			const file = this.app.vault.getAbstractFileByPath(this.ctx.sourcePath);
			if (!(file instanceof TFile)) throw new Error("Note not found");
			await this.app.vault.process(file, replace);
		}
		this.source = data;
	}

	private findEditor() {
		let found: MarkdownView | null = null;
		this.app.workspace.iterateAllLeaves(({ view }) => {
			if (view instanceof MarkdownView && view.file?.path === this.ctx.sourcePath && view.getMode() === "source") {
				if (!found || view.containerEl.contains(this.containerEl)) found = view;
			}
		});
		return (found as MarkdownView | null)?.editor ?? null;
	}
}

export function registerCodeBlocks(plugin: Plugin, columns: () => string[]) {
	plugin.registerMarkdownCodeBlockProcessor("kanban", (source, el, ctx) => {
		ctx.addChild(new BoardBlock(plugin.app, el, source, ctx, columns));
	});
}

// ---------- ![[Board]] ----------

interface EmbedContext { containerEl: HTMLElement }
type Embed = Component & { loadFile(): unknown };
type EmbedCreator = (ctx: EmbedContext, file: TFile, subpath?: string) => Embed;
/** Not part of the public API. Without it, embedded boards simply show up as plain Markdown. */
type AppWithEmbeds = App & { embedRegistry?: { embedByExtension?: Record<string, EmbedCreator | undefined> } };

class BoardEmbed extends Component {
	private ui: BoardUi;
	private known = "";
	private pending = 0;
	private queue: Promise<void> = Promise.resolve();

	constructor(private app: App, el: HTMLElement, private file: TFile) {
		super();
		el.empty();
		el.addClass("mk-embed");
		const head = el.createDiv("mk-embed-head");
		head.createSpan({ cls: "mk-embed-title", text: file.basename });
		const open = head.createDiv({ cls: "clickable-icon", attr: { "aria-label": t.openBoard } });
		setIcon(open, "maximize-2");
		open.addEventListener("click", (e) => {
			e.stopPropagation();
			void app.workspace.openLinkText(file.path, "", Keymap.isModEvent(e));
		});
		this.ui = this.addChild(new BoardUi(app, el.createDiv("mk-embedded"), {
			sourcePath: () => file.path,
			save: (data) => this.save(data),
		}));
		this.ui.listenForKeys();
	}

	onload() {
		this.registerEvent(this.app.vault.on("modify", (f) => {
			if (f === this.file) void this.refresh();
		}));
	}

	onunload() { this.ui.commit(); }

	async loadFile() {
		this.known = await this.app.vault.read(this.file);
		this.ui.setData(this.known, true);
	}

	private async refresh() {
		if (this.pending) return;
		const data = await this.app.vault.read(this.file);
		if (this.pending || data === this.known) return;
		this.known = data;
		this.ui.setData(data, false);
	}

	private save(data: string) {
		this.pending++;
		this.queue = this.queue.then(async () => {
			await this.app.vault.process(this.file, (current) => {
				if (current !== this.known) throw new Error("Board has changed");
				return data;
			});
			this.known = data;
		}).catch((e) => {
			console.error(e);
			new Notice(t.saveFailed);
		}).then(() => {
			this.pending--;
			return this.refresh();
		});
	}
}

export function registerEmbeds(plugin: Plugin) {
	const app = plugin.app as AppWithEmbeds;
	const creators = app.embedRegistry?.embedByExtension;
	const original = creators?.md;
	if (!creators || !original) return;
	const create: EmbedCreator = (ctx, file, subpath) => {
		const board = app.metadataCache.getFileCache(file)?.frontmatter?.kanban === true;
		// Boards inside boards stay plain, otherwise a board could contain itself endlessly
		if (!board || subpath || ctx.containerEl.closest(".meinys-kanban")) return original(ctx, file, subpath);
		return new BoardEmbed(app, ctx.containerEl, file);
	};
	creators.md = create;
	plugin.register(() => {
		if (creators.md === create) creators.md = original;
	});
}
