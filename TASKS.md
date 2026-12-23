> Capability Router Protocol
> This file is a long-lived project state file.
> Do not rewrite this file wholesale.
> Only append new entries or edit explicitly conflicting fields after user confirmation.
> If a request conflicts with existing content, surface the conflict first.

# Product Roadmap

This file tracks forward-looking work only. Historical re-architecture tasks have been completed and removed so the roadmap stays useful.

## P0: Trust And Operability
- [x] Add a sync preview that shows total exported tasks, `VEVENT` count, `VTODO` count, and filtered tasks before writing.
- [x] Add a post-sync result report in the settings UI with destination-by-destination status.
- [x] Add an explicit diagnostics bundle for issue reporting, including active settings, readiness checks, and recent sync outcomes.
- [x] Unify export filtering into a single application-layer policy so global filter, tag rules, and category rules are not split between parsing and indexing.
- [x] Remove `rootPath` as a normal runtime decision source and treat `sourceRules` as the only active scope model after migration.
- [x] Slim the plugin façade further by moving connection validation and sync scheduling strategy into application services.

## P1: Daily Notes And Planning Depth
- [x] Expand Day Planner support: Core logic now inherits date from headings and daily note filenames.
- [x] Add better explanations for why a task was filtered out or downgraded to `VTODO` (visible in Sync Preview).
- [x] Support distinguishing work/personal tasks: Achieved via `Categories` filtering and `Local Path` settings per destination. No additional "Multi-Calendar" engine required.

## P2: Advanced Task Fidelity
- [x] Deepen alarm support (VALARM): Parsed from `⏰` and emitted in `.ics` for both Events and To-Dos.
- [x] Extend task metadata mapping: Map `⏫`, `🔼`, `🔽` to RFC `PRIORITY` (1, 5, 9).
- [x] Support Recurrence Rules (RRULE): Convert `🔁 every...` into native iCal recurrence.
- [x] Map completion progress (PERCENT-COMPLETE) for tasks where calendar clients support it (e.g., Apple Reminders).

## P3: Open Source Excellence
- [x] Keep README, README_zh, DESIGN, and smoke tests synchronized whenever product behavior changes.
- [ ] Add fixture-based parser examples as contributor-facing documentation.
- [x] Publish a lightweight release checklist for maintainers built around `npm run validate`.

---

## Phase 1: Quality Baseline Fixes (no UI changes)

Goal: eliminate confirmed bugs before touching any UI. No new dependencies, no setting renames, no layout changes.

### 1.1 Fix PRODID version drift
- [x] Replace the hardcoded `v2.1.0` in `ICalBuilder.ts:8` with a version constant read from `package.json` (build-time injection or a single `VERSION` constant), so PRODID stays in sync on every release.
- [x] Add a smoke test asserting PRODID contains the current package version.

### 1.2 Fix `+ [ ]` bullet not recognized
- [x] In `TaskFinder.ts:28`, change the `isTaskLine` regex from `(\*|-)` to `(\*|\+|-)` so `+ [ ]` task items are detected.
- [x] Add a smoke test: a line `+ [ ] task via plus` must be parsed as a task.

### 1.3 Fix unknown recurrence weekday defaulting to Monday
- [x] In `TaskFactory.ts:230-248`, change `weekdayToByDay()` default case from `return "MO"` to `return null`.
- [x] In the caller, skip RRULE generation when the weekday is null (treat the recurrence line as unparseable rather than silently wrong).
- [x] Add two smoke tests: valid weekday (e.g. "Wednesday" → `WE`) and invalid weekday (e.g. "Funday" → no RRULE emitted).

### 1.4 Fix DTEND anchor in CreateMultipleEvents mode
- [x] In `IcalService.ts:114-117`, the DTEND duration computation uses `task.getRawDate("Due") ?? task.getRawDate("Start")` regardless of which date is being rendered. Thread the `dateName` parameter through to `renderEvent` and use `task.getRawDate(dateName)` as the DTEND anchor instead.
- [x] Add a smoke test: a timed task with Start="09:00", Due="14:00", duration=60min, rendered in CreateMultipleEvents mode → the Start VEVENT must have DTEND 10:00, not 15:00.

