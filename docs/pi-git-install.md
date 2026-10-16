# Maintain Advisor bridge Git installations

The maintained `LumenYoung/billion-context-pi` fork adds the [Advisor read-only bridge](readonly-context.md) to the upstream compression core. Its remote production source is:

```text
git:github.com/LumenYoung/billion-context-pi@2026-10-01_pi-production-install
```

Pi loads `dist/index.js` and omits development dependencies for Git installations. Publish the complete prebuilt `dist/`, including shared chunks, declarations and source maps. Installation does not run a compiler or a custom `prepare` hook; maintainers build explicitly before publishing.

## Build and validate

Use Node.js 22.19.0 or later with development and peer dependencies available. In the development checkout, with `NODE_ENV` unset and development dependencies not omitted, run:

```bash
npm ci
npm run typecheck
npm run build
npm test
```

Commit the complete `dist/` alongside source or build changes. Keep the exact `acp-kernel` pin and lockfile synchronized. CI checks committed production artifacts before rebuilding, then rejects changed or untracked build output. Follow the repository's issue, PR and human-only merge requirements before advancing the production branch.

## Check a published candidate

Set `RELEASE_COMMIT` to the full published candidate SHA. Use a fresh checkout without existing dependencies or generated output:

```bash
git clone https://github.com/LumenYoung/billion-context-pi.git acp-install-check
cd acp-install-check
git checkout --detach "$RELEASE_COMMIT"
npm install --omit=dev --legacy-peer-deps
```

This installation must use the committed artifacts without a compiler. CI also verifies the entrypoints and host-independent contract chunk; installation alone does not validate ACP or Advisor behavior.

After review and human merge, install the remote production source through Pi:

```bash
pi install git:github.com/LumenYoung/billion-context-pi@2026-10-01_pi-production-install
```

Record the resolved commit and reload or restart affected Pi sessions. Validate ACP and its Advisor consumer together, including historical retrieval, disclosure and cancellation. A branch-tracking deployment can advance during routine updates; a full-SHA deployment advances only when its source pin changes. Keep a known-good remote SHA for rollback.
