/**
 * Preferências pessoais do Workspace TA (módulos e funcionalidades por usuário).
 * Lógica pura sobre um repositório injetado: sem segredos, sem acesso direto ao banco.
 * O tenant TA real é sempre resolvido a partir dos papéis do próprio usuário autenticado;
 * nenhuma função aceita userId/tenantId vindos do cliente.
 */
import { ALL_FEATURE_KEYS } from "./featureCatalog";

export const TA_MODULE_KEYS = [
  "dashboard",
  "diagnostico",
  "estrategia",
  "rfp",
  "analise",
  "negociacao",
  "selecao",
  "implementacao",
  "monitoramento",
  "monetizacao",
  "admin",
] as const;

export interface TaWorkspaceConfigDTO {
  modules: Record<string, boolean>;
  features: Record<string, boolean>;
}

export interface TaWorkspaceRepo {
  /** Tenants em que ESTE usuário tem papel ta_master/ta_staff (lido como o próprio usuário). */
  listTaRoleTenantIds(userId: string): Promise<string[]>;
  /** Dentre os ids informados, quais são tenants reais do tipo TA (mais antigo primeiro). */
  filterTaTenantIds(tenantIds: string[]): Promise<string[]>;
  readOverrides(
    userId: string,
    tenantId: string,
  ): Promise<{
    modules: Array<{ module_key: string; enabled: boolean }>;
    features: Array<{ feature_key: string; enabled: boolean }>;
  }>;
  upsertModule(userId: string, tenantId: string, key: string, enabled: boolean): Promise<void>;
  upsertFeature(userId: string, tenantId: string, key: string, enabled: boolean): Promise<void>;
}

export class TaWorkspaceForbiddenError extends Error {
  constructor() {
    super("Apenas usuários Travel Academy podem configurar o Workspace TA.");
    this.name = "TaWorkspaceForbiddenError";
  }
}

export function isTaModuleKey(key: unknown): key is (typeof TA_MODULE_KEYS)[number] {
  return typeof key === "string" && (TA_MODULE_KEYS as readonly string[]).includes(key);
}

export function isTaFeatureKey(key: unknown): key is string {
  return typeof key === "string" && ALL_FEATURE_KEYS.includes(key);
}

export function parseSetModuleInput(input: unknown): { key: string; enabled: boolean } {
  const d = (input ?? {}) as Record<string, unknown>;
  if (!isTaModuleKey(d["key"])) throw new Error("Módulo inválido.");
  if (typeof d["enabled"] !== "boolean") throw new Error("Valor inválido.");
  return { key: d["key"], enabled: d["enabled"] };
}

export function parseSetFeatureInput(input: unknown): { key: string; enabled: boolean } {
  const d = (input ?? {}) as Record<string, unknown>;
  if (!isTaFeatureKey(d["key"])) throw new Error("Funcionalidade inválida.");
  if (typeof d["enabled"] !== "boolean") throw new Error("Valor inválido.");
  return { key: d["key"], enabled: d["enabled"] };
}

/** Tenant TA real do usuário autenticado; lança se ele não for ta_master/ta_staff de um tenant TA. */
export async function resolveOwnTaTenantId(repo: TaWorkspaceRepo, userId: string): Promise<string> {
  const roleTenantIds = await repo.listTaRoleTenantIds(userId);
  if (roleTenantIds.length === 0) throw new TaWorkspaceForbiddenError();
  const taIds = await repo.filterTaTenantIds(roleTenantIds);
  const tenantId = taIds.find((id) => roleTenantIds.includes(id));
  if (!tenantId) throw new TaWorkspaceForbiddenError();
  return tenantId;
}

export async function loadOwnTaWorkspaceConfig(
  repo: TaWorkspaceRepo,
  userId: string,
): Promise<TaWorkspaceConfigDTO> {
  const tenantId = await resolveOwnTaTenantId(repo, userId);
  const rows = await repo.readOverrides(userId, tenantId);
  const modules: Record<string, boolean> = {};
  for (const r of rows.modules) if (isTaModuleKey(r.module_key)) modules[r.module_key] = r.enabled;
  const features: Record<string, boolean> = {};
  for (const r of rows.features)
    if (isTaFeatureKey(r.feature_key)) features[r.feature_key] = r.enabled;
  return { modules, features };
}

export async function saveOwnTaModule(repo: TaWorkspaceRepo, userId: string, input: unknown) {
  const { key, enabled } = parseSetModuleInput(input);
  const tenantId = await resolveOwnTaTenantId(repo, userId);
  await repo.upsertModule(userId, tenantId, key, enabled);
  return { ok: true as const, key, enabled };
}

export async function saveOwnTaFeature(repo: TaWorkspaceRepo, userId: string, input: unknown) {
  const { key, enabled } = parseSetFeatureInput(input);
  const tenantId = await resolveOwnTaTenantId(repo, userId);
  await repo.upsertFeature(userId, tenantId, key, enabled);
  return { ok: true as const, key, enabled };
}
