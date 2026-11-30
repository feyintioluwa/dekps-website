-- Emergency disable only. NOT part of forward execution.
-- First unpublish affected assessments only when safe and revert the application
-- to a known compatible deployment. This disables new content writes; it preserves
-- all columns, objects, text, assessment results, and historical attempts.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.dkps_save_question_content(uuid,uuid[],boolean,text,boolean,text) FROM service_role;
COMMIT;
-- Do not drop the bucket or columns. Review backups and existing content before
-- any later cleanup. To re-enable after review, rerun 02a_question_content_guard.sql.
