# TES CLI Usage Guide

The `./tes` command is the single entry point for build, validation, and simulation workflows in Tirrad Exchange System (TES).

## Validation commands

### Build and test the C++ engine

```bash
./tes check
```

Configures and builds the default CMake preset, then runs its CTest suite.

### Run Python-focused checks

```bash
./tes check python
```

Builds the Python bindings and runs `sim/tests` with pytest.

### Run Python release checks (minimum required for Python-only changes)

```bash
./tes check python-release
```

On Windows, builds the bindings in Release mode and runs `sim/tests`. On Linux, uses the Ninja Python preset. Both paths require `pybind11` and `pytest`.

## Simulation commands

### Run the demo simulation

```bash
./tes sim demo
```

Runs two crossing orders and prints the event and trade counts.

### List available strategies

```bash
./tes sim list-strategies
```

Prints the available strategy names that can be used with `./tes sim run`.

### Run a strategy simulation

```bash
./tes sim run --strategy crossing_taker
```

Runs a deterministic simulation using the `crossing_taker` strategy and prints its summary.

### Save a simulation run

```bash
./tes sim save
```

Runs a built-in deterministic sample, saves it under `out/runs/`, and prints the saved path. Use the final directory name as `run_id` in the next commands.

### Inspect a saved run

```bash
./tes sim inspect <run_id>
```

Loads a saved run and prints its event and trade counts.

### Replay a saved run

```bash
./tes sim replay <run_id>
```

Replays the saved event stream and prints its total event count.

## Browser exchange lab

```bash
./tes playground build
./tes playground preview
```

The build requires an activated Emscripten SDK 7.0.4 and Node.js 22+. Preview serves `out/playground/site` at <http://127.0.0.1:4173>. See [browser playground](browser-playground.md).

## Local operator stack

```bash
npm ci --prefix web
./tes dev --demo-run
```

This starts the persisted API and dashboard and prints the sample run ID. See [local development](local-development.md) for ports and manual startup. Run `./tes help` for all entry points.
