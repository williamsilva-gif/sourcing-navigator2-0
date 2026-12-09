import { describe, expect, it } from "vitest";
import {
  campaignBlockReason,
  classifyConnection,
  isCampaignSelectable,
  describeConnectionState,
  diagnoseConnectionTest,
  humanizeTestStatus,
  inspectPortalUrl,
  isCredentialFailure,
  runConnectionTest,
  sensitiveUrlError,
} from "@/lib/rateLoading/connectionTest";
import { DEFAULT_CONNECTION_FORM, validateConnectionForm } from "@/lib/rateLoading/connectionForm";

// Synthetic values only: no real token, user or password appears in this file.
const TEMP_LINK =
  "https://account.booking.com/sign-in?op_token=SYNTHETIC_TOKEN_VALUE_123&client_id=abc&lang=pt-br#frag=1";
const TENANT = "tenant-a";
const OTHER = "tenant-b";

interface Row {
  id: string;
  client_tenant_id: string;
  portal_adapter_key: string;
  base_url: string;
  status: string;
  credential_secret_ref: string | null;
  last_connection_test_status?: string | null;
  last_connection_test_at?: string | null;
}

function fakeDb(rows: Row[], visibleTenants: string[]) {
  const writes: Record<string, unknown>[] = [];
  const tablesTouched: string[] = [];
  const db = {
    rpc: async (_fn: string, args: { _tenant_id: string }) => ({
      data: visibleTenants.includes(args._tenant_id),
    }),
    from(table: string) {
      tablesTouched.push(table);
      const filters: Record<string, string> = {};
      let patch: Record<string, unknown> | null = null;
      const match = () =>
        rows.filter((r) => Object.entries(filters).every(([k, v]) => (r as never)[k] === v));
      const q = {
        select: () => q,
        update: (p: Record<string, unknown>) => {
          patch = p;
          return q;
        },
        eq: (k: string, v: string) => {
          filters[k] = v;
          return q;
        },
        maybeSingle: async () => ({ data: match()[0] ?? null, error: null }),
        then: (resolve: (v: { error: null }) => void) => {
          if (patch) {
            writes.push(patch);
            for (const r of match()) Object.assign(r, patch);
          }
          resolve({ error: null });
        },
      };
      return q;
    },
  };
  return { db, writes, tablesTouched };
}

const bookingRow = (): Row => ({
  id: "c-booking",
  client_tenant_id: TENANT,
  portal_adapter_key: "generic-obt",
  base_url: TEMP_LINK,
  status: "configured",
  credential_secret_ref: "ref-1",
  last_connection_test_status: "PENDING",
});
const infotravelRow = (): Row => ({
  id: "c-info",
  client_tenant_id: TENANT,
  portal_adapter_key: "generic-obt",
  base_url: "https://integrador.infotravel.com.br",
  status: "configured",
  credential_secret_ref: "ref-2",
});

describe("portal address safety", () => {
  it("never exposes query, fragment or the op_token of a saved temporary link", () => {
    const info = inspectPortalUrl(TEMP_LINK);
    expect(info.display).toBe("https://account.booking.com");
    expect(info.temporaryLink).toBe(true);
    expect(info.sensitiveParams).toContain("op_token");
    expect(JSON.stringify(info)).not.toContain("SYNTHETIC_TOKEN_VALUE_123");
  });

  it("keeps a stable address and drops a harmless query from display", () => {
    const info = inspectPortalUrl("https://portal.exemplo.com.br/login/?lang=pt");
    expect(info.temporaryLink).toBe(false);
    expect(info.display).toBe("https://portal.exemplo.com.br/login");
  });

  it.each(["op_token", "code", "session", "token", "access_token"])(
    "rejects a new address carrying %s",
    (param) => {
      const raw = `https://portal.exemplo.com/login?${param}=SYNTHETIC`;
      const err = sensitiveUrlError(raw);
      expect(err).toMatch(/link temporário/);
      expect(err).not.toContain("SYNTHETIC");
      expect(
        validateConnectionForm({ ...DEFAULT_CONNECTION_FORM, displayName: "X", baseUrl: raw }),
      ).toBe(err);
    },
  );

  it("rejects user:password embedded in the address and accepts a stable origin", () => {
    expect(sensitiveUrlError("https://user:pw@portal.exemplo.com")).toMatch(/usuário ou senha/);
    expect(sensitiveUrlError("https://portal.exemplo.com")).toBeNull();
    expect(
      validateConnectionForm({
        ...DEFAULT_CONNECTION_FORM,
        displayName: "X",
        baseUrl: "https://portal.exemplo.com",
      }),
    ).toBeNull();
  });
});

