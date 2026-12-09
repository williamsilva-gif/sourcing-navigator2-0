import { create } from "zustand";
import { toast } from "sonner";
import { useClientsStore } from "./clientsStore";
import { defaultFeatures } from "./featureCatalog";
import {
  getTenantConfigFn,
  setTenantModuleFn,
  setTenantFeatureFn,
  setTenantThresholdFn,
  setTenantSettingsFn,
} from "./tenantConfig.functions";
import {
  getOwnTaWorkspaceConfigFn,
  setOwnTaModuleFn,
  setOwnTaFeatureFn,
} from "./taWorkspaceConfig.functions";

/**
 * IMPORTANTE: dados de negócio (módulos, features, thresholds, ambiente)
 * são persistidos no banco (tabelas tenant_modules, tenant_features,
 * tenant_thresholds e colunas environment/default_cap em tenants).
 * NÃO reintroduzir middleware `persist` / localStorage aqui — fonte da
 * verdade é o DB; trocar de máquina/navegador não pode perder configuração.
 */

/**
 * ID virtual do workspace pessoal do TA. As escolhas de módulos/funcionalidades
 * deste workspace são pessoais e persistidas por usuário (user_*_overrides no
 * tenant TA real, resolvido no servidor) — nunca só em memória.
 */
export const TA_WORKSPACE_ID = "__ta_workspace__";

export type Role = "admin" | "manager" | "viewer";

export type Environment = "TMC" | "Corporate" | "Supplier";

export type ModuleKey =
  | "dashboard"
  | "diagnostico"
  | "estrategia"
  | "rfp"
  | "analise"
  | "negociacao"
  | "selecao"
  | "implementacao"
  | "monitoramento"
  | "monetizacao"
  | "admin";

export interface Thresholds {
  adrGapPct: number;
  compliancePct: number;
  leakagePct: number;
  concentrationPct: number;
}

export interface ClientConfig {
  thresholds: Thresholds;
  defaultCap: number;
  enabledModules: Record<ModuleKey, boolean>;
  environment: Environment;
  features: Record<string, boolean>;
}

interface AppConfigState {
  user: { id: string; name: string; role: Role };
  configByClient: Record<string, ClientConfig>;
  /** clientId em hidratação no momento */
  hydrating: Record<string, boolean>;
  /** clientIds que já foram hidratados do DB nesta sessão */
  hydrated: Record<string, boolean>;
  /** falha da última hidratação por clientId (mensagem visível) */
  hydrateError: Record<string, string>;
  /** gravações em andamento, chave `${clientId}:m|f:${key}` */
  saving: Record<string, boolean>;
  /** resultado da última gravação de módulo/funcionalidade por clientId */
  saveStatus: Record<string, SaveStatus>;
  impersonatingClientId: string | null;

  setRole: (role: Role) => void;
  setUserName: (name: string) => void;

  /** Grava o valor explícito; resolve true só depois de o backend confirmar. */
  setModule: (clientId: string, key: ModuleKey, enabled: boolean) => Promise<boolean>;
  toggleModule: (clientId: string, key: ModuleKey) => Promise<boolean>;
  setThreshold: (clientId: string, key: keyof Thresholds, value: number) => void;
  setDefaultCap: (clientId: string, cap: number) => void;
  setEnvironment: (clientId: string, env: Environment) => void;
  ensureClientConfig: (clientId: string, env?: Environment) => void;
  setFeature: (clientId: string, key: string, enabled: boolean) => Promise<boolean>;

  enterClientMode: (clientId: string) => void;
  exitClientMode: () => void;

  hydrateFromDb: (clientId: string) => Promise<void>;
  /** Troca de usuário/logout: descarta configuração em memória e hidratações pendentes. */
  resetForUser: () => void;
}

export interface SaveStatus {
  status: "saving" | "saved" | "error";
  message?: string;
}

export function savingKey(clientId: string, kind: "m" | "f", key: string): string {
  return `${clientId}:${kind}:${key}`;
}

const ALL_MODULES: ModuleKey[] = [
  "dashboard", "diagnostico", "estrategia", "rfp", "analise",
  "negociacao", "selecao", "implementacao", "monitoramento", "monetizacao", "admin",
];

const FULL_MODULES: Record<ModuleKey, boolean> = ALL_MODULES.reduce(
  (acc, k) => ({ ...acc, [k]: true }),
  {} as Record<ModuleKey, boolean>,
);

