# Draft 1 — Task 6 database migration package

**Preparation only. No script has been executed or verified against the live database.**

Do not deploy this branch to production or run SQL during active examinations. Keep scripts outside automatic migrations.

## 6.8 forward sequence
1. Back up the target database and storage; confirm the development project.
2. Run `00_preflight.sql` (read-only). Verify UUID keys, constraints, function signatures, existing policies, and roles.
3. Review `01_cbt_images.sql`: private bucket. Inspect ALL storage.objects policies for unintended client access before allowing images.
4. Run `02_question_content.sql`: nullable supporting-content fields.
5. Run `02a_question_content_guard.sql`: service-role-only guarded write RPC. Review lock impact in development.
6. Run `02b_verify_question_content.sql` (read-only). Check bucket, columns, permissions and missing objects. Exercise real authorized and unauthorized test cases.
7. Verify text-only tests, new passages, image upload/replacement/removal, linked-question read-only behavior, teacher isolation, student shuffle/resume/submit, and mobile preview. Build and deploy to a development environment first.
8. Approve production migration and deployment separately after examination activity ends.

`02c_DISABLE_question_content.sql` is an emergency disable script, NOT a forward migration. It preserves existing data and objects. Revert to a compatible deployment before disabling. Old or replaced storage objects may remain; do not delete them blindly.

The app accepts images up to 4 MiB to allow multipart overhead on Vercel; the bucket limit is 5 MiB. Passages are copied into selected saved questions within a single assessment; they are not linked across assessments. The new editor edits saved questions, not unsaved bulk text.

## Additional prepared scripts
- `02d_duplicate_assessment.sql`: after 02a, review and install the atomic draft duplication function. It copies saved questions and supporting content to a different class or term, not student work or dates. Shared immutable image references must be retained. Verify duplicate conflicts and permissions.
- `03a_marks_preflight.sql`: read-only scoring schema and function inspection; required before preparing the actual scoring migration.

## Remaining Task 6 SQL (not prepared)
- 03_assessment_marks.sql — assessment types and marks constraints.
- 04_score_sync.sql — safe score synchronization, if required.
- 05_verification.sql — final cross-feature checks.

Exact later SQL depends on verified schema and existing scoring rules. Never drop existing data to roll back a feature.
