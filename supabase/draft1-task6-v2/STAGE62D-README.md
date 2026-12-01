# DKPS Stage 6.2D — redesign and scoring integration candidate

This is the next complete source package, based on Stage 6.2C. It is a **staging candidate, not a production release**. No SQL was executed on the school database. Both rollout flags (`DKPS_COMPONENT_SCORING` and `DKPS_COMPONENT_CONFIGURATION`) must remain unset/false. No existing historical data is automatically migrated.

## Changes
- Admin broadsheet: academic context card, separate template/import/publication/backup cards, responsive action buttons, discard confirmation on context changes. Existing normal Excel, publication, approval and backup actions remain. New one-class/one-subject component workbook only appears for configured scoring; download manual fields, validate workbook identity, limits, formulas and duplicate/stale rows, preview, confirm. Admin authenticated API calls dedicated RPC; no online admin score editor and no impersonating teachers.
- Admin and teacher CBT creation: explicit format selectors, disabled-plan option, admin-only new plan configuration for fresh class/subject. Configured drafts use atomic create-and-bind RPC; compatible maximum marks enforced. OBJ /20 and combined /100 options are behind the configuration flag. New draft publication and deletion are protected in the affected routes; normal assessment creation is retained. Configured student assessment list/start checks plan eligibility and subject enrollment. Original class test access and CBT question management remain.
- Student CBT: subject/format heading, maximum marks, mobile progress strip, sticky timer, responsive navigation and clearer labels.
- Teacher dashboard: active configured subjects count actual assessment components, including partially complete hybrid assessments, while keeping the original explicitly assigned-subject restriction. Normal subjects still use legacy CA and Exam score rows. The visible progress UI has compact filters for small phones.
- Admin approvals: component detail in read-only review, synchronized aggregate verification, mobile score review cards; existing approval/return workflow preserved.
- Published corrections: clearer manual component changes and mobile actions; teacher correction history now shows component changes. Existing teacher request/admin approval workflow remains.
- Database additions in `stage62d-preparation.sql`: dedicated admin import/sync, new disabled-plan creation and atomic draft creation/binding. RPCs deliberately not granted to the application. Original assessment constraints and plan activation guard remain. `stage62d-staging-test.sql` is an optional rollback smoke test for an isolated staging database only, not a production migration. Neither SQL file has been executed or database-tested.

## Verified
- TypeScript/TSX syntax transpilation: all 107 files under app and lib passed (not full type checking).
- Existing standalone scoring model and workbook validator compiled in strict TypeScript mode; both test suites passed.
- Source archive comparison: all Stage 6.2C files retained.
- Offline dependency installation attempted; npm cache was missing zod-validation-error 4.0.2, so a full Next.js build and responsive browser rendering could not be verified here. Actual XLSX round trip and DB RPC execution not verified.

## Remaining before activation (one staging review and release batch)
- Apply/test preparation SQL in an isolated staging database, review proposed widening of the old assessment format constraints and controlled service-role RPC grants. Never run a direct activation UPDATE in production. Test OBJ/20 and combined/100 across the complete CBT workflow, admin import, corrections, approval and publishing, all supported scoring modes, legacy compatibility and concurrent writes/approvals. The optional rollback smoke test does not prove these end-to-end flows.
- Final activation migration still needs validated plan activation, protection against concurrent legacy edits/approval/publication, and routing protections at the database level for old CBT and destructive operations. Historical attempts/scores require an explicit migration policy; first activation should use fresh class/subject/term scopes only. Do not change the historical 519 score rows or 22 assessments automatically.
- Admin term backup still exports legacy CA/Exam totals only; dedicated component backup and per-component audit history are not implemented. Teacher component offline draft recovery remains workbook-based. Configuration and scoring flags remain off until final verification.
- Dependency-backed typecheck, build and browser/mobile testing required before production deployment. The visual changes are implemented in source, not verified screenshots.
