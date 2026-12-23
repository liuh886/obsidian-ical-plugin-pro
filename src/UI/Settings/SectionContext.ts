import { App, Notice, Setting, setIcon } from "obsidian";
import ObsidianIcalPlugin from "../../ObsidianIcalPlugin";

export interface SectionContext {
	app: App;
	plugin: ObsidianIcalPlugin;
	scheduleUpdate: (key: string, task: () => Promise<void>, delay?: number) => void;
	runAsync: (task: () => Promise<void>) => void;
	addSection: (
		el: HTMLElement,
		key: string,
		icon: string,
		text: string,
		defaultCollapsed?: boolean,
		badgeText?: string,
	) => HTMLElement;
	refreshOverview: () => void;
	rerender: () => void;
}

export function createDescriptionWithLink(prefix: string, linkText: string, href: string): DocumentFragment {
	return createFragment((fragment) => {
		fragment.append(prefix);
		fragment.createEl("a", {
			text: linkText,
			href,
			attr: {
				target: "_blank",
				rel: "noopener noreferrer",
			},
		});
	});
}

export { Setting, setIcon, Notice };
