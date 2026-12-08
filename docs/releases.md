# Releases

TES uses `vMAJOR.MINOR.PATCH` Git tags. The engine version, `web/package.json` version, and tag must agree. Release notes should describe changes to matching behavior, public command/event contracts, the browser lab, and any migration steps.

Before tagging, merge a reviewed change to `main` with the [CI checks](../.github/workflows/ci.yml) green. The [release workflow](../.github/workflows/release.yml) validates the engine, Python simulation, dashboard, and WebAssembly playground from the tagged commit. It then publishes a source-backed GitHub Release with a ZIP of the static browser lab and its SHA-256 checksum. The archive is optional for offline or self-hosted static preview; GitHub Pages tracks `main` independently.

Maintainers can create a release after checks pass:

```bash
git switch main
git pull --ff-only
git tag v0.1.0
git push origin v0.1.0
```

Replace the example tag with the current version. Do not move a published tag; publish a new patch version for corrections. Downloaders can verify the archive with `sha256sum -c tes-browser-playground-v0.1.0.zip.sha256` (using the matching version).
