import { describe, expect, it, vi } from "vitest";
import { claimBlock, decideClaim, quarantineFor } from "@/lib/rateLoading/claimGuard";
import { BILLABLE_RESULT_CODES, RETRYABLE_ERROR_CODES } from "@/lib/rateLoading/types";

const T = "tenant-a";
const job = {
  id: "job-1",
  client_tenant_id: T,
  campaign_id: "camp-1",
  check_id: "chk-1",
  portal_connection_id: "conn-1",
};
const check = { id: "chk-1", client_tenant_id: T, campaign_id: "camp-1" };
const conn = (
  o: Partial<{
    id: string;
    client_tenant_id: string;
    status: string;
    portal_adapter_key: string;
    base_url: string;
  }> = {},
) => ({
  id: "conn-1",
  client_tenant_id: T,
  status: "configured",
  portal_adapter_key: "generic-obt",
  base_url: "https://integrador.infotravel.com.br",
  ...o,
});
const SECRET = { username: "usuario.falso@exemplo.test", password: "S3nh4-Fals4!" };

describe("worker claim gate", () => {
  it("a queued Booking.com job is quarantined and its credential is never decrypted", async () => {
    const load = vi.fn(async () => SECRET);
    const url = "https://account.booking.com/sign-in?token=segredo-falso";
    const d = await decideClaim(job, check, conn({ base_url: url }), load);
    expect(load).not.toHaveBeenCalled();
    expect(d.deliver).toBe(false);
    if (d.deliver) return;
    expect(d.code).toBe("PORTAL_NOT_HOMOLOGATED");
    const out = JSON.stringify(d);
    for (const s of [
      SECRET.username,
      SECRET.password,
      "segredo-falso",
      "booking.com",
      "credential",
    ]) {
      expect(out).not.toContain(s);
    }
  });

  it("the homologated Infotravel pilot and the simulator are delivered with the credential", async () => {
    const load = vi.fn(async () => SECRET);
    expect(await decideClaim(job, check, conn(), load)).toEqual({
      deliver: true,
      credential: SECRET,
    });
    expect(load).toHaveBeenCalledTimes(1);
    expect(
      claimBlock(
        job,
        check,
        conn({ portal_adapter_key: "mock", base_url: "http://127.0.0.1:4599" }),
      ),
    ).toBeNull();
  });

  it("a disabled connection, another tenant's connection or a missing one is blocked", () => {
    expect(claimBlock(job, check, conn({ status: "disabled" }))).toBe("CONNECTION_DISABLED");
    expect(claimBlock(job, check, conn({ client_tenant_id: "tenant-b" }))).toBe("TENANT_MISMATCH");
    expect(claimBlock(job, { ...check, client_tenant_id: "tenant-b" }, conn())).toBe(
      "TENANT_MISMATCH",
    );
    expect(claimBlock(job, { ...check, campaign_id: "camp-2" }, conn())).toBe("TENANT_MISMATCH");
    expect(claimBlock(job, check, null)).toBe("CONNECTION_MISSING");
    expect(claimBlock({ ...job, portal_connection_id: null }, check, conn())).toBe(
      "CONNECTION_MISSING",
    );
    expect(claimBlock(job, check, conn({ id: "conn-2" }))).toBe("CONNECTION_MISSING");
  });

  it("an old job whose connection was re-pointed after queueing is judged by the current address", () => {
    expect(claimBlock(job, check, conn({ base_url: "https://infotravel.evil.example" }))).toBe(
      "PORTAL_NOT_HOMOLOGATED",
    );
    expect(claimBlock(job, check, conn({ portal_adapter_key: "outro" }))).toBe(
      "PORTAL_NOT_HOMOLOGATED",
    );
  });

  it("quarantine is a non-billable, non-retryable technical error, never a missing rate", () => {
    const q = quarantineFor("PORTAL_NOT_HOMOLOGATED");
    expect(q.resultCode).toBe("AUTOMATION_ERROR");
    expect(q.billable).toBe(false);
    expect(BILLABLE_RESULT_CODES).not.toContain(q.resultCode);
    expect(RETRYABLE_ERROR_CODES).not.toContain(q.errorCode);
    expect(q.usageReason.startsWith("non_billable_")).toBe(true);
  });
});
