import { App, PluginSettingTab, requireApiVersion, Setting, SettingDefinitionItem } from "obsidian";
import { Color, colorOf, COLORS, withColor, withoutColor } from "./board";
import { t } from "./i18n";
import type MeinysKanban from "./main";

export interface Settings {
	/** Titles including their color, as in the file; null as long as the defaults are used */
	columns: string[] | null;
}

export function readSettings(data: unknown): Settings {
	const columns = (data as Partial<Settings> | null)?.columns;
	return { columns: Array.isArray(columns) ? columns.filter((c) => typeof c === "string") : null };
}

export class SettingsTab extends PluginSettingTab {
	constructor(app: App, private plugin: MeinysKanban) { super(app, plugin); }

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{ name: t.startColumns, desc: t.startColumnsHint, render: (row) => this.renderReset(row) },
			{
				type: "list",
				heading: t.columns,
				emptyState: t.noColumns,
				addItem: { name: t.newColumn, action: () => this.add() },
				onReorder: (from, to) => this.change((columns) => columns.splice(to, 0, ...columns.splice(from, 1))),
				onDelete: (index) => this.change((columns) => columns.splice(index, 1)),
				items: this.plugin.columns().map((_, index) => ({
					name: t.columnNumber(index + 1),
					searchable: false,
					render: (row: Setting) => this.renderColumn(row, index),
				})),
			},
		];
	}

	/** Only used before Obsidian 1.13, which doesn't know the definitions above */
	display() {
		this.containerEl.empty();
		this.renderReset(new Setting(this.containerEl).setName(t.startColumns).setDesc(t.startColumnsHint));
		this.plugin.columns().forEach((_, index) => {
			const row = new Setting(this.containerEl).setName(t.columnNumber(index + 1));
			this.renderColumn(row, index);
			row.addExtraButton((b) => b.setIcon("trash-2").setTooltip(t.delete)
				.onClick(() => this.change((columns) => columns.splice(index, 1))));
		});
		new Setting(this.containerEl).addButton((b) => b.setButtonText(t.newColumn).onClick(() => this.add()));
	}

	private renderReset(row: Setting) {
		row.addButton((b) => b.setButtonText(t.restoreDefaults).onClick(() => {
			this.save(null);
			this.redraw();
		}));
	}

	private renderColumn(row: Setting, index: number) {
		row.setClass("mk-setting-column");
		const title = this.plugin.columns()[index];
		const set = (change: (title: string) => string) => {
			const columns = [...this.plugin.columns()];
			columns[index] = change(columns[index]);
			this.save(columns);
			showColor();
		};
		const dot = createSpan("mk-dot");
		row.nameEl.prepend(dot);
		const showColor = () => dot.setAttribute("data-color", colorOf(this.plugin.columns()[index]) ?? "");
		showColor();
		row.addText((text) => {
			text.inputEl.setAttribute("aria-label", t.columnName);
			text.setPlaceholder(t.columnName).setValue(withoutColor(title))
				.onChange((value) => set((old) => withColor(value.trim(), colorOf(old))));
		});
		row.addDropdown((dropdown) => {
			dropdown.selectEl.setAttribute("aria-label", t.color);
			dropdown.addOption("", t.noColor);
			for (const color of COLORS) dropdown.addOption(color, t[color]);
			dropdown.setValue(colorOf(title) ?? "").onChange((value) => set((old) => withColor(old, (value || null) as Color | null)));
		});
	}

	private add() {
		this.change((columns) => columns.push(""));
		const inputs = this.containerEl.querySelectorAll<HTMLInputElement>(".mk-setting-column input");
		inputs[inputs.length - 1]?.focus();
	}

	private change(edit: (columns: string[]) => void) {
		const columns = [...this.plugin.columns()];
		edit(columns);
		this.save(columns);
		this.redraw();
	}

	private save(columns: string[] | null) {
		this.plugin.settings.columns = columns;
		void this.plugin.saveData(this.plugin.settings);
	}

	private redraw() {
		if (requireApiVersion("1.13.0")) this.update();
		else this.display();
	}
}
