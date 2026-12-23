# Changelog

## [2.3.3] - 2026-12-23
- Migrated fully to Obsidian `1.13.0+` declarative settings (`minAppVersion` updated to `"1.13.0"`; `versions.json` keeps `"2.3.2": "1.5.0"` for older Obsidian versions).
- Removed deprecated `display()` and unused legacy imperative settings modules (`DestinationSection`, `FilteringSection`, `SchedulingSection`, `SupportSection`), trimming `main.js` from 173.2 KB to 146.4 KB.
- Resolved remaining ObsidianReviewBot warnings and recommendations: cleared `obsidianmd/no-unsupported-api` errors, removed unnecessary `as Partial<Settings>` assertions in `SettingsControlRules.ts` and `SettingsPortability.ts`, replaced `createEl("div", ...)` with `createDiv(...)` in `StatusCard.ts`, and removed deprecated `.setDynamicTooltip()` calls.

## [2.3.2] - 2026-12-23
- Fixed Settings Panel vertical flex crushing/clipping inside Obsidian's scrollable container by wrapping content in `.ical-pro-shell` and marking top-level cards `flex-shrink: 0`.
- Isolated hero/section headers and rows from community-theme `.setting-item-heading` and `.setting-item` card collisions using dedicated `.ical-pro-title` / `.ical-pro-section-title` elements and scoped resets.
- Fixed conditional toggle CSS selectors so filter text inputs and slider controls hide cleanly when toggled off.
- Resolved ObsidianReviewBot warnings: eliminated `as TFile` casts via `pathOverride` in `TaskFinder.findTasks()`, migrated remaining `createElement` / `createDocumentFragment` calls to Obsidian's `createEl` / `createFragment`, replaced inline `style.width` with `setCssProps`, and implemented `getSettingDefinitions()` (`getControlValue` / `setControlValue`) for Obsidian 1.13.0+ global settings search while preserving `display()` dual-support for `1.5.0`–`1.12.x`.
- Upgraded `obsidian` devDependency type definitions to `^1.16.0`.

## [2.3.1] - 2026-12-23
- Fixed critical Windows CRLF (`\r\n`) task discovery bug where trailing `\r` caused checkbox lines (such as `todo.2026.md`) to fail matching and export 0 tasks.
- Hardened `parseTimeToken()` to ignore bare integer ranges (e.g., `1-3`) and `DD-MM-YYYY` dates unless an explicit time marker (`:MM` or `am`/`pm`) is present.
- Redesigned the Settings Panel with a modern Obsidian-native layout: compact hero header with version badge, horizontal progress bar checklist, 2-column Sync Overview dashboard with live metric tiles (`Events` / `To-dos` / `Filtered`), side-by-side action bar, active destination cards, labeled source-rule inputs, live numeric slider readout pills, section header summary badges, keyboard-accessible collapsible sections, and instant overview refreshes on every setting change.
- Fixed the misleading whole-vault scan hint so it only appears when scanning `/` with no category.
- Added smart Gist URL paste auto-fill: pasting a full `gist.github.com`, `gist.githubusercontent.com`, or GitHub API gist URL into the Gist ID field automatically fills the GitHub username, Gist ID, and filename (when present).
- Added redacted Settings Backup & Restore in Advanced settings: copy or download a JSON backup (excluding the personal access token by default), and import an exported backup or saved `data.json` while keeping your existing token if omitted. Clarified that normal plugin updates preserve settings while uninstalling removes plugin data.

## [2.3.0] - 2026-12-23
- Added structured inline capture metadata (`[start::]`, `[end::]`, `[created::]`, `[calendar:: unresolved]`) and isolated legacy Beijing prose parsing into `LegacyCaptureAdapter`.
- Added atomic staged index rebuilds with generation guards, bounded concurrent file reads (concurrency 8), and single-snapshot frontmatter/fence masking.
- Hardened RFC 5545 compliance: single timed events and timed `VTODO` `DUE` serialize as UTC `Z`; recurring timed events emit `TZID` paired with a generated zero-dependency `VTIMEZONE` block; `CATEGORIES` escape each item individually.
- Added `VALARM` and `PERCENT-COMPLETE` support for `VTODO` items.
- Added configurable `defaultEventDurationMinutes` (default 45 min) in Scheduling settings.
- Added semantic content fingerprinting to skip unchanged destinations during automatic syncs (manual sync forces upload).
- Slimmed persisted `TaskIdentityService` records to compact hashes with backward-compatible migration and dirty tracking.
- Upgraded `eslint.config.js` to full type-aware ObsidianReviewBot rules (`no-base-to-string`, `no-misused-promises`, `no-floating-promises`, `obsidianmd/ui/sentence-case`) and cleared all UI sentence-case errors.
- Synchronized `README.md`, `README_zh.md`, `DESIGN.md`, and `TASKS.md`.

## [2.2.0] - 2026-06-24
- Added optional "Show dated tasks as all-day events" toggle for Google Calendar compatibility.

## [2.1.6] - 2026-05-26
- Re-released the review-safe manifest metadata after the 2.1.5 tag pointed at a commit missing the required `version` field.
- Synced `package.json`, `package-lock.json`, `manifest.json`, and `versions.json` to the release version.

## [2.1.5] - 2026-04-24
- Enabled TypeScript strict mode and fixed all type safety issues.
- Added missing version field to `manifest.json`.
- Refined UI text to adhere to strict sentence case (e.g., "Subscription url", "Gist id").
- Updated `versions.json` and rebuilt the release bundle.

## [2.1.4] - 2026-04-08
- Fixed the remaining review-bot issue in sync automation error handling.
- Normalized the last settings description that still violated Obsidian UI sentence case checks.
- Rebuilt the release bundle so the shipped assets match the final review-safe source.

## [2.1.3] - 2026-04-08
- Refined plugin and settings UI copy to satisfy Obsidian review requirements.
- Fixed async callback and error-stringification issues flagged by ObsidianReviewBot.
- Rebuilt the release bundle after validation so `main.js`, `manifest.json`, and `versions.json` match the shipped version.

## [2.1.0] - 2026-04-06
- Refactor dependency injection for `FileClient`.
- Stable UIDs for tasks.
- Improved Day Planner integration.
- Complete vault indexing on startup and file creation.
- Support for dateless tasks (VTODO).
- Unified settings and metadata.
- Fixed TypeScript errors.
- Open source governance added.
