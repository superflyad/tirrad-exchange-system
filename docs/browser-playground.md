# Browser exchange lab

The [public exchange lab](https://superflyad.github.io/tirrad-exchange-system/) executes the TES C++20 matching core in WebAssembly. GitHub Pages serves static files; orders, events, and scenarios stay in the browser tab. The browser lab is a focused introduction to matching, while the local Next.js dashboard and Python API provide persisted research runs.

## Explore a scenario

Choose a preset, step through its event tape, then add an order to either lane. Each lane starts a fresh engine and replays its commands from the beginning. The first output divergence compares public events and visible order book snapshots at each step. The SHA-256 fingerprint covers the engine version, commands, events, and book snapshots; matching fingerprints mean those exact serialized traces match. They are reproducibility aids, not signatures or evidence of live market activity.

Each lane also shows trade count, executed volume, volume-weighted average trade price (VWAP), current best bid/ask spread, and accepted/rejected event counts through the replay cursor. The price path plots best bids, best asks, and trade prices over the complete command sequence; the vertical marker follows the cursor. All figures derive from the WebAssembly engine's public events and snapshots in this browser. A fully executed incoming order may produce a trade without an `OrderAccepted` event, so the accepted count is not a count of all submitted commands.

The share button places only the two command sequences in the URL fragment. The fragment is not sent to GitHub Pages when loading the page, although anyone with the link can read the commands and browser extensions or analytics may observe the URL. Avoid putting private information in a scenario.

The local case library can keep up to 24 named comparisons in this browser's storage. Those cases survive a page refresh, but clearing browser data or switching devices removes access to them. Export JSON to make a portable backup; import validates the same strict command and scenario shapes. No case data is sent to TES servers. The library is device-local storage, not a shared hosted database. GitHub Pages does not run the Python API or a shared database, so cross-device history and the full simulation dashboard still require a server.

The browser facade accepts limit, market, and cancel commands for the default symbol. Limit orders support GTC, IOC, and FOK. Each lane allows up to 64 commands; prices range from 1 to 1,000,000 integer ticks and quantities from 1 to 10,000. The facade emits only `{ "type": "...", "data": {...} }` public events and shows up to eight book levels per side. Account, multi-symbol, and persistent simulation workflows remain in the local Python API and dashboard.

## Build and preview locally

Install the [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html) at version 7.0.4, activate its environment, and ensure `em++`, Node.js 22+, Python 3.14+, and Bash are available. Then run:

```bash
./tes playground build
./tes playground preview
```

Open <http://127.0.0.1:4173>. The build script compiles `engine/wasm/bridge.cpp` with the core engine and runs the Node integration tests. Its output is under `out/playground/site/`; serve that directory over HTTP rather than opening `index.html` as a local file. GitHub Actions builds the same directory and deploys it to GitHub Pages on `main`.

The WebAssembly bridge is intentionally separate from `engine/python/bindings.cpp`. Both convert engine internals into explicit public shapes, but the Python binding remains the authoritative Python serialization boundary.
