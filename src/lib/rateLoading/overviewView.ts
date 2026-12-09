// Pure presentation rules for the Rate Audit overview. No I/O.
// "Sem dados" (null) is returned whenever there is nothing measured, so the UI
// never shows a fictitious 0% / 0 as if an audit had happened.

export interface OverviewInput {
  totalChecks: number;
  hotelsChecked: number;
  completedBusinessChecks: number;
  loadedCorrectly: number;
  loadedWithMismatch: number;
  notLoaded: number;
  needsReview: number;
  portalErrors: number;
  compliance: number;
}

export interface OverviewView {
  /** True once at least one check returned a result (business or technical). */
  hasChecks: boolean;
  /** Passes / completed business checks. Null when no business check has completed. */
  compliancePct: number | null;
  /** Hotels verified / eligible hotels. Null when there is no eligible hotel. Never derived from compliance. */
  coveragePct: number | null;
  hotelsVerified: number;
  eligibleHotels: number | null;
  mismatches: number | null;
  notLoaded: number | null;
  technicalErrors: number | null;
  manualReview: number | null;
}

export function summarizeOverview(
  overview: OverviewInput | null | undefined,
  eligibleHotels: number | null | undefined,
): OverviewView {
  const eligible =
    typeof eligibleHotels === "number" && eligibleHotels >= 0 ? eligibleHotels : null;
  // A created-but-never-executed check has no result yet, so it is not "0 divergências".
  const hasChecks = !!overview && overview.completedBusinessChecks + overview.portalErrors > 0;
  const verified = overview?.hotelsChecked ?? 0;
  const coveragePct =
    eligible === null || eligible === 0
      ? null
      : Math.min(100, (Math.min(verified, eligible) / eligible) * 100);
  const count = (n: number | undefined) => (hasChecks ? (n ?? 0) : null);
  return {
    hasChecks,
    compliancePct:
      overview && overview.completedBusinessChecks > 0
        ? (overview.loadedCorrectly / overview.completedBusinessChecks) * 100
        : null,
    coveragePct,
    hotelsVerified: verified,
    eligibleHotels: eligible,
    mismatches: count(overview?.loadedWithMismatch),
    notLoaded: count(overview?.notLoaded),
    technicalErrors: count(overview?.portalErrors),
    manualReview: count(overview?.needsReview),
  };
}

export const NO_DATA = "Sem dados";

export function formatPct(v: number | null): string {
  return v === null ? NO_DATA : `${Math.round(v)}%`;
}

export function formatCount(v: number | null): string {
  return v === null ? NO_DATA : String(v);
}
