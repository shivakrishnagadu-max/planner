/** Version of the Terms of Service / Privacy Policy a user must accept before entering Dayvune. */
// 2026-12-28.1: the privacy-choices-on-by-default wording changed after some
// existing users had already accepted 2026-12-28, so the version is bumped to
// make them re-accept once; that acceptance is what turns the choices on.
export const LEGAL_VERSION = '2026-12-28.1';
export const LEGAL_EFFECTIVE_DATE = '28 December 2026';

/**
 * Versions whose acceptance counts as accepting the current Terms. '2026-12-28'
 * is the same effective Terms as '2026-12-28.1' (only the privacy-choices
 * wording was clarified); users who agreed to it — including while web/API
 * deploys were briefly on different versions — must not be asked again on
 * every login. Their stored version is silently upgraded to LEGAL_VERSION
 * (which also turns the Privacy choices on, as the .1 wording states).
 */
export const ACCEPTED_LEGAL_VERSIONS: readonly string[] = [LEGAL_VERSION, '2026-12-28'];
export const isAcceptedLegalVersion = (v: string | null | undefined): boolean =>
  !!v && ACCEPTED_LEGAL_VERSIONS.includes(v);