### 1.5 Verification
- [x] Run `npm run validate` — must pass with no regressions.
- [x] All new tests cover the four fixes above.

**Acceptance criteria:** `npm run validate` passes. Four bugs fixed with tests. No UI changes, no new deps, no setting renames.

---

## Phase 2: SettingsTab Split & UI Stability

Goal: break the 872-line `SettingsTab.ts` into focused modules and fix the collapse/clipboard/button-state issues.

### 2.1 Split SettingsTab.ts into section modules
- [x] Extract `StatusCard` → `src/UI/Settings/StatusCard.ts`
- [x] Extract `DestinationSection` → `src/UI/Settings/DestinationSection.ts`
- [x] Extract `SourceRulesSection` → `src/UI/Settings/SourceRulesSection.ts`
- [x] Extract `FilteringSection` → `src/UI/Settings/FilteringSection.ts`
- [x] Extract `SchedulingSection` → `src/UI/Settings/SchedulingSection.ts`
- [x] Extract `AdvancedSection` → `src/UI/Settings/AdvancedSection.ts`
- [x] `SettingsTab.ts` becomes a thin orchestrator that calls each section module.

### 2.2 Fix collapse mechanism
- [x] Add a unified `.ical-pro-section-body` wrapper around each section's content (everything below the header/first-child).
- [x] Change the CSS collapse rule (currently `.setting-item:not(:first-child)` + `p`) to simply hide `.ical-pro-section-body` when `.is-collapsed` is set. This ensures custom divs (source rules, excluded paths, conditional blocks, support area) all collapse correctly.

### 2.3 Fix clipboard write
- [x] Wrap `navigator.clipboard.writeText()` in try/catch. On failure, show a `Notice("Copy failed — please copy manually")` fallback.

### 2.4 Sync button state recovery
- [x] After sync completes (success or failure), explicitly reset the sync button label/state so it doesn't rely solely on a DOM refresh cycle.

### 2.5 Move Support section
- [x] Move `renderSupportSection()` from its current position (line 70, between StatusCard and Destination) to after Advanced or into a collapsed About/Support section at the bottom. Primary config flow should not be interrupted by donation links.

### 2.6 Expose hidden settings
- [x] Add toggles in the Advanced section for `isOnlyTasksWithoutDatesAreTodos`, `ignoreOldTasks`, and `oldTaskInDays`. These are consumed by `IcalService` and `TaskFactory` but currently have zero UI — users can only change them by editing `data.json` manually.
- [x] Add brief descriptions explaining what each toggle does (e.g. "Only export tasks without dates as VTODO to-dos", "Ignore tasks older than N days").

### 2.7 Verification
- [x] Run `npm run validate` — must pass.
- [x] Visual comparison: settings page should look nearly identical to before (same sections, same order except Support moved).
- [x] Collapse/expand works for every section, including sections with custom divs.

**Acceptance criteria:** Settings page visually similar. Collapse works everywhere. TypeScript files are smaller and focused. `npm run validate` passes. No global CSS pollution.

---

## Phase 3: First-Run Configuration Experience

Goal: a new user can go from empty config to first sync without needing to understand VEVENT/VTODO, source rules, or Gist scopes.

### 3.1 Setup checklist status area
- [x] Add a "Setup Checklist" panel at the top of settings (below status card) with steps: Choose destination → Add source path → Validate Gist / confirm local file → Sync now → Copy subscription URL. Each step shows ✅ or ➜ based on current settings state.

### 3.2 Destination card redesign
- [x] Replace the single destination toggle with two distinct cards: "Local File" and "Hosted Gist". Each card shows only its own fields when selected.

