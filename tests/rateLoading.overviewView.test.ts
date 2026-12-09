import { describe, expect, it } from "vitest";
import { summarizeOverview, formatPct, formatCount, NO_DATA } from "@/lib/rateLoading/overviewView";
import { DEFAULT_CONNECTION_FORM, validateConnectionForm } from "@/lib/rateLoading/connectionForm";

const base = {
  totalChecks: 0,
  hotelsChecked: 0,
  completedBusinessChecks: 0,
  loadedCorrectly: 0,
  loadedWithMismatch: 0,
  notLoaded: 0,
  needsReview: 0,
  portalErrors: 0,
  compliance: 0,
};

describe("Rate Audit overview view", () => {
  it("shows 'Sem dados' instead of 0% when no check exists", () => {
    const v = summarizeOverview(base, 0);
    expect(v.compliancePct).toBeNull();
    expect(v.coveragePct).toBeNull();
    expect(v.mismatches).toBeNull();
    expect(formatPct(v.compliancePct)).toBe(NO_DATA);
    expect(formatCount(v.technicalErrors)).toBe(NO_DATA);
  });

  it("shows 'Sem dados' when checks were created but none has run", () => {
    const v = summarizeOverview({ ...base, totalChecks: 20 }, 20);
    expect(v.mismatches).toBeNull();
    expect(v.notLoaded).toBeNull();
    expect(v.coveragePct).toBe(0);
  });

  it("shows 'Sem dados' when the overview has not loaded", () => {
    expect(summarizeOverview(undefined, undefined).compliancePct).toBeNull();
  });

  it("keeps compliance null when only technical errors happened", () => {
    const v = summarizeOverview({ ...base, totalChecks: 4, portalErrors: 4 }, 10);
    expect(v.compliancePct).toBeNull();
    expect(v.technicalErrors).toBe(4);
    expect(v.mismatches).toBe(0);
  });

  it("computes coverage as verified / eligible, independent of compliance", () => {
    const v = summarizeOverview(
      {
        ...base,
        totalChecks: 20,
        hotelsChecked: 5,
        completedBusinessChecks: 4,
        loadedCorrectly: 4,
        compliance: 100,
      },
      20,
    );
    expect(v.compliancePct).toBe(100);
    expect(v.coveragePct).toBe(25);
  });

  it("never reports coverage above 100%", () => {
    expect(
      summarizeOverview(
        { ...base, totalChecks: 9, hotelsChecked: 9, completedBusinessChecks: 9 },
        3,
      ).coveragePct,
    ).toBe(100);
  });
});

describe("Portal connection form", () => {
  it("defaults to the generic OBT adapter with an empty address", () => {
    expect(DEFAULT_CONNECTION_FORM.portalAdapterKey).toBe("generic-obt");
    expect(DEFAULT_CONNECTION_FORM.baseUrl).toBe("");
  });

  it("requires an address", () => {
    expect(validateConnectionForm({ ...DEFAULT_CONNECTION_FORM, displayName: "OBT" })).toMatch(
      /endereço/i,
    );
  });

  it("rejects a local address for a real portal and accepts https", () => {
    const f = { ...DEFAULT_CONNECTION_FORM, displayName: "OBT" };
    expect(validateConnectionForm({ ...f, baseUrl: "http://127.0.0.1:4599" })).not.toBeNull();
    expect(validateConnectionForm({ ...f, baseUrl: "http://portal.example.com" })).not.toBeNull();
    expect(validateConnectionForm({ ...f, baseUrl: "https://portal.example.com" })).toBeNull();
  });

  it("only accepts a local address for the test portal", () => {
    const f = { ...DEFAULT_CONNECTION_FORM, displayName: "Teste", portalAdapterKey: "mock" };
    expect(validateConnectionForm({ ...f, baseUrl: "https://portal.example.com" })).not.toBeNull();
    expect(validateConnectionForm({ ...f, baseUrl: "http://127.0.0.1:4599" })).toBeNull();
  });
});
