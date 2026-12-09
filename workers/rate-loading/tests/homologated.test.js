import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assertHomologatedPortal, HOMOLOGATED_PORTAL_HOSTS } from "../src/domains.js";

const refused = (url) => assert.throws(() => assertHomologatedPortal(url), (e) => e.code === "UNKNOWN_ERROR" && !String(e.message).includes("booking"));

test("job antigo de Booking.com é recusado antes de abrir sessão", () => {
  refused("https://account.booking.com/sign-in?token=abc");
  refused("https://obt.exemplo.com");
});

test("hostnames que apenas contêm infotravel são recusados", () => {
  for (const u of [
    "https://infotravel.evil.example",
    "https://integrador.infotravel.com.br.evil.example",
    "https://outro.infotravel.com.br",
    "http://integrador.infotravel.com.br",
    "https://user:pass@integrador.infotravel.com.br",
    "not a url",
    undefined,
  ]) refused(u);
});

test("POC Infotravel homologado continua permitido", () => {
  assert.doesNotThrow(() => assertHomologatedPortal("https://integrador.infotravel.com.br/login"));
});

test("lista do worker é igual ao catálogo do servidor", () => {
  const src = readFileSync(new URL("../../../src/lib/rateLoading/connectionTest.ts", import.meta.url), "utf8");
  const m = src.match(/INFOTRAVEL_HOMOLOGATED_HOSTS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(m);
  const server = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  assert.deepEqual([...HOMOLOGATED_PORTAL_HOSTS].sort(), server.sort());
});
