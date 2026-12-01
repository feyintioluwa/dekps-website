# DKPS — Stage 6.2C website integration (work-in-progress candidate)

## Do not activate or deploy this candidate to production

This package starts from the supplied Stage 6.2A source ZIP. All original files are retained. The production scoring path stays unchanged by default: `DKPS_COMPONENT_SCORING` is a server-only environment flag, and the existing database `dkps_plan_stage62_guard` remains in place. Do not set the flag to true until the remaining integration and staging tests are complete. No SQL was executed against the user's database by this package.

## Implemented in this candidate

- Teacher broadsheet has an additional, feature-gated Assessment components tab, with By Subject and By Student views. The normal entry tabs remain available for non-configured subjects. Subject/class access, electives, submission locks, published results, student/subject arrangement, and active term are checked. CBT fields are read-only; manual fields are validated and totals are calculated using the existing model. The save endpoint uses `dkps_save_manual_and_sync` with the authenticated teacher identity; the database function is currently not granted to service_role. A save is limited to 400 changes and one scoring plan. In student mode, each subject is saved separately for the selected student. Existing DKPS dialogs are used for confirmation and results. Component edits are in-memory; offline workbook entry is available, but local draft recovery for component scores is not implemented.
- Component Excel workbook (teacher): contains manual components only, preserves blank/zero distinction, checks original-score snapshot, plan and term identity, row eligibility, duplicate entries and limits. Formulas are rejected; imports populate a review draft, not the database. The existing normal Excel workflows exclude active component plans and reject incompatible uploads before any legacy batch write. The admin component workbook itself is not implemented in this candidate.
- The student submission route and teacher/admin expired-attempt finalizers use a shared feature-gated server helper. With the flag off it calls the old `cbt_submit`; with the flag on it calls `dkps_submit_cbt_v2` with the student identity. The v2 RPC is not yet granted to the service role. Creation of new OBJ/20 and combined/100 assessments is not yet implemented or enabled. Shared CBT display labels distinguish OBJ and combined assessments when they become available.
- Teacher published component correction requests are available from published component cards. CBT marks cannot be manually corrected. The server calculates the proposed aggregate from the manual component change and current score. Admin requests display the component detail and use `dkps_decide_component_correction` when the feature flag is enabled. This RPC is not yet granted to service_role. The existing normal correction flow remains unchanged when the flag is off. No correction integration test was run against a database.
- Mobile CSS adds aligned 40/60/100 totals, responsive grids and action controls; there is no browser rendering verification in this environment.

## Verification performed

1. Original and output archive contents compared: no original source files removed.
2. TypeScript syntax transpilation for modified/new TypeScript files, no syntax diagnostics. This is NOT a full TypeScript type check or Next build.
3. Strict standalone TypeScript compilation for scoring and workbook modules. Tests in `tests/assessment-components.test.cjs` and `tests/component-workbook.test.cjs` passed. Workbook tests cover zero, blank, stale snapshot, unknown component, duplicate row, invalid limit and wrong plan.
4. Dependencies in package.json are not installed in this environment. The full build, browser responsiveness, actual Excel roundtrip using xlsx, and live Supabase API execution are NOT verified.

## Remaining work before activation (single integration batch)

- Admin-only manual component Excel endpoint and workbook workflow (no admin online score-entry page; do not impersonate a teacher). Test permission, lock, source and stale-score checks, complete totals, and history. Finish component backup/history support and dashboard display of partial component completion if needed.
- CBT creation/plan management: explicit plan and assessment binding, OBJ/20 and combined/100, both teacher and admin creation paths, student assessment labels and eligibility, and protections against editing/deleting bound assessments. Determine and validate historical migration policy; do not auto-map existing 20-mark tests into practical schemes. For first activation use a staging-only fresh subject/term with no legacy scores or attempts; never change the 519 old scores automatically.
- Consolidated activation migration: correct grants to service_role for the authenticated server endpoints, preserve role restrictions, ensure transaction lock ordering and race protection for approvals, published corrections and old scoring paths, handle combined binding and constraints, ensure legacy CBT cannot bypass component path. Test locked, repeated and concurrent submissions. Keep activation guard until these conditions are met. Do not run a direct UPDATE enabled=true on production.
- Full dependency-backed typecheck/build, mobile/desktop UI testing, staging integration tests for every scoring arrangement, final review and deployment. Keep old site live until verified.

## Standalone tests (from project root, with TypeScript installed)

```sh
tsc lib/assessment-components.ts lib/component-workbook.ts --outDir /tmp/dkps-component-tests --target ES2020 --module commonjs --strict --skipLibCheck
node tests/assessment-components.test.cjs /tmp/dkps-component-tests/assessment-components.js
node tests/component-workbook.test.cjs /tmp/dkps-component-tests/component-workbook.js
```
