/** Full and legacy result rows keep the old lock; malformed partial rows fail closed. */
export type PublicationLocks = { published: string[]; publishedSubjects?: Record<string, string[]> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function buildPublicationLocks(rows: unknown): PublicationLocks {
    if (!Array.isArray(rows)) throw Error("Could not verify published scores.");
    const published = new Set<string>();
    const subjects: Record<string, string[]> = Object.create(null);
    const full = new Set<string>();
    for (const row of rows) {
        if (!row || typeof row.login_id !== "string" || !row.login_id) throw Error("Invalid published score lock.");
        const login = row.login_id as string;
        // Duplicate snapshots are ambiguous and must not unlock any subject.
        if (published.has(login)) { full.add(login); delete subjects[login]; }
        published.add(login);
        if (full.has(login)) continue;
        if (row.dkps_is_partial !== true || !Array.isArray(row.subjects) || !row.subjects.length) { full.add(login); continue; }
        const ids: string[] = [];
        for (const item of row.subjects) {
            if (!item || typeof item.subject_id !== "string" || !uuid.test(item.subject_id)) { full.add(login); break; }
            ids.push(item.subject_id.toLowerCase());
        }
        if (new Set(ids).size !== ids.length) full.add(login);
        if (!full.has(login)) subjects[login] = ids;
    }
    return { published: [...published], publishedSubjects: subjects };
}
export function isPublishedSubject(locks: PublicationLocks | null | undefined, login: string, subject: string): boolean {
    if (!locks?.published.includes(login)) return false;
    const map = locks.publishedSubjects;
    if (!map || !Object.prototype.hasOwnProperty.call(map, login)) return true;
    const ids = map[login];
    if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== "string" || !uuid.test(id)) || new Set(ids.map(id=>id.toLowerCase())).size !== ids.length || !uuid.test(subject)) return true;
    return ids.some(id => id.toLowerCase() === subject.toLowerCase());
}
