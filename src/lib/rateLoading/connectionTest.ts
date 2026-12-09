// Connection support diagnostics for Rate Audit portal connections.
// Pure classification + a DB-injected service so the "Testar conexão" action
// can never report a queue, a login or a valid credential that did not happen.
// Nothing here reads credentials; URLs are reduced to a safe display form.

import { getAdapter } from "./adapters";

// ------------------------------------------------------------ URL safety

const SENSITIVE_PARAM =
  /^(code|state|nonce|session|sessionid|session_id|sid|auth|authkey|sig|signature|ticket|key|apikey|api_key|password|pwd|otp|jwt|saml\w*|\w*token\w*)$/i;

export interface PortalUrlInfo {
  valid: boolean;
  /** Safe to render/return: never carries query, fragment or user info. */
  display: string;
  host: string | null;
  /** Names (never values) of authentication-like parameters found. */
  sensitiveParams: string[];
  hasEmbeddedCredentials: boolean;
  /** True when the saved address is a one-off login link, not a stable address. */
  temporaryLink: boolean;
}

function paramNames(raw: string): string[] {
  const names: string[] = [];
  for (const part of raw.replace(/^[?#]/, "").split(/[&;]/)) {
    const name = part.split("=")[0]?.trim();
    if (name) names.push(name);
  }
  return names;
}

export function inspectPortalUrl(raw: string | null | undefined): PortalUrlInfo {
  let url: URL;
  try {
    url = new URL((raw ?? "").trim());
  } catch {
    return {
      valid: false,
      display: "endereço inválido",
      host: null,
      sensitiveParams: [],
      hasEmbeddedCredentials: false,
      temporaryLink: false,
    };
  }
  const found = new Set<string>();
  for (const n of [...paramNames(url.search), ...paramNames(url.hash)]) {
    let name = n;
    try {
      name = decodeURIComponent(n);
    } catch {
      /* keep raw name */
    }
    if (SENSITIVE_PARAM.test(name)) found.add(name.toLowerCase().slice(0, 40));
  }
  const hasEmbeddedCredentials = url.username !== "" || url.password !== "";
  const sensitiveParams = [...found].sort();
  const temporaryLink = sensitiveParams.length > 0 || hasEmbeddedCredentials;
  const path = url.pathname.replace(/\/+$/, "");
  return {
    valid: true,
    // A temporary link may carry secrets in the path as well: show the origin only.
    display: temporaryLink ? url.origin : `${url.origin}${path}`,
    host: url.hostname.toLowerCase(),
    sensitiveParams,
    hasEmbeddedCredentials,
    temporaryLink,
  };
}

/** Message for a new/edited address, or null when it is acceptable. */
export function sensitiveUrlError(raw: string): string | null {
  const info = inspectPortalUrl(raw);
  if (!info.valid || !info.temporaryLink) return null;
  if (info.hasEmbeddedCredentials)
    return "O endereço não pode conter usuário ou senha. Informe apenas o endereço estável do portal (ex.: https://portal.exemplo.com).";
  return `Este endereço é um link temporário de login (parâmetro ${info.sensitiveParams.join(", ")}). Ele expira e não pode ser salvo. Informe o endereço estável do portal, sem nada depois de “?” (ex.: https://portal.exemplo.com).`;
}

// --------------------------------------------------------- classification

export type PortalFamily = "mock" | "booking" | "infotravel" | "unknown";
export type SupportLevel =
  | "TEST_ONLY"
  | "UNSUPPORTED"
  | "POC_CAMPAIGN_ONLY"
  | "UNKNOWN_COMPATIBILITY";

export interface ConnectionSupport {
  family: PortalFamily;
  level: SupportLevel;
  label: string;
  detail: string;
  /** A real login-only test exists for this connection today. Currently never true. */
  loginTestAvailable: boolean;
  /** The audit robot may be pointed at this portal. */
  campaignAllowed: boolean;
}

const BOOKING_HOST = /(^|\.)booking\.com$/;

/**
 * Catalog of hosts where the Infotravel pilot flow was actually exercised.
 * Exact match only: a hostname that merely contains "infotravel", or another
 * subdomain, is NOT homologated. No other Infotravel/white-label domain has been
 * verified yet; add a host here only after a supervised run against it.
 */
export const INFOTRAVEL_HOMOLOGATED_HOSTS: readonly string[] = ["integrador.infotravel.com.br"];

export function portalFamily(adapterKey: string, host: string | null): PortalFamily {
  if (getAdapter(adapterKey)?.testOnly) return "mock";
  if (!host) return "unknown";
  if (BOOKING_HOST.test(host)) return "booking";
  if (adapterKey === "generic-obt" && INFOTRAVEL_HOMOLOGATED_HOSTS.includes(host))
    return "infotravel";
  return "unknown";
}

export function classifyConnection(input: {
  adapterKey: string;
  baseUrl: string;
}): ConnectionSupport {
  const family = portalFamily(input.adapterKey, inspectPortalUrl(input.baseUrl).host);
  if (family === "mock")
    return {
      family,
      level: "TEST_ONLY",
      label: "Portal de testes",
      detail: "Simulador interno. Não acessa nenhum portal real e não serve como evidência.",
      loginTestAvailable: false,
      campaignAllowed: true,
    };
  if (family === "booking")
    return {
      family,
      level: "UNSUPPORTED",
      label: "Portal sem adaptador",
      detail:
        "Não existe adaptador operacional para a Booking.com. O adaptador “OBT genérico” hoje só executa o fluxo piloto da Infotravel e não deve ser usado na Booking.com.",
      loginTestAvailable: false,
      campaignAllowed: false,
    };
  if (family === "infotravel")
    return {
      family,
      level: "POC_CAMPAIGN_ONLY",
      label: "Piloto Infotravel",
      detail:
        "O robô externo executa apenas verificações de tarifa de campanhas na Infotravel. Ainda não existe teste isolado de login.",
      loginTestAvailable: false,
      campaignAllowed: true,
    };
  return {
    family,
    level: "UNKNOWN_COMPATIBILITY",
    label: "Compatibilidade não comprovada",
    detail:
      "O adaptador “OBT genérico” hoje só implementa o fluxo piloto da Infotravel. Não há comprovação de que funcione neste portal.",
    loginTestAvailable: false,
    campaignAllowed: false,
  };
}

/** Why the audit robot must not be pointed at this connection, or null when allowed. Fail-closed. */
export function campaignBlockReason(input: { adapterKey: string; baseUrl: string }): string | null {
  const support = classifyConnection(input);
  return support.campaignAllowed
    ? null
    : `Esta conexão não pode ser usada em campanhas. ${support.detail}`;
}

/** Connections offered in "Nova campanha". */
export function isCampaignSelectable(c: {
  hasCredential: boolean;
  status: string;
  support: Pick<ConnectionSupport, "campaignAllowed">;
}): boolean {
  return c.hasCredential && c.status !== "disabled" && c.support.campaignAllowed === true;
}

// ------------------------------------------------------------- diagnosis

export type ConnectionTestCode =
  | "CONNECTION_DISABLED"
  | "CREDENTIAL_MISSING"
  | "INVALID_URL"
  | "TEST_PORTAL_ONLY"
  | "PORTAL_NOT_SUPPORTED"
  | "PORTAL_COMPATIBILITY_UNKNOWN"
  | "AUTOMATION_NOT_CONFIGURED";

export interface ConnectionTestResult {
  /** No login attempt exists yet, so this is the only possible outcome. */
  status: "NOT_EXECUTED";
  code: ConnectionTestCode;
  title: string;
  message: string;
  warnings: string[];
  nextSteps: string[];
  canRetry: boolean;
  /** True only when a browser really attempted to sign in. */
  authActuallyTested: false;
  /** True only when a real job exists for a worker to pick up. */
  jobCreated: false;
  checkedAt: string;
}

export interface DiagnoseInput {
  adapterKey: string;
  baseUrl: string;
  status: string;
  hasCredential: boolean;
  /** Whether the external audit robot has a token configured (presence only). */
  executorConfigured: boolean;
  now?: Date;
}

const TEMP_LINK_WARNING =
  "O endereço salvo é um link temporário de login, que expira. Edite a conexão e informe o endereço estável do portal.";

export function diagnoseConnectionTest(input: DiagnoseInput): ConnectionTestResult {
  const url = inspectPortalUrl(input.baseUrl);
  const support = classifyConnection(input);
  const warnings = url.temporaryLink ? [TEMP_LINK_WARNING] : [];
  const make = (
    code: ConnectionTestCode,
    title: string,
    message: string,
    nextSteps: string[],
    canRetry: boolean,
  ): ConnectionTestResult => ({
    status: "NOT_EXECUTED",
    code,
    title,
    message,
    warnings,
    nextSteps,
    canRetry,
    authActuallyTested: false,
    jobCreated: false,
    checkedAt: (input.now ?? new Date()).toISOString(),
  });

  if (input.status === "disabled")
    return make(
      "CONNECTION_DISABLED",
      "Conexão desativada",
      "Esta conexão está desativada; nada foi testado.",
      ["Cadastre uma nova conexão para este portal."],
      false,
    );
  if (!url.valid)
    return make(
      "INVALID_URL",
      "Endereço inválido",
      "O endereço salvo não é válido; nada foi testado.",
      ["Edite a conexão e informe o endereço estável do portal, começando por https://"],
      true,
    );
  if (!input.hasCredential)
    return make(
      "CREDENTIAL_MISSING",
      "Sem credencial",
      "Nenhuma credencial foi armazenada; nada foi testado.",
      ["Defina a credencial autorizada pelo cliente."],
      true,
    );

  const notTested =
    "A credencial está armazenada, mas nenhum login foi tentado — isto não indica senha errada.";

  if (support.level === "TEST_ONLY")
    return make(
      "TEST_PORTAL_ONLY",
      "Portal de testes",
      `${support.detail} ${notTested}`,
      ["Para auditar de verdade, cadastre o portal real do cliente."],
      false,
    );
  if (support.level === "UNSUPPORTED")
    return make(
      "PORTAL_NOT_SUPPORTED",
      "Portal ainda não suportado",
      `${support.detail} ${notTested}`,
      [
        "Confirme se a Booking.com é mesmo o portal de reservas corporativo (OBT) deste cliente; normalmente não é.",
        "Se for, é preciso desenvolver e homologar um adaptador somente leitura para a Booking.com antes de qualquer teste.",
        "Campanhas de auditoria ficam bloqueadas para esta conexão até lá.",
      ],
      false,
    );
  if (support.level === "UNKNOWN_COMPATIBILITY")
    return make(
      "PORTAL_COMPATIBILITY_UNKNOWN",
      "Compatibilidade não comprovada",
      `${support.detail} ${notTested}`,
      [
        "Confirme com a Travel Academy se este portal usa a plataforma Infotravel.",
        "Caso contrário, é preciso um adaptador próprio para este portal.",
        "Campanhas de auditoria ficam bloqueadas para esta conexão até o domínio ser homologado.",
      ],
      false,
    );

  return make(
    "AUTOMATION_NOT_CONFIGURED",
    "Teste de login indisponível",
    `${
      input.executorConfigured
        ? "O robô externo está configurado, mas só executa verificações de tarifa de campanhas; ainda não existe teste isolado de login."
        : "O robô externo de auditoria não está configurado neste ambiente e não existe teste isolado de login."
    } ${notTested}`,
    [
      "O acesso só é comprovado quando uma verificação de campanha é executada pelo robô externo.",
      "Acompanhe o resultado da primeira verificação na aba de campanhas.",
    ],
    false,
  );
}

// ----------------------------------------------------------- UI helpers

const TEST_STATUS_LABELS: Record<string, string> = {
  PENDING: "Sem execução confirmada — nenhum teste foi realmente executado",
  CONNECTION_DISABLED: "Conexão desativada",
  CREDENTIAL_MISSING: "Sem credencial",
  INVALID_URL: "Endereço inválido",
  TEST_PORTAL_ONLY: "Portal de testes — sem acesso real",
  PORTAL_NOT_SUPPORTED: "Portal ainda não suportado — login não testado",
  PORTAL_COMPATIBILITY_UNKNOWN: "Compatibilidade não comprovada — login não testado",
  AUTOMATION_NOT_CONFIGURED: "Teste de login indisponível — login não testado",
  VERIFIED: "Login comprovado",
  NEEDS_HUMAN_ACTION:
    "Precisa de ação humana (código de verificação ou CAPTCHA) — não indica senha incorreta",
  AUTH_MFA_REQUIRED:
    "Precisa de ação humana (verificação em duas etapas) — não indica senha incorreta",
  AUTH_CAPTCHA: "Precisa de ação humana (CAPTCHA) — não indica senha incorreta",
  AUTH_INVALID_CREDENTIALS: "O portal recusou o usuário ou a senha",
  AUTH_ACCESS_DENIED: "O portal negou o acesso deste usuário",
  LOGIN_FAILED: "O login no portal falhou",
  PORTAL_TIMEOUT: "O portal não respondeu a tempo",
  PORTAL_UNAVAILABLE: "Portal fora do ar",
  PORTAL_LAYOUT_CHANGED: "O portal mudou de layout; o adaptador precisa de revisão",
};

export function humanizeTestStatus(code: string | null | undefined): string {
  if (!code) return "Nunca verificado";
  return TEST_STATUS_LABELS[code] ?? `Resultado não reconhecido (${code.slice(0, 40)})`;
}

/** Codes that prove the credential itself was rejected by the portal. */
export function isCredentialFailure(code: string | null | undefined): boolean {
  return code === "AUTH_INVALID_CREDENTIALS";
}

export interface ConnectionStateView {
  credential: { ok: boolean; label: string };
  portal: { ok: boolean; label: string };
  login: { ok: boolean; label: string };
  lastTest: string;
  /** Legacy rows marked PENDING by the old button: no job ever existed. */
  stalePending: boolean;
}

export function describeConnectionState(c: {
  status: string;
  hasCredential: boolean;
  lastTestStatus: string | null;
  urlNeedsReplacement: boolean;
  support: Pick<ConnectionSupport, "level" | "label">;
}): ConnectionStateView {
  const loginProven = c.status === "verified";
  const portalOk = !c.urlNeedsReplacement && c.support.level !== "UNSUPPORTED";
  return {
    credential: {
      ok: c.hasCredential,
      label: c.hasCredential ? "Credencial armazenada" : "Sem credencial",
    },
    portal: {
      ok: portalOk,
      label: c.urlNeedsReplacement
        ? "Endereço precisa ser trocado"
        : c.support.level === "POC_CAMPAIGN_ONLY" || c.support.level === "TEST_ONLY"
          ? `Portal configurado · ${c.support.label}`
          : c.support.label,
    },
    login: {
      ok: loginProven,
      label: loginProven ? "Login comprovado" : "Login não comprovado",
    },
    lastTest: humanizeTestStatus(c.lastTestStatus),
    stalePending: c.lastTestStatus === "PENDING",
  };
}

// ---------------------------------------------------------------- service

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

/**
 * Runs the configuration check for one connection. Never writes PENDING, never
 * creates a job and never touches credentials: with no login executor available
 * the honest outcome is an immediate, persisted "not executed" diagnosis.
 */
export async function runConnectionTest(
  supabase: Db,
  input: {
    connectionId: string;
    tenantId: string;
    userId: string;
    executorConfigured: boolean;
    now?: Date;
  },
): Promise<ConnectionTestResult> {
  const visible = await supabase.rpc("can_see_tenant", {
    _user_id: input.userId,
    _tenant_id: input.tenantId,
  });
  if (visible.data !== true) throw new Error("Acesso negado para este cliente.");

  const { data: conn, error } = await supabase
    .from("rate_loading_portal_connections")
    .select("id, portal_adapter_key, base_url, status, credential_secret_ref")
    .eq("id", input.connectionId)
    .eq("client_tenant_id", input.tenantId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível ler a conexão.");
  if (!conn) throw new Error("Conexão não encontrada para este cliente.");

  const result = diagnoseConnectionTest({
    adapterKey: conn.portal_adapter_key,
    baseUrl: conn.base_url,
    status: conn.status,
    hasCredential: !!conn.credential_secret_ref,
    executorConfigured: input.executorConfigured,
    ...(input.now ? { now: input.now } : {}),
  });

  const upd = await supabase
    .from("rate_loading_portal_connections")
    .update({ last_connection_test_status: result.code, last_connection_test_at: result.checkedAt })
    .eq("id", input.connectionId)
    .eq("client_tenant_id", input.tenantId);
  if (upd.error) throw new Error("Não foi possível registrar o resultado da verificação.");
  return result;
}
