/**
 * Whether a PR's latest commit has a Revision that passed its Check.
 * No Revisions exist yet, so every PR is Not yet explained.
 */
export type ExplanationStatus = { state: "not-yet-explained" };

export const NOT_YET_EXPLAINED: ExplanationStatus = { state: "not-yet-explained" };
