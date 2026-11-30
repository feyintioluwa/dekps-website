# Draft 1 — Task 6 database migration package

**Status: preparation only; not approved for production execution.**

Keep these scripts outside the automatic migrations directory until reviewed. Do not deploy the application branch or apply SQL during active examinations.

## Execution order
1. Back up the database and confirm the target project.
2. Run `00_preflight.sql` (read-only) and review the results against the application code.
3. Review and test each subsequent migration in a separate development database before production approval.
4. Verify permissions, existing assessments, attempts, CA/exam scores, manual adjustments and rollback procedures before deploying.

## Planned scripts (not yet implemented)
- 01_cbt_images.sql — private image storage and access controls.
- 02_comprehension.sql — passage support, if schema changes are necessary.
- 03_assessment_marks.sql — assessment types and marks constraints.
- 04_score_sync.sql — safe score synchronization, if required.
- 05_verification.sql — final checks.

Do not treat planned filenames as executable migrations. Exact SQL depends on verified schema and existing scoring rules. Rollback scripts must be reviewed individually; never drop existing data to roll back a feature.
