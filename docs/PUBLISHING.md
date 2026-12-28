# Publishing to npm

CIFuse is released to the npm registry as the unscoped package `cifuse`, so
users can run `npx --yes cifuse --demo` with Node.js 22+ and no Git checkout.
Publishing requires an npm account with write access to the `cifuse` package;
until the first publish happens, `npx cifuse` will report that the package
does not exist yet and the GitHub install remains the fallback.

## Before publishing

1. Use Node.js 22 or newer and run the full test suite: `npm test`.
2. Check exactly what will ship — only runtime files, the examples used by
   `--demo`, `README.md`, `README.pt-BR.md`, and `LICENSE` should be listed:

   ```sh
   npm pack --dry-run
   ```

   The `files` field in `package.json` enforces this (for example,
   `src/action.js` is used by the GitHub Action only and is excluded).
   There are no runtime dependencies and no API keys; keep it that way.
3. Bump `version` in `package.json` (and `package-lock.json`) and confirm
   `cifuse --version` reports the same value — the CLI reads it from
   `package.json` at runtime.

## Publish

```sh
npm whoami          # must show the account that owns the cifuse package
npm publish --access public
```

For a public package, provenance can be added when publishing from GitHub
Actions (`npm publish --provenance` with OIDC); it is not required for a
manual publish.

## After publishing

Verify from a clean npm cache (this also measures cold-start time):

```sh
npx --yes cifuse --demo
npm view cifuse version
```

Then confirm the GitHub release tag (for example `v0.4.0`) matches the npm
version so the registry and GitHub install paths stay in sync.
