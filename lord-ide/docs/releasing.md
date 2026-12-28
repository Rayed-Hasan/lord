# Release packaging

The repository has Electron Builder targets for Windows, macOS, and Linux. The scripts are packaging machinery; a successful package build still needs installation and acceptance checks on a clean machine for each platform.

## Package commands

From `lord-ide/`:

```bash
pnpm release:win
pnpm release:mac
pnpm release:linux
```

The root release script prepares the desktop renderer with `scripts/build-desktop.mjs`, then invokes Electron Builder for the selected platform. `build-desktop.mjs` expects a previously built `apps/web/.next` or `apps/web/out` directory. Build packages and the web renderer before packaging when they are not already present:

```bash
pnpm build:packages
pnpm build:web
pnpm release:win
```

The default output directory is `apps/desktop/release/`. Exact artifacts depend on the Electron Builder configuration in `apps/desktop/package.json` and the host/build environment.

## Important script limits

- `scripts/release.mjs` accepts a target platform and `--skipRenderer`. Its `--publish` option currently does not invoke a publishing command; use the configured CI release workflow for publication.
- The release script does not itself establish that the Rust `claw` executable is present in the packaged resources.
- The release helper runs the selected packaging target from the current host. Cross-platform artifacts should be produced by the matching CI runner rather than assumed to build correctly from another OS.
- Website download links are not proof that the matching artifacts exist or have passed installation tests.

## Acceptance checklist

Before publishing, build and install each target artifact on a clean machine. Verify folder open, file save, provider setup, agent context and proposed-edit review, terminal, LSP availability, Git actions, and update behavior. Separately exercise Docker-dependent Testcontainers paths and the permission boundary for workspace and command execution.

Code-signing settings are defined in `apps/desktop/package.json` and the relevant Electron Builder environment variables. This page does not claim current installers are signed or published.
