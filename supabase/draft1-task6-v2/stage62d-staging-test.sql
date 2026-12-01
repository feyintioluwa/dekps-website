-- STAGING DATABASE ONLY. Apply stage62d-preparation.sql first.
-- Entire transaction is rolled back. Never run against a database in active use.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.dkps_score_plans DROP CONSTRAINT dkps_plan_stage62_guard;
ALTER TABLE public.assessments DROP CONSTRAINT assessments_check;
ALTER TABLE public.assessments DROP CONSTRAINT assessments_kind_check;
-- The existing dkps_assessment_format_check remains the format guard.
DO $$
DECLARE x record; p uuid; ids uuid[]; result record; n integer;
BEGIN
 SELECT t.id term_id,cs.class_id,cs.subject_id,s.id student_id INTO x
 FROM public.terms t CROSS JOIN public.class_subjects cs
 JOIN public.students s ON s.class_id=cs.class_id AND s.is_active=true
 WHERE t.is_active=true AND t.is_locked IS NOT TRUE
 AND (NOT EXISTS(SELECT 1 FROM public.student_subjects e WHERE e.student_id=s.id) OR EXISTS(SELECT 1 FROM public.student_subjects e WHERE e.student_id=s.id AND e.subject_id=cs.subject_id))
 AND NOT EXISTS(SELECT 1 FROM public.scores m WHERE m.term_id=t.id AND m.class_id=cs.class_id AND m.subject_id=cs.subject_id)
 AND NOT EXISTS(SELECT 1 FROM public.assessments a WHERE a.term_id=t.id AND a.class_id=cs.class_id AND a.subject_id=cs.subject_id)
 AND NOT EXISTS(SELECT 1 FROM public.score_submissions u WHERE u.term_id=t.id AND u.class_id=cs.class_id AND u.subject_id=cs.subject_id)
 AND NOT EXISTS(SELECT 1 FROM public.dkps_score_plans p0 WHERE p0.term_id=t.id AND p0.class_id=cs.class_id AND p0.subject_id=cs.subject_id)
 AND NOT EXISTS(SELECT 1 FROM public.student_results r JOIN public.students st ON st.login_id=r.login_id WHERE r.term_id=t.id AND st.class_id=cs.class_id)
 LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'No fresh eligible test subject in staging; create isolated test fixtures'; END IF;
 -- First test combined CBT creation and exact binding (then roll back this subtransaction).
 BEGIN
  p:=public.dkps_prepare_new_plan(x.term_id,x.class_id,x.subject_id,NULL,NULL,true);
  ids:=public.dkps_create_bound_cbt(x.term_id,ARRAY[x.class_id],x.subject_id,'combined',100,30,'Staging test');
  IF cardinality(ids)<>1 OR NOT EXISTS(SELECT 1 FROM public.dkps_assessment_bindings b WHERE b.assessment_id=ids[1] AND b.plan_id=p AND b.component='combined' AND b.max_score=100) THEN RAISE EXCEPTION 'Combined binding test failed'; END IF;
  RAISE EXCEPTION 'combined test rollback' USING ERRCODE='P9901';
 EXCEPTION WHEN SQLSTATE 'P9901' THEN NULL;
 END;
 p:=public.dkps_prepare_new_plan(x.term_id,x.class_id,x.subject_id,'cbtPractical20','objTheory',false);
 ids:=public.dkps_create_bound_cbt(x.term_id,ARRAY[x.class_id],x.subject_id,'exam',20,30,'Staging test');
 IF cardinality(ids)<>1 OR NOT EXISTS(SELECT 1 FROM public.dkps_assessment_bindings b WHERE b.assessment_id=ids[1] AND b.plan_id=p AND b.component='obj' AND b.max_score=20) THEN RAISE EXCEPTION 'OBJ binding test failed'; END IF;
 UPDATE public.dkps_score_plans SET enabled=true WHERE id=p;
 n:=public.dkps_admin_import_components(p,jsonb_build_array(jsonb_build_object('student_id',x.student_id,'component','practical','score',0,'expected',NULL),jsonb_build_object('student_id',x.student_id,'component','theory','score',32,'expected',NULL)));
 IF n<>2 THEN RAISE EXCEPTION 'Admin import test failed'; END IF;
 SELECT * INTO result FROM public.dkps_calculate_scores(p,x.student_id);
 IF result.complete IS DISTINCT FROM false OR result.total IS NOT NULL THEN RAISE EXCEPTION 'Incomplete totals test failed'; END IF;
 BEGIN
  PERFORM public.dkps_admin_import_components(p,jsonb_build_array(jsonb_build_object('student_id',x.student_id,'component','obj','score',19,'expected',NULL)));
  RAISE EXCEPTION 'CBT protection test failed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Only manual components can be imported' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.dkps_admin_import_components(p,jsonb_build_array(jsonb_build_object('student_id',x.student_id,'component','practical','score',15,'expected',1)));
  RAISE EXCEPTION 'Stale workbook test failed';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Score conflict. Download a fresh workbook' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'Stage 6.2D draft binding and admin workbook smoke tests passed';
END;$$;
ROLLBACK;
