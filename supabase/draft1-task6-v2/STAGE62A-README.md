# DKPS — Task 6 / Stage 6.2A (layout and scoring design foundation)

## Status

This is a partial Stage 6.2 implementation built on the uploaded Stage 6.1 ZIP.
The existing teacher score entry, administrator Excel upload, student CBT,
score history, approvals, corrections and publication remain on the existing
API/RPC paths. No production deployment or database migration is included.
The new component helper is not connected to the live score-saving routes.

## Changed files

- `app/teacher/broadsheet/page.tsx`: distinguish Save from Refresh using an
  explicit CSS class; existing handlers and validation remain unchanged.
- `app/teacher/broadsheet/broadsheet.css`: aligned mobile list and quick-entry
  score fields; deterministic grid for save/refresh; unsaved text gets a
  separate full-width row so it cannot change button colors or positions.
- `app/teacher/broadsheet/student-mode.css`: aligned By Student field labels,
  inputs and total; stack navigation on very narrow phones.
- `app/teacher/cbt/cbt-landing.css`: shared responsive maximum-score/duration
  layout in both teacher and admin portals. Existing form behavior unchanged.
- `lib/assessment-components.ts`: standalone component model with validated
  integer marks, blank vs zero, CA and exam totals, source distinction and
  combined 100-mark proportional allocation (rounded CA, remainder to Exam).
- `tests/assessment-components.test.cjs`: standalone model assertions.
- `supabase/draft1-task6-v2/stage62-preflight.sql`: read-only inspection.

## Database design and next integration work

The current `scores` table has only `test1` and `exam` aggregate slots used
by publishing. Previous SQL inspection showed that `cbt_submit` writes a
whole score slot and changes its source to CBT; Excel uploads can also
replace the same slot. `assessments` has a unique term/class/subject/kind
constraint, so two test assessments cannot simply both use `test1`.

Do not repurpose historical `test1` marks as a 20-mark component. Keep the
existing aggregate rows, result reports, and past terms intact. For the new
JSS1–SSS3 arrangements, the proposed component plan must be explicitly
selected per class, subject and term. Store individual CBT and manual
components separately with independent source and assessment provenance.
Do not infer a plan from historical 20/40-mark tests. Unconfigured subjects
continue using legacy behavior. Plan changes after marks exist require an
explicit, audited reconciliation; do not overwrite or delete existing marks.

Proposed implementation sequence:
1. Verify live database definitions, constraints, grants, history and locks.
2. Add explicit scoring configuration and component records, with RLS and
   service-role-only atomic write operations; validate assigned subjects,
   class/term, maximum, lock state, and conflicts at database level.
3. Bind each CBT assessment to its configured component. Preserve question
   bank, access codes, attempt flow and student UI. Reconcile aggregate
   CA/exam in the same transaction, keeping manual scores separate.
4. Update teacher By Subject, quick entry, By Student, Excel template/upload,
   offline drafts and conflict handling. CBT fields are read-only; only
   manual components may be saved. Admin keeps the existing Excel workflow,
   with component-aware templates and backend guards. No new admin entry page.
5. Retain existing submission/return/approval and publication behavior;
   include component-aware completeness, history, published corrections,
   safe final deletion, and backup. Do not publish partial component totals
   as complete; maintain the existing approved aggregate result contract.
6. Test normal/manual scores, hybrid scores, zero/blank, two tests, combined
   assessment, mixed classes, electives, unauthorized changes, duplicate
   attempts, stale drafts, Excel overwrites, deletion, approvals and locks.

## Model test (passed during packaging)

Run from project root with TypeScript available:

```sh
tsc lib/assessment-components.ts --outDir /tmp/dkps-stage62 --target ES2020 --module commonjs --strict
node tests/assessment-components.test.cjs /tmp/dkps-stage62/assessment-components.js
```

Full Next.js build and responsive browser verification have not been run:
this source archive does not contain installed project dependencies. The
component helper passed standalone TypeScript compilation and tests. Run the
normal project build and phone/tablet/desktop checks in a test deployment.

Do not treat this partial ZIP as a completed Stage 6.2 release. The new
scoring calculations are not yet used by the live portal. The preflight is a
read-only SQL query, not a schema migration.
