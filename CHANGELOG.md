# Changelog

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
