import { Notice, setIcon } from "obsidian";
import type { SectionContext } from "./SectionContext";

export function renderSetupChecklist(ctx: SectionContext, containerEl: HTMLElement): void {
	const existing = containerEl.querySelector(".ical-pro-checklist");
	if (existing) existing.remove();

	const { plugin } = ctx;
	const s = plugin.settings;

	const hasDestination =
		s.isSaveToFileEnabled
		|| (s.isSaveToGistEnabled && !!s.githubUsername && !!s.githubGistId && !!s.githubPersonalAccessToken);
	const hasSource = s.sourceRules.length > 0 && s.sourceRules.some((r) => (r.path !== "/" && r.path !== "") || !!r.category);
	const readiness = plugin.getSyncReadiness();

	const steps: { label: string; done: boolean }[] = [
		{ label: "Choose destination", done: hasDestination },
		{ label: "Add source path", done: hasSource },
		{ label: "Validate connection", done: readiness.ready },
		{ label: "Run first sync", done: plugin.syncHistory.length > 0 },
	];

	const doneCount = steps.filter((step) => step.done).length;
	if (doneCount === steps.length) return;

	const card = containerEl.createDiv({ cls: "ical-pro-checklist" });
	const firstChild = containerEl.firstChild;
	if (firstChild && firstChild !== card) {
		containerEl.insertBefore(card, firstChild);
	}

	const header = card.createDiv({ cls: "ical-pro-checklist-header" });
	header.createSpan({ text: "Getting started", cls: "ical-pro-checklist-title" });
	header.createSpan({ text: `${doneCount} of ${steps.length} complete`, cls: "ical-pro-checklist-progress" });

	const bar = card.createDiv({ cls: "ical-pro-progress-track" });
	const fill = bar.createDiv({ cls: "ical-pro-progress-fill" });
	fill.setCssProps({ "--ical-progress": `${Math.round((doneCount / steps.length) * 100)}%` });

	const rowGrid = card.createDiv({ cls: "ical-pro-checklist-grid" });
	steps.forEach((step) => {
		const row = rowGrid.createDiv({ cls: `ical-pro-checklist-item${step.done ? " is-done" : ""}` });
		setIcon(row, step.done ? "check-circle" : "circle");
		row.createSpan({ text: step.label, cls: step.done ? "ical-pro-checklist-done" : "" });
	});
}

export function refreshSetupChecklist(ctx: SectionContext, containerEl: HTMLElement): void {
	renderSetupChecklist(ctx, containerEl);
}

export function renderStatusCard(ctx: SectionContext, containerEl: HTMLElement): void {
	const statusCard = containerEl.createDiv({ cls: "ical-pro-status-card" });
	renderStatusCardContent(ctx, statusCard, containerEl);
}

export function refreshStatusCard(ctx: SectionContext, containerEl: HTMLElement): void {
	const existing = containerEl.querySelector(".ical-pro-status-card");
	if (!existing) return;
	existing.empty();
	renderStatusCardContent(ctx, existing as HTMLElement, containerEl);
}

