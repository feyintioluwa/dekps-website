-- Run after 02_question_content.sql. Review preflight output first.
BEGIN;
CREATE OR REPLACE FUNCTION public.dkps_save_question_content(
  p_assessment_id uuid, p_question_ids uuid[], p_set_passage boolean,
  p_passage text, p_set_image boolean, p_image_path text
) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp
AS $$
DECLARE n integer;
BEGIN
  IF coalesce(cardinality(p_question_ids),0) NOT BETWEEN 1 AND 200
    OR (p_set_image AND cardinality(p_question_ids) <> 1)
    OR NOT (p_set_passage OR p_set_image)
    OR length(coalesce(p_passage,'')) > 12000
    OR (p_image_path IS NOT NULL AND p_image_path !~ ('^' || p_assessment_id::text || '/[0-9a-f-]{36}\.(png|jpg|webp)$'))
  THEN RAISE EXCEPTION 'Invalid question content'; END IF;
  -- Serialize against attempts, publishing and question links during this short operation.
  LOCK TABLE public.assessments, public.attempts, public.exam_questions IN SHARE ROW EXCLUSIVE MODE;
  IF NOT EXISTS (SELECT 1 FROM public.assessments WHERE id=p_assessment_id AND is_published IS NOT TRUE)
    OR EXISTS (SELECT 1 FROM public.attempts WHERE assessment_id=p_assessment_id)
    OR EXISTS (SELECT 1 FROM public.exam_questions WHERE question_id=ANY(p_question_ids))
  THEN RAISE EXCEPTION 'Content can only be changed on an unused draft with unlinked questions'; END IF;
  SELECT count(*) INTO n FROM public.questions WHERE assessment_id=p_assessment_id AND id=ANY(p_question_ids);
  IF n <> cardinality(p_question_ids) THEN RAISE EXCEPTION 'Invalid question selection'; END IF;
  UPDATE public.questions SET
    passage_text=CASE WHEN p_set_passage THEN nullif(p_passage,'') ELSE passage_text END,
    image_path=CASE WHEN p_set_image THEN p_image_path ELSE image_path END
  WHERE assessment_id=p_assessment_id AND id=ANY(p_question_ids);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> cardinality(p_question_ids) THEN RAISE EXCEPTION 'Question selection changed'; END IF;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.dkps_save_question_content(uuid,uuid[],boolean,text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dkps_save_question_content(uuid,uuid[],boolean,text,boolean,text) TO service_role;
COMMIT;
