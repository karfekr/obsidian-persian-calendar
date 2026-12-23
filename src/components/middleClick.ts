/**
 * Attaches middle-click (`button === 1`) handling while suppressing browser autoscroll and default actions.
 */
export function bindMiddleClick(el: HTMLElement, onMiddleClick: () => void): void {
	el.addEventListener("mousedown", (event: MouseEvent) => {
		if (event.button !== 1) return;
		event.preventDefault();
		event.stopPropagation();
	});

	el.addEventListener("auxclick", (event: MouseEvent) => {
		if (event.button !== 1) return;
		event.preventDefault();
		event.stopPropagation();
		onMiddleClick();
	});
}