function renderStatusCardContent(ctx: SectionContext, statusCard: HTMLElement, outerContainer: HTMLElement): void {
	const { plugin, runAsync } = ctx;
	const statusGrid = statusCard.createDiv({ cls: "ical-pro-status-grid" });

	// Left column: live sync preview & status
	const syncCol = statusGrid.createDiv({ cls: "ical-pro-status-col" });
	const syncTitle = syncCol.createDiv({ cls: "ical-pro-card-title" });
	setIcon(syncTitle, "activity");
	syncTitle.createSpan({ text: "Sync overview" });

	const syncInfo = syncCol.createDiv({ cls: "ical-sync-info" });
	const resultRow = syncInfo.createDiv({ cls: "ical-sync-result" });
	const statusKey = plugin.lastSyncStatus.toLowerCase().replace(/\s+/g, "-");
	resultRow.createSpan({ text: plugin.lastSyncStatus, cls: `ical-status-pill ical-status-${statusKey}` });
	resultRow.createSpan({ text: plugin.lastSyncTime, cls: "ical-sync-time" });

	if (plugin.lastSyncMessage) {
		syncInfo.createEl("div", { text: plugin.lastSyncMessage, cls: "ical-sync-detail" });
	}

	const preview = plugin.getSyncPreview();
	const metrics = syncInfo.createDiv({ cls: "ical-metric-grid" });
	renderMetricTile(metrics, String(preview.eventCount), "Events", "accent");
	renderMetricTile(metrics, String(preview.todoCount), "To-dos", "neutral");
	renderMetricTile(metrics, String(preview.filteredTaskCount), "Filtered", preview.filteredTaskCount > 0 ? "warn" : "muted");

	if (preview.filteredTaskCount > 0 && preview.filteredReasons.length > 0) {
		const reasonsEl = syncInfo.createDiv({ cls: "ical-sync-reasons" });
		preview.filteredReasons.forEach((entry) => {
			reasonsEl.createEl("div", { text: `${entry.reason} (${entry.count})`, cls: "ical-sync-sub" });
		});
	}

	const readiness = plugin.getSyncReadiness();
	if (!readiness.ready) {
		readiness.issues.forEach((issue) => {
			syncInfo.createEl("div", { text: issue, cls: "ical-sync-detail ical-sync-issue" });
		});
		const guidance = plugin.getRecommendedNextStep();
		if (guidance && guidance !== "No destination issues detected.") {
			const guidanceEl = syncInfo.createDiv({ cls: "ical-pro-guidance" });
			setIcon(guidanceEl, "lightbulb");
			guidanceEl.createSpan({ text: guidance });
		}
	}

	const recentResult = plugin.syncHistory[0];
	if (recentResult?.destinationResults.length) {
		syncInfo.createDiv({ cls: "ical-sync-divider" });
		recentResult.destinationResults.forEach((result) => {
			const skipped = result.message.toLowerCase().includes("skipped");
			const stateClass = skipped ? "skipped" : result.status;
			const row = syncInfo.createDiv({ cls: `ical-sync-dest ical-dest-${stateClass}` });
			row.createSpan({ text: result.name, cls: "ical-dest-name" });
			row.createSpan({ text: skipped ? "Up to date" : result.status, cls: `ical-dest-pill ical-dest-pill-${stateClass}` });
			if (result.message && !skipped) {
				row.createSpan({ text: result.message, cls: "ical-sync-time" });
			}
		});
	}

	// Right column: subscription URL & actions
	const urlCol = statusGrid.createDiv({ cls: "ical-pro-status-col" });
	const statusTitle = urlCol.createDiv({ cls: "ical-pro-card-title" });
	setIcon(statusTitle, "link");
	statusTitle.createSpan({ text: "Subscription and actions" });

	const urlContainer = urlCol.createDiv({ cls: "ical-url-container" });
	renderUrl(ctx, urlContainer);

	const actions = urlCol.createDiv({ cls: "ical-action-bar" });
	const syncBtn = actions.createEl("button", { text: "Sync now", cls: "mod-cta ical-sync-button" });
	syncBtn.onClickEvent(() => {
		runAsync(async () => {
			syncBtn.disabled = true;
			syncBtn.setText("Syncing...");
			syncBtn.removeClass("ical-sync-success", "ical-sync-fail");
			try {
				await plugin.saveCalendar({ force: true });
				syncBtn.setText("Synced!");
				syncBtn.addClass("ical-sync-success");
			} catch {
				syncBtn.setText("Failed");
				syncBtn.addClass("ical-sync-fail");
			} finally {
				window.setTimeout(() => {
					syncBtn.disabled = false;
					syncBtn.setText("Sync now");
					syncBtn.removeClass("ical-sync-success", "ical-sync-fail");
					refreshStatusCard(ctx, outerContainer);
					refreshSetupChecklist(ctx, outerContainer);
				}, 1400);
			}
		});
	});

	const diagnosticsBtn = actions.createEl("button", { text: "Copy diagnostics", cls: "ical-secondary-button" });
	diagnosticsBtn.title = "Copies settings, readiness, preview, and recent sync results for issue reports.";
	diagnosticsBtn.onClickEvent(() => {
		runAsync(async () => {
			try {
				await navigator.clipboard.writeText(plugin.getDiagnosticsBundle());
				diagnosticsBtn.setText("Copied");
				window.setTimeout(() => diagnosticsBtn.setText("Copy diagnostics"), 1800);
				new Notice("Diagnostics copied.");
			} catch {
				new Notice("Copy failed — please copy manually.");
			}
		});
	});
}

function renderMetricTile(parent: HTMLElement, value: string, label: string, tone: "accent" | "neutral" | "warn" | "muted"): void {
	const tile = parent.createDiv({ cls: `ical-metric-tile ical-metric-${tone}` });
	tile.createDiv({ text: value, cls: "ical-metric-value" });
	tile.createDiv({ text: label, cls: "ical-metric-label" });
}

function renderUrl(ctx: SectionContext, container: HTMLElement): void {
	const { plugin, runAsync } = ctx;
	const username = plugin.settings.githubUsername;
	const gistId = plugin.settings.githubGistId;
	const filename = plugin.settings.filename || "obsidian.ics";
	const localPath = plugin.settings.savePath === "/"
		? filename
		: `${plugin.settings.savePath}/${filename}`;

	const box = container.createDiv({ cls: "ical-url-box" });

	if (plugin.settings.isSaveToGistEnabled && username && gistId) {
		const url = `https://gist.githubusercontent.com/${username}/${gistId}/raw/${filename}`;
		const statusRow = box.createDiv({ cls: "ical-url-status" });
		const readiness = plugin.getSyncReadiness();
		if (readiness.ready) {
			statusRow.createSpan({ text: "Gist URL ready", cls: "ical-url-status-ready" });
		} else {
			statusRow.createSpan({ text: "Not validated", cls: "ical-url-status-warn" });
		}
		box.createEl("code", { text: url, cls: "ical-url-text" });
		const copyBtn = box.createEl("button", { text: "Copy link", cls: "ical-copy-link-btn" });
		copyBtn.onClickEvent(() => {
			runAsync(async () => {
				try {
					await navigator.clipboard.writeText(url);
					copyBtn.setText("Copied");
					window.setTimeout(() => copyBtn.setText("Copy link"), 1800);
				} catch {
					new Notice("Copy failed — please copy manually.");
				}
			});
		});
		return;
	}

	if (plugin.settings.isSaveToFileEnabled) {
		const statusRow = box.createDiv({ cls: "ical-url-status" });
		statusRow.createSpan({ text: "Local file ready", cls: "ical-url-status-ready" });
		box.createEl("code", { text: localPath, cls: "ical-url-text" });
		box.createEl("p", {
			text: "Subscribe to this vault file from your calendar app, or enable hosted gist for mobile sync.",
			cls: "ical-url-placeholder",
		});
		return;
	}

	const statusRow = box.createDiv({ cls: "ical-url-status" });
	statusRow.createSpan({ text: "Not ready", cls: "ical-url-status-warn" });
	box.createEl("p", {
		text: "Enable local file export or hosted gist sync below to generate a calendar feed.",
		cls: "ical-url-placeholder",
	});
}

export function updateUrlDisplay(ctx: SectionContext, containerEl: HTMLElement): void {
	const container = containerEl.querySelector(".ical-url-container");
	if (!container) return;
	container.empty();
	renderUrl(ctx, container as HTMLElement);
}
