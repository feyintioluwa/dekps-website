# Draft 1 — CBT regression checklist (6.9)

Source audit and scoped UI changes are implemented. Actual browser, build and database verification are outstanding; this document is not a test-pass report. Use a preview deployment and a separate development database, never active school examinations.

## Build
- [ ] Run npx tsc --noEmit and npm run build on the latest branch.
- [ ] Confirm Vercel Ready on the exact tested commit.
- [ ] Run node --experimental-strip-types --test tests/cbt-question-parser.test.mjs (Node 22+).

## Mobile and desktop
- [ ] Test 320, 375, 390, 430, 768, 1024 and 1440 px widths.
- [ ] Admin and teacher: filters, cards, create steps, question list, preview, content editor, import and results; no page-level horizontal overflow.
- [ ] Check bottom navigation does not cover controls; keyboard and long labels remain usable.
- [ ] Scroll results independently; large images, long passages and equations remain readable.
- [ ] Student: resume, timer, answer navigation, auto-submit and manual submit in portrait and landscape.

## Functional and security checks
- [ ] Old text-only assessment starts and resumes before any new SQL is applied.
- [ ] After migration, test old and new questions, shuffle, passage association and images.
- [ ] Reject unauthorized teacher, cross-class access, wrong assessment/question, published or started content edits, linked-question edits.
- [ ] Confirm image replacement/removal, failed uploads, size limit, private bucket and signed URL expiry.
- [ ] Confirm question bank text-only copy is clearly identified; pull existing questions retains metadata.
- [ ] Confirm score calculation, existing attempts, admin approval and publication are unchanged.
- [ ] Validate multi-class creation, separate answer key imports, file imports and repeated draft appends.
- [ ] Verify stale responses and assessment switching do not show another assessment's questions/results.
- [ ] Review known limitations: content editor works on saved questions, no automatic copying of supporting content between assessments, old storage objects require safe cleanup, record limits and advanced settings remain outstanding.

Do not mark 6.9 verified until these checks have actual evidence. Do not merge or run production SQL without separate approval.
