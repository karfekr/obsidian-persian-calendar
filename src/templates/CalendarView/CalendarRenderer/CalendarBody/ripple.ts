const RIPPLE_DURATION_MS = 300;
const RIPPLE_CLEANUP_BUFFER_MS = 60;

type ActiveRippleState = {
	targetKey: string;
	x: number;
	y: number;
	size: number;
	startedAt: number;
};

/**
 * Manages click-origin radial ripples across day, weekly, and seasonal calendar controls,
 * preserving in-flight animations when an activation triggers an immediate re-render.
 */
export class RippleController {
	private readonly timers = new Set<number>();
	private inFlight: ActiveRippleState | null = null;

	public attach(targetEl: HTMLElement, targetKey: string): void {
		this.restoreInFlightIfMatching(targetEl, targetKey);

		targetEl.addEventListener("pointerdown", (event: PointerEvent) => {
			if (event.pointerType === "mouse" && event.button !== 0) {
				return;
			}

			if (this.isReducedMotion()) {
				return;
			}

			const rect = targetEl.getBoundingClientRect?.();
			if (!rect || rect.width <= 0 || rect.height <= 0) {
				return;
			}

			const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
			const y = Math.min(Math.max(event.clientY - rect.top, 0), rect.height);
			const radius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
			const size = Math.ceil(radius * 2);
			const startedAt = this.now();

			this.inFlight = { targetKey, x, y, size, startedAt };
			this.spawn(targetEl, { targetKey, x, y, size, startedAt }, 0);
		});
	}

	public destroy(): void {
		for (const timer of this.timers) {
			window.clearTimeout(timer);
		}
		this.timers.clear();
		this.inFlight = null;
	}

	private restoreInFlightIfMatching(targetEl: HTMLElement, targetKey: string): void {
		const active = this.inFlight;
		if (!active || active.targetKey !== targetKey) {
			return;
		}

		if (this.isReducedMotion()) {
			this.inFlight = null;
			return;
		}

		const elapsed = this.now() - active.startedAt;
		if (elapsed < 0 || elapsed >= RIPPLE_DURATION_MS) {
			this.inFlight = null;
			return;
		}

		this.spawn(targetEl, active, elapsed);
	}

	private spawn(targetEl: HTMLElement, state: ActiveRippleState, elapsedMs: number): void {
		targetEl.querySelectorAll(".persian-calendar__ripple").forEach((el) => {
			el.remove?.();
		});

		targetEl.setCssProps({
			"--ripple-x": `${state.x}px`,
			"--ripple-y": `${state.y}px`,
			"--ripple-size": `${state.size}px`,
			"--ripple-delay": elapsedMs > 0 ? `-${Math.round(elapsedMs)}ms` : "0ms",
		});

		const rippleEl = targetEl.createSpan({
			cls: "persian-calendar__ripple",
			attr: { "aria-hidden": "true" },
		});

		let cleaned = false;
		let fallbackTimer: number | undefined;

		const cleanup = () => {
			if (cleaned) return;
			cleaned = true;
			if (fallbackTimer !== undefined) {
				window.clearTimeout(fallbackTimer);
				this.timers.delete(fallbackTimer);
			}
			if (
				this.inFlight?.targetKey === state.targetKey &&
				this.inFlight.startedAt === state.startedAt
			) {
				this.inFlight = null;
			}
			rippleEl.remove?.();
		};

		rippleEl.addEventListener("animationend", cleanup, { once: true });
		rippleEl.addEventListener("animationcancel", cleanup, { once: true });

		if (typeof window.setTimeout === "function") {
			const remainingMs = Math.max(0, RIPPLE_DURATION_MS - elapsedMs) + RIPPLE_CLEANUP_BUFFER_MS;
			fallbackTimer = window.setTimeout(cleanup, remainingMs);
			this.timers.add(fallbackTimer);
		}
	}

	private isReducedMotion(): boolean {
		return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
	}

	private now(): number {
		return typeof performance !== "undefined" ? performance.now() : Date.now();
	}
}