describe("connection support classification", () => {
  it("Booking.com has no operational adapter and is blocked for campaigns", () => {
    const s = classifyConnection({ adapterKey: "generic-obt", baseUrl: TEMP_LINK });
    expect(s.family).toBe("booking");
    expect(s.level).toBe("UNSUPPORTED");
    expect(s.loginTestAvailable).toBe(false);
    expect(s.campaignAllowed).toBe(false);
  });

  it("does not treat look-alike hosts as Booking.com", () => {
    expect(
      classifyConnection({ adapterKey: "generic-obt", baseUrl: "https://notbooking.com" }).family,
    ).toBe("unknown");
  });

  it("generic-obt is only the Infotravel pilot; other portals are unproven", () => {
    const info = classifyConnection({
      adapterKey: "generic-obt",
      baseUrl: "https://integrador.infotravel.com.br",
    });
    expect(info.level).toBe("POC_CAMPAIGN_ONLY");
    expect(info.loginTestAvailable).toBe(false);
    const other = classifyConnection({
      adapterKey: "generic-obt",
      baseUrl: "https://obt.exemplo.com",
    });
    expect(other.level).toBe("UNKNOWN_COMPATIBILITY");
  });
});

describe("diagnoseConnectionTest", () => {
  const base = { adapterKey: "generic-obt", status: "configured", hasCredential: true };

  it("Booking.com: PORTAL_NOT_SUPPORTED, login not tested, password not blamed", () => {
    const r = diagnoseConnectionTest({ ...base, baseUrl: TEMP_LINK, executorConfigured: true });
    expect(r.code).toBe("PORTAL_NOT_SUPPORTED");
    expect(r.status).toBe("NOT_EXECUTED");
    expect(r.authActuallyTested).toBe(false);
    expect(r.jobCreated).toBe(false);
    expect(r.canRetry).toBe(false);
    expect(r.message).toMatch(/não indica senha errada/);
    expect(r.warnings.join(" ")).toMatch(/link temporário/);
    expect(JSON.stringify(r)).not.toMatch(/SYNTHETIC_TOKEN_VALUE_123|op_token=/);
  });

  it.each([true, false])(
    "Infotravel (robot configured=%s) is never reported as queued",
    (configured) => {
      const r = diagnoseConnectionTest({
        ...base,
        baseUrl: "https://integrador.infotravel.com.br",
        executorConfigured: configured,
      });
      expect(r.code).toBe("AUTOMATION_NOT_CONFIGURED");
      expect(r.authActuallyTested).toBe(false);
      expect(r.jobCreated).toBe(false);
      expect(`${r.title} ${r.message}`).not.toMatch(/enfileirad/i);
    },
  );

  it("reports missing credential and disabled connections before anything else", () => {
    expect(
      diagnoseConnectionTest({
        ...base,
        hasCredential: false,
        baseUrl: TEMP_LINK,
        executorConfigured: true,
      }).code,
    ).toBe("CREDENTIAL_MISSING");
    expect(
      diagnoseConnectionTest({
        ...base,
        status: "disabled",
        baseUrl: TEMP_LINK,
        executorConfigured: true,
      }).code,
    ).toBe("CONNECTION_DISABLED");
  });
});

describe("runConnectionTest (server path)", () => {
  it("Booking.com: persists the real diagnosis instead of PENDING and creates no job", async () => {
    const row = bookingRow();
    const { db, writes, tablesTouched } = fakeDb([row], [TENANT]);
    const r = await runConnectionTest(db, {
      connectionId: row.id,
      tenantId: TENANT,
      userId: "u1",
      executorConfigured: true,
    });
    expect(r.code).toBe("PORTAL_NOT_SUPPORTED");
    expect(row.last_connection_test_status).toBe("PORTAL_NOT_SUPPORTED");
    expect(row.status).toBe("configured"); // never promoted to verified
    expect(writes).toHaveLength(1);
    expect(Object.keys(writes[0] ?? {}).sort()).toEqual([
      "last_connection_test_at",
      "last_connection_test_status",
    ]);
    expect(new Set(tablesTouched)).toEqual(new Set(["rate_loading_portal_connections"]));
    expect(JSON.stringify(r)).not.toMatch(/SYNTHETIC_TOKEN_VALUE_123|ref-1/);
  });

  it("Infotravel without a login executor does not leave PENDING", async () => {
    const row = infotravelRow();
    const { db } = fakeDb([row], [TENANT]);
    const r = await runConnectionTest(db, {
      connectionId: row.id,
      tenantId: TENANT,
      userId: "u1",
      executorConfigured: false,
    });
    expect(r.code).toBe("AUTOMATION_NOT_CONFIGURED");
    expect(row.last_connection_test_status).toBe("AUTOMATION_NOT_CONFIGURED");
  });

  it("denies a tenant the caller cannot see, without writing", async () => {
    const row = bookingRow();
    const { db, writes } = fakeDb([row], [OTHER]);
    await expect(
      runConnectionTest(db, {
        connectionId: row.id,
        tenantId: TENANT,
        userId: "u1",
        executorConfigured: true,
      }),
    ).rejects.toThrow(/Acesso negado/);
    expect(writes).toHaveLength(0);
  });

  it("denies a connection that belongs to another tenant, without writing", async () => {
    const row = bookingRow();
    const { db, writes } = fakeDb([row], [TENANT, OTHER]);
    await expect(
      runConnectionTest(db, {
        connectionId: row.id,
        tenantId: OTHER,
        userId: "u1",
        executorConfigured: true,
      }),
    ).rejects.toThrow(/não encontrada/);
    expect(writes).toHaveLength(0);
    expect(row.last_connection_test_status).toBe("PENDING");
  });
});

