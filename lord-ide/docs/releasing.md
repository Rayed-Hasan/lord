# Releasing LORD IDE

## One command, per platform

```bash
# Current platform
pnpm release

# Force a platform
pnpm release:win     # NSIS installer + zip + msi
pnpm release:mac     # dmg (arm64 + x64) + zip
pnpm release:linux   # AppImage + deb + rpm
```

What it does:

1. **Builds the claw binary** (`scripts/build-claw.mjs --release`) and stages
   it into `apps/desktop/resources/bin/` (skipped with `--skip-claw`).
2. **Builds all packages** and the web renderer (`pnpm build:packages && pnpm build:web`).
3. **Packages the desktop app** with electron-builder into `apps/desktop/release/`
   and writes a `release-manifest.json` for the website's download endpoints.

Options: `--publish=onTagOrDraft` to publish to GitHub Releases when
`GH_TOKEN` is set, `--skip-claw` for fast iteration.

## Versioning

Uses [Changesets](https://github.com/changesets/changesets):

```bash
pnpm changeset            # declare a change
pnpm version-packages     # bump versions + changelogs
git tag vX.Y.Z && git push --tags   # triggers the Release workflow
```

## CI

- **ci.yml** — every push/PR: install → build → typecheck → lint → unit
  tests → web build → website build, on Ubuntu, Windows and macOS.
- **release.yml** — on tag push: full per-platform packaging with artifact upload.
- **claw.yml** — builds and tests the claw Rust workspace when it changes.

## Code signing (production)

Set these before shipping signed builds:

| Platform | Env vars |
|---|---|
| Windows | `CSC_LINK`, `CSC_KEY_PASSWORD` (EV code signing cert) |
| macOS | `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| Linux | (no signing required) |

Unsigned builds work fine but trigger SmartScreen/Gatekeeper warnings.
