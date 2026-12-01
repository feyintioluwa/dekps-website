# Stage 6.1 V2: Final Delete with CBT score cleanup

Both rebuilt portals now use `dkps_final_delete_assessment(p_id, p_teacher_id, p_confirm)`. It is a new service-role-only RPC; the original production `admin_delete_assessment` and `cbt_submit` remain unchanged. No live database changes were made in preparing this ZIP.

## Setup
1. Keep `DKPS_TEACHER_FINAL_DELETE_VERIFIED` unset (or false). In this updated code, it gates Final Delete for both admin and teacher. Normal deletion is unchanged.
2. On an isolated test database with the same schema and functions, run `final-delete-migration.sql` in SQL Editor. It installs the new function and reports its privileges; it does not call the function or delete rows.
3. Verify the tests below on disposable assessments and students, not real examination records. Inspect actual scores and history. The old production admin button still uses the old RPC until the rebuilt application is deployed.
4. After tests pass, back up the database and install the migration in production outside examinations. Enable the server-side variable `DKPS_TEACHER_FINAL_DELETE_VERIFIED=true` in the environment for the rebuilt app only, then rebuild/deploy after user approval. No public `NEXT_PUBLIC_` prefix. Disable/unset the flag to turn the new action off.

## Scope and limitations
- Both authenticated admin and authorized teacher server routes require typed DELETE and call the same transactional function. The teacher's ID comes from the server session, not the request body. The function rechecks active teacher and class/subject assignments.
- Unpublished CBT only. Locked terms, pending/approved score submissions, unexpired attempts, and questions borrowed by another exam block deletion. Expired/unsubmitted or submitted attempts can be deleted after the checks. The function uses NOWAIT table locks and a short lock timeout to avoid waiting behind active writers; use outside exam periods. Failed operations roll back; a lost network response may require refreshing to confirm the outcome.
- Only CBT-source scores with matching term, class, subject, kind, student, submitted attempt, score value and timestamp are deleted. Manual/teacher-source scores and other class/subject/term/kind scores are preserved. Since scores have no assessment_id, this is conservative legacy matching, not durable score provenance. Unmatched or cross-class CBT rows cause a refusal instead of guessing. The function refuses cascading score FKs; verify any history dependencies and triggers in the isolated database. No deletion-history trigger was present in the provided results; existing history is not intentionally removed. A direct score provenance column would be a separate future migration.
- Returns count of removed broadsheet score rows. The original delete RPC then removes assessment work in the same transaction. No numeric zero is substituted for a deleted score.
- Existing admin-key authentication is unchanged; the project permits multiple ADMIN_KEY values and does not distinguish their owners inside this route.

## Test before enabling
- Wrong confirmation, unauthenticated request, inactive/unassigned teacher, published assessment, locked term, pending/approved submission, active attempt, borrowed question, conflicting write: must reject without deleting anything.
- Draft with no attempts; expired attempt; submitted test; submitted exam: confirm correct assessment, questions, answers, attempts and eligible score rows removed, correct count returned.
- Manual/teacher-source marks, other kinds/classes/terms/subjects/students and existing history: must remain. A stale unmatched CBT score or cross-class matching student's CBT score must block deletion.
- Simulate concurrent answer submission, score update, approval, re-publication and assignment change; either operation should complete consistently or Final Delete should reject. Verify no partial deletion. Inspect score history and broadsheet; deleted entries should appear blank.

TypeScript syntax was checked during packaging. Full Next.js build, PostgreSQL execution and functional tests were not performed in this environment.