/** Workspace TA: só Admin + Hotéis. Tudo mais desligado. */
const TA_WORKSPACE_MODULES: Record<ModuleKey, boolean> = {
  dashboard: false,
  diagnostico: true,
  estrategia: false,
  rfp: false,
  analise: false,
  negociacao: false,
  selecao: false,
  implementacao: false,
  monitoramento: false,
  monetizacao: false,
  admin: true,
};

const DEFAULT_THRESHOLDS: Thresholds = {
  adrGapPct: 8,
  compliancePct: 75,
  leakagePct: 15,
  concentrationPct: 50,
};

function defaultModulesForEnv(env: Environment): Record<ModuleKey, boolean> {
  if (env === "Corporate") return { ...FULL_MODULES, rfp: false, selecao: false, monetizacao: false };
  if (env === "Supplier") return { ...FULL_MODULES, estrategia: false, negociacao: false, selecao: false, implementacao: false };
  return { ...FULL_MODULES };
}

export function makeDefaultClientConfig(env: Environment = "TMC"): ClientConfig {
  return {
    thresholds: { ...DEFAULT_THRESHOLDS },
    defaultCap: 280,
    enabledModules: defaultModulesForEnv(env),
    environment: env,
    features: defaultFeatures(),
  };
}

export function makeTaWorkspaceConfig(): ClientConfig {
  return {
    thresholds: { ...DEFAULT_THRESHOLDS },
    defaultCap: 280,
    enabledModules: { ...TA_WORKSPACE_MODULES },
    environment: "TMC",
    features: defaultFeatures(),
  };
}

function isRealTenant(id: string): boolean {
  return Boolean(id) && id !== TA_WORKSPACE_ID;
}

