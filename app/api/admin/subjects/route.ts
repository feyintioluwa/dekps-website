
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/admin";

const clean = (v: unknown) =>
  String(v ?? "").trim().replace(/\s+/g, " ");

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );

export async function GET(request: Request) {
  const c = adminClient(request);

  if ("error" in c) {
    return NextResponse.json(
      { error: c.error },
      { status: c.status }
    );
  }

  const { sb } = c;
  const params = new URL(request.url).searchParams;

  const classId = params.get("classId");
  const previewSubjectId = params.get("renamePreview");

  // Preview classes affected by a global subject rename.
  if (previewSubjectId) {
    const [links, classes] = await Promise.all([
      sb
        .from("class_subjects")
        .select("class_id")
        .eq("subject_id", previewSubjectId),

      sb
        .from("classes")
        .select("id, name")
        .order("sort_order"),
    ]);

    if (links.error || classes.error) {
      return NextResponse.json(
        { error: "Could not verify affected classes." },
        { status: 500 }
      );
    }

    const ids = new Set(
      (links.data ?? []).map((x) => x.class_id)
    );

    return NextResponse.json({
      affectedClasses: (classes.data ?? [])
        .filter((x) => ids.has(x.id))
        .map((x) => x.name),
    });
  }

  // Load all classes and subjects.
  if (!classId) {
    const [classes, subjects] = await Promise.all([
      sb
        .from("classes")
        .select("id, name")
        .order("sort_order"),

      sb
        .from("subjects")
        .select("id, name")
        .order("name"),
    ]);

    if (classes.error) {
      return NextResponse.json(
        { error: classes.error.message },
        { status: 500 }
      );
    }

    if (subjects.error) {
      return NextResponse.json(
        { error: subjects.error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      classes: classes.data ?? [],
      subjects: subjects.data ?? [],
    });
  }

  // Load the saved arrangement for one class.
  const { data, error } = await sb
    .from("class_subjects")
    .select("subject_id, position")
    .eq("class_id", classId)
    .order("position")
    .order("subject_id");

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }

  return NextResponse.json({
    items: data ?? [],
  });
}

