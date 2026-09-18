# Local preview server (development only)

`serve.mjs` runs this repository's PHP application **without installing PHP**. It
uses [php-cgi-wasm](https://www.npmjs.com/package/php-cgi-wasm), a PHP-CGI build
compiled to WebAssembly, hosted by Node.js, and exposes it over HTTP exactly like
the shared-hosting target the app is written for.

Everything in this folder is development tooling. It is not part of the product
and must never be uploaded to production hosting.

## Quick start

```bash
npm --prefix tools install
npm --prefix tools start
```

Then open <http://localhost:8080>.

If `config.php` / `auralis-config.php` is absent, the app runs in its built-in
**non-billable preview mode**: accounts, plans, quotas and the workspace are all
real, but no provider is contacted and no Stripe session can be created. Add a
real configuration file to exercise the live flow.

## Options

| Environment variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Listen port. |
| `HOST` | `0.0.0.0` | Listen address. |
| `APP_ROOT` | repository root | Document root to serve. |
| `PHP_VERSION` | `8.4` | `8.0`–`8.5` WebAssembly runtime to boot. |
| `RUNTIME_DIR` | `<repo>/.runtime` | Writable directory holding PHP session files. |

```bash
PORT=9000 PHP_VERSION=8.3 npm --prefix tools start
```

## What behaves like production

- PHP runs a real CGI request cycle: `$_SERVER`, sessions, cookies, JSON bodies,
  file uploads and `php://input` all work as they do behind Apache.
- The checkout is mounted read/write inside the runtime, so `storage/*.json`
  keeps its file-locked behaviour and can be inspected after a request.
- Static assets are streamed from the checkout with explicit content types.
- Every visitor keeps its own cookie jar and PHP session, so two browsers do not
  share a login.

## What it is not

- Not a public server: no TLS, no rate limiting, and a single PHP worker handles
  one request at a time. Use it for local development only.
- Not a substitute for the deploy checklist in the main README. Verify on real
  hosting before charging customers.
- Not available for the production deployment itself; Hostinger runs normal PHP.
