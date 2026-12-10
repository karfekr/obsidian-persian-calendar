import { setIcon } from "obsidian";
import { DEFAULT_SOCIAL_LINKS } from "src/constants";
import { onLocalChange, t } from "src/languages";

export default function SocialLinks(
	container: HTMLElement,
	options: {
		className?: string;
		registerCleanup?: (cleanup: () => void) => void;
	} = {},
): HTMLElement {
	const { className = "persian-calendar__social-links", registerCleanup } = options;

	const containerEl = container.createDiv({
		cls: className,
	});

	const unsubscribers: Array<() => void> = [];

	DEFAULT_SOCIAL_LINKS.forEach((link) => {
		const a = containerEl.createEl("a", {
			href: link.href,
		});

		setIcon(a, link.icon);

		const unsubscribe = onLocalChange(() => {
			a.title = t(link.title);
		}, true);
		unsubscribers.push(unsubscribe);
	});

	registerCleanup?.(() => {
		for (const unsubscribe of unsubscribers) {
			unsubscribe();
		}
		unsubscribers.length = 0;
	});

	return containerEl;
}
