export const MAX_COMMANDS = 64;
export const MAX_SAVED_CASES = 24;
const MAX_PRICE = 1_000_000;
const MAX_QTY = 10_000;

function exactKeys(value, expected) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const actual = Object.keys(value).sort();
  return actual.length === expected.length && actual.every((key, index) => key === [...expected].sort()[index]);
}

function positiveInteger(value, maximum, name) {
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new TypeError(`${name} must be an integer from 1 to ${maximum}`);
  }
  return value;
}

export function validateCommand(command) {
  if (command?.type === "limit" && exactKeys(command, ["type", "side", "price", "qty", "tif"])) {
    if (command.side !== "BUY" && command.side !== "SELL") throw new TypeError("side must be BUY or SELL");
    if (!["GTC", "IOC", "FOK"].includes(command.tif)) throw new TypeError("invalid time in force");
    return Object.freeze({
      type: "limit", side: command.side,
      price: positiveInteger(command.price, MAX_PRICE, "price"),
      qty: positiveInteger(command.qty, MAX_QTY, "quantity"),
      tif: command.tif,
    });
  }
  if (command?.type === "market" && exactKeys(command, ["type", "side", "qty"])) {
    if (command.side !== "BUY" && command.side !== "SELL") throw new TypeError("side must be BUY or SELL");
    return Object.freeze({
      type: "market", side: command.side,
      qty: positiveInteger(command.qty, MAX_QTY, "quantity"),
    });
  }
  if (command?.type === "cancel" && exactKeys(command, ["type", "order_id"])) {
    return Object.freeze({
      type: "cancel",
      order_id: positiveInteger(command.order_id, MAX_COMMANDS, "order ID"),
    });
  }
  throw new TypeError("command shape is not supported by the browser playground");
}

export function validateScenario(value) {
  if (!exactKeys(value, ["version", "primary", "variant"]) || value.version !== 1) {
    throw new TypeError("invalid scenario format");
  }
  if (!Array.isArray(value.primary) || !Array.isArray(value.variant) ||
      value.primary.length > MAX_COMMANDS || value.variant.length > MAX_COMMANDS) {
    throw new TypeError("scenario exceeds the command limit");
  }
  return {
    version: 1,
    primary: value.primary.map(validateCommand),
    variant: value.variant.map(validateCommand),
  };
}

export function validateSavedCase(value) {
  if (!exactKeys(value, ["id", "name", "createdAt", "scenario"])) {
    throw new TypeError("invalid saved case format");
  }
  if (typeof value.id !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value.id)) {
    throw new TypeError("invalid saved case ID");
  }
  if (typeof value.name !== "string" || value.name !== value.name.trim() ||
      value.name.length < 1 || value.name.length > 48) {
    throw new TypeError("case name must contain 1 to 48 characters");
  }
  if (typeof value.createdAt !== "string" || Number.isNaN(Date.parse(value.createdAt)) ||
      new Date(value.createdAt).toISOString() !== value.createdAt) {
    throw new TypeError("invalid saved case date");
  }
  return Object.freeze({
    id: value.id,
    name: value.name,
    createdAt: value.createdAt,
    scenario: validateScenario(value.scenario),
  });
}

export function validateCaseLibrary(value) {
  if (!Array.isArray(value) || value.length > MAX_SAVED_CASES) {
    throw new TypeError("case library exceeds the limit");
  }
  const cases = value.map(validateSavedCase);
  if (new Set(cases.map((item) => item.id)).size !== cases.length) {
    throw new TypeError("case library contains duplicate IDs");
  }
  return cases;
}

export function simulate(module, commands) {
  if (!Array.isArray(commands) || commands.length > MAX_COMMANDS) {
    throw new TypeError("scenario exceeds the command limit");
  }
  const exchange = new module.Exchange();
  try {
    const frames = [{ command: null, events: [], book: exchange.snapshot() }];
    for (const raw of commands) {
      const command = validateCommand(raw);
      const events = command.type === "limit"
        ? exchange.submitLimit(command.side, String(command.price), String(command.qty), command.tif)
        : command.type === "market"
          ? exchange.submitMarket(command.side, String(command.qty))
          : exchange.cancel(String(command.order_id));
      frames.push({ command, events, book: exchange.snapshot() });
    }
    return frames;
  } finally {
    exchange.delete();
  }
}

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function firstDivergence(primary, variant) {
  const length = Math.max(primary.length, variant.length);
  for (let step = 0; step < length; step += 1) {
    const left = primary[step];
    const right = variant[step];
    if (!left || !right || canonical({ events: left.events, book: left.book }) !==
        canonical({ events: right.events, book: right.book })) return step;
  }
  return null;
}

export function analyzeFrames(frames) {
  if (!Array.isArray(frames) || frames.length === 0) throw new TypeError("run has no frames");
  let accepted = 0;
  let rejected = 0;
  let canceled = 0;
  let trades = 0;
  let volume = 0;
  let notional = 0;
  const path = [];
  for (const [step, frame] of frames.entries()) {
    let tradePrice = null;
    for (const event of frame.events) {
      if (event.type === "OrderAccepted") accepted += 1;
      if (event.type === "OrderRejected" || event.type === "CancelRejected") rejected += 1;
      if (event.type === "OrderCanceled") canceled += 1;
      if (event.type === "TradeExecuted") {
        trades += 1;
        volume += event.data.qty;
        notional += event.data.price * event.data.qty;
        tradePrice = event.data.price;
      }
    }
    path.push({
      step,
      bid: frame.book.bids[0]?.price ?? null,
      ask: frame.book.asks[0]?.price ?? null,
      tradePrice,
    });
  }
  const last = path.at(-1);
  return {
    accepted, rejected, canceled, trades, volume,
    vwap: volume === 0 ? null : notional / volume,
    spread: last.bid === null || last.ask === null ? null : last.ask - last.bid,
    path,
  };
}

export async function proofHash(engineVersion, frames) {
  const encoded = new TextEncoder().encode(canonical({ engineVersion, frames }));
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function encodeScenario(raw) {
  const value = validateScenario(raw);
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  if (bytes.length > 8_000) throw new TypeError("scenario is too large to share");
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function decodeScenario(encoded) {
  if (typeof encoded !== "string" || encoded.length > 11_000 || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
    throw new TypeError("invalid shared scenario");
  }
  const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return validateScenario(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
}
