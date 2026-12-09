import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startFakeApi, payload, fakeEngine, captureLogs, SHOT, FAKE_PASSWORD, FAKE_USERNAME } from "./helpers.js";

let api;
let runJob;

before(async () => {
  api = await startFakeApi();
  // index.js reads its config at import time: point it at the local fake only.
  process.env.APP_BASE_URL = api.baseUrl;
  process.env.RATE_LOADING_WORKER_KEY = "token-falso-de-teste";
  process.env.WORKER_ID = "worker-teste";
  ({ runJob } = await import("../src/index.js"));
});
after(() => api.close());
beforeEach(() => (api.requests.length = 0));

const offerWithRate = {
  found: true,
  hotel_found: true,
  hotel_name: "Hotel Fictício",
  currency: "BRL",
  rate_amount: 450,
  rate_basis: "per_night",
  rate_code: "CORP1",
  amenities: [],
};

async function run(engine, p = payload()) {
  await captureLogs(() => runJob(engine, p));
  const sent = api.results();
  assert.equal(sent.length, 1, "exactly one POST /result");
  return sent[0];
}

test("hotel presente sem tarifa: RATE_NOT_FOUND e a oferta observada é preservada", async () => {
  const offer = { found: false, hotel_found: true, hotel_name: "Hotel Fictício", amenities: [], page_url: "http://x/r" };
  const { body } = await run(fakeEngine({ offer, evidence: [{ ...SHOT, type: "error_screenshot" }], pageUrl: "http://x/r" }));
  assert.equal(body.errorCode, "RATE_NOT_FOUND");
  assert.equal(body.searchStatus, "not_found");
  assert.notEqual(body.offer, null, "offer must not be dropped");
  assert.equal(body.offer.hotel_found, true);
  assert.equal(body.offer.found, false);
  assert.equal(body.evidence.length, 1);
  assert.equal(body.evidence[0].type, "error_screenshot");
});

test("hotel ausente: HOTEL_NOT_FOUND, distinto de RATE_NOT_FOUND", async () => {
  const offer = { found: false, hotel_found: false, amenities: [] };
  const { body } = await run(fakeEngine({ offer, evidence: [SHOT], pageUrl: "http://x/r" }));
  assert.equal(body.errorCode, "HOTEL_NOT_FOUND");
  assert.equal(body.offer.hotel_found, false);
  assert.equal(body.evidence.length, 1);
});

test("engine sem oferta alguma: HOTEL_NOT_FOUND com offer null, sem exceção", async () => {
  const { body } = await run(fakeEngine({ evidence: [], pageUrl: null }));
  assert.equal(body.errorCode, "HOTEL_NOT_FOUND");
  assert.equal(body.offer, null);
});

test("tarifa encontrada: sem errorCode, oferta e evidências enviadas como observadas", async () => {
  const { body, token } = await run(fakeEngine({ offer: offerWithRate, evidence: [SHOT], pageUrl: "http://x/r" }));
  assert.equal(body.errorCode, null);
  assert.equal(body.searchStatus, "success");
  assert.deepEqual(body.offer, offerWithRate);
  assert.equal(body.jobId, "job-teste-1");
  assert.equal(body.correlationId, "idem-teste-1");
  assert.equal(token, "token-falso-de-teste");
});

test("o worker não decide aprovação: nenhum campo de veredito no envio", async () => {
  const { body } = await run(fakeEngine({ offer: offerWithRate, evidence: [], pageUrl: null }));
  for (const k of ["resultCode", "result_code", "passed"]) assert.equal(k in body, false);
});

test("erro registrado sem senha nem usuário, no envio e nos logs", async () => {
  const err = Object.assign(new Error(`login timeout for ${FAKE_USERNAME} with password=${FAKE_PASSWORD}`), {
    evidence: [{ ...SHOT, type: "error_screenshot" }],
  });
  const p = payload();
  let sent;
  const logs = await captureLogs(async () => {
    await runJob(fakeEngine(err), p);
    sent = api.results()[0];
  });
  assert.equal(sent.body.errorCode, "PORTAL_TIMEOUT");
  assert.equal(sent.body.searchStatus, "error");
  assert.equal(sent.body.evidence.length, 1);
  assert.ok(sent.body.errorMessage.includes("[REDACTED]"));
  for (const secret of [FAKE_PASSWORD, FAKE_USERNAME]) {
    assert.equal(sent.raw.includes(secret), false, "secret leaked in /result body");
    assert.equal(logs.includes(secret), false, "secret leaked in logs");
  }
  assert.equal(p.connection.credential, null, "credential reference dropped after the job");
});

test("código de erro do adapter é preservado (AUTH_* marca login falho)", async () => {
  const err = Object.assign(new Error("mfa required"), { code: "AUTH_MFA_REQUIRED" });
  const { body } = await run(fakeEngine(err));
  assert.equal(body.errorCode, "AUTH_MFA_REQUIRED");
  assert.equal(body.loginStatus, "failed");
});

test("sem credencial: AUTH_ACCESS_DENIED e o portal nunca é aberto", async () => {
  const engine = fakeEngine({ offer: offerWithRate, evidence: [] });
  const p = payload();
  p.connection.credential = null;
  const { body } = await run(engine, p);
  assert.equal(body.errorCode, "AUTH_ACCESS_DENIED");
  assert.equal(engine.calls, 0);
});
