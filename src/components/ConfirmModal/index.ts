import type { App } from "obsidian";
import { Modal } from "obsidian";
import { getDirection, t } from "src/languages";

class ConfirmModal extends Modal {
	private titleText: string;
	private messageText: string;
	private resolve: (value: boolean) => void;
	private settled = false;

	constructor(
		app: App,
		titleText: string,
		messageText: string,
		resolve: (value: boolean) => void,
		private readonly confirmText?: string,
		private readonly destructive = false,
	) {
		super(app);
		this.titleText = titleText;
		this.messageText = messageText;
		this.resolve = resolve;
	}

	private settle(value: boolean) {
		if (this.settled) return;
		this.settled = true;
		this.resolve(value);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.replaceChildren();

		this.modalEl.classList.add("persian-calendar");
		this.modalEl.setAttribute("dir", getDirection());

		contentEl.createEl("h2", {
			text: this.titleText,
		});

		if (this.messageText) {
			contentEl.createEl("p", {
				text: this.messageText,
			});
		}

		const buttons = contentEl.createDiv({
			cls: "persian-calendar__cmodal-container",
		});

		const cancelBtn = buttons.createEl("button", {
			text: t("modal.confirmModal.cancelBtn"),
			cls: "persian-calendar__cmodal-cancel",
		});

		const confirmBtn = buttons.createEl("button", {
			text: this.confirmText ?? t("modal.confirmModal.confirmBtn"),
			cls: this.destructive
				? [
						"persian-calendar__cmodal-confirm",
						"persian-calendar__cmodal-confirm--destructive",
						"mod-warning",
					]
				: "persian-calendar__cmodal-confirm",
		});

		confirmBtn.onclick = () => {
			this.settle(true);
			this.close();
		};

		cancelBtn.onclick = () => {
			this.settle(false);
			this.close();
		};
	}

	onClose() {
		// Resolve pending callers as cancelled when dismissed via Escape or backdrop click.
		this.settle(false);
		this.contentEl.replaceChildren();
	}
}

export default function createNoteModal(
	app: App,
	options?: {
		title?: string;
		message?: string;
		confirmText?: string;
		destructive?: boolean;
	},
): Promise<boolean> {
	const title = options?.title ?? t("modal.confirmModal.title");
	const message = options?.message ?? t("modal.confirmModal.message");

	return new Promise((resolve) => {
		new ConfirmModal(
			app,
			title,
			message,
			resolve,
			options?.confirmText,
			options?.destructive,
		).open();
	});
}
