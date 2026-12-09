import createTesEngine from "./tes-engine.js";
import {
  MAX_COMMANDS, MAX_SAVED_CASES, analyzeFrames, decodeScenario, encodeScenario, firstDivergence,
  proofHash, simulate, validateCaseLibrary, validateCommand, validateScenario,
} from "./core.js";

const limit = (side, price, qty, tif = "GTC") => ({ type: "limit", side, price, qty, tif });
const market = (side, qty) => ({ type: "market", side, qty });
const cancel = (order_id) => ({ type: "cancel", order_id });
const PRESETS = {
  partial: {
    primary: [limit("SELL", 100, 8), limit("BUY", 101, 5)],
    variant: [limit("SELL", 100, 8), limit("BUY", 99, 5)],
  },
  priority: {
    primary: [limit("SELL", 101, 5), limit("SELL", 99, 3), market("BUY", 6)],
    variant: [limit("SELL", 101, 5), limit("SELL", 102, 3), market("BUY", 6)],
  },
  tif: {
    primary: [limit("SELL", 100, 4), limit("BUY", 101, 6, "IOC")],
    variant: [limit("SELL", 100, 4), limit("BUY", 101, 6, "FOK")],
  },
  cancel: {
    primary: [limit("BUY", 100, 7), cancel(1), limit("SELL", 100, 7)],
    variant: [limit("BUY", 100, 7), limit("SELL", 100, 7)],
  },
};

const byId = (id) => document.getElementById(id);
const STORAGE_KEY = "tes.exchangeLab.cases.v1";
const form = byId("order-form");
let module;
let scenario;
let executions;
let step = 0;
let timer = null;
let revision = 0;
let savedCases = [];

function message(text, error = false) {
  const element = byId("message");
  element.textContent = text;
  element.classList.toggle("error", error);
}

function clearSharedLink() {
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
}

function readCaseLibrary() {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === null ? [] : validateCaseLibrary(JSON.parse(stored));
}

function writeCaseLibrary(cases) {
  const validated = validateCaseLibrary(cases);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
  savedCases = validated;
  renderCaseLibrary();
}