export async function POST(request: Request) {
  const c = adminClient(request);

  if ("error" in c) {
    return NextResponse.json(
      { error: c.error },
      { status: c.status }
    );
  }

  const { sb } = c;

  const b = await request.json().catch(() => null);

  const fail = (m: string, s = 500) =>
    NextResponse.json(
      { error: m },
      { status: s }
    );

  if (!b?.action) {
    return fail("Bad request", 400);
  }

  // ======================================================
  // COPY SUBJECT ARRANGEMENT
  // One source class to multiple destination classes.
  // ======================================================

  if (b.action === "copyArrangement") {
    const sourceClassId = String(
      b.sourceClassId ?? ""
    ).trim().toLowerCase();

    const targetClassIds: string[] = Array.isArray(
      b.targetClassIds
    )
      ? Array.from(
          new Set<string>(
            b.targetClassIds.map((id: unknown) =>
              String(id ?? "").trim().toLowerCase()
            )
          )
        )
      : [];

    // Validate the source class.
    if (!isUuid(sourceClassId)) {
      return fail("Choose a valid source class.", 400);
    }

    // Validate destination selection.
    if (targetClassIds.length === 0) {
      return fail(
        "Choose at least one destination class.",
        400
      );
    }

    if (targetClassIds.some((id) => !isUuid(id))) {
      return fail(
        "One or more destination classes are invalid.",
        400
      );
    }

    // Prevent copying a class to itself.
    if (targetClassIds.includes(sourceClassId)) {
      return fail(
        "The source class cannot be a destination class.",
        400
      );
    }

    // Execute the transactional Supabase function.
    const { data, error } = await sb.rpc(
      "dkps_copy_subject_arrangement",
      {
        p_source_class_id: sourceClassId,
        p_target_class_ids: targetClassIds,
      }
    );

    if (error) {
      const validationErrors = [
        "Choose a source class.",
        "Choose at least one destination class.",
        "Invalid destination class.",
        "The source class cannot be a destination class.",
        "Source class does not exist.",
        "One or more destination classes do not exist.",
        "The source class has no subjects.",
      ];

      if (validationErrors.includes(error.message)) {
        return fail(error.message, 400);
      }

      console.error(
        "Copy subject arrangement failed:",
        error.message
      );

      return fail(
        "Could not copy the subject arrangement. Please try again.",
        500
      );
    }

    if (!data || data.ok !== true) {
      return fail(
        "Could not confirm the copy operation.",
        500
      );
    }

    return NextResponse.json(data);
  }

  // ======================================================
  // ADD SUBJECT
  // ======================================================

  if (b.action === "add") {
    const classId = String(b.classId ?? "");

    if (!classId) {
      return fail("Choose a class", 400);
    }

    let subjectId = String(b.subjectId ?? "");
    const newName = clean(b.newName);

    if (!subjectId && !newName) {
      return fail(
        "Choose a subject or type a new name",
        400
      );
    }

    if (!subjectId) {
      const { data: all, error: e0 } = await sb
        .from("subjects")
        .select("id, name");

      if (e0) return fail(e0.message);

      const same = (all ?? []).find(
        (s) =>
          clean(s.name).toLowerCase() ===
          newName.toLowerCase()
      );

      if (same) {
        subjectId = same.id;
      } else {
        const { data: ins, error: e1 } = await sb
          .from("subjects")
          .insert({ name: newName })
          .select("id")
          .single();

        if (e1) return fail(e1.message);

        subjectId = ins.id;
      }
    }

    const { data: cur, error: e2 } = await sb
      .from("class_subjects")
      .select("subject_id, position")
      .eq("class_id", classId);

    if (e2) return fail(e2.message);

    if (
      (cur ?? []).some(
        (x) => x.subject_id === subjectId
      )
    ) {
      return fail(
        "This class already has that subject",
        400
      );
    }

    const pos =
      Math.max(
        0,
        ...(cur ?? []).map((x) => x.position ?? 0)
      ) + 1;

    const { error: e3 } = await sb
      .from("class_subjects")
      .insert({
        class_id: classId,
        subject_id: subjectId,
        position: pos,
      });

    if (e3) return fail(e3.message);

    return NextResponse.json({ ok: true });
  }

  // ======================================================
  // REMOVE SUBJECT
  // Existing saved scores are not deleted.
  // ======================================================

  if (b.action === "remove") {
    const classId = String(b.classId ?? "");
    const subjectId = String(b.subjectId ?? "");

    if (!classId || !subjectId) {
      return fail("Class and subject required", 400);
    }

    const { error } = await sb
      .from("class_subjects")
      .delete()
      .eq("class_id", classId)
      .eq("subject_id", subjectId);

    if (error) return fail(error.message);

    return NextResponse.json({ ok: true });
  }

  // ======================================================
  // SAVE INDIVIDUAL CLASS ARRANGEMENT
  // ======================================================

  if (b.action === "reorder") {
    const classId = String(b.classId ?? "");

    const order: string[] = Array.isArray(b.order)
      ? b.order.map(String)
      : [];

    if (!classId || !order.length) {
      return fail("Nothing to reorder", 400);
    }

    for (let i = 0; i < order.length; i++) {
      const { error } = await sb
        .from("class_subjects")
        .update({
          position: i + 1,
        })
        .eq("class_id", classId)
        .eq("subject_id", order[i]);

      if (error) return fail(error.message);
    }

    return NextResponse.json({ ok: true });
  }

  // ======================================================
  // RENAME A GROUP OF DUPLICATE-NAME SUBJECT RECORDS
  // Preserve every subject ID so existing scores and links remain intact.
  // ======================================================
  if (b.action === "renameMany") {
    const ids: string[] = Array.isArray(b.subjectIds)
      ? Array.from(new Set<string>(b.subjectIds.map((id: unknown) => String(id ?? "").trim())))
      : [];
    const expectedName = clean(b.expectedName).toLocaleLowerCase();
    const name = clean(b.name);
    if (!ids.length || ids.length > 100 || !name || !expectedName) {
      return fail("Choose valid subject records and enter a new name.", 400);
    }
    const { data: selected, error: selectedError } = await sb
      .from("subjects").select("id, name").in("id", ids);
    if (selectedError) return fail(selectedError.message);
    if ((selected ?? []).length !== ids.length ||
        (selected ?? []).some((subject) => clean(subject.name).toLocaleLowerCase() !== expectedName)) {
      return fail("The subject list changed. Reload and try again.", 409);
    }
    const { data: all, error: allError } = await sb.from("subjects").select("id, name");
    if (allError) return fail(allError.message);
    const clash = (all ?? []).find((subject) =>
      !ids.includes(subject.id) &&
      clean(subject.name).toLocaleLowerCase() === name.toLocaleLowerCase()
    );
    if (clash) {
      return fail("Another subject is already called \"" + clash.name + "\".", 400);
    }
    const { error } = await sb.from("subjects").update({ name }).in("id", ids);
    if (error) return fail(error.message);
    return NextResponse.json({ ok: true, updated: ids.length });
  }

  // ======================================================
  // RENAME SUBJECT GLOBALLY
  // ======================================================

  if (b.action === "rename") {
    const subjectId = String(b.subjectId ?? "");
    const name = clean(b.name);

    if (!subjectId || !name) {
      return fail("A new name is required", 400);
    }

    const { data: all, error: e0 } = await sb
      .from("subjects")
      .select("id, name");

    if (e0) return fail(e0.message);

    const clash = (all ?? []).find(
      (s) =>
        s.id !== subjectId &&
        clean(s.name).toLowerCase() ===
          name.toLowerCase()
    );

    if (clash) {
      return fail(
        `Another subject is already called "${clash.name}". To use it, add it to the class and remove this one.`,
        400
      );
    }

    const { error } = await sb
      .from("subjects")
      .update({ name })
      .eq("id", subjectId);

    if (error) return fail(error.message);

    return NextResponse.json({ ok: true });
  }

  return fail("Unknown action", 400);
}
