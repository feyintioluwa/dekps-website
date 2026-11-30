# 6.10 and 6.11 scoring implementation status

Application configuration is prepared; extended types are intentionally disabled in both UI and API until the database migration is verified. The current database scoring function is not present in the repository. No replacement of cbt_submit or existing score-writing functions is authorized or implemented.

Existing teacher score API confirms integer CA up to 40 and exam up to 60. CA is stored as scores.kind = test1; exam as exam. Manual saves use teacher_save_scores_with_history, with expected-value conflict checks for protected saves and submission locks. A manual CA edit from 16 to 36 is valid at the API validation layer, but the actual database behavior and subsequent CBT overwrite behavior remain unverified.

## Required database review
Run 03a_marks_preflight.sql read-only in the target development database. Inspect definitions privately, share relevant schema/function definitions with secrets redacted. Verify kind enum/checks, uniqueness constraints, cbt_submit idempotency/rounding, all score triggers and history, score submission locks, approval/publication, and admin deletion behavior.

## Proposed rules to implement after review
- Existing test1: 20 or 40; exam: 60. New test2: 20, only alongside a first 20 mark test. Combined: 100, separate from component-based scoring.
- Existing scoring rows remain CA/test1 and exam; new assessment kinds must not create stray result columns.
- Combined integer score: CA = round(total * 0.4); exam = total - CA. Example 85 => 34 + 51.
- Two 20 mark attempts sum to CA up to 40; avoid duplicated contributions on retry.
- A manual CA edit is an explicit adjustment, not an extra automatic CBT contribution. Preserve manual adjustments and do not silently overwrite; use existing lock and approval workflow.
- Enforce mutual exclusion for combined vs component results, and 40 mark test vs two 20 mark tests, at database transaction level. Verify existing records before enforcing.
- Preserve current published tests and historical submissions. Test student submit and admin/teacher finalize paths together.

Do not change EXTENDED_CBT_MARKS_READY until the verified scoring migration and corresponding test cases are complete. The mathematical helper tests are not integration tests.
