import { test } from "node:test";
import assert from "node:assert/strict";
import { mapOffer } from "../src/adapters/offerMapping.js";

const check = { hotelName: "Hotel Fictício", nights: 2 };
const extracted = {
  hotelFound: true,
  hotelName: "Hotel Fictício",
  available: true,
  currency: "BRL",
  rate: 450,
  rateBasis: "per_night",
  rateName: "Tarifa Acordo",
  rateCode: "CORP1",
  roomType: "Standard",
  breakfastIncluded: true,
  cancellationPolicy: "Cancelamento grátis até 24h",
  refundable: true,
};

test("rateBasis null permanece null (não inventa per_night)", () => {
  assert.equal(mapOffer({ ...extracted, rateBasis: null }, check, "http://x").rate_basis, null);
  assert.equal(mapOffer({ ...extracted, rateBasis: undefined }, check, "http://x").rate_basis, null);
  assert.equal(mapOffer({ ...extracted, rateBasis: "por semana" }, check, "http://x").rate_basis, null);
});

test("rateBasis informado pelo portal é preservado", () => {
  assert.equal(mapOffer(extracted, check, "http://x").rate_basis, "per_night");
  assert.equal(mapOffer({ ...extracted, rateBasis: "total_stay" }, check, "http://x").rate_basis, "total_stay");
});

test("rate_code não é inventado quando o OBT oculta o código", () => {
  for (const rateCode of [null, undefined, "", "   "]) {
    assert.equal(mapOffer({ ...extracted, rateCode }, check, "http://x").rate_code, null);
  }
  assert.equal(mapOffer(extracted, check, "http://x").rate_code, "CORP1");
});

test("moeda e plano ausentes ficam null", () => {
  const o = mapOffer({ ...extracted, currency: null, rateName: null }, check, "http://x");
  assert.equal(o.currency, null);
  assert.equal(o.rate_plan, null);
});

test("hotel presente sem tarifa: hotel_found true, found false", () => {
  const o = mapOffer({ ...extracted, available: false, rate: null }, check, "http://x");
  assert.equal(o.hotel_found, true);
  assert.equal(o.found, false);
  assert.equal(o.rate_amount, null);
});

test("hotel ausente: hotel_found false, found false", () => {
  const o = mapOffer({ ...extracted, hotelFound: false, available: false, rate: null }, check, "http://x");
  assert.equal(o.hotel_found, false);
  assert.equal(o.found, false);
});

test("LRA e impostos nunca são presumidos pela extração", () => {
  const o = mapOffer(extracted, check, "http://x");
  assert.equal(o.lra, null);
  assert.equal(o.taxes_included, null);
});
