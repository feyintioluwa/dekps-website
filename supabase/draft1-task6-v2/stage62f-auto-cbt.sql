-- STAGING ONLY. Install after stage62d-preparation and the Stage 6.2E grants/format migration.
-- This migration never activates a plan or changes existing marks.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.dkps_create_cbt_auto(
    p_term uuid, p_classes uuid[], p_subject uuid, p_kind text,
    p_max integer, p_duration integer, p_instructions text
)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
    cid uuid;
    p public.dkps_score_plans%ROWTYPE;
    target_component text;
    target_ca text;
    target_exam text;
    target_combined boolean := false;
    historical boolean;
    plan_id_value uuid;
    aid uuid;
    ids uuid[] := ARRAY[]::uuid[];
BEGIN
    IF p_term IS NULL OR p_subject IS NULL OR p_classes IS NULL
       OR cardinality(p_classes) NOT BETWEEN 1 AND 100
       OR array_position(p_classes,NULL::uuid) IS NOT NULL
       OR p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 600 THEN
        RAISE EXCEPTION 'Choose a term, subject, class and valid duration';
    END IF;
    IF p_kind = 'test1' AND p_max = 20 THEN
        target_component := 'cbt_ca'; target_ca := 'cbtPractical20';
    ELSIF p_kind = 'test1' AND p_max = 40 THEN
        target_component := 'cbt_ca'; target_ca := 'cbt40';
    ELSIF p_kind = 'exam' AND p_max = 20 THEN
        target_component := 'obj'; target_exam := 'objTheory';
    ELSIF p_kind = 'exam' AND p_max = 60 THEN
        target_component := 'cbt_exam'; target_exam := 'cbt60';
    ELSIF p_kind = 'combined' AND p_max = 100 THEN
        target_component := 'combined'; target_combined := true;
    ELSE
        RAISE EXCEPTION 'Invalid assessment format';
    END IF;
    PERFORM 1 FROM public.terms WHERE id=p_term AND is_active=true AND is_locked IS NOT TRUE FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'The current term is unavailable or locked'; END IF;

    FOR cid IN SELECT DISTINCT unnest(p_classes) ORDER BY 1 LOOP
        -- Serialize automatic creation for this term/class/subject, including absent plans.
        PERFORM pg_advisory_xact_lock(hashtextextended('dkps-auto-cbt:'||p_term::text||':'||cid::text||':'||p_subject::text,0));
        IF NOT EXISTS(SELECT 1 FROM public.class_subjects WHERE class_id=cid AND subject_id=p_subject) THEN
            RAISE EXCEPTION 'The selected subject is not offered in every class';
        END IF;
        SELECT * INTO p FROM public.dkps_score_plans
        WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject FOR UPDATE;
        IF NOT FOUND THEN
            -- Do not silently migrate a subject with existing school records.
            historical := EXISTS(SELECT 1 FROM public.scores WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject)
                OR EXISTS(SELECT 1 FROM public.assessments WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject)
                OR EXISTS(SELECT 1 FROM public.score_submissions WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject)
                OR EXISTS(SELECT 1 FROM public.student_results r JOIN public.students st ON st.login_id=r.login_id WHERE r.term_id=p_term AND st.class_id=cid);
            IF historical THEN
                IF target_combined OR target_component='obj' THEN
                    RAISE EXCEPTION 'This subject already has assessment records. Ask the administrator to review them before changing the assessment format.';
                END IF;
                -- Preserve existing legacy CA/exam creation without migrating marks.
                INSERT INTO public.assessments(term_id,class_id,subject_id,kind,mode,max_score,duration_minutes,instructions,is_published)
                VALUES(p_term,cid,p_subject,p_kind,'cbt',p_max,p_duration,nullif(left(p_instructions,3000),''),false) RETURNING id INTO aid;
                ids:=array_append(ids,aid);
                CONTINUE;
            END IF;
            plan_id_value:=public.dkps_prepare_new_plan(p_term,cid,p_subject,
                CASE WHEN target_combined THEN NULL ELSE coalesce(target_ca,'manual40') END,
                CASE WHEN target_combined THEN NULL ELSE coalesce(target_exam,'manual60') END,
                target_combined);
            SELECT * INTO p FROM public.dkps_score_plans WHERE id=plan_id_value FOR UPDATE;
        END IF;

        IF p.combined IS DISTINCT FROM target_combined THEN
            RAISE EXCEPTION 'Combined CBT cannot be mixed with separate CA or examination assessments';
        END IF;
        -- An existing disabled draft can acquire its second CBT format only if the
        -- corresponding group is still the untouched default manual component.
        IF (target_ca IS NOT NULL AND p.ca_mode IS DISTINCT FROM target_ca)
           OR (target_exam IS NOT NULL AND p.exam_mode IS DISTINCT FROM target_exam) THEN
            IF p.enabled OR EXISTS(SELECT 1 FROM public.dkps_component_scores WHERE plan_id=p.id)
                OR EXISTS(SELECT 1 FROM public.scores WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject)
                OR EXISTS(SELECT 1 FROM public.score_submissions WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject)
                OR EXISTS(SELECT 1 FROM public.student_results r JOIN public.students st ON st.login_id=r.login_id WHERE r.term_id=p_term AND st.class_id=cid)
                OR EXISTS(SELECT 1 FROM public.assessments x WHERE x.term_id=p_term AND x.class_id=cid AND x.subject_id=p_subject
                    AND (x.is_published IS TRUE OR EXISTS(SELECT 1 FROM public.attempts a WHERE a.assessment_id=x.id)
                    OR NOT EXISTS(SELECT 1 FROM public.dkps_assessment_bindings b WHERE b.assessment_id=x.id AND b.plan_id=p.id))) THEN
                RAISE EXCEPTION 'Existing assessment records must be reviewed before changing the format';
            END IF;
            IF target_ca IS NOT NULL AND p.ca_mode='manual40' THEN
                DELETE FROM public.dkps_score_plan_components WHERE plan_id=p.id AND component='ca' AND source='manual';
                UPDATE public.dkps_score_plans SET ca_mode=target_ca WHERE id=p.id;
                INSERT INTO public.dkps_score_plan_components(plan_id,component,max_score,source) VALUES(p.id,'cbt_ca',p_max,'cbt');
                IF target_ca='cbtPractical20' THEN
                    INSERT INTO public.dkps_score_plan_components(plan_id,component,max_score,source) VALUES(p.id,'practical',20,'manual');
                END IF;
            ELSIF target_exam IS NOT NULL AND p.exam_mode='manual60' THEN
                DELETE FROM public.dkps_score_plan_components WHERE plan_id=p.id AND component='exam' AND source='manual';
                UPDATE public.dkps_score_plans SET exam_mode=target_exam WHERE id=p.id;
                INSERT INTO public.dkps_score_plan_components(plan_id,component,max_score,source) VALUES(p.id,target_component,p_max,'cbt');
                IF target_exam='objTheory' THEN
                    INSERT INTO public.dkps_score_plan_components(plan_id,component,max_score,source) VALUES(p.id,'theory',40,'manual');
                END IF;
            ELSE
                RAISE EXCEPTION 'This subject already has a different assessment format';
            END IF;
        END IF;

        IF NOT EXISTS(SELECT 1 FROM public.dkps_score_plan_components WHERE plan_id=p.id AND component=target_component AND max_score=p_max AND source='cbt') THEN
            RAISE EXCEPTION 'The selected format does not match this subject';
        END IF;
        IF EXISTS(SELECT 1 FROM public.dkps_assessment_bindings WHERE plan_id=p.id AND component=target_component)
           OR EXISTS(SELECT 1 FROM public.assessments WHERE term_id=p_term AND class_id=cid AND subject_id=p_subject AND kind=p_kind) THEN
            RAISE EXCEPTION 'An assessment of this type already exists for the selected subject';
        END IF;
        INSERT INTO public.assessments(term_id,class_id,subject_id,kind,mode,max_score,duration_minutes,instructions,is_published)
        VALUES(p_term,cid,p_subject,p_kind,'cbt',p_max,p_duration,nullif(left(p_instructions,3000),''),false) RETURNING id INTO aid;
        INSERT INTO public.dkps_assessment_bindings(assessment_id,plan_id,component,max_score,source)
        VALUES(aid,p.id,target_component,p_max,'cbt');
        ids:=array_append(ids,aid);
    END LOOP;
    RETURN ids;
END;$$;
REVOKE ALL ON FUNCTION public.dkps_create_cbt_auto(uuid,uuid[],uuid,text,integer,integer,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.dkps_create_cbt_auto(uuid,uuid[],uuid,text,integer,integer,text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
