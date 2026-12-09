// Fail-closed gate for the worker claim endpoint. Pure: no database, no crypto.
// The portal address and the decrypted credential leave the server only when
// every rule here passes; otherwise the single claimed job is quarantined as a
// technical failure (never a "rate not found" business outcome) and is not billed.
import { campaignBlockReason } from "./connectionTest";
import type { ResultCode, TechnicalErrorCode } from "./types";

export type ClaimBlockCode =
  | "CONNECTION_MISSING"
  | "TENANT_MISMATCH"
  | "CONNECTION_DISABLED"
  | "PORTAL_NOT_HOMOLOGATED";

export interface ClaimJobRef {
  id: string;
  client_tenant_id: string;
  campaign_id: string;
  check_id: string;
  portal_connection_id: string | null;
}
export interface ClaimCheckRef {
  id: string;
  client_tenant_id: string;
  campaign_id: string;
}
export interface ClaimConnectionRef {
  id: string;
  client_tenant_id: string;
  status: string;
  portal_adapter_key: string;
  base_url: string;
}

const MESSAGES: Record<ClaimBlockCode, string> = {
  CONNECTION_MISSING: "Conexão de portal não encontrada para esta verificação.",
  TENANT_MISMATCH: "A conexão de portal não pertence ao cliente desta verificação.",
  CONNECTION_DISABLED: "A conexão de portal está desativada.",
  PORTAL_NOT_HOMOLOGATED: "O portal desta conexão não está homologado para auditoria automática.",
};

/**
 * Evaluated against the connection as it is NOW, so a job queued before the
 * connection was edited, disabled or re-pointed is judged by its current state.
 * Returns null when delivery is allowed.
 */
export function claimBlock(
  job: ClaimJobRef,
  check: ClaimCheckRef,
  conn: ClaimConnectionRef | null,
): ClaimBlockCode | null {
  if (!conn || !job.portal_connection_id || conn.id !== job.portal_connection_id) {
    return "CONNECTION_MISSING";
  }
  if (
    !job.client_tenant_id ||
    conn.client_tenant_id !== job.client_tenant_id ||
    check.client_tenant_id !== job.client_tenant_id ||
    check.id !== job.check_id ||
    check.campaign_id !== job.campaign_id
  ) {
    return "TENANT_MISMATCH";
  }
  if (conn.status === "disabled") return "CONNECTION_DISABLED";
  if (campaignBlockReason({ adapterKey: conn.portal_adapter_key, baseUrl: conn.base_url })) {
    return "PORTAL_NOT_HOMOLOGATED";
  }
  return null;
}

export interface ClaimQuarantine {
  jobLastError: string;
  resultCode: ResultCode;
  errorCode: TechnicalErrorCode;
  summary: string;
  billable: false;
  usageReason: string;
}

/** Records for a blocked job. Contains no address, username, password or token. */
export function quarantineFor(code: ClaimBlockCode): ClaimQuarantine {
  return {
    jobLastError: `claim_blocked_${code.toLowerCase()}`,
    resultCode: "AUTOMATION_ERROR",
    errorCode: "UNKNOWN_ERROR",
    summary: `Falha técnica: verificação não executada. ${MESSAGES[code]}`,
    billable: false,
    usageReason: `non_billable_claim_blocked_${code.toLowerCase()}`,
  };
}

export type ClaimDecision<C> =
  | { deliver: true; credential: C | null }
  | { deliver: false; code: ClaimBlockCode; quarantine: ClaimQuarantine };

/** The credential loader (decrypt) runs only after the gate has passed. */
export async function decideClaim<C>(
  job: ClaimJobRef,
  check: ClaimCheckRef,
  conn: ClaimConnectionRef | null,
  loadCredential: () => Promise<C | null>,
): Promise<ClaimDecision<C>> {
  const code = claimBlock(job, check, conn);
  if (code) return { deliver: false, code, quarantine: quarantineFor(code) };
  return { deliver: true, credential: await loadCredential() };
}
