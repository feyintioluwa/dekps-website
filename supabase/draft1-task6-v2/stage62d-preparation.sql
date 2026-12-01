-- STAGING CANDIDATE ONLY. Review and test before production. Does not activate plans,
-- grant RPC execution, replace legacy functions, or widen existing format guards.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.dkps_admin_import_components(p_plan uuid,p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
 p public.dkps_score_plans%ROWTYPE;
 f public.dkps_score_plan_components%ROWTYPE;
 r jsonb; st uuid; sid uuid; mark integer; expected integer; old_mark integer;
 ca integer; ex integer; n integer:=0; previous_editor text;
BEGIN
 SELECT * INTO p FROM public.dkps_score_plans WHERE id=p_plan FOR UPDATE;
 IF NOT FOUND OR p.enabled IS NOT TRUE THEN RAISE EXCEPTION 'Scoring plan is not active'; END IF;
 PERFORM 1 FROM public.terms WHERE id=p.term_id AND is_active=true AND is_locked IS NOT TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Term is unavailable or locked'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.class_subjects WHERE class_id=p.class_id AND subject_id=p.subject_id) THEN RAISE EXCEPTION 'Subject is not assigned to this class'; END IF;
 IF EXISTS(SELECT 1 FROM public.score_submissions WHERE term_id=p.term_id AND class_id=p.class_id AND subject_id=p.subject_id AND status IN ('pending','approved')) THEN RAISE EXCEPTION 'Submitted or approved scores are locked'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid score entries'; END IF;
 IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 400 THEN RAISE EXCEPTION 'Import between 1 and 400 changes'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) x GROUP BY (x->>'student_id')::uuid,x->>'component' HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate score entries'; END IF;
 previous_editor:=current_setting('dkps.editor_teacher_id',true);
 PERFORM set_config('dkps.editor_teacher_id','',true);
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  st:=(r->>'student_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.students WHERE id=st AND class_id=p.class_id AND is_active=true) THEN RAISE EXCEPTION 'Invalid student for this class'; END IF;
  IF EXISTS(SELECT 1 FROM public.student_subjects WHERE student_id=st) AND NOT EXISTS(SELECT 1 FROM public.student_subjects WHERE student_id=st AND subject_id=p.subject_id) THEN RAISE EXCEPTION 'Student does not offer this subject'; END IF;
  IF EXISTS(SELECT 1 FROM public.student_results sr JOIN public.students s ON s.login_id=sr.login_id WHERE s.id=st AND sr.term_id=p.term_id) THEN RAISE EXCEPTION 'Published scores require admin correction'; END IF;
  SELECT * INTO f FROM public.dkps_score_plan_components WHERE plan_id=p_plan AND component=r->>'component';
  IF NOT FOUND OR f.source IS DISTINCT FROM 'manual' THEN RAISE EXCEPTION 'Only manual components can be imported'; END IF;
  IF jsonb_typeof(r->'score') IS DISTINCT FROM 'number' OR (r->>'score') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Score must be a whole number'; END IF;
  mark:=(r->>'score')::integer;
  IF mark NOT BETWEEN 0 AND f.max_score THEN RAISE EXCEPTION 'Score exceeds the component limit'; END IF;
  IF NOT(r ? 'expected') THEN RAISE EXCEPTION 'Original score is required'; END IF;
  IF r->'expected'='null'::jsonb THEN expected:=NULL;
  ELSE
   IF jsonb_typeof(r->'expected') IS DISTINCT FROM 'number' OR (r->>'expected') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Invalid original score'; END IF;
   expected:=(r->>'expected')::integer;
   IF expected NOT BETWEEN 0 AND f.max_score THEN RAISE EXCEPTION 'Invalid original score'; END IF;
  END IF;
  SELECT score INTO old_mark FROM public.dkps_component_scores WHERE plan_id=p_plan AND student_id=st AND component=f.component FOR UPDATE;
  IF old_mark IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Score conflict. Download a fresh workbook'; END IF;
  INSERT INTO public.dkps_component_scores(plan_id,student_id,component,max_score,source,score)
  VALUES(p_plan,st,f.component,f.max_score,'manual',mark)
  ON CONFLICT(plan_id,student_id,component) DO UPDATE SET score=EXCLUDED.score,updated_at=now();
  n:=n+1;
 END LOOP;
 FOR sid IN SELECT DISTINCT (value->>'student_id')::uuid FROM jsonb_array_elements(p_rows) ORDER BY 1 LOOP
  PERFORM public.dkps_lock_score_keys(p.term_id,jsonb_build_array(jsonb_build_object('student_id',sid,'subject_id',p.subject_id,'kind','test1'),jsonb_build_object('student_id',sid,'subject_id',p.subject_id,'kind','exam')));
  SELECT score INTO ca FROM public.scores WHERE term_id=p.term_id AND student_id=sid AND subject_id=p.subject_id AND kind='test1' FOR UPDATE;
  SELECT score INTO ex FROM public.scores WHERE term_id=p.term_id AND student_id=sid AND subject_id=p.subject_id AND kind='exam' FOR UPDATE;
  PERFORM public.dkps_sync_legacy_scores(p_plan,sid,ca,ex);
 END LOOP;
 PERFORM set_config('dkps.editor_teacher_id',coalesce(previous_editor,''),true);
 RETURN n;
END;$$;
REVOKE ALL ON FUNCTION public.dkps_admin_import_components(uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Creates and binds a CBT draft atomically. Call only from authenticated admin/teacher routes.
-- Requires a fresh, explicitly configured disabled plan. OBJ/combined still fail the original
-- assessments constraints until the separately reviewed activation migration widens them.
CREATE OR REPLACE FUNCTION public.dkps_create_bound_cbt(p_term uuid,p_classes uuid[],p_subject uuid,p_kind text,p_max integer,p_duration integer,p_instructions text)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE cid uuid; p public.dkps_score_plans%ROWTYPE; f public.dkps_score_plan_components%ROWTYPE; component_id text; aid uuid; ids uuid[]:=ARRAY[]::uuid[];
BEGIN
 IF p_classes IS NULL OR cardinality(p_classes) NOT BETWEEN 1 AND 100 OR p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 600 THEN RAISE EXCEPTION 'Invalid class selection or duration'; END IF;
 IF p_kind='test1' AND p_max IN (20,40) THEN component_id:='cbt_ca';
 ELSIF p_kind='exam' AND p_max=60 THEN component_id:='cbt_exam';
 ELSIF p_kind='exam' AND p_max=20 THEN component_id:='obj';
 ELSIF p_kind='combined' AND p_max=100 THEN component_id:='combined';
 ELSE RAISE EXCEPTION 'Unsupported assessment format'; END IF;
 PERFORM 1 FROM public.terms WHERE id=p_term AND is_active=true AND is_locked IS NOT TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Term is unavailable or locked'; END IF;
 FOR cid IN SELECT DISTINCT unnest(p_classes) ORDER BY 1 LOOP
  SELECT * INTO p FROM public.dkps_score_plans WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject FOR UPDATE;
  IF NOT FOUND OR p.enabled IS TRUE THEN RAISE EXCEPTION 'A disabled scoring plan is required before creating its CBT draft'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.class_subjects WHERE class_id=cid AND subject_id=p_subject) THEN RAISE EXCEPTION 'Subject not assigned to class'; END IF;
  SELECT * INTO f FROM public.dkps_score_plan_components WHERE plan_id=p.id AND component=component_id AND source='cbt' AND max_score=p_max;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assessment format does not match the configured component'; END IF;
  IF EXISTS(SELECT 1 FROM public.dkps_assessment_bindings WHERE plan_id=p.id AND component=component_id) THEN RAISE EXCEPTION 'Component already has an assessment'; END IF;
  INSERT INTO public.assessments(term_id,class_id,subject_id,kind,mode,max_score,duration_minutes,instructions,is_published)
  VALUES(p_term,cid,p_subject,p_kind,'cbt',p_max,p_duration,nullif(left(p_instructions,3000),''),false) RETURNING id INTO aid;
  INSERT INTO public.dkps_assessment_bindings(assessment_id,plan_id,component,max_score,source) VALUES(aid,p.id,component_id,p_max,'cbt');
  ids:=array_append(ids,aid);
 END LOOP;
 RETURN ids;
END;$$;
REVOKE ALL ON FUNCTION public.dkps_create_bound_cbt(uuid,uuid[],uuid,text,integer,integer,text) FROM PUBLIC,anon,authenticated,service_role;
-- Prepare one fresh class/subject plan (admin route only). No historical mapping.
CREATE OR REPLACE FUNCTION public.dkps_prepare_new_plan(p_term uuid,p_class uuid,p_subject uuid,p_ca text,p_exam text,p_combined boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 PERFORM 1 FROM public.terms WHERE id=p_term AND is_active=true AND is_locked IS NOT TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Term unavailable or locked'; END IF;
 IF EXISTS(SELECT 1 FROM public.scores WHERE term_id=p_term AND class_id=p_class AND subject_id=p_subject)
 OR EXISTS(SELECT 1 FROM public.assessments WHERE term_id=p_term AND class_id=p_class AND subject_id=p_subject)
 OR EXISTS(SELECT 1 FROM public.score_submissions WHERE term_id=p_term AND class_id=p_class AND subject_id=p_subject)
 OR EXISTS(SELECT 1 FROM public.student_results r JOIN public.students s ON s.login_id=r.login_id WHERE r.term_id=p_term AND s.class_id=p_class)
 THEN RAISE EXCEPTION 'Existing scores, assessments, submissions or published results require an explicit migration review'; END IF;
 RETURN public.dkps_create_score_plan(p_term,p_class,p_subject,p_ca,p_exam,p_combined);
END;$$;
REVOKE ALL ON FUNCTION public.dkps_prepare_new_plan(uuid,uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
