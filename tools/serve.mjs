#!/usr/bin/env node
/**
 * Auralis developer preview server
 * ================================
 *
 * Serves this repository's PHP app on a laptop or container that has no PHP
 * installation, using PHP compiled to WebAssembly (php-cgi-wasm, a PHP-CGI
 * build running under Node.js).
 *
 * It behaves like the shared-hosting target the app is written for:
 *   - PHP files execute through a real CGI request cycle, with $_SERVER,
 *     sessions, cookies, request bodies and php://input behaving normally.
 *   - The checkout is mounted read/write, so a fresh clone with no config.php
 *     runs in the app's built-in non-billable preview mode and can write to
 *     storage/ exactly as it would on hosting.
 *   - Static assets are streamed straight from the checkout.
 *   - Every visitor keeps a separate cookie jar and PHP session.
 *
 * This file is development tooling. Do not upload it to production hosting and
 * do not use it as a public server: it has no TLS, no rate limiting, and runs
 * one PHP worker that handles a single request at a time.
 *
 * Usage:
 *   npm --prefix tools install
 *   npm --prefix tools start                 # http://0.0.0.0:8080
 *   PORT=9000 npm --prefix tools start
 *
 * Environment:
 *   PORT          listen port (default 8080)
 *   HOST          listen address (default 0.0.0.0)
 *   APP_ROOT      document root to serve (default the repository root)
 *   PHP_VERSION   8.0 | 8.1 | 8.2 | 8.3 | 8.4 | 8.5 (default 8.4)
 *   RUNTIME_DIR   writable dir for PHP session files (default <repo>/.runtime)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '..');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const APP_ROOT = path.resolve(process.env.APP_ROOT || DEFAULT_ROOT);
const PHP_VERSION = process.env.PHP_VERSION || '8.4';
const RUNTIME_DIR = path.resolve(process.env.RUNTIME_DIR || path.join(APP_ROOT, '.runtime'));
const SESSION_DIR = path.join(RUNTIME_DIR, 'sessions');

/** Virtual filesystem paths used inside the WebAssembly runtime. */
const DOCROOT = '/app';
const SESSION_MOUNT = '/runtime-sessions';

/** Document index candidates, in Apache's usual order. */
const DIRECTORY_INDEXES = ['index.html', 'index.htm', 'index.php'];

/** Extensions streamed directly by this server, with explicit content types. */
const STATIC_TYPES = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webmanifest: 'application/manifest+json',
};

/** Extensions handed to the PHP runtime. */
const PHP_TYPES = new Set(['php', 'phar']);

/** Request headers forwarded to PHP as HTTP_* server variables. */
const FORWARDED_HEADERS = [
  'accept',
  'accept-encoding',
  'accept-language',
  'content-type',
  'origin',
  'referer',
  'sec-fetch-mode',
  'sec-fetch-site',
  'user-agent',
  'x-csrf-token',
  'x-forwarded-for',
  'x-requested-with',
];

/** Headers that belong to the HTTP envelope rather than the CGI environment. */
const UNSET_HEADERS = new Set(['connection', 'content-length', 'cookie', 'host', 'transfer-encoding']);

/**
 * Paths the shipped .htaccess files deny in production. The preview has no
 * Apache, so the same rules are enforced here: configuration files, the shared
 * bootstrap, runtime storage, and anything that lives in a dot directory
 * (.git, .htaccess, ...).
 */
const DENIED_PATHS = new Set(['/config.php', '/config.example.php', '/README.md', '/api/bootstrap.php']);
const DENIED_PREFIXES = ['/storage'];

