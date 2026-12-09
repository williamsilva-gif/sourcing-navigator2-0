import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadOwnTaWorkspaceConfig,
  saveOwnTaFeature,
  saveOwnTaModule,
  TA_MODULE_KEYS,
  TaWorkspaceForbiddenError,
  type TaWorkspaceRepo,
} from "@/lib/taWorkspaceConfig";

// ---------- banco em memória (nenhuma base real é tocada) ----------
const TA_TENANT = "ta-tenant";
const CLIENT_TENANT = "client-tenant";
const db = {
  roles: [] as Array<{ user_id: string; tenant_id: string; role: string }>,
  tenants: [
    { id: TA_TENANT, type: "TA" },
    { id: CLIENT_TENANT, type: "CORP" },
  ],
  modules: new Map<string, boolean>(),
  features: new Map<string, boolean>(),
  tenantModules: new Map<string, boolean>(),
};
const repo: TaWorkspaceRepo = {
  async listTaRoleTenantIds(userId) {
    return db.roles
      .filter((r) => r.user_id === userId && ["ta_master", "ta_staff"].includes(r.role))
      .map((r) => r.tenant_id);
  },
  async filterTaTenantIds(ids) {
    return db.tenants.filter((t) => ids.includes(t.id) && t.type === "TA").map((t) => t.id);
  },
  async readOverrides(userId, tenantId) {
    const pick = (m: Map<string, boolean>) =>
      [...m.entries()]
        .filter(([k]) => k.startsWith(`${userId}|${tenantId}|`))
        .map(([k, enabled]) => ({ key: k.split("|")[2] ?? "", enabled }));
    return {
      modules: pick(db.modules).map((r) => ({ module_key: r.key, enabled: r.enabled })),
      features: pick(db.features).map((r) => ({ feature_key: r.key, enabled: r.enabled })),
    };
  },
  async upsertModule(userId, tenantId, key, enabled) {
    db.modules.set(`${userId}|${tenantId}|${key}`, enabled);
  },
  async upsertFeature(userId, tenantId, key, enabled) {
    db.features.set(`${userId}|${tenantId}|${key}`, enabled);
  },
};

// ---------- backend simulado para o store ----------
const session = { userId: "william" };
const backend = {
  failNextSave: false,
  gate: null as Promise<void> | null,
  tenantConfigCalls: [] as string[],
};
async function maybeFail() {
  if (backend.gate) await backend.gate;
  if (backend.failNextSave) {
    backend.failNextSave = false;
    throw new Error("upsert failed");
  }
}
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/clientsStore", () => ({
  useClientsStore: Object.assign(() => "", { getState: () => ({ selectedClientId: "" }) }),
}));
vi.mock("@/lib/taWorkspaceConfig.functions", () => ({
  getOwnTaWorkspaceConfigFn: async () => {
    if (backend.gate) await backend.gate;
    return loadOwnTaWorkspaceConfig(repo, session.userId);
  },
  setOwnTaModuleFn: async ({ data }: { data: unknown }) => {
    await maybeFail();
    return saveOwnTaModule(repo, session.userId, data);
  },
  setOwnTaFeatureFn: async ({ data }: { data: unknown }) => {
    await maybeFail();
    return saveOwnTaFeature(repo, session.userId, data);
  },
}));
vi.mock("@/lib/tenantConfig.functions", () => ({
  getTenantConfigFn: async ({ data }: { data: { tenantId: string } }) => {
    backend.tenantConfigCalls.push(data.tenantId);
    if (backend.gate) await backend.gate;
    const modules: Record<string, boolean> = {};
    for (const [k, v] of db.tenantModules) {
      const [tenant, key] = k.split("|");
      if (tenant === data.tenantId && key) modules[key] = v;
    }
    return { environment: "TMC", defaultCap: 280, modules, features: {}, thresholds: {} };
  },
  setTenantModuleFn: async ({
    data,
  }: {
    data: { tenantId: string; key: string; enabled: boolean };
  }) => {
    await maybeFail();
    db.tenantModules.set(`${data.tenantId}|${data.key}`, data.enabled);
    return { ok: true };
  },
  setTenantFeatureFn: async () => {
    await maybeFail();
    return { ok: true };
  },
  setTenantThresholdFn: async () => ({ ok: true }),
  setTenantSettingsFn: async () => ({ ok: true }),
}));

import { toast } from "sonner";
import { TA_WORKSPACE_ID, makeTaWorkspaceConfig, useAppConfigStore } from "@/lib/appConfigStore";
import { resolveEditId } from "@/components/admin/useEditContext";

const store = () => useAppConfigStore.getState();
const taModules = () => store().configByClient[TA_WORKSPACE_ID]!.enabledModules;
/** Simula recarregar a página / novo login: memória zerada, banco preservado. */
function reloadAs(userId: string) {
  session.userId = userId;
  store().resetForUser();
}