describe("status shown on the connection card", () => {
  const support = classifyConnection({ adapterKey: "generic-obt", baseUrl: TEMP_LINK });

  it("legacy PENDING is shown as never executed, not as in progress", () => {
    const v = describeConnectionState({
      status: "configured",
      hasCredential: true,
      lastTestStatus: "PENDING",
      urlNeedsReplacement: true,
      support,
    });
    expect(v.stalePending).toBe(true);
    expect(v.lastTest).toMatch(/Sem execução confirmada/);
    expect(v.credential.label).toBe("Credencial armazenada");
    expect(v.login).toEqual({ ok: false, label: "Login não comprovado" });
    expect(v.portal.ok).toBe(false);
  });

  it("a stored credential alone never counts as proven login", () => {
    const v = describeConnectionState({
      status: "configured",
      hasCredential: true,
      lastTestStatus: null,
      urlNeedsReplacement: false,
      support: classifyConnection({
        adapterKey: "generic-obt",
        baseUrl: "https://integrador.infotravel.com.br",
      }),
    });
    expect(v.login.ok).toBe(false);
    expect(v.lastTest).toBe("Nunca verificado");
  });

  it("MFA/CAPTCHA is human action, not an invalid credential", () => {
    for (const code of ["AUTH_MFA_REQUIRED", "AUTH_CAPTCHA", "NEEDS_HUMAN_ACTION"]) {
      expect(isCredentialFailure(code)).toBe(false);
      expect(humanizeTestStatus(code)).toMatch(/não indica senha incorreta/);
    }
    expect(isCredentialFailure("AUTH_INVALID_CREDENTIALS")).toBe(true);
  });
});

describe("campaign gate is fail-closed", () => {
  const gate = (adapterKey: string, baseUrl: string) =>
    campaignBlockReason({ adapterKey, baseUrl });
  const selectable = (adapterKey: string, baseUrl: string) =>
    isCampaignSelectable({
      hasCredential: true,
      status: "configured",
      support: classifyConnection({ adapterKey, baseUrl }),
    });

  it("a non-homologated portal is refused by the backend gate and hidden from Nova campanha", () => {
    expect(gate("generic-obt", "https://obt.exemplo.com")).toMatch(
      /não pode ser usada em campanhas/,
    );
    expect(selectable("generic-obt", "https://obt.exemplo.com")).toBe(false);
    expect(gate("generic-obt", "https://account.booking.com")).toMatch(/Booking\.com/);
    expect(selectable("generic-obt", "https://account.booking.com")).toBe(false);
  });

  it.each([
    "https://infotravel.evil.example",
    "https://evil-infotravel.com.br",
    "https://integrador.infotravel.com.br.evil.example",
    "https://outro.infotravel.com.br",
    "https://infotravel.com.br",
    "https://evil.example/integrador.infotravel.com.br",
  ])("%s does not pass as homologated Infotravel", (url) => {
    const s = classifyConnection({ adapterKey: "generic-obt", baseUrl: url });
    expect(s.family).toBe("unknown");
    expect(s.campaignAllowed).toBe(false);
    expect(gate("generic-obt", url)).not.toBeNull();
  });

  it("an unknown adapter key or an invalid address is refused", () => {
    expect(gate("generic_hotel_portal", "https://integrador.infotravel.com.br")).not.toBeNull();
    expect(gate("generic-obt", "not a url")).not.toBeNull();
  });

  it("mock and the homologated Infotravel pilot keep working", () => {
    expect(gate("mock", "http://127.0.0.1:4599")).toBeNull();
    expect(selectable("mock", "http://127.0.0.1:4599")).toBe(true);
    expect(gate("generic-obt", "https://integrador.infotravel.com.br/login")).toBeNull();
    expect(gate("generic-obt", "https://INTEGRADOR.infotravel.com.br")).toBeNull();
    expect(selectable("generic-obt", "https://integrador.infotravel.com.br")).toBe(true);
  });

  it("a selectable portal still needs a credential and must not be disabled", () => {
    const support = classifyConnection({
      adapterKey: "generic-obt",
      baseUrl: "https://integrador.infotravel.com.br",
    });
    expect(isCampaignSelectable({ hasCredential: false, status: "configured", support })).toBe(
      false,
    );
    expect(isCampaignSelectable({ hasCredential: true, status: "disabled", support })).toBe(false);
  });
});
