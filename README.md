# Tirrad Exchange System

[![CI](https://github.com/superflyad/tirrad-exchange-system/actions/workflows/ci.yml/badge.svg)](https://github.com/superflyad/tirrad-exchange-system/actions/workflows/ci.yml)
[![Browser playground](https://github.com/superflyad/tirrad-exchange-system/actions/workflows/pages.yml/badge.svg)](https://github.com/superflyad/tirrad-exchange-system/actions/workflows/pages.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Run the exchange lab in your browser](https://superflyad.github.io/tirrad-exchange-system/)** · [Releases](https://github.com/superflyad/tirrad-exchange-system/releases) · [Public dashboard hosting](docs/public-hosting.md)

TES is a deterministic exchange simulator for market structure research and repeatable strategy experiments. Its C++20 engine handles order matching; Python validates commands and events, runs simulations, and persists results; a local FastAPI service and Next.js dashboard expose runs, replay data, and comparisons.

TES is research software. It is designed for local experiments and analysis, not live trading or a production exchange.

## What you can do

- Submit limit and cancel commands to a deterministic matching engine.
- Run seeded market sessions, strategy simulations, backtests, and benchmarks.
- Save runs, verify replay results, and inspect events and market data.
- Explore stored runs, live progress, and comparisons in the local dashboard.
- Fork two order sequences in the browser, inspect the first divergence and run analytics, and save or export cases locally.

## Repository map

| Path | Purpose |
| --- | --- |
| `engine/` | C++20 matching engine, tests, benchmarks, and Python bindings |
| `sim/` | Strict Python models, simulation, strategies, analytics, persistence, and API |
| `web/` | Next.js dashboard, static WebAssembly playground, and frontend tests |
| `docs/` | Architecture, API, and workflow guides |
| `examples/` | Runnable Python examples |
| `tes` | Single command entry point for checks and local workflows |

The Python-visible event contract is exactly `{ "type": "...", "data": {...} }`. The binding layer converts engine output before Python code validates it; see [architecture](docs/ARCHITECTURE.md).

## Quick start

For a zero-install first run, open the [browser exchange lab](https://superflyad.github.io/tirrad-exchange-system/). It runs the C++ matching core locally in WebAssembly. See [browser playground](docs/browser-playground.md) for its command limits, replay fingerprints, and self-hosting instructions.

Prerequisites: CMake 3.24+, a C++20 compiler, Python 3.14+, Node.js 22+, npm, and Bash. Windows users should run `./tes` from Git Bash and have Visual Studio 2026 C++ tools installed. Linux users need Ninja. The dashboard and API run locally on ports 3000 and 8000 by default.

```bash
git clone https://github.com/superflyad/tirrad-exchange-system.git
cd tirrad-exchange-system
python -m venv .venv
```

Activate the environment with `source .venv/bin/activate` on Linux/macOS or `source .venv/Scripts/activate` in Windows Git Bash, then:

```bash
python -m pip install -r requirements.txt pybind11 pytest
npm ci --prefix web
./tes check python-release
./tes dev --demo-run
```

Open <http://127.0.0.1:3000>. `dev --demo-run` starts the persisted API and dashboard, creates a sample run, and prints its run ID. Press Ctrl+C to stop both processes. The API health endpoint is <http://127.0.0.1:8000/health>. If a default port is busy, `./tes dev` prints the selected nearby port. See [local development](docs/local-development.md) for manual startup and configuration.

## Common commands

```bash
./tes sim demo                 # deterministic crossing-order example
./tes sim list-strategies      # available strategies
./tes sim run --strategy crossing_taker
./tes api serve --store sqlite # local API without the dashboard
./tes api demo-run             # create a run through a running API
./tes bench --json             # engine benchmark result
./tes playground build         # build the browser lab with Emscripten
./tes playground preview       # preview the built lab at 127.0.0.1:4173
./tes help
```

See the [CLI guide](docs/cli.md), [API guide](docs/api.md), and [dashboard guide](docs/dashboard.md) for more workflows.

## Validation

```bash
./tes check                    # configure, build, and test the C++ engine
./tes check python-release     # build Python bindings and run sim/tests
cd web
npm run type-check
npm test
npm run build
```

CI runs the engine, Python, and dashboard checks on changes to `main` and on pull requests. On Windows, generated CMake caches can retain an old Visual Studio compiler path after an upgrade; `cmake --fresh --preset debug-msvc` and `cmake --fresh --preset release-msvc-python` refresh those local caches.

The full dashboard can be hosted on Railway Free or with the included HTTPS Docker Compose stack and persistent SQLite volume; see [public hosting](docs/public-hosting.md). The repository's public GitHub Pages lab is available now. The server dashboard needs a host account before it can be published.

Tagged `v*` releases publish a downloadable browser lab archive and SHA-256 checksum after validation. See [release process](docs/releases.md).

## Contributing and security

Read [CONTRIBUTING.md](.github/CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before changing the strict command or event contracts. Use the [issue tracker](https://github.com/superflyad/tirrad-exchange-system/issues) for bugs and enhancements. Report vulnerabilities through the process in [SECURITY.md](SECURITY.md).

Licensed under the [MIT License](LICENSE).