beforeEach(() => {
  db.roles = [
    { user_id: "william", tenant_id: TA_TENANT, role: "ta_master" },
    { user_id: "staff", tenant_id: TA_TENANT, role: "ta_staff" },
    { user_id: "corp", tenant_id: CLIENT_TENANT, role: "corp_admin" },
  ];
  db.modules.clear();
  db.features.clear();
  db.tenantModules.clear();
  backend.failNextSave = false;
  backend.gate = null;
  backend.tenantConfigCalls = [];
  vi.mocked(toast.error).mockClear();
  reloadAs("william");
});

describe("servidor — preferências pessoais do Workspace TA", () => {
  it("sem escolhas salvas não devolve nada (nenhum módulo é reativado sozinho)", async () => {
    expect(await loadOwnTaWorkspaceConfig(repo, "william")).toEqual({ modules: {}, features: {} });
  });

  it("grava no tenant TA real do próprio usuário e ignora userId/tenantId enviados", async () => {
    await saveOwnTaModule(repo, "staff", {
      key: "implementacao",
      enabled: true,
      userId: "william",
      tenantId: CLIENT_TENANT,
    });
    expect([...db.modules.keys()]).toEqual([`staff|${TA_TENANT}|implementacao`]);
    expect((await loadOwnTaWorkspaceConfig(repo, "william")).modules).toEqual({});
  });

  it("recusa quem não é ta_master/ta_staff de um tenant TA", async () => {
    await expect(
      saveOwnTaModule(repo, "corp", { key: "rfp", enabled: true }),
    ).rejects.toBeInstanceOf(TaWorkspaceForbiddenError);
    db.roles.push({ user_id: "fake", tenant_id: CLIENT_TENANT, role: "ta_staff" });
    await expect(loadOwnTaWorkspaceConfig(repo, "fake")).rejects.toBeInstanceOf(
      TaWorkspaceForbiddenError,
    );
    expect(db.modules.size).toBe(0);
  });

  it("valida chaves e valores", async () => {
    await expect(
      saveOwnTaModule(repo, "william", { key: "nao_existe", enabled: true }),
    ).rejects.toThrow("Módulo inválido");
    await expect(saveOwnTaModule(repo, "william", { key: "rfp", enabled: "true" })).rejects.toThrow(
      "Valor inválido",
    );
    await expect(saveOwnTaFeature(repo, "william", { key: "x.y", enabled: true })).rejects.toThrow(
      "Funcionalidade inválida",
    );
    expect(db.modules.size + db.features.size).toBe(0);
  });

  it("as chaves de módulo aceitas são as mesmas do app", () => {
    expect([...TA_MODULE_KEYS].sort()).toEqual(
      Object.keys(makeTaWorkspaceConfig().enabledModules).sort(),
    );
  });
});

