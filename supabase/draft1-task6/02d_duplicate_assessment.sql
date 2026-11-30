-- Deferred: run after question content fields, only after schema review.
BEGIN;
CREATE OR REPLACE FUNCTION public.dkps_duplicate_assessment(
  p_source uuid, p_term uuid, p_class uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE src public.assessments%ROWTYPE; new_id uuid;
BEGIN
  SELECT * INTO src FROM public.assessments WHERE id=p_source FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source assessment not found'; END IF;
  IF src.kind::text NOT IN ('test1','exam') THEN RAISE EXCEPTION 'Unsupported assessment type'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.terms WHERE id=p_term)
     OR NOT EXISTS (SELECT 1 FROM public.class_subjects WHERE class_id=p_class AND subject_id=src.subject_id)
  THEN RAISE EXCEPTION 'Invalid target term or class'; END IF;
  -- Serialize duplicate requests for this destination; existing uniqueness
  -- constraints still apply. Never replace another assessment.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_term::text||':'||p_class::text||':'||src.subject_id::text||':'||src.kind::text,0));
  IF EXISTS (SELECT 1 FROM public.assessments WHERE term_id=p_term AND class_id=p_class AND subject_id=src.subject_id AND kind=src.kind)
  THEN RAISE EXCEPTION 'An assessment of this type already exists for the destination'; END IF;
  INSERT INTO public.assessments(term_id,class_id,subject_id,kind,mode,max_score,duration_minutes,start_at,end_at,opens_at,closes_at,instructions,is_published)
  VALUES(p_term,p_class,src.subject_id,src.kind,src.mode,src.max_score,src.duration_minutes,NULL,NULL,NULL,NULL,src.instructions,false)
  RETURNING id INTO new_id;
  -- Materialize linked questions as independent copies. Storage images are
  -- immutable references; do not delete shared storage objects during cleanup.
  INSERT INTO public.questions(assessment_id,position,question,option_a,option_b,option_c,option_d,correct,image_path,passage_text)
  SELECT new_id,row_number() OVER(ORDER BY q.position NULLS LAST,q.id)::integer,
    q.question,q.option_a,q.option_b,q.option_c,q.option_d,q.correct,q.image_path,q.passage_text
  FROM public.questions q
  WHERE q.assessment_id=p_source OR EXISTS(
    SELECT 1 FROM public.exam_questions e WHERE e.exam_id=p_source AND e.question_id=q.id
  );
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.dkps_duplicate_assessment(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dkps_duplicate_assessment(uuid,uuid,uuid) TO service_role;
COMMIT;