### 3.3 Gist minimal-scope hint
- [x] In the Gist configuration area, add a note: "Only the `gist` scope is required. Create a fine-grained PAT scoped to Gist only."
- [x] Change PAT wording from "stored securely" to "stored locally by Obsidian plugin data" — it's plaintext `data.json`, not encrypted or keychain-backed. Apply to both `README.md` and `README_zh.md`.

### 3.4 Subscription URL status indicator
- [x] Show one of: "Not ready" (no destination configured), "Local path ready" (local file mode), or "Gist URL ready" (gist validated). Optionally show last-validated timestamp.

### 3.5 README cleanup
- [x] Remove duplicate "Core Capabilities" heading in README.
- [x] Fix typo: "shcedule" → "schedule".
- [x] Align README and UI terminology (PAT storage wording, feature descriptions).

### 3.6 Verification
- [x] Walk through empty-config → first sync manually. Path should be shorter and less jargon-heavy.
- [x] Gist misconfiguration shows a clear next step, not a cryptic error.
- [x] README and UI vocabulary match.

**Acceptance criteria:** New user path is shorter. Gist errors are actionable. README/UI wording is consistent. Core sync logic unchanged.

---

## Phase 4: Parser Test Matrix

Goal: protect the Markdown → iCalendar conversion quality with systematic test coverage. This is the plugin's most complex and most regress-prone layer.

### 4.1 TaskFactory test matrix
- [x] plain task (no metadata)
- [x] dated task (📅)
- [x] timed task (HH:MM)
- [x] time range (HH:MM-HH:MM)
- [x] emoji due / scheduled / start / completion dates
- [x] recurrence (🔁 every day/week/month, with valid and invalid weekdays)
- [x] alarm (⏰)
- [x] priority (⏫/🔼/🔽)
- [x] internal links ([[note]])
- [x] tags / categories
- [x] body / description (multiline)
- [x] callout task (`> - [ ]`)
- [x] malformed input (empty string, partial emoji, corrupted dates)
- [x] Each category: at least 2 normal cases + 1 edge/error case.

### 4.2 IcalService output tests
- [x] VEVENT vs VTODO emission based on task type and settings
- [x] DTSTART / DTEND formatting (date-only vs datetime, timezone handling)
- [x] DUE for VTODO
- [x] STATUS (COMPLETED, IN-PROCESS, NEEDS-ACTION)
- [x] PRIORITY mapping (1, 5, 9)
- [x] CATEGORIES output
- [x] VALARM emission
- [x] DESCRIPTION escaping (commas, semicolons, newlines)
- [x] Line folding for long values

### 4.3 Test file organization
- [x] Split the monolithic `scripts/smoke-tests.ts` into focused test files (e.g. `tests/task-factory.test.ts`, `tests/ical-service.test.ts`, `tests/settings-migration.test.ts`, `tests/source-rules.test.ts`).
- [x] Ensure `npm run validate` runs all test files.

**Acceptance criteria:** Every parser feature has ≥2 normal + ≥1 edge-case test. Key ICS output fields have assertions. Regression detection is fast when parsing logic changes.


---

## Phase 5: SOTA Roadmap (Next Release Backlog)

> Appended 2026-12-23 following post-M3 architectural & RFC 5545 evaluation (baseline ~85/100; target 95+ SOTA for single-direction Obsidian → ICS sync).

### 5.1 RFC 5545 Depth & Parser Round-Trip Verification
- [ ] Add `ical.js` as a `devDependency`-only strict parser test: generate ICS → parse back with `ical.js` → assert zero syntax errors and exact UTC/local instant parity across events, todos, alarms, and categories.
- [ ] Track and emit incrementing `SEQUENCE` when a task's time, summary, recurrence, or cancellation changes while keeping `UID` stable (improves Apple Calendar / Outlook cache invalidation).
- [ ] Upgrade `VTimezoneBuilder.ts` for long-horizon DST recurring events (emit recurring `RRULE` transitions instead of only discrete `referenceYear ± 1` blocks).
- [ ] Expand `TaskFactory.ts` recurrence grammar to cover ordinal weekdays (e.g., `every 2nd Friday`), `last` day/weekday of month, and `UNTIL`/`COUNT` termination clauses.

