"use client";



import { useEffect, useState, useRef } from "react";

import "../students/admin.css";

import "./subjects.css";

import { useAdminKey } from "../AdminShell";

import { useConfirm } from "../Dialog";



type Opt = { id: string; name: string };

type Item = { subject_id: string; position: number };
type SubjectGroup = Opt & { subjectIds: string[] };
const subjectKey = (name: string) => name.trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase();



export default function ClassSubjects() {

  const key = useAdminKey();

  const ask = useConfirm();



  const [classes, setClasses] = useState<Opt[]>([]);

  const [subjects, setSubjects] = useState<Opt[]>([]);

  const [classId, setClassId] = useState("");

  const [items, setItems] = useState<Item[]>([]);

  const [savedItems, setSavedItems] = useState<Item[]>([]);

  const [msg, setMsg] = useState("");

  const [busy, setBusy] = useState(false);

  const [loading, setLoading] = useState(true);

  const [classLoading, setClassLoading] = useState(false);

  const [loadedClassId, setLoadedClassId] = useState("");

  const [adds, setAdds] = useState<string[]>([]);

  const [sel, setSel] = useState<Set<string>>(new Set());

  const [newName, setNewName] = useState("");

  const [editId, setEditId] = useState("");

  const [editName, setEditName] = useState("");
  const copyDialog = useRef<HTMLDialogElement>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [targets, setTargets] = useState<string[]>([]);
  const [copyResult, setCopyResult] = useState("");
  const [copyError, setCopyError] = useState("");

  useEffect(() => {
    const dialog = copyDialog.current;
    if (copyOpen && dialog && !dialog.open) dialog.showModal();
    if (!copyOpen && dialog?.open) dialog.close();
  }, [copyOpen]);




  const h = {

    "Content-Type": "application/json",

    "x-admin-key": key,

  };



  const dirty =

    items.length !== savedItems.length ||

    items.some(

      (item, index) =>

        item.subject_id !== savedItems[index]?.subject_id

    );



  const locked =

    busy || loading || classLoading || loadedClassId !== classId;



  const managementLocked = locked || dirty;



  async function post(body: object) {

    const r = await fetch("/api/admin/subjects", {

      method: "POST",

      headers: h,

      body: JSON.stringify(body),

    });



    const d = await r.json().catch(() => ({}));



    if (!r.ok) {

      throw new Error(d.error || "Failed");

    }



    return d;

  }



  async function loadAll() {

    const r = await fetch("/api/admin/subjects", {

      headers: h,

      cache: "no-store",

    });



    const d = await r.json();



    if (!r.ok) {

      throw new Error(d.error || "Failed to load subjects.");

    }



    setClasses(d.classes);

    setSubjects(d.subjects);



    setClassId((current) => current || d.classes[0]?.id || "");

  }



  async function loadClass(cid: string) {

    setClassLoading(true);



    try {

      const r = await fetch(

        `/api/admin/subjects?classId=${encodeURIComponent(cid)}`,

        {

          headers: h,

          cache: "no-store",

        }

      );



      const d = await r.json();



      if (!r.ok) {

        throw new Error(d.error || "Failed to load class subjects.");

      }



      const seen = new Set<string>();
      const next: Item[] = (d.items ?? []).filter((item: Item) => {
        if (seen.has(item.subject_id)) return false;
        seen.add(item.subject_id);
        return true;
      });



      setItems(next);

      setSavedItems(next.map((item) => ({ ...item })));

      setLoadedClassId(cid);

    } finally {

      setClassLoading(false);

    }

  }



  // eslint-disable-next-line react-hooks/exhaustive-deps

  useEffect(() => {

    setLoading(true);



    loadAll()

      .catch((e) =>

        setMsg(e instanceof Error ? e.message : "Failed")

      )

      .finally(() => setLoading(false));

  }, []);



  // eslint-disable-next-line react-hooks/exhaustive-deps

  useEffect(() => {

    if (!classId) return;



    loadClass(classId).catch((e) =>

      setMsg(e instanceof Error ? e.message : "Failed")

    );

  }, [classId]);



  useEffect(() => {

    if (!dirty) return;



    const preventUnload = (event: BeforeUnloadEvent) => {

      event.preventDefault();

      event.returnValue = "";

    };



    window.addEventListener("beforeunload", preventUnload);



    return () => {

      window.removeEventListener("beforeunload", preventUnload);

    };

  }, [dirty]);



  async function act(fn: () => Promise<void>) {

    setMsg("");

    setBusy(true);



    try {

      await fn();

    } catch (e) {

      setMsg(e instanceof Error ? e.message : "Failed");

    } finally {

      setBusy(false);

    }

  }



  const className =

    classes.find((c) => c.id === classId)?.name ?? "";



  const rows: SubjectGroup[] = (() => {
    const groups = new Map<string, SubjectGroup>();
    for (const item of items) {
      const subject = subjects.find((s) => s.id === item.subject_id);
      if (!subject) continue;
      const key = subjectKey(subject.name);
      const group = groups.get(key) ?? { id: subject.id, name: subject.name.trim(), subjectIds: [] };
      if (!group.subjectIds.includes(subject.id)) group.subjectIds.push(subject.id);
      groups.set(key, group);
    }
    return Array.from(groups.values());
  })();

  const assignedNames = new Set(rows.map((subject) => subjectKey(subject.name)));
  const available = (() => {
    const seen = new Set<string>();
    return subjects.filter((subject) => {
      const key = subjectKey(subject.name);
      if (!key || assignedNames.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  })();



  // ======================================================

  // CLASS SWITCHING

  // ======================================================



  const changeClass = async (nextId: string) => {

    if (busy || loading || classLoading || nextId === classId) return;



    if (dirty) {

      setBusy(true);



      try {

        const confirmed = await ask({

          title: "Unsaved arrangement",

          message:

            "You have unsaved changes to the subject arrangement. Switch classes and discard these changes?",

          confirmText: "Discard changes",

          danger: true,

        });



        if (!confirmed) return;

      } finally {

        setBusy(false);

      }

    }



    setItems([]);

    setSavedItems([]);

    setLoadedClassId("");

    setEditId("");

    setAdds([]);

    setSel(new Set());

    setMsg("");

    setClassId(nextId);

  };



  // ======================================================

  // INSTANT LOCAL SUBJECT ARRANGEMENT

  // No API requests when pressing arrows.

  // ======================================================



  const move = (subjectId: string, dir: -1 | 1) => {
    if (locked || editId) return;
    setItems((current) => {
      const grouped = new Map<string, Item[]>();
      for (const item of current) {
        const subject = subjects.find((entry) => entry.id === item.subject_id);
        if (!subject) continue;
        const key = subjectKey(subject.name);
        const group = grouped.get(key) ?? [];
        group.push(item);
        grouped.set(key, group);
      }
      const groups = Array.from(grouped.values());
      const i = groups.findIndex((group) => group.some((item) => item.subject_id === subjectId));
      const j = i + dir;
      if (i < 0 || j < 0 || j >= groups.length) return current;
      [groups[i], groups[j]] = [groups[j], groups[i]];
      return groups.flat().map((item, index) => ({ ...item, position: index + 1 }));
    });
    setMsg("");
  };

  const saveArrangement = () =>

    act(async () => {

      if (!dirty || locked) return;



      const order = items.map((item) => item.subject_id);



      await post({

        action: "reorder",

        classId,

        order,

      });



      setSavedItems(items.map((item) => ({ ...item })));



      setMsg(

        `Subject arrangement for ${className} saved successfully.`

      );

    });



  const cancelArrangement = () =>

    act(async () => {

      if (!dirty) return;



      const confirmed = await ask({

        title: "Discard arrangement?",

        message:

          "Your unsaved changes will be discarded and the previously saved subject order will be restored.",

        confirmText: "Discard changes",

        danger: true,

      });



      if (!confirmed) return;



      setItems(savedItems.map((item) => ({ ...item })));

      setMsg("Previously saved arrangement restored.");

    });



  // ======================================================

  // REMOVE ONE SUBJECT

  // ======================================================



  const remove = (s: SubjectGroup) =>
    act(async () => {
      if (managementLocked) return;
      const confirmed = await ask({
        title: "Remove subject?",
        message: "Remove \"" + s.name + "\" from " + className + "?" +
          (s.subjectIds.length > 1 ? " This removes all " + s.subjectIds.length + " matching subject links from this class." : "") +
          " Existing saved scores are NOT deleted.",
        confirmText: "Remove",
        danger: true,
      });
      if (!confirmed) return;
      for (const subjectId of s.subjectIds) {
        await post({ action: "remove", classId, subjectId });
      }
      setSel((current) => {
        const next = new Set(current);
        for (const subjectId of s.subjectIds) next.delete(subjectId);
        return next;
      });
      await loadClass(classId);
      setMsg("\"" + s.name + "\" removed from " + className + ".");
    });

  // ======================================================
  
  // BULK REMOVAL  // ======================================================

  // BULK REMOVAL

  // ======================================================



  const toggleRow = (group: SubjectGroup) => {
    setSel((current) => {
      const next = new Set(current);
      const selected = group.subjectIds.every((id) => next.has(id));
      for (const id of group.subjectIds) {
        if (selected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const allRowsTicked =
    rows.length > 0 && rows.every((group) => group.subjectIds.every((id) => sel.has(id)));

  const toggleAllRows = () =>
    setSel(allRowsTicked ? new Set() : new Set(rows.flatMap((group) => group.subjectIds)));

  const removeSelected = () =>
    act(async () => {
      if (managementLocked) return;
      const chosen = rows.filter((group) => group.subjectIds.every((id) => sel.has(id)));
      if (!chosen.length) return;
      const names = chosen.map((group) => "\"" + group.name + "\"").join(", ");
      const ids = chosen.flatMap((group) => group.subjectIds);
      const confirmed = await ask({
        title: "Remove " + chosen.length + " selected subject" + (chosen.length === 1 ? "" : "s") + "?",
        message: "Remove " + names + " from " + className + "? Existing saved scores are NOT deleted.",
        confirmText: "Remove",
        danger: true,
      });
      if (!confirmed) return;
      try {
        for (const subjectId of ids) {
          await post({ action: "remove", classId, subjectId });
        }
      } finally {
        setSel(new Set());
        await loadClass(classId);
      }
      setMsg(chosen.length + " subject group(s) removed from " + className + ".");
    });

  // ======================================================

  // ADD EXISTING SUBJECTS  // ======================================================

  // ADD EXISTING SUBJECTS

  // ======================================================



  const toggleAdd = (id: string) =>

    setAdds((cur) =>

      cur.includes(id)

        ? cur.filter((x) => x !== id)

        : [...cur, id]

    );



  const addSelected = () =>

    act(async () => {

      if (managementLocked) return;



      const chosen = adds.filter((id) =>

        available.some((s) => s.id === id)

      );



      if (!chosen.length) return;



      try {

        for (const id of chosen) {

          await post({

            action: "add",

            classId,

            subjectId: id,

          });

        }

      } finally {

        setAdds([]);

        await loadClass(classId);

      }



      setMsg(

        `${chosen.length} subject${

          chosen.length === 1 ? "" : "s"

        } added to ${className}, in the order you ticked them.`

      );

    });



  // ======================================================

  // CREATE SUBJECT

  // ======================================================



  const addNew = () =>

    act(async () => {

      if (managementLocked || !newName.trim()) return;



      await post({

        action: "add",

        classId,

        newName: newName.trim(),

      });



      setNewName("");



      await loadAll();

      await loadClass(classId);



      setMsg("Subject added to the end of the list.");

    });



  // ======================================================

  // GLOBAL SUBJECT RENAMING

  // ======================================================



  const saveRename = (s: SubjectGroup) =>
    act(async () => {
      if (managementLocked) return;
      const name = editName.trim().replace(/\s+/g, " ");
      if (!name || name === s.name) return;
      const duplicateIds = subjects
        .filter((subject) => subjectKey(subject.name) === subjectKey(s.name))
        .map((subject) => subject.id);
      const previews = await Promise.all(duplicateIds.map(async (id) => {
        const response = await fetch("/api/admin/subjects?renamePreview=" + encodeURIComponent(id), { headers: h });
        const details = await response.json();
        if (!response.ok) throw new Error(details.error || "Could not verify affected classes.");
        return details.affectedClasses ?? [];
      }));
      const affected: string[] = Array.from(new Set(previews.flat()));
      const confirmed = await ask({
        title: "Rename subject globally?",
        message: "Change \"" + s.name + "\" to \"" + name + "\" in " + affected.length + " class(es): " + (affected.join(", ") || "none currently") + ". Existing scores and assignments remain linked to their original subject records.",
        confirmText: "Rename everywhere",
      });
      if (!confirmed) return;
      await post({ action: "renameMany", subjectIds: duplicateIds, expectedName: s.name, name });
      setEditId("");
      await loadAll();
      await loadClass(classId);
      setMsg("Renamed to \"" + name + "\" across " + affected.length + " class(es). Existing scores remain linked.");
    });

  const destinations = classes.filter(c => c.id !== classId);

  function openCopy() {
    if (managementLocked || editId || !items.length) return;
    setTargets([]);
    setCopyError("");
    setCopyResult("");
    setCopyOpen(true);
  }

  async function applyCopy() {
    if (managementLocked || !targets.length || editId) return;
    setBusy(true);
    setCopyError("");
    try {
      // Close the native modal before opening the existing DKPS confirmation.
      copyDialog.current?.close();
      const confirmed = await ask({
        title: "Copy subject arrangement?",
        message: `Copy the saved order from ${className} to ${destinations.filter(c => targets.includes(c.id)).map(c => c.name).join(", ")}? Matching subjects will be reordered. Other subjects will be retained.`,
        confirmText: "Apply arrangement",
      });
      if (!confirmed) return;
      const result = await post({ action: "copyArrangement", sourceClassId: classId, targetClassIds: targets });
      const summary = `${result.updatedClasses} updated, ${result.unchangedClasses} unchanged, ${result.skippedClasses} skipped.`;
      const details = Array.isArray(result.results) ? result.results.map((r: {classId: string; status: string; reason?: string}) => `${classes.find(c => c.id === r.classId)?.name ?? r.classId}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`).join("; ") : "";
      setCopyResult(`${summary} ${details}`);
      setMsg(`Copy arrangement completed. ${summary}`);
    } catch (e) {
      setCopyError(e instanceof Error ? e.message : "Copy failed.");
    } finally {
      setBusy(false);
      if (copyDialog.current && !copyDialog.current.open) copyDialog.current.showModal();
    }
  }

  return (

    <div className="adm subject-admin">
      <dialog ref={copyDialog} className="subject-copy-dialog" aria-labelledby="subject-copy-title" onCancel={e => { e.preventDefault(); if (!busy) setCopyOpen(false); }}>
        <h2 id="subject-copy-title">Copy Subject Arrangement</h2>
        <p>Copy the saved arrangement from <strong>{className}</strong> to other classes.</p>
        {copyResult ? <>
          <p role="status" className="subject-copy-result">{copyResult}</p>
          <button type="button" className="subject-admin__button subject-admin__button--primary" onClick={() => setCopyOpen(false)}>Done</button>
        </> : <>
          <div className="subject-copy-heading">
            <strong>Destination classes</strong>
            <button type="button" className="subject-admin__button subject-admin__button--light" disabled={busy || !destinations.length} onClick={() => setTargets(targets.length === destinations.length ? [] : destinations.map(c => c.id))}>{targets.length === destinations.length && destinations.length > 0 ? "Deselect all" : "Select all"}</button>
          </div>
          <div className="subject-copy-list">
            {destinations.map(c => <label key={c.id} className="subject-admin__available-item">
              <input type="checkbox" checked={targets.includes(c.id)} disabled={busy} onChange={() => setTargets(current => current.includes(c.id) ? current.filter(id => id !== c.id) : [...current, c.id])}/>
              <span>{c.name}</span>
            </label>)}
          </div>
          <p>Only matching subjects will be reordered. Destination-specific subjects stay at the end in their existing relative order.</p>
          {copyError && <p role="alert" className="subject-copy-error">{copyError}</p>}
          <div className="subject-copy-heading"><strong>{targets.length} classes selected</strong></div>
          <div className="subject-copy-actions">
            <button type="button" className="subject-admin__button subject-admin__button--light" disabled={busy} onClick={() => setCopyOpen(false)}>Cancel</button>
            <button type="button" className="subject-admin__button subject-admin__button--primary" disabled={busy || !targets.length} onClick={applyCopy}>{busy ? "Applying..." : "Apply Arrangement"}</button>
          </div>
        </>}
      </dialog>

      <div className="subject-admin__hero">

        <div

          className="subject-admin__hero-icon"

          aria-hidden="true"

        >

          ▤

        </div>



        <div>

          <span className="subject-admin__eyebrow">

            ACADEMIC MANAGEMENT

          </span>



          <h1>Class Subjects</h1>



          <p>

            Manage class subjects, arrange their order and rename

            subjects across the school.

          </p>

        </div>

      </div>



      {msg && (

        <p className="subject-admin__notice" role="status">

          {msg}

        </p>

      )}



      {loading ? (

        <div className="subject-admin__empty">

          Loading classes and subjects...

        </div>

      ) : classes.length === 0 ? (

        <div className="subject-admin__empty">

          No classes are available yet.

        </div>

      ) : (

        <>

          <section className="subject-admin__section">

            <div className="subject-admin__section-heading">

              <div>

                <h2>Choose a class</h2>

                <p>

                  Select the class whose subject list you want to

                  manage.

                </p>

              </div>



              <span className="subject-admin__count">

                {classLoading ? "Loading..." : `${rows.length} subjects`}

              </span>

            </div>



            <label

              className="subject-admin__field-label"

              htmlFor="subject-class"

            >

              Class

            </label>



            <select

              id="subject-class"

              value={classId}

              disabled={busy || classLoading}

              onChange={(e) => changeClass(e.target.value)}

            >

              {classes.map((c) => (

                <option key={c.id} value={c.id}>

                  {c.name}

                </option>

              ))}

            </select>

          </section>



          {classLoading ? (

            <div className="subject-admin__empty">

              Loading subjects for {className}...

            </div>

          ) : loadedClassId !== classId ? (

            <div className="subject-admin__empty">

              <p>Unable to load this class.</p>



              <button

                type="button"

                className="subject-admin__button subject-admin__button--primary"

                disabled={busy}

                onClick={() => act(() => loadClass(classId))}

              >

                Try again

              </button>

            </div>

          ) : (

            <>

              <section className="subject-admin__section">

                <div className="subject-admin__section-heading">

                  <div>

                    <h2>Subjects in {className}</h2>



                    <p>

                      Move subjects into your preferred order,

                      then save the arrangement.

                    </p>

                  </div>

                </div>



                {rows.length === 0 ? (

                  <div className="subject-admin__empty">

                    No subjects have been assigned to this class.

                  </div>

                ) : (

                  <>

                    <div

                      className={`subject-admin__arrangement ${

                        dirty

                          ? "subject-admin__arrangement--dirty"

                          : ""

                      }`}

                    >

                      <div className="subject-admin__arrangement-info">

                        <span

                          className="subject-admin__status-dot"

                          aria-hidden="true"

                        />



                        <div aria-live="polite">

                          <strong>

                            {dirty

                              ? "Unsaved arrangement"

                              : "Arrangement saved"}

                          </strong>



                          <small>

                            {dirty

                              ? "Save your changes before managing other subjects."

                              : "Use the arrows to change subject positions."}

                          </small>

                        </div>

                      </div>



                      <div className="subject-admin__arrangement-actions">

                        <button

                          type="button"

                          className="subject-admin__button subject-admin__button--light"

                          disabled={locked || !dirty}

                          onClick={cancelArrangement}

                        >

                          Cancel

                        </button>



                        <button

                          type="button"

                          className="subject-admin__button subject-admin__button--primary"

                          disabled={locked || !dirty}

                          onClick={saveArrangement}

                        >

                          {busy && dirty

                            ? "Working..."

                            : "Save arrangement"}

                        </button>

                      </div>

                    </div>



                    <button type="button" className="subject-admin__button subject-admin__button--light subject-copy-trigger" disabled={managementLocked || !!editId || classes.length < 2} onClick={openCopy}>Copy Arrangement</button>

                    <div className="subject-admin__toolbar">

                      <label className="subject-admin__select-all">

                        <input

                          type="checkbox"

                          checked={allRowsTicked}

                          disabled={managementLocked}

                          onChange={toggleAllRows}

                        />



                        Select all

                      </label>



                      <span className="subject-admin__selection">

                        {rows.filter((group) => group.subjectIds.every((id) => sel.has(id))).length} selected

                      </span>



                      <button

                        type="button"

                        className="subject-admin__button subject-admin__button--danger"

                        disabled={

                          managementLocked || sel.size === 0

                        }

                        onClick={removeSelected}

                      >

                        Remove selected

                      </button>

                    </div>



                    <div className="subject-admin__rows">

                      {rows.map((s, i) => (

                        <article

                          className="subject-admin__subject"

                          key={s.id}

                        >

                          <div className="subject-admin__subject-main">

                            <input

                              type="checkbox"

                              checked={s.subjectIds.every((id) => sel.has(id))}

                              disabled={managementLocked}

                              onChange={() => toggleRow(s)}

                              aria-label={`Select ${s.name}`}

                            />



                            <span className="subject-admin__position">

                              {i + 1}

                            </span>



                            <div className="subject-admin__subject-content">

                              {editId === s.id ? (

                                <div className="subject-admin__rename">

                                  <label htmlFor={`rename-${s.id}`}>

                                    Rename subject globally

                                  </label>



                                  <input

                                    id={`rename-${s.id}`}

                                    value={editName}

                                    disabled={managementLocked}

                                    maxLength={120}

                                    onChange={(e) =>

                                      setEditName(e.target.value)

                                    }

                                  />



                                  <small>

                                    All classes using this subject

                                    will see the new name. You will

                                    review the affected classes

                                    before confirming.

                                  </small>



                                  <div className="subject-admin__rename-actions">

                                    <button

                                      type="button"

                                      className="subject-admin__button subject-admin__button--primary"

                                      disabled={

                                        managementLocked ||

                                        !editName.trim() ||

                                        editName.trim() === s.name

                                      }

                                      onClick={() => saveRename(s)}

                                    >

                                      {busy

                                        ? "Working..."

                                        : "Review & rename"}

                                    </button>



                                    <button

                                      type="button"

                                      className="subject-admin__button subject-admin__button--light"

                                      disabled={busy}

                                      onClick={() => setEditId("")}

                                    >

                                      Cancel

                                    </button>

                                  </div>

                                </div>

                              ) : (
                                <>
                                  <strong>{s.name}</strong>
                                  {s.subjectIds.length > 1 && <small>{s.subjectIds.length} matching records grouped together</small>}
                                </>
                              )}

                            </div>

                          </div>



                          <div className="subject-admin__actions">

                            <div className="subject-admin__move">

                              <button

                                type="button"

                                className="subject-admin__icon-button"

                                disabled={

                                  locked || !!editId || i === 0

                                }

                                aria-label={`Move ${s.name} up`}

                                title="Move up"

                                onClick={() => move(s.id, -1)}

                              >

                                ↑

                              </button>



                              <button

                                type="button"

                                className="subject-admin__icon-button"

                                disabled={

                                  locked ||

                                  !!editId ||

                                  i === rows.length - 1

                                }

                                aria-label={`Move ${s.name} down`}

                                title="Move down"

                                onClick={() => move(s.id, 1)}

                              >

                                ↓

                              </button>

                            </div>



                            <button

                              type="button"

                              className="subject-admin__button subject-admin__button--rename"

                              disabled={managementLocked}

                              onClick={() => {

                                setEditId(

                                  editId === s.id ? "" : s.id

                                );



                                setEditName(s.name);

                              }}

                            >

                              Rename

                            </button>



                            <button

                              type="button"

                              className="subject-admin__button subject-admin__button--remove"

                              disabled={managementLocked}

                              onClick={() => remove(s)}

                            >

                              Remove

                            </button>

                          </div>

                        </article>

                      ))}

                    </div>



                    {dirty && (

                      <div className="subject-admin__save-footer">

                        <div>

                          <strong>Ready to save?</strong>

                          <small>

                            Apply the new order to {className}.

                          </small>

                        </div>



                        <div className="subject-admin__arrangement-actions">

                          <button

                            type="button"

                            className="subject-admin__button subject-admin__button--light"

                            disabled={locked}

                            onClick={cancelArrangement}

                          >

                            Cancel

                          </button>



                          <button

                            type="button"

                            className="subject-admin__button subject-admin__button--primary"

                            disabled={locked}

                            onClick={saveArrangement}

                          >

                            {busy

                              ? "Working..."

                              : "Save arrangement"}

                          </button>

                        </div>

                      </div>

                    )}

                  </>

                )}

              </section>



              <section className="subject-admin__section">

                <div className="subject-admin__section-heading">

                  <div>

                    <h2>Add existing subjects</h2>



                    <p>

                      Select subjects to add to {className}. They

                      will be added in the order selected.

                    </p>

                  </div>



                  {adds.length > 0 && (

                    <span className="subject-admin__count">

                      {adds.length} chosen

                    </span>

                  )}

                </div>



                {dirty && (

                  <p className="subject-admin__lock-notice">

                    Save or cancel your arrangement to add subjects.

                  </p>

                )}



                {available.length === 0 ? (

                  <div className="subject-admin__empty">

                    All existing subjects are already assigned to

                    this class.

                  </div>

                ) : (

                  <>

                    <div className="subject-admin__available">

                      {available.map((s) => {

                        const at = adds.indexOf(s.id);



                        return (

                          <label

                            className="subject-admin__available-item"

                            key={s.id}

                          >

                            <input

                              type="checkbox"

                              disabled={managementLocked}

                              checked={at >= 0}

                              onChange={() => toggleAdd(s.id)}

                            />



                            <span>{s.name}</span>



                            {at >= 0 && <em>#{at + 1}</em>}

                          </label>

                        );

                      })}

                    </div>



                    <div className="subject-admin__footer-actions">

                      <button

                        type="button"

                        className="subject-admin__button subject-admin__button--primary"

                        disabled={

                          managementLocked || adds.length === 0

                        }

                        onClick={addSelected}

                      >

                        Add {adds.length || ""} selected

                      </button>



                      <button

                        type="button"

                        className="subject-admin__button subject-admin__button--light"

                        disabled={

                          managementLocked || adds.length === 0

                        }

                        onClick={() => setAdds([])}

                      >

                        Clear selection

                      </button>

                    </div>

                  </>

                )}

              </section>



              <section className="subject-admin__section">

                <div className="subject-admin__section-heading">

                  <div>

                    <h2>Create a new subject</h2>



                    <p>

                      Create a subject and add it to the end of{" "}

                      {className}&apos;s list.

                    </p>

                  </div>

                </div>



                <div className="subject-admin__create">

                  <div>

                    <label

                      className="subject-admin__field-label"

                      htmlFor="new-subject-name"

                    >

                      Subject name

                    </label>



                    <input

                      id="new-subject-name"

                      placeholder="e.g. Digital Technology"

                      value={newName}

                      disabled={managementLocked}

                      onChange={(e) => setNewName(e.target.value)}

                    />

                  </div>



                  <button

                    type="button"

                    className="subject-admin__button subject-admin__button--primary"

                    disabled={

                      managementLocked || !newName.trim()

                    }

                    onClick={addNew}

                  >

                    Create & add

                  </button>

                </div>



                <p className="subject-admin__footnote">

                  Removing a subject from a class does not delete

                  its saved scores or previously published

                  results. Global renaming preserves the subject

                  ID and existing assignments.

                </p>

              </section>

            </>

          )}

        </>

      )}

    </div>

  );

}
