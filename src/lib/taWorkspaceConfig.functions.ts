import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  loadOwnTaWorkspaceConfig,
  parseSetFeatureInput,
  parseSetModuleInput,
  saveOwnTaFeature,
  saveOwnTaModule,
  type TaWorkspaceRepo,
} from "./taWorkspaceConfig";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Repositório real. Os papéis são lidos com o cliente do próprio usuário (RLS);
 * o cliente privilegiado só é usado depois, e sempre com o userId da sessão.
 */
async function makeRepo(context: { supabase: any }): Promise<TaWorkspaceRepo> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const fail = (error: { message?: string } | null) => {
    if (error) {
      console.error("[taWorkspaceConfig]", error.message);
      throw new Error("Não foi possível acessar as preferências do Workspace TA.");
    }
  };
  return {
    async listTaRoleTenantIds(userId) {
      const { data, error } = await context.supabase
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", userId)
        .in("role", ["ta_master", "ta_staff"]);
      fail(error);
      return ((data ?? []) as Array<{ tenant_id: string }>).map((r) => r.tenant_id);
    },
    async filterTaTenantIds(tenantIds) {
      const { data, error } = await admin
        .from("tenants")
        .select("id")
        .in("id", tenantIds)
        .eq("type", "TA")
        .order("created_at", { ascending: true })
        .limit(5);
      fail(error);
      return ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
    },
    async readOverrides(userId, tenantId) {
      const [modules, features] = await Promise.all([
        admin
          .from("user_module_overrides")
          .select("module_key, enabled")
          .eq("user_id", userId)
          .eq("tenant_id", tenantId)
          .limit(200),
        admin
          .from("user_feature_overrides")
          .select("feature_key, enabled")
          .eq("user_id", userId)
          .eq("tenant_id", tenantId)
          .limit(500),
      ]);
      fail(modules.error);
      fail(features.error);
      return { modules: modules.data ?? [], features: features.data ?? [] };
    },
    async upsertModule(userId, tenantId, key, enabled) {
      const { error } = await admin.from("user_module_overrides").upsert(
        {
          user_id: userId,
          tenant_id: tenantId,
          module_key: key,
          enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,tenant_id,module_key" },
      );
      fail(error);
    },
    async upsertFeature(userId, tenantId, key, enabled) {
      const { error } = await admin.from("user_feature_overrides").upsert(
        {
          user_id: userId,
          tenant_id: tenantId,
          feature_key: key,
          enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,tenant_id,feature_key" },
      );
      fail(error);
    },
  };
}

/** Lê as preferências pessoais do Workspace TA do usuário autenticado. Sem entrada. */
export const getOwnTaWorkspaceConfigFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return loadOwnTaWorkspaceConfig(await makeRepo(context), context.userId);
  });

export const setOwnTaModuleFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => parseSetModuleInput(d))
  .handler(async ({ data, context }) => {
    return saveOwnTaModule(await makeRepo(context), context.userId, data);
  });

export const setOwnTaFeatureFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => parseSetFeatureInput(d))
  .handler(async ({ data, context }) => {
    return saveOwnTaFeature(await makeRepo(context), context.userId, data);
  });
