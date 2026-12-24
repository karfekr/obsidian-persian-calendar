export function bindCalendarButton(el: HTMLElement, key: string) {
	el.setAttribute("role", "button");
	el.setAttribute("tabindex", "0");
	el.setAttribute("data-calendar-control", key);
	el.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		if (!event.repeat) el.click();
	});
}