### 5.2 Cold-Start Performance (Large Vaults)
- [ ] Add persistent `file.stat.mtime + size` incremental indexing cache in `TaskIndexingService.ts` so unchanged Markdown files are skipped on cold start in 5,000+ note vaults (with automatic full invalidation on rule/filter setting changes).

### 5.3 Multi-Feed Publishing
- [ ] Support optional multi-feed export (e.g., splitting Work vs Personal `sourceRules` into separate `.ics` files/destinations so calendar clients can color, toggle, and permission-isolate feeds independently).
- [ ] Note: supersedes the earlier P1 note that a separate multi-calendar engine was unnecessary; keep the default single-feed experience unchanged for simple setups.

### 5.4 Destination Security & Resilience
- [ ] Add authenticated sync destination support (WebDAV / HTTP PUT with Basic or Bearer auth, or S3-compatible endpoint) for users who prefer not to rely on unauthenticated raw GitHub Gist URLs.
- [ ] Add bounded HTTP `429` / transient error backoff-retry handling in `GistClient.ts` (respecting `Retry-After` headers).
- [ ] Evaluate migrating PAT storage from plaintext `data.json` to Obsidian's native `SecretStorage` API once `minAppVersion` permits.

### 5.5 Release Housekeeping
- [x] Cut `v2.3.0` release when ready: bump `package.json` / `package-lock.json`, run `version-bump.mjs` to sync `manifest.json` & `versions.json`, finalize `CHANGELOG.md`, run `npm run validate` + `npm run test:reviewbot`, tag, push, and publish GitHub Release.

### 5.6 Settings Panel Modern Frontend Design & UX Optimization
- [x] Redesign settings layout with clear visual hierarchy, modern card/spacing rhythm, and crisp typography strictly built on Obsidian CSS variables (full light/dark/community-theme and mobile responsiveness; all selectors scoped to `.ical-*`).
- [x] Refine progressive disclosure: smooth collapsible transitions, cleaner grouped controls, clear active/inactive destination cards, and uncluttered primary flow (keep Advanced/Diagnostics folded by default).
- [x] Upgrade interactive feedback: inline validation hints, live numeric readouts for sliders (interval, default duration, alarm offset, age threshold), real-time preview stats updates on toggle/rule changes, and accessible keyboard/focus states.
- [x] Add a clean, scannable diagnostics & sync status dashboard (compact badges, clear skipped vs uploaded status, one-click copy feedback).
- [x] Verify every UI string and callback continues to pass strict type-aware `obsidianmd/ui/sentence-case`, `no-misused-promises`, and `no-floating-promises` lint checks.

### 5.7 ObsidianReviewBot Warnings & 1.13+ Settings Search
- [x] Eliminate the `as TFile` cast in `src/Application/TaskIndexingService.ts:109` by introducing a narrow structural interface (e.g., `TaskSourceFile` with `path`, `basename`, and `vault`) in `TaskFinder.findTasks(...)` instead of casting a plain snapshot object to `TFile`.
- [x] Resolve `obsidianmd/prefer-create-el` warnings across settings UI: replace remaining `activeDocument.createElement(...)` calls in `src/UI/Settings/SectionContext.ts` (use Obsidian's `createFragment` + `createEl`) and `src/UI/Settings/AdvancedSection.ts` (download helper), and audit `src/UI/Settings/` for any remaining `createElement` usage (note: `StatusCard.ts` was already migrated to `createDiv`/`createSpan`/`createEl` in `2.3.1`).
- [x] Implement `getSettingDefinitions()` on `SettingsTab` (`src/UI/SettingsTab.ts`) so iCal Pro settings appear in Obsidian 1.13.0+ global settings search while preserving backward compatibility with `minAppVersion: 1.5.0`.