export const useAppConfigStore = create<AppConfigState>()((set, get) => ({
  user: { id: "u1", name: "Marina Reis", role: "admin" },
  configByClient: {
    [TA_WORKSPACE_ID]: makeTaWorkspaceConfig(),
  },
  hydrating: {},
  // Nada começa "hidratado": o Workspace TA também é lido do banco (preferências pessoais).
  hydrated: {},
  hydrateError: {},
  saving: {},
  saveStatus: {},
  impersonatingClientId: null,

  setRole: (role) => set((s) => ({ user: { ...s.user, role } })),
  setUserName: (name) => set((s) => ({ user: { ...s.user, name } })),

  ensureClientConfig: (clientId, env = "TMC") =>
    set((s) =>
      s.configByClient[clientId]
        ? s
        : { configByClient: { ...s.configByClient, [clientId]: makeDefaultClientConfig(env) } },
    ),

  setModule: (clientId, key, enabled) =>
    saveFlag(set, get, {
      clientId,
      kind: "m",
      key,
      enabled,
      label: "módulo",
      read: (c) => c.enabledModules[key],
      write: (c, v) => ({ ...c, enabledModules: { ...c.enabledModules, [key]: v } }),
      persist: () =>
        isRealTenant(clientId)
          ? setTenantModuleFn({ data: { tenantId: clientId, key, enabled } })
          : setOwnTaModuleFn({ data: { key, enabled } }),
    }),

  toggleModule: (clientId, key) => {
    const cfg = get().configByClient[clientId];
    if (!cfg) return Promise.resolve(false);
    return get().setModule(clientId, key, !cfg.enabledModules[key]);
  },

  setThreshold: (clientId, key, value) => {
    const prev = get().configByClient[clientId]?.thresholds[key];
    set((s) => {
      const cfg = s.configByClient[clientId] ?? makeDefaultClientConfig();
      return {
        configByClient: {
          ...s.configByClient,
          [clientId]: { ...cfg, thresholds: { ...cfg.thresholds, [key]: value } },
        },
      };
    });
    if (isRealTenant(clientId)) {
      setTenantThresholdFn({ data: { tenantId: clientId, key, value } }).catch((e) => {
        console.error("[appConfigStore] setTenantThresholdFn failed", e);
        if (prev !== undefined) {
          set((s) => {
            const cfg = s.configByClient[clientId];
            if (!cfg) return s;
            return {
              configByClient: {
                ...s.configByClient,
                [clientId]: { ...cfg, thresholds: { ...cfg.thresholds, [key]: prev } },
              },
            };
          });
        }
      });
    }
  },

  setDefaultCap: (clientId, cap) => {
    set((s) => {
      const cfg = s.configByClient[clientId] ?? makeDefaultClientConfig();
      return { configByClient: { ...s.configByClient, [clientId]: { ...cfg, defaultCap: cap } } };
    });
    if (isRealTenant(clientId)) {
      setTenantSettingsFn({ data: { tenantId: clientId, defaultCap: cap } }).catch((e) =>
        console.error("[appConfigStore] setTenantSettingsFn(defaultCap) failed", e),
      );
    }
  },

  setEnvironment: (clientId, env) => {
    set((s) => {
      const cfg = s.configByClient[clientId] ?? makeDefaultClientConfig(env);
      return { configByClient: { ...s.configByClient, [clientId]: { ...cfg, environment: env } } };
    });
    if (isRealTenant(clientId)) {
      setTenantSettingsFn({ data: { tenantId: clientId, environment: env } }).catch((e) =>
        console.error("[appConfigStore] setTenantSettingsFn(environment) failed", e),
      );
    }
  },

  setFeature: (clientId, key, enabled) =>
    saveFlag(set, get, {
      clientId,
      kind: "f",
      key,
      enabled,
      label: "funcionalidade",
      read: (c) => c.features?.[key] ?? true,
      write: (c, v) => ({ ...c, features: { ...(c.features ?? {}), [key]: v } }),
      persist: () =>
        isRealTenant(clientId)
          ? setTenantFeatureFn({ data: { tenantId: clientId, key, enabled } })
          : setOwnTaFeatureFn({ data: { key, enabled } }),
    }),

  enterClientMode: (clientId) => set({ impersonatingClientId: clientId }),
  exitClientMode: () => set({ impersonatingClientId: null }),

  hydrateFromDb: async (clientId) => {
    if (!clientId) return;
    if (get().hydrating[clientId]) return;
    if (get().hydrated[clientId]) return;
    const epoch = sessionEpoch;
    set((s) => {
      const { [clientId]: _dropped, ...hydrateError } = s.hydrateError;
      return { hydrating: { ...s.hydrating, [clientId]: true }, hydrateError };
    });
    try {
      let cfg: ClientConfig;
      if (clientId === TA_WORKSPACE_ID) {
        const dto = await getOwnTaWorkspaceConfigFn();
        cfg = mergeTaWorkspaceConfig(dto);
      } else {
        const dto = await getTenantConfigFn({ data: { tenantId: clientId } });
        const base = makeDefaultClientConfig(dto.environment);
        const enabledModules: Record<ModuleKey, boolean> = { ...base.enabledModules };
        for (const k of Object.keys(dto.modules) as ModuleKey[]) {
          if (k in enabledModules) enabledModules[k] = dto.modules[k] ?? enabledModules[k];
        }
        cfg = {
          environment: dto.environment,
          defaultCap: dto.defaultCap,
          enabledModules,
          features: { ...base.features, ...dto.features },
          thresholds: {
            adrGapPct: dto.thresholds["adrGapPct"] ?? base.thresholds.adrGapPct,
            compliancePct: dto.thresholds["compliancePct"] ?? base.thresholds.compliancePct,
            leakagePct: dto.thresholds["leakagePct"] ?? base.thresholds.leakagePct,
            concentrationPct: dto.thresholds["concentrationPct"] ?? base.thresholds.concentrationPct,
          },
        };
      }
      // Usuário trocou enquanto a resposta chegava: descartar, nunca aplicar ao novo usuário.
      if (epoch !== sessionEpoch) return;
      set((s) => ({
        configByClient: { ...s.configByClient, [clientId]: cfg },
        hydrating: { ...s.hydrating, [clientId]: false },
        hydrated: { ...s.hydrated, [clientId]: true },
      }));
    } catch (e) {
      console.error("[appConfigStore] hydrateFromDb failed", e);
      if (epoch !== sessionEpoch) return;
      set((s) => ({
        hydrating: { ...s.hydrating, [clientId]: false },
        hydrateError: {
          ...s.hydrateError,
          [clientId]: "Não foi possível carregar a configuração salva.",
        },
      }));
    }
  },

  resetForUser: () => {
    sessionEpoch += 1;
    set({
      configByClient: { [TA_WORKSPACE_ID]: makeTaWorkspaceConfig() },
      hydrating: {},
      hydrated: {},
      hydrateError: {},
      saving: {},
      saveStatus: {},
    });
  },
}));

/** Incrementado a cada troca de usuário; respostas de uma sessão anterior são descartadas. */
let sessionEpoch = 0;

/** Padrão do Workspace TA + escolhas pessoais salvas do usuário. */
export function mergeTaWorkspaceConfig(dto: {
  modules: Record<string, boolean>;
  features: Record<string, boolean>;
}): ClientConfig {
  const base = makeTaWorkspaceConfig();
  for (const k of ALL_MODULES) {
    const v = dto.modules[k];
    if (typeof v === "boolean") base.enabledModules[k] = v;
  }
  for (const k of Object.keys(base.features)) {
    const v = dto.features[k];
    if (typeof v === "boolean") base.features[k] = v;
  }
  return base;
}

