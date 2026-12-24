import { Notice as ObsidianNotice } from "obsidian";
import { getDirection } from "src/languages";
import type { TDirection } from "src/types";

export default function Notice(
	message: string,
	direction: TDirection = getDirection(),
	timeout?: number,
): ObsidianNotice {
	const notice = new ObsidianNotice(message, timeout);

	notice.messageEl.dir = direction;
	return notice;
}
