import { AbstractInputSuggest, App, parseFrontMatterAliases, prepareFuzzySearch, TFile } from "obsidian";

interface Suggestion { file: TFile; alias: string | null; score: number }

/** Suggests notes and other files after typing "[[" */
export class LinkSuggest extends AbstractInputSuggest<Suggestion> {
	constructor(app: App, private input: HTMLTextAreaElement, private sourcePath: string) {
		// Only typed for single-line inputs. That matters for getValue and setValue, which aren't used here.
		super(app, input as unknown as HTMLInputElement);
		this.limit = 50;
	}

	/** The unfinished link before the cursor */
	private link() {
		const match = /\[\[([^[\]|#\n]*)$/.exec(this.input.value.slice(0, this.input.selectionStart));
		return match && { start: match.index, query: match[1].trim() };
	}

	protected getSuggestions(): Suggestion[] {
		const link = this.link();
		if (!link) return [];
		const files = this.app.vault.getFiles();
		if (!link.query) {
			return files.sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, this.limit).map((file) => ({ file, alias: null, score: 0 }));
		}
		const search = prepareFuzzySearch(link.query);
		const found: Suggestion[] = [];
		for (const file of files) {
			const score = search(nameOf(file))?.score ?? search(file.path)?.score;
			if (score !== undefined) found.push({ file, alias: null, score });
			for (const alias of parseFrontMatterAliases(this.app.metadataCache.getFileCache(file)?.frontmatter) ?? []) {
				const result = search(alias);
				if (result) found.push({ file, alias, score: result.score });
			}
		}
		return found.sort((a, b) => b.score - a.score);
	}

	renderSuggestion({ file, alias }: Suggestion, el: HTMLElement) {
		el.addClass("mod-complex");
		const content = el.createDiv("suggestion-content");
		content.createDiv({ cls: "suggestion-title", text: alias ?? nameOf(file) });
		const note = alias ? file.path : file.parent?.path;
		if (note && note !== "/") content.createDiv({ cls: "suggestion-note", text: note });
	}

	selectSuggestion({ file, alias }: Suggestion) {
		const link = this.link();
		if (link) {
			const target = this.app.metadataCache.fileToLinktext(file, this.sourcePath, true);
			let end = this.input.selectionStart;
			if (this.input.value.startsWith("]]", end)) end += 2;
			this.input.setRangeText(`[[${target}${alias ? `|${alias}` : ""}]]`, link.start, end, "end");
			this.input.dispatchEvent(new Event("input"));
		}
		this.close();
	}
}

const nameOf = (file: TFile) => (file.extension === "md" ? file.basename : file.name);