describe("store — Workspace TA persiste por usuário", () => {
  it("Workspace TA não começa hidratado e recusa clique antes de carregar", async () => {
    expect(store().hydrated[TA_WORKSPACE_ID]).toBeFalsy();
    expect(await store().setModule(TA_WORKSPACE_ID, "implementacao", true)).toBe(false);
    expect(taModules().implementacao).toBe(false);
    expect(db.modules.size).toBe(0);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("habilitar Implementação sobrevive ao reload", async () => {
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    expect(taModules().implementacao).toBe(false);
    expect(await store().setModule(TA_WORKSPACE_ID, "implementacao", true)).toBe(true);
    expect(store().saveStatus[TA_WORKSPACE_ID]).toEqual({ status: "saved" });

    reloadAs("william");
    expect(taModules().implementacao).toBe(false); // memória zerada
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    expect(taModules().implementacao).toBe(true);
    expect(taModules().diagnostico).toBe(true); // padrões preservados
    expect(taModules().rfp).toBe(false);
  });

  it("funcionalidade do Workspace TA também sobrevive ao reload", async () => {
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    const key = Object.keys(store().configByClient[TA_WORKSPACE_ID]!.features)[0]!;
    const before = store().configByClient[TA_WORKSPACE_ID]!.features[key]!;
    expect(await store().setFeature(TA_WORKSPACE_ID, key, !before)).toBe(true);
    reloadAs("william");
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    expect(store().configByClient[TA_WORKSPACE_ID]!.features[key]).toBe(!before);
  });

  it("a escolha de um usuário TA não aparece para outro", async () => {
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    await store().setModule(TA_WORKSPACE_ID, "implementacao", true);
    reloadAs("staff");
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    expect(taModules().implementacao).toBe(false);
    await store().setModule(TA_WORKSPACE_ID, "rfp", true);
    reloadAs("william");
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    expect(taModules().implementacao).toBe(true);
    expect(taModules().rfp).toBe(false);
  });

  it("só marca salvo depois da resposta do backend e bloqueia segundo clique na mesma chave", async () => {
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    let release!: () => void;
    backend.gate = new Promise<void>((r) => (release = r));
    const first = store().setModule(TA_WORKSPACE_ID, "implementacao", true);
    expect(store().saveStatus[TA_WORKSPACE_ID]).toEqual({ status: "saving" });
    expect(await store().setModule(TA_WORKSPACE_ID, "implementacao", false)).toBe(false);
    expect(db.modules.size).toBe(0);
    release();
    expect(await first).toBe(true);
    expect(store().saveStatus[TA_WORKSPACE_ID]).toEqual({ status: "saved" });
    expect(taModules().implementacao).toBe(true);
    expect(db.modules.get(`william|${TA_TENANT}|implementacao`)).toBe(true);
  });

  it("falha ao gravar: desfaz, avisa e nunca mostra salvo", async () => {
    await store().hydrateFromDb(TA_WORKSPACE_ID);
    backend.failNextSave = true;
    expect(await store().setModule(TA_WORKSPACE_ID, "implementacao", true)).toBe(false);
    expect(taModules().implementacao).toBe(false);
    expect(store().saveStatus[TA_WORKSPACE_ID]?.status).toBe("error");
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(db.modules.size).toBe(0);
    // próxima tentativa funciona
    expect(await store().setModule(TA_WORKSPACE_ID, "implementacao", true)).toBe(true);
  });

  it("resposta de hidratação de um usuário anterior é descartada", async () => {
    db.modules.set(`william|${TA_TENANT}|implementacao`, true);
    let release!: () => void;
    backend.gate = new Promise<void>((r) => (release = r));
    const pending = store().hydrateFromDb(TA_WORKSPACE_ID);
    reloadAs("staff");
    release();
    await pending;
    expect(store().hydrated[TA_WORKSPACE_ID]).toBeFalsy();
    expect(taModules().implementacao).toBe(false);
  });
});

describe("store — cliente real", () => {
  it("hidrata o cliente escolhido no Admin, uma única vez, e persiste o toggle", async () => {
    db.tenantModules.set(`${CLIENT_TENANT}|rfp`, false);
    await Promise.all([store().hydrateFromDb(CLIENT_TENANT), store().hydrateFromDb(CLIENT_TENANT)]);
    await store().hydrateFromDb(CLIENT_TENANT);
    expect(backend.tenantConfigCalls).toEqual([CLIENT_TENANT]);
    expect(store().configByClient[CLIENT_TENANT]!.enabledModules.rfp).toBe(false);

    expect(await store().setModule(CLIENT_TENANT, "rfp", true)).toBe(true);
    expect(db.modules.size).toBe(0); // template do cliente, não preferência pessoal
    reloadAs("william");
    await store().hydrateFromDb(CLIENT_TENANT);
    expect(store().configByClient[CLIENT_TENANT]!.enabledModules.rfp).toBe(true);
  });

  it("clique durante a hidratação é recusado e não é sobrescrito depois", async () => {
    let release!: () => void;
    backend.gate = new Promise<void>((r) => (release = r));
    const pending = store().hydrateFromDb(CLIENT_TENANT);
    expect(await store().setModule(CLIENT_TENANT, "rfp", false)).toBe(false);
    release();
    await pending;
    expect(db.tenantModules.size).toBe(0);
    expect(store().configByClient[CLIENT_TENANT]!.enabledModules.rfp).toBe(true);
  });

  it("falha do upsert desfaz com aviso visível", async () => {
    await store().hydrateFromDb(CLIENT_TENANT);
    backend.failNextSave = true;
    expect(await store().setModule(CLIENT_TENANT, "rfp", false)).toBe(false);
    expect(store().configByClient[CLIENT_TENANT]!.enabledModules.rfp).toBe(true);
    expect(toast.error).toHaveBeenCalledTimes(1);
  });
});

describe("seletor Configurando", () => {
  const base = { impersonating: null, isTa: true, clientIds: ["a", "b"] };
  it("mantém a escolha válida e descarta a inválida", () => {
    expect(resolveEditId({ ...base, picked: "b" })).toBe("b");
    expect(resolveEditId({ ...base, picked: "removido" })).toBe(TA_WORKSPACE_ID);
    expect(resolveEditId({ ...base, picked: null, impersonating: "a" })).toBe("a");
  });
  it("usuário de cliente nunca cai no Workspace TA", () => {
    expect(resolveEditId({ ...base, isTa: false, picked: TA_WORKSPACE_ID })).toBe("a");
    expect(resolveEditId({ ...base, isTa: false, picked: null, clientIds: [] })).toBe("");
  });
});
