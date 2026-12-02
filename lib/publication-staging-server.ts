// Explicitly opt in on a disposable staging environment after installing the staging SQL.
export const partialPublicationEnabled = () => process.env.DKPS_PARTIAL_PUBLICATION_STAGING === "true";
export const publicationLockColumns = () => partialPublicationEnabled() ? "login_id,dkps_is_partial,subjects" : "login_id";
export type PublicationResultRow = { login_id: string; dkps_is_partial?: boolean; subjects?: unknown };