type StoreSet = (
  partial: Partial<AppConfigState> | ((s: AppConfigState) => Partial<AppConfigState> | AppConfigState),
) => void;

/**
 * Gravação de um interruptor (módulo ou funcionalidade).
 * - recusa enquanto o contexto não foi hidratado (evita a hidratação sobrescrever o clique);
 * - uma gravação por chave de cada vez;
 * - "salvo" só depois da resposta do backend; em erro volta ao valor anterior e avisa.
 */
async function saveFlag(
  set: StoreSet,
  get: () => AppConfigState,
  op: {
    clientId: string;
    kind: "m" | "f";
    key: string;
    enabled: boolean;
    label: string;
    read: (c: ClientConfig) => boolean;
    write: (c: ClientConfig, v: boolean) => ClientConfig;
    persist: () => Promise<unknown>;
  },
): Promise<boolean> {
  const { clientId, enabled } = op;
  const sk = savingKey(clientId, op.kind, op.key);
  const state = get();
  const current = state.configByClient[clientId];
  if (!clientId || !state.hydrated[clientId] || !current) {
    toast.error("A configuração ainda está carregando. Tente novamente em instantes.");
    return false;
  }
  if (state.saving[sk]) return false;
  const previous = op.read(current);
  if (previous === enabled) return true;
  const epoch = sessionEpoch;
  const apply = (v: boolean, extra: Partial<AppConfigState>) =>
    set((s) => {
      const c = s.configByClient[clientId];
      return {
        ...extra,
        configByClient: c ? { ...s.configByClient, [clientId]: op.write(c, v) } : s.configByClient,
      };
    });
  apply(enabled, {
    saving: { ...state.saving, [sk]: true },
    saveStatus: { ...state.saveStatus, [clientId]: { status: "saving" } },
  });
  const done = (status: SaveStatus): Partial<AppConfigState> => {
    const { [sk]: _done, ...saving } = get().saving;
    const stillSaving = Object.keys(saving).some((k) => k.startsWith(`${clientId}:`));
    return {
      saving,
      saveStatus: {
        ...get().saveStatus,
        [clientId]: stillSaving && status.status === "saved" ? { status: "saving" } : status,
      },
    };
  };
  try {
    await op.persist();
    if (epoch !== sessionEpoch) return false;
    set(done({ status: "saved" }));
    return true;
  } catch (e) {
    console.error(`[appConfigStore] falha ao salvar ${op.label} ${op.key}`, e);
    if (epoch !== sessionEpoch) return false;
    const message = `Não foi possível salvar ${op.label === "módulo" ? "o módulo" : "a funcionalidade"}. A alteração foi desfeita.`;
    apply(previous, done({ status: "error", message }));
    toast.error(message);
    return false;
  }
}

// ============== Helpers — sempre via cliente ativo ==============

export function useActiveClientId(): string {
  const imp = useAppConfigStore((s) => s.impersonatingClientId);
  const sel = useClientsStore((s) => s.selectedClientId);
  return imp ?? sel;
}

export function getActiveClientId(): string {
  const imp = useAppConfigStore.getState().impersonatingClientId;
  const sel = useClientsStore.getState().selectedClientId;
  return imp ?? sel;
}

export function getActiveClientConfig(): ClientConfig {
  const id = getActiveClientId();
  return useAppConfigStore.getState().configByClient[id] ?? makeDefaultClientConfig();
}

export function useActiveClientConfig(): ClientConfig {
  const id = useActiveClientId();
  const cfg = useAppConfigStore((s) => s.configByClient[id]);
  return cfg ?? makeDefaultClientConfig();
}

export function useThresholds(): Thresholds {
  return useActiveClientConfig().thresholds;
}

export function useDefaultCap(): number {
  return useActiveClientConfig().defaultCap;
}

export function useEnabledModules(): Record<ModuleKey, boolean> {
  return useActiveClientConfig().enabledModules;
}

export function useEnvironment(): Environment {
  return useActiveClientConfig().environment;
}

export function useCanExecute(): boolean {
  return useAppConfigStore((s) => s.user.role !== "viewer");
}

export function useCanConfigure(): boolean {
  return useAppConfigStore((s) => s.user.role === "admin");
}

export function useModuleEnabled(key: ModuleKey): boolean {
  return useEnabledModules()[key];
}

export function useIsTaWorkspace(): boolean {
  return useActiveClientId() === TA_WORKSPACE_ID;
}