const isDeniedPath = (pathname) => {
  const normalized = pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';

  if (DENIED_PATHS.has(normalized) || DENIED_PATHS.has(`${normalized}/index.php`)) return true;
  if (DENIED_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`))) return true;

  return normalized
    .split('/')
    .some((segment) => segment.startsWith('.') && segment !== '.' && segment !== '..');
};

/* -------------------------------------------------------------------------- *
 * Cookies
 *
 * php-cgi-wasm keeps a single cookie jar on the runtime, which would mix
 * visitors together. We hand the runtime a fresh jar for every request, seeded
 * from that request's Cookie header, so sessions stay isolated per browser the
 * way they would behind Apache or nginx.
 * -------------------------------------------------------------------------- */
class RequestCookieJar {
  cookies = new Map();

  constructor(cookieHeader = '') {
    if (cookieHeader) {
      for (const pair of String(cookieHeader).split(';')) {
        const value = pair.trim();
        if (value) this.store(value);
      }
    }
  }

  store(rawCookie) {
    const parts = String(rawCookie).split(';').map((part) => part.trim());
    const cookie = { created: Date.now(), raw: rawCookie };
    let name = '';

    for (const part of parts) {
      const equal = part.indexOf('=');
      const key = equal === -1 ? part : part.slice(0, equal);
      const value = equal === -1 ? '' : part.slice(equal + 1);
      const lower = key.toLowerCase();

      if (!name) {
        name = key;
        cookie.name = key;
        cookie.value = value;
      } else if (lower === 'expires') {
        cookie.expires = new Date(value).getTime();
      } else if (lower === 'max-age') {
        cookie['max-age'] = 1000 * Number(value);
      } else {
        cookie[lower] = value;
      }
    }

    if (!name) return;

    const expired = (cookie.expires && cookie.expires <= Date.now())
      || (Number.isFinite(cookie['max-age']) && cookie['max-age'] <= 0);

    if (expired) {
      this.cookies.delete(name);
      return;
    }

    this.cookies.set(name, cookie);
  }

  retrieve(requestPath = null) {
    const now = Date.now();
    const found = [];

    for (const cookie of this.cookies.values()) {
      if ((cookie.expires && cookie.expires <= now) || (Number.isFinite(cookie['max-age']) && cookie['max-age'] <= 0)) {
        this.cookies.delete(cookie.name);
        continue;
      }
      if (requestPath === null || !cookie.path || cookie.path === requestPath.slice(0, cookie.path.length)) {
        found.push(cookie);
      }
    }

    return found;
  }

  dump(requestPath = null) {
    return this.retrieve(requestPath).map((cookie) => cookie.raw).join('\n');
  }

  load(rawCookies) {
    for (const line of String(rawCookies).trim().split('\n')) {
      if (line) this.store(line);
    }
  }

  toEnv(requestPath = null) {
    return this.retrieve(requestPath).map((cookie) => `${cookie.name}=${cookie.value}`).join(';');
  }
}

/* -------------------------------------------------------------------------- *
 * PHP runtime
 * -------------------------------------------------------------------------- */
async function loadRuntime() {
  try {
    return await import('php-cgi-wasm/PhpCgiNode');
  } catch (error) {
    console.error('The WebAssembly PHP runtime is not installed yet.');
    console.error('Install it once with:  npm --prefix tools install\n');
    console.error(String(error?.message || error));
    process.exit(1);
  }
}

const phpIni = [
  '# Generated by tools/serve.mjs — developer preview runtime only.',
  'display_errors = stderr',
  'display_startup_errors = stderr',
  'error_reporting = E_ALL',
  'log_errors = 0',
  'date.timezone = UTC',
  `session.save_path = "${SESSION_MOUNT}"`,
  'session.use_strict_mode = 0',
  'session.cookie_httponly = 1',
  'memory_limit = 256M',
  'post_max_size = 16M',
  'upload_max_filesize = 16M',
  'max_execution_time = 120',
  '',
].join('\n');

const phpErrors = [];
let forwardedEnvKeys = new Set();

/** Simple markup for harness-generated responses (never used for PHP output). */
const errorPage = (status, title, detail) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${status} ${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#111322;color:#e8e6f0;
font:16px/1.6 system-ui,sans-serif}main{max-width:38rem;padding:2rem}h1{font-size:1.5rem;margin:0 0 .5rem}
p{color:#a8a4bd;margin:0 0 1rem}code{color:#f0b48a}</style></head>
<body><main><h1>${status} — ${title}</h1><p>${detail}</p>
<p><code>tools/serve.mjs</code> — Auralis development preview server</p></main></body></html>`;

async function start() {
  if (!fs.existsSync(path.join(APP_ROOT, 'index.php'))) {
    console.error(`No index.php found in ${APP_ROOT}. Set APP_ROOT to the app directory.`);
    process.exit(1);
  }

  fs.mkdirSync(SESSION_DIR, { recursive: true });

  // php-cgi-wasm mounts its internal /persist and /config volumes under the
  // process working directory by default. Keep that state inside .runtime so
  // the checkout stays clean.
  const persistRoot = path.join(RUNTIME_DIR, 'runtime');
  fs.mkdirSync(path.join(persistRoot, 'config'), { recursive: true });
  fs.mkdirSync(path.join(persistRoot, 'persist'), { recursive: true });

  const { PhpCgiNode } = await loadRuntime();

  const php = new PhpCgiNode({
    version: PHP_VERSION,
    docroot: DOCROOT,
    prefix: '/',
    types: { css: STATIC_TYPES.css, js: STATIC_TYPES.js, json: STATIC_TYPES.json, svg: STATIC_TYPES.svg },
    ini: phpIni,
    persist: [
      { mountPath: '/config', localPath: path.join(persistRoot, 'config') },
      { mountPath: '/persist', localPath: path.join(persistRoot, 'persist') },
    ],
    onRequest: () => {
      if (phpErrors.length) {
        process.stderr.write(`[php] ${phpErrors.join('')}\n`);
        phpErrors.length = 0;
      }
    },
  });

  /**
   * Mount the checkout and the session directory into a runtime instance.
   *
   * php-cgi-wasm recreates its runtime instance whenever a PHP process exits
   * abnormally (an uncaught fatal error, for example). A replacement instance
   * starts with an empty in-memory filesystem, so mounts are re-applied lazily
   * before each request.
   */
  const mount = (instance) => {
    if (!instance.FS.analyzePath(DOCROOT).exists) instance.FS.mkdir(DOCROOT);
    if (!instance.FS.mounts?.[DOCROOT]) {
      instance.FS.mount(instance.FS.filesystems.NODEFS, { root: APP_ROOT }, DOCROOT);
    }

    if (!instance.FS.analyzePath(SESSION_MOUNT).exists) instance.FS.mkdir(SESSION_MOUNT);
    if (!instance.FS.mounts?.[SESSION_MOUNT]) {
      instance.FS.mount(instance.FS.filesystems.NODEFS, { root: SESSION_DIR }, SESSION_MOUNT);
    }

    if (typeof instance.printErr === 'function') {
      instance.printErr = (line) => phpErrors.push(String(line));
    }

    return instance;
  };

  let binary = mount(await php.binary);

  const currentBinary = async () => {
    const instance = await php.binary;
    if (instance !== binary) {
      binary = mount(instance);
      console.warn('[runtime] PHP worker was recycled; filesystem mounts re-applied');
    }
    return binary;
  };

  // The runtime is a single PHP worker: never let two requests overlap.
  let tail = Promise.resolve();
  const exclusive = (task) => {
    const run = tail.then(task, task);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };

  const hasConfig = fs.existsSync(path.join(APP_ROOT, 'config.php'))
    || fs.existsSync(path.join(APP_ROOT, '..', 'auralis-config.php'));

  const cgiEnvFor = (headers) => {
    const env = {};
    const put = (name, value) => {
      env[`HTTP_${name.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`] = value === undefined || value === null
        ? ''
        : String(value);
    };

    for (const name of FORWARDED_HEADERS) put(name, '');
    for (const [name, value] of Object.entries(headers)) {
      if (UNSET_HEADERS.has(name)) continue;
      put(name, Array.isArray(value) ? value.join(', ') : value);
    }
    return env;
  };

  /** Resolve a URL path to a file inside the checkout, without escaping it. */
  const resolvePath = (pathname) => {
    const relative = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const target = path.join(APP_ROOT, relative);

    if (target !== APP_ROOT && !target.startsWith(APP_ROOT + path.sep)) {
      return null;
    }

    return fs.existsSync(target) ? target : null;
  };

  const log = (req, status, startedAt) => {
    const time = new Date().toISOString().slice(11, 19);
    console.log(`${time} ${String(status).padStart(3)} ${String(req.method).padEnd(4)} ${req.url} ${Date.now() - startedAt}ms`);
  };

  const sendBuffer = (req, res, status, headers, payload) => {
    res.writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : payload);
  };

  const handleStatic = (req, res, filePath, startedAt) => {
    const extension = path.extname(filePath).slice(1).toLowerCase();
    const contentType = STATIC_TYPES[extension] || 'application/octet-stream';
    const payload = fs.readFileSync(filePath);

    // Static files are read per request so the preview always reflects the
    // file on disk; no caching headers means a plain refresh shows changes.
    sendBuffer(req, res, 200, {
      'content-type': contentType,
      'content-length': String(payload.length),
      'cache-control': 'no-cache',
    }, payload);
    log(req, 200, startedAt);
  };

  const handle = async (req, res) => {
    const startedAt = Date.now();
    const requestUrl = new URL(req.url, 'http://localhost');
    let pathname;

    try {
      pathname = decodeURIComponent(requestUrl.pathname);
    } catch {
      sendBuffer(req, res, 400, { 'content-type': 'text/plain; charset=utf-8' }, '400 Bad Request');
      log(req, 400, startedAt);
      return;
    }

    if (isDeniedPath(pathname)) {
      sendBuffer(req, res, 403, { 'content-type': 'text/html; charset=utf-8' },
        errorPage(403, 'Forbidden', `The deployment rules deny <code>${pathname.replace(/[<>&]/g, '')}</code>. See the project .htaccess files.`));
      log(req, 403, startedAt);
      return;
    }

    // Apache-style directory index resolution before choosing a handler.
    let target = resolvePath(pathname);
    if (target && fs.statSync(target).isDirectory()) {
      const index = DIRECTORY_INDEXES.map((name) => path.join(target, name)).find((candidate) => fs.existsSync(candidate));
      if (!index) {
        sendBuffer(req, res, 403, { 'content-type': 'text/html; charset=utf-8' },
          errorPage(403, 'Forbidden', 'Directory listings are disabled, exactly as the app\'s .htaccess requests.'));
        log(req, 403, startedAt);
        return;
      }
      target = index;
    }

    // Serve existing static files directly; unknown paths never reach PHP, so
    // a stray 404 cannot destabilise the WebAssembly worker.
    if (target) {
      const extension = path.extname(target).slice(1).toLowerCase();
      if (!PHP_TYPES.has(extension)) {
        handleStatic(req, res, target, startedAt);
        return;
      }
    } else {
      const notFound = errorPage(404, 'Not found', `Nothing is served at <code>${pathname.replace(/[<>&]/g, '')}</code>.`);
      sendBuffer(req, res, 404, { 'content-type': 'text/html; charset=utf-8' }, notFound);
      log(req, 404, startedAt);
      return;
    }

    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const encrypted = forwardedProto === 'https' || Boolean(req.socket?.encrypted);
    const headers = new Map(Object.entries(req.headers));
    if (req.headers['content-type']) headers.set('Content-Type', req.headers['content-type']);

    const runtimeUrl = `${pathname}${requestUrl.search}`;

    const response = await exclusive(async () => {
      const instance = await currentBinary();

      // PHP warns and drops the session if its save_path disappeared underneath
      // it; recreate the directory when something removed it.
      if (!fs.existsSync(SESSION_DIR)) fs.mkdirSync(SESSION_DIR, { recursive: true });

      const env = cgiEnvFor({ ...req.headers, 'x-forwarded-proto': forwardedProto });
      for (const key of forwardedEnvKeys) {
        if (!(key in env)) instance.ccall('wasm_sapi_cgi_putenv', 'number', ['string', 'string'], [key, '']);
      }
      forwardedEnvKeys = new Set(Object.keys(env));
      php.env = env;
      php.cookieJar = new RequestCookieJar(req.headers.cookie || '');

      return php.request({
        url: runtimeUrl,
        method: req.method,
        headers,
        connection: { encrypted },
        arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
      });
    });

    phpErrors.length = 0;

    if (!(response instanceof Response)) {
      sendBuffer(req, res, 200, { 'content-type': 'text/plain; charset=utf-8' }, String(response ?? ''));
      log(req, 200, startedAt);
      return;
    }

    const outHeaders = {};
    for (const [name, value] of response.headers.entries()) {
      const lower = name.toLowerCase();
      if (lower === 'set-cookie' || lower === 'status' || lower === 'x-php-wasm-cache-time') continue;
      outHeaders[lower] = value;
    }

    const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    if (cookies.length) outHeaders['set-cookie'] = cookies;

    const payload = Buffer.from(await response.arrayBuffer());
    sendBuffer(req, res, response.status, outHeaders, payload);
    log(req, response.status, startedAt);
  };

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      console.error(`[error] ${req.method} ${req.url}`, error);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('500 Internal Server Error');
    });
  });

  server.listen(PORT, HOST, () => {
    console.log('Auralis developer preview');
    console.log(`  app root     ${APP_ROOT}`);
    console.log(`  PHP          ${PHP_VERSION} (WebAssembly CGI, no local PHP needed)`);
    console.log(`  listening    http://${HOST}:${PORT}`);
    console.log(`  config.php   ${hasConfig ? 'present' : "missing — running in the app's non-billable preview mode"}`);
    console.log(`  sessions     ${SESSION_DIR}`);
    console.log('  note         development server: single worker, no TLS, never expose it publicly');
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 2000).unref();
    });
  }
}

process.on('unhandledRejection', (error) => {
  console.error('[unhandled]', error);
});

await start();
