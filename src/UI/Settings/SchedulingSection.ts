import type { SectionContext } from "./SectionContext";
import { Setting } from "./SectionContext";
import {
	HOW_TO_PROCESS_MULTIPLE_DATES,
	INCLUDE_EVENTS_OR_TODOS,
	type CalendarEntryMode,
	type MultipleDateMode,
} from "../../Model/Settings";

function isCalendarEntryMode(value: string): value is CalendarEntryMode {
	return Object.prototype.hasOwnProperty.call(INCLUDE_EVENTS_OR_TODOS, value);
}

function isMultipleDateMode(value: string): value is MultipleDateMode {
	return Object.prototype.hasOwnProperty.call(HOW_TO_PROCESS_MULTIPLE_DATES, value);
}

export function renderDateSettings(ctx: SectionContext, containerEl: HTMLElement): void {
	const { plugin, runAsync, addSection, refreshOverview } = ctx;
	const badge = `${plugin.settings.defaultEventDurationMinutes}m default`;
	const sectionEl = addSection(containerEl, "scheduling", "calendar-days", "Scheduling and alarms", false, badge);

	const body = sectionEl.createDiv({ cls: "ical-pro-section-body" });

	new Setting(body)
		.setName("Time-block logic (day planner)")
		.setDesc("Treat daily note headings as dates and task times as event start times.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.isDayPlannerPluginFormatEnabled).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings(
						{ isDayPlannerPluginFormatEnabled: value },
						{ rebuildIndex: true },
					);
					refreshOverview();
				});
			}),
		);

	new Setting(body)
		.setName("Sync strategy")
		.setDesc("Choose whether tasks become events, to-dos, or both.")
		.addDropdown((dropdown) => {
			Object.entries(INCLUDE_EVENTS_OR_TODOS).forEach(([value, label]) => {
				dropdown.addOption(value, label);
			});
			dropdown.setValue(plugin.settings.includeEventsOrTodos).onChange((value) => {
				if (isCalendarEntryMode(value)) {
					runAsync(async () => {
						await plugin.updateSettings({ includeEventsOrTodos: value });
						refreshOverview();
					});
				}
			});
		});

	new Setting(body)
		.setName("Show dated tasks as all-day events")
		.setDesc("Export date-only tasks as all-day events instead of to-dos. Helpful when subscribing from calendars that hide to-do items.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.datedTasksAsAllDayEvents).onChange((value) => {
				runAsync(async () => {
					await plugin.updateSettings({ datedTasksAsAllDayEvents: value });
					refreshOverview();
				});
			}),
		);

	new Setting(body)
		.setName("Multiple date handling")
		.setDesc("How to handle tasks that contain multiple start, scheduled, or due dates.")
		.addDropdown((dropdown) => {
			Object.entries(HOW_TO_PROCESS_MULTIPLE_DATES).forEach(([value, label]) => {
				dropdown.addOption(value, label);
			});
			dropdown.setValue(plugin.settings.howToProcessMultipleDates).onChange((value) => {
				if (isMultipleDateMode(value)) {
					runAsync(async () => {
						await plugin.updateSettings({ howToProcessMultipleDates: value });
						refreshOverview();
					});
				}
			});
		});

	const durationSetting = new Setting(body)
		.setName("Default event duration")
		.setDesc("Length used for timed events without an explicit end time.")
		.addSlider((slider) =>
			slider
				.setLimits(5, 240, 5)
				.setDynamicTooltip()
				.setValue(plugin.settings.defaultEventDurationMinutes)
				.onChange((value) => {
					durationValue.setText(`${value} min`);
					runAsync(() => plugin.updateSettings({ defaultEventDurationMinutes: value }));
				}),
		);
	const durationValue = durationSetting.controlEl.createSpan({
		text: `${plugin.settings.defaultEventDurationMinutes} min`,
		cls: "ical-slider-value",
	});
	durationSetting.settingEl.addClass("ical-slider-row");

	const alarmSetting = new Setting(body)
		.setName("Enable native notifications")
		.setDesc("Include display reminders in your calendar app using the default offset below.")
		.addToggle((toggle) =>
			toggle.setValue(plugin.settings.enableAlarms).onChange((value) => {
				runAsync(() => plugin.updateSettings({ enableAlarms: value }));
				alarmSetting.settingEl.classList.toggle("is-off", !value);
			}),
		)
		.addSlider((slider) =>
			slider
				.setLimits(5, 180, 5)
				.setDynamicTooltip()
				.setValue(plugin.settings.defaultAlarmOffset)
				.onChange((value) => {
					alarmValue.setText(`${value} min`);
					runAsync(() => plugin.updateSettings({ defaultAlarmOffset: value }));
				}),
		);
	const alarmValue = alarmSetting.controlEl.createSpan({
		text: `${plugin.settings.defaultAlarmOffset} min`,
		cls: "ical-slider-value",
	});
	if (!plugin.settings.enableAlarms) alarmSetting.settingEl.classList.add("is-off");
	alarmSetting.settingEl.classList.add("ical-slider-row");
}
