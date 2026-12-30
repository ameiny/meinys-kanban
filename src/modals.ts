import { App, Modal, TextComponent } from "obsidian";
import { t } from "./i18n";

export class ConfirmModal extends Modal {
	constructor(app: App, private title: string, private text: string, private confirm: () => void) { super(app); }

	onOpen() {
		this.titleEl.setText(this.title);
		this.contentEl.createEl("p", { text: this.text });
		const row = this.contentEl.createDiv("modal-button-container");
		row.createEl("button", { text: t.delete, cls: "mod-warning" }).addEventListener("click", () => {
			this.close();
			this.confirm();
		});
		row.createEl("button", { text: t.cancel }).addEventListener("click", () => this.close());
	}
}

interface TextOptions {
	title: string;
	label: string;
	button: string;
	value?: string;
	placeholder?: string;
	/** Shown if the input can't be used */
	error: string;
	/** Returns false if the input can't be used */
	submit: (value: string) => boolean;
}

/** Asks for a single line of text */
export class TextModal extends Modal {
	constructor(app: App, private options: TextOptions) { super(app); }

	onOpen() {
		const { title, label, button, value, placeholder, error, submit } = this.options;
		this.modalEl.addClass("mk-text-modal");
		this.titleEl.setText(title);
		const text = new TextComponent(this.contentEl).setValue(value ?? "").setPlaceholder(placeholder ?? label);
		const message = this.contentEl.createDiv({ cls: "mk-error", attr: { role: "alert" } });
		const done = () => {
			if (submit(text.getValue().trim())) this.close();
			else message.setText(error);
		};
		text.onChange(() => message.empty());
		text.inputEl.setAttribute("aria-label", label);
		text.inputEl.addEventListener("keydown", (e) => {
			if (e.key !== "Enter" || e.isComposing) return;
			e.preventDefault();
			done();
		});
		window.setTimeout(() => text.inputEl.select());
		this.contentEl.createDiv("modal-button-container").createEl("button", { text: button, cls: "mod-cta" }).addEventListener("click", done);
	}
}
