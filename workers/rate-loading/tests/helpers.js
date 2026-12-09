// Local fake of the Navigator worker API. Nothing here reaches a real portal,
// a real queue or a real credential.
import http from "node:http";

export const FAKE_PASSWORD = "S3nh4-Fals4-de-Teste!";
export const FAKE_USERNAME = "usuario.falso@exemplo.test";

export async function startFakeApi() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      requests.push({ url: req.url, token: req.headers["x-worker-token"], raw, body: JSON.parse(raw || "{}") });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    results: () => requests.filter((r) => r.url === "/api/public/rate-loading/result"),
    close: () => new Promise((r) => server.close(r)),
  };
}

export function payload(overrides = {}) {
  return {
    job: { id: "job-teste-1", idempotencyKey: "idem-teste-1" },
    connection: {
      adapterKey: "mock",
      baseUrl: "http://127.0.0.1:1/",
      credential: { username: FAKE_USERNAME, password: FAKE_PASSWORD },
    },
    check: { hotelName: "Hotel Fictício", checkIn: "2027-03-10", checkOut: "2027-03-12", nights: 2 },
    ...overrides,
  };
}

export const SHOT = { type: "result_screenshot", contentBase64: "ZmFrZQ==", contentType: "image/png" };

/** Engine double: returns a fixed observation or throws a fixed error. */
export function fakeEngine(result) {
  return {
    name: "fake",
    calls: 0,
    async execute() {
      this.calls += 1;
      if (result instanceof Error) throw result;
      return result;
    },
    async shutdown() {},
  };
}

/** Capture everything written to console during fn(). */
export async function captureLogs(fn) {
  const lines = [];
  const orig = { log: console.log, error: console.error };
  console.log = (...a) => lines.push(a.join(" "));
  console.error = (...a) => lines.push(a.join(" "));
  try {
    await fn();
  } finally {
    Object.assign(console, orig);
  }
  return lines.join("\n");
}