function renderCaseLibrary() {
  byId("saved-count").textContent = `${savedCases.length} / ${MAX_SAVED_CASES} saved`;
  const list = byId("saved-list");
  list.replaceChildren();
  if (savedCases.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-cases";
    empty.textContent = "No saved cases yet. Save a comparison to revisit it on this device.";
    list.append(empty);
    return;
  }
  for (const item of savedCases) {
    const row = document.createElement("li");
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = item.name;
    const date = document.createElement("span");
    date.textContent = new Date(item.createdAt).toLocaleDateString();
    details.append(name, date);
    const load = document.createElement("button");
    load.type = "button";
    load.textContent = "Open";
    load.addEventListener("click", () => {
      scenario = validateScenario(item.scenario);
      step = 0;
      stopPlayback();
      clearSharedLink();
      document.querySelectorAll("[data-preset]").forEach((button) => button.classList.remove("active"));
      message(`Opened ${item.name} from this device.`);
      void recompute();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-case";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete ${item.name}`);
    remove.addEventListener("click", () => {
      if (!window.confirm(`Delete “${item.name}” from this device?`)) return;
      try {
        writeCaseLibrary(savedCases.filter((candidate) => candidate.id !== item.id));
        message(`Deleted ${item.name}.`);
      } catch (error) {
        message(error instanceof Error ? error.message : String(error), true);
      }
    });
    row.append(details, load, remove);
    list.append(row);
  }
}

function commandText(command) {
  if (command.type === "cancel") return `Cancel order #${command.order_id}`;
  if (command.type === "market") return `${command.side} ${command.qty} at market`;
  return `${command.side} ${command.qty} @ ${command.price} · ${command.tif}`;
}

function eventText(event) {
  const data = event.data;
  switch (event.type) {
    case "TradeExecuted":
      return `${data.qty} @ ${data.price} · maker #${data.maker_order_id} / taker #${data.taker_order_id}`;
    case "OrderAccepted":
      return `#${data.order_id} · ${data.side} ${data.qty} @ ${data.price}`;
    case "OrderRejected":
      return `${data.reason} · ${data.side} ${data.qty} @ ${data.price}`;
    case "TopOfBook":
      return `Bid ${data.best_bid ?? "—"} / Ask ${data.best_ask ?? "—"}`;
    case "OrderPartiallyFilled":
      return `#${data.order_id} · ${data.remaining_qty} remaining`;
    case "OrderFilled":
      return `#${data.order_id} · ${data.last_fill_qty} filled`;
    case "OrderExpired":
    case "OrderCanceled":
      return `Order #${data.order_id}`;
    case "CancelRejected":
      return `Order #${data.order_id} · ${data.reason}`;
    default:
      return event.type;
  }
}

function levelList(id, levels, kind) {
  const container = byId(id);
  container.replaceChildren();
  if (levels.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-level";
    empty.textContent = "No resting orders";
    container.append(empty);
    return;
  }
  const largest = Math.max(...levels.map((level) => level.qty));
  for (const level of levels) {
    const row = document.createElement("div");
    row.className = `level ${kind}`;
    row.style.setProperty("--fill", `${Math.max(10, level.qty / largest * 100)}%`);
    const price = document.createElement("strong");
    price.textContent = String(level.price);
    const qty = document.createElement("span");
    qty.textContent = String(level.qty);
    row.append(price, qty);
    container.append(row);
  }
}

const svgNode = (name, attributes) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
};

function renderPriceChart(name, path, cursor) {
  const chart = byId(`${name}-price-chart`);
  chart.replaceChildren();
  const values = path.flatMap((point) => [point.bid, point.ask, point.tradePrice]).filter((value) => value !== null);
  if (values.length === 0) {
    byId(`${name}-price-range`).textContent = "No prices yet";
    return;
  }
  const minimum = Math.min(...values);
  const maximum = Math.max(...values);
  const x = (index) => 24 + index / Math.max(1, path.length - 1) * 552;
  const y = (value) => maximum === minimum ? 75 : 130 - (value - minimum) / (maximum - minimum) * 110;
  byId(`${name}-price-range`).textContent = `${minimum} – ${maximum} ticks`;
  for (const key of ["bid", "ask"]) {
    let segment = [];
    const flush = () => {
      if (segment.length > 1) chart.append(svgNode("polyline", { class: `price-series ${key}`, points: segment.join(" ") }));
      else if (segment.length === 1) chart.append(svgNode("circle", { class: `price-point ${key}`, cx: segment[0].split(",")[0], cy: segment[0].split(",")[1], r: 3 }));
      segment = [];
    };
    for (const point of path) {
      if (point[key] === null) { flush(); continue; }
      segment.push(`${x(point.step)},${y(point[key])}`);
    }
    flush();
  }
  for (const point of path) {
    if (point.tradePrice !== null) chart.append(svgNode("circle", { class: "price-trade", cx: x(point.step), cy: y(point.tradePrice), r: 4 }));
  }
  chart.append(svgNode("line", { class: "price-cursor", x1: x(cursor), x2: x(cursor), y1: 12, y2: 136 }));
}

function renderAnalytics(name, frames, cursor) {
  const summary = analyzeFrames(frames.slice(0, cursor + 1));
  const metrics = byId(`${name}-metrics`);
  metrics.replaceChildren();
  const items = [
    ["Trades", summary.trades], ["Volume", summary.volume],
    ["VWAP", summary.vwap === null ? "—" : summary.vwap.toFixed(2)],
    ["Spread", summary.spread === null ? "—" : summary.spread],
    ["Accepted", summary.accepted], ["Rejected", summary.rejected],
  ];
  for (const [label, value] of items) {
    const card = document.createElement("div");
    const caption = document.createElement("span");
    const number = document.createElement("strong");
    caption.textContent = label;
    number.textContent = String(value);
    card.append(caption, number);
    metrics.append(card);
  }
  renderPriceChart(name, analyzeFrames(frames).path, cursor);
}

function renderLane(name) {
  const frames = executions[name];
  const commands = scenario[name];
  const cursor = Math.min(step, frames.length - 1);
  const frame = frames[cursor];
  const trades = frames.flatMap((item) => item.events).filter((event) => event.type === "TradeExecuted").length;
  byId(`${name}-count`).textContent = `${commands.length} command${commands.length === 1 ? "" : "s"}`;
  byId(`${name}-trades`).textContent = `${trades} trade${trades === 1 ? "" : "s"}`;
  levelList(`${name}-bids`, frame.book.bids, "bid");
  levelList(`${name}-asks`, frame.book.asks, "ask");
  renderAnalytics(name, frames, cursor);

  const eventContainer = byId(`${name}-events`);
  eventContainer.replaceChildren();
  const visibleEvents = step <= commands.length ? frame.events : [];
  if (visibleEvents.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-events";
    empty.textContent = step === 0 ? "Place an order to begin." : "No events at this step.";
    eventContainer.append(empty);
  }
  for (const event of visibleEvents) {
    const row = document.createElement("div");
    row.className = `event ${event.type === "TradeExecuted" ? "trade" : ""}`;
    const type = document.createElement("strong");
    type.textContent = event.type;
    const detail = document.createElement("span");
    detail.textContent = eventText(event);
    row.append(type, detail);
    eventContainer.append(row);
  }

  const list = byId(`${name}-commands`);
  list.replaceChildren();
  commands.forEach((command, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = index + 1 === step ? "selected" : "";
    button.textContent = commandText(command);
    button.addEventListener("click", () => { step = index + 1; render(); });
    item.append(button);
    list.append(item);
  });
}

function render() {
  const total = Math.max(scenario.primary.length, scenario.variant.length);
  step = Math.min(step, total);
  byId("step-label").textContent = `Step ${step} / ${total}`;
  const scrubber = byId("scrubber");
  scrubber.max = String(Math.max(1, total));
  scrubber.value = String(step);
  scrubber.disabled = total === 0;
  const divergence = firstDivergence(executions.primary, executions.variant);
  byId("divergence").textContent = divergence === null ? "IDENTICAL" : `STEP ${divergence}`;
  byId("divergence-note").textContent = divergence === null
    ? "Both lanes produce the same public events and book states."
    : `The lanes first produce different output after command ${divergence}.`;
  renderLane("primary");
  renderLane("variant");
}

async function recompute() {
  const current = ++revision;
  try {
    executions = {
      primary: simulate(module, scenario.primary),
      variant: simulate(module, scenario.variant),
    };
    render();
    const version = module.engineVersion();
    const [primary, variant] = await Promise.all([
      proofHash(version, executions.primary),
      proofHash(version, executions.variant),
    ]);
    if (current !== revision) return;
    byId("primary-hash").textContent = primary;
    byId("variant-hash").textContent = variant;
  } catch (error) {
    message(error instanceof Error ? error.message : String(error), true);
  }
}

function stopPlayback() {
  if (timer !== null) clearInterval(timer);
  timer = null;
  byId("play").textContent = "Play ▶";
}

function setPreset(name) {
  stopPlayback();
  clearSharedLink();
  scenario = validateScenario({ version: 1, ...PRESETS[name] });
  step = 0;
  document.querySelectorAll("[data-preset]").forEach((button) => {
    button.classList.toggle("active", button.dataset.preset === name);
  });
  message("Example loaded. Edit either lane and compare its trace.");
  void recompute();
}

function updateFormFields() {
  const type = form.elements.namedItem("type").value;
  for (const element of form.querySelectorAll(".order-field")) {
    const hide = type === "cancel";
    element.hidden = hide;
    element.querySelectorAll("input, select").forEach((input) => { input.disabled = hide; });
  }
  for (const element of form.querySelectorAll(".price-field, .tif-field")) {
    const hide = type !== "limit";
    element.hidden = hide;
    element.querySelectorAll("input, select").forEach((input) => { input.disabled = hide; });
  }
  const cancelField = form.querySelector(".cancel-field");
  cancelField.hidden = type !== "cancel";
  cancelField.querySelector("input").disabled = type !== "cancel";
}

function submittedCommand() {
  const data = new FormData(form);
  const type = data.get("type");
  if (type === "cancel") return validateCommand({ type, order_id: Number(data.get("order_id")) });
  if (type === "market") return validateCommand({ type, side: data.get("side"), qty: Number(data.get("qty")) });
  return validateCommand({
    type, side: data.get("side"), price: Number(data.get("price")),
    qty: Number(data.get("qty")), tif: data.get("tif"),
  });
}

function bindControls() {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const lane = form.elements.namedItem("lane").value;
      if (scenario[lane].length >= MAX_COMMANDS) throw new TypeError("lane has reached its 64-command limit");
      scenario[lane] = [...scenario[lane], submittedCommand()];
      clearSharedLink();
      step = scenario[lane].length;
      stopPlayback();
      document.querySelectorAll("[data-preset]").forEach((button) => button.classList.remove("active"));
      message(`Command added to ${lane}.`);
      void recompute();
    } catch (error) {
      message(error instanceof Error ? error.message : String(error), true);
    }
  });
  byId("command-type").addEventListener("change", updateFormFields);
  updateFormFields();
  document.querySelectorAll("[data-preset]").forEach((button) => {
    button.addEventListener("click", () => setPreset(button.dataset.preset));
  });
  document.querySelectorAll("[data-undo]").forEach((button) => {
    button.addEventListener("click", () => {
      const lane = button.dataset.undo;
      scenario[lane] = scenario[lane].slice(0, -1);
      clearSharedLink();
      stopPlayback();
      step = Math.min(step, Math.max(scenario.primary.length, scenario.variant.length));
      message(`Removed the last ${lane} command.`);
      void recompute();
    });
  });
  byId("first").addEventListener("click", () => { step = 0; render(); });
  byId("previous").addEventListener("click", () => { step = Math.max(0, step - 1); render(); });
  byId("next").addEventListener("click", () => {
    step = Math.min(Math.max(scenario.primary.length, scenario.variant.length), step + 1);
    render();
  });
  byId("last").addEventListener("click", () => {
    step = Math.max(scenario.primary.length, scenario.variant.length);
    render();
  });
  byId("scrubber").addEventListener("input", (event) => { step = Number(event.target.value); render(); });
  byId("play").addEventListener("click", () => {
    if (timer !== null) { stopPlayback(); return; }
    byId("play").textContent = "Pause Ⅱ";
    timer = setInterval(() => {
      const total = Math.max(scenario.primary.length, scenario.variant.length);
      if (step >= total) { stopPlayback(); return; }
      step += 1;
      render();
    }, 850);
  });
  byId("share").addEventListener("click", async () => {
    try {
      const fragment = encodeScenario(scenario);
      const url = new URL(location.href);
      url.hash = `s=${fragment}`;
      await navigator.clipboard.writeText(url.href);
      history.replaceState(null, "", url);
      message("Scenario link copied. It contains only the commands in both lanes.");
    } catch (error) {
      message(error instanceof Error ? error.message : String(error), true);
    }
  });
  byId("save-case").addEventListener("click", () => {
    try {
      const name = byId("case-name").value.trim();
      encodeScenario(scenario);
      writeCaseLibrary([{ id: crypto.randomUUID(), name, createdAt: new Date().toISOString(), scenario }, ...savedCases]);
      byId("case-name").value = "";
      message(`Saved ${name} on this device.`);
    } catch (error) {
      message(error instanceof Error ? error.message : String(error), true);
    }
  });
  byId("export-case").addEventListener("click", () => {
    try {
      encodeScenario(scenario);
      const url = URL.createObjectURL(new Blob([JSON.stringify(scenario)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "tes-exchange-scenario.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      message("Scenario JSON exported.");
    } catch (error) {
      message(error instanceof Error ? error.message : String(error), true);
    }
  });
  byId("import-case").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 8_000) throw new TypeError("scenario file is too large");
      scenario = validateScenario(JSON.parse(await file.text()));
      stopPlayback();
      clearSharedLink();
      step = 0;
      document.querySelectorAll("[data-preset]").forEach((button) => button.classList.remove("active"));
      message("Scenario JSON imported. Save it to keep it on this device.");
      void recompute();
    } catch (error) {
      message(error instanceof Error ? error.message : String(error), true);
    } finally {
      event.target.value = "";
    }
  });
}

async function start() {
  try {
    module = await createTesEngine();
    byId("engine-state").textContent = "READY";
    byId("engine-state").classList.add("ready");
    byId("engine-version").textContent = module.engineVersion();
    const shared = location.hash.startsWith("#s=") ? location.hash.slice(3) : null;
    scenario = shared ? decodeScenario(shared) : validateScenario({ version: 1, ...PRESETS.partial });
    bindControls();
    try {
      savedCases = readCaseLibrary();
      message(shared ? "Shared scenario loaded." : "Example loaded. Edit either lane and compare its trace.");
    } catch (error) {
      message(`Case library could not be read: ${error instanceof Error ? error.message : String(error)}`, true);
    }
    renderCaseLibrary();
    await recompute();
  } catch (error) {
    byId("engine-state").textContent = "UNAVAILABLE";
    message(`Could not start the browser engine: ${error instanceof Error ? error.message : String(error)}`, true);
  }
}

void start();
