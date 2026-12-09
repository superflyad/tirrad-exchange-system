import assert from "node:assert/strict";
import test from "node:test";

import createTesEngine from "../../out/playground/site/tes-engine.js";
import {
  analyzeFrames, decodeScenario, encodeScenario, firstDivergence, proofHash,
  simulate, validateCaseLibrary, validateCommand, validateSavedCase, validateScenario,
} from "./core.js";

const engine = await createTesEngine();
const limit = (side, price, qty, tif = "GTC") => ({ type: "limit", side, price, qty, tif });

test("browser facade preserves canonical public event shapes and matching semantics", () => {
  const frames = simulate(engine, [limit("SELL", 100, 8), limit("BUY", 101, 5)]);
  const first = frames[1].events;
  const second = frames[2].events;
  assert.deepEqual(first[0], {
    type: "OrderAccepted",
    data: { order_id: 1, side: "SELL", price: 100, qty: 8, symbol: "DEFAULT" },
  });
  assert.deepEqual(second.find((event) => event.type === "TradeExecuted"), {
    type: "TradeExecuted",
    data: { price: 100, qty: 5, maker_order_id: 1, taker_order_id: 2, symbol: "DEFAULT" },
  });
  assert.deepEqual(frames[2].book.asks, [{ price: 100, qty: 3 }]);
  for (const frame of frames) {
    for (const event of frame.events) assert.deepEqual(Object.keys(event).sort(), ["data", "type"]);
  }
});

test("IOC trades available quantity while FOK rejects an insufficient fill", () => {
  const shared = limit("SELL", 100, 4);
  const ioc = simulate(engine, [shared, limit("BUY", 101, 6, "IOC")]);
  const fok = simulate(engine, [shared, limit("BUY", 101, 6, "FOK")]);
  assert.equal(ioc[2].events.some((event) => event.type === "TradeExecuted"), true);
  assert.equal(fok[2].events.some((event) => event.type === "TradeExecuted"), false);
  assert.equal(firstDivergence(ioc, fok), 2);
});

test("run analytics follow executed events and book snapshots at each replay step", () => {
  const frames = simulate(engine, [limit("SELL", 100, 8), limit("BUY", 99, 2), limit("BUY", 101, 5)]);
  const beforeTrade = analyzeFrames(frames.slice(0, 3));
  assert.equal(beforeTrade.trades, 0);
  assert.equal(beforeTrade.vwap, null);
  assert.equal(beforeTrade.spread, 1);
  const result = analyzeFrames(frames);
  assert.equal(result.accepted, 2);
  assert.equal(result.rejected, 0);
  assert.equal(result.trades, 1);
  assert.equal(result.volume, 5);
  assert.equal(result.vwap, 100);
  assert.equal(result.spread, 1);
  assert.deepEqual(result.path.at(-1), { step: 3, bid: 99, ask: 100, tradePrice: 100 });
  assert.throws(() => analyzeFrames([]), TypeError);
});

test("identical command streams produce identical proof hashes", async () => {
  const commands = [limit("BUY", 99, 5), limit("SELL", 99, 5)];
  const left = simulate(engine, commands);
  const right = simulate(engine, commands);
  assert.equal(firstDivergence(left, right), null);
  assert.equal(await proofHash(engine.engineVersion(), left), await proofHash(engine.engineVersion(), right));
});

test("scenario links round trip and reject malformed or oversized input", () => {
  const scenario = { version: 1, primary: [limit("BUY", 100, 2)], variant: [] };
  assert.deepEqual(decodeScenario(encodeScenario(scenario)), validateScenario(scenario));
  assert.throws(() => decodeScenario("not-valid!"), TypeError);
  assert.throws(() => validateScenario({ ...scenario, extra: true }), TypeError);
  assert.throws(() => validateScenario({ ...scenario, primary: Array(65).fill(limit("BUY", 100, 1)) }), TypeError);
});

test("browser command parser rejects booleans, unknown fields, and invalid bounds", () => {
  assert.throws(() => validateCommand(limit("BUY", true, 5)), TypeError);
  assert.throws(() => validateCommand({ ...limit("BUY", 100, 5), debug: 1 }), TypeError);
  assert.throws(() => validateCommand(limit("BUY", 0, 5)), TypeError);
  assert.throws(() => validateCommand(limit("BUY", 100, 10_001)), TypeError);
  assert.throws(() => validateCommand({ type: "cancel", order_id: 0 }), TypeError);
  assert.throws(() => validateCommand({ type: "market", side: "Bid", qty: 5 }), TypeError);
});

test("local case library rejects malformed cases and duplicate IDs", () => {
  const saved = {
    id: "a1b2c3d4-e5f6-4789-a123-b456789abcde",
    name: "IOC liquidity gap",
    createdAt: "2026-12-08T17:00:00.000Z",
    scenario: { version: 1, primary: [limit("BUY", 100, 2)], variant: [] },
  };
  assert.deepEqual(validateCaseLibrary(JSON.parse(JSON.stringify([saved]))), [validateSavedCase(saved)]);
  assert.throws(() => validateSavedCase({ ...saved, name: "  padded  " }), TypeError);
  assert.throws(() => validateSavedCase({ ...saved, debug: true }), TypeError);
  assert.throws(() => validateSavedCase({ ...saved, createdAt: "yesterday" }), TypeError);
  assert.throws(() => validateSavedCase({ ...saved, scenario: { ...saved.scenario, debug: true } }), TypeError);
  assert.throws(() => validateCaseLibrary([saved, saved]), TypeError);
  assert.throws(() => validateCaseLibrary(Array(25).fill(saved)), TypeError);
});
