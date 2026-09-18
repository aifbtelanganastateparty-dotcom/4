# Auralis — multi-model answers, refined

Auralis is a self-contained PHP web app for selling an AI answer studio. A customer selects one or more LLMs, Auralis runs the selected providers in parallel, and an optional editor model turns the strongest independent drafts into one useful final response.

It is intentionally built with **HTML, CSS, vanilla JavaScript, and PHP only**—no Node build, database server, Composer dependency, or client-side API keys. That makes it practical to upload to Hostinger shared hosting.

> **Fresh-clone behavior:** without a real `config.php`, the app opens in clearly labelled non-billable preview mode. It never contacts an LLM or Stripe until you add real server-side credentials.

## What is included

- Premium responsive answer-studio UI with local, browser-only recent-work history.
- Password-based account creation/sign-in using PHP sessions and `password_hash`.
- Multi-provider wrapper for **OpenAI**, **Anthropic**, and **Google Gemini**.
  - Selected providers are requested concurrently with cURL multi.
  - Two or more successful drafts can be reconciled by a configured editor provider.
  - API keys remain in PHP configuration; they are never sent to the browser.
- Server-enforced plan limits and model-count limits.
- **Stripe Checkout** subscriptions for Starter, Pro, and Studio.
- Stripe Billing Portal link for existing subscribers.
- Signed Stripe webhook handler for subscription lifecycle updates.
- Flat JSON storage with file locks: easy to use on shared hosting and protected with `.htaccess` in the included default layout.
- Starter Terms and Privacy pages with clear placeholders to complete before launch.
- Hostinger-focused deployment and launch instructions below.

## Project layout

```text
index.php                 Product workspace
success.php               Stripe return screen
assets/css/app.css        All visual styling
assets/js/app.js          UI, auth, billing, chat interactions
api/auth.php              Registration, login, logout, session status
api/chat.php              Multi-LLM orchestration and quota enforcement
api/checkout.php          Stripe Checkout session creation
api/portal.php            Stripe customer portal session creation
api/payment-status.php    Checkout return verification
api/webhook.php           Verified Stripe webhook receiver
api/bootstrap.php         Shared auth, storage, billing, and HTTP helpers
config.example.php        Safe configuration template
storage/                  Runtime JSON files (ignored by Git)
```

## 1. Configure the app

Copy `config.example.php` to a private configuration file and replace every placeholder.

### Recommended Hostinger layout

If your document root is `public_html`, upload this repository **inside** `public_html`, then place the copied configuration one level higher as:

```text
/home/ACCOUNT/auralis-config.php
/home/ACCOUNT/public_html/index.php
```

`api/bootstrap.php` automatically prefers `../auralis-config.php`. This is safer than keeping secrets in the public web root.

Set its storage path outside `public_html` too:

```php
return [
    'app_url' => 'https://app.your-domain.com',
    'demo_mode' => false,
    'storage_path' => __DIR__ . '/auralis-storage',

    'openai_api_key' => 'sk-...',
    'openai_model' => 'gpt-4.1-mini',
    'anthropic_api_key' => '...',
    'anthropic_model' => 'claude-sonnet-4-20250514',
    'gemini_api_key' => '...',
    'gemini_model' => 'gemini-2.5-flash',
    'refiner_provider' => 'openai',

    'stripe_secret_key' => 'sk_live_...',
    'stripe_webhook_secret' => 'whsec_...',
    'stripe_price_starter' => 'price_...',
    'stripe_price_pro' => 'price_...',
    'stripe_price_studio' => 'price_...',
];
```

If an outside-root file is not possible, copy it to `config.php` in the app root. That filename is denied by the included root `.htaccess`, but outside-root storage is still preferred.

### LLM setup

Add at least one provider key. Add two or three to enable the product’s real multi-model value.

| Provider | Required config keys | API route used |
| --- | --- | --- |
| OpenAI | `openai_api_key`, `openai_model` | Chat Completions |
| Anthropic | `anthropic_api_key`, `anthropic_model` | Messages |
| Gemini | `gemini_api_key`, `gemini_model` | Generate Content |

The configured `refiner_provider` must name an available provider (`openai`, `anthropic`, or `gemini`). When only one model succeeds, its answer is returned. When several succeed but the refiner is unavailable, Auralis safely returns the strongest candidate instead of failing the customer’s request.

Choose models and plan allowances based on your actual vendor cost. The public names, prices, quotas, and max selected models live in `plan_catalog()` inside `api/bootstrap.php` so they can be adjusted in one place.

## 2. Set up Stripe subscriptions

This implementation uses Stripe-hosted Checkout because card details never touch your shared hosting server.

1. Create a Stripe account and complete its business, payout, tax, and verification steps.
2. In **Stripe Dashboard → Product catalog**, create three recurring **monthly** prices matching the product cards:
   - Starter — `$19/month`
   - Pro — `$49/month`
   - Studio — `$119/month`
3. Copy the three `price_...` IDs into `stripe_price_starter`, `stripe_price_pro`, and `stripe_price_studio`.
4. Put your Stripe secret key in `stripe_secret_key`.
   - Start with `sk_test_...` while testing.
   - Use `sk_live_...` only when your website and webhook are live.
5. In **Stripe Dashboard → Settings → Billing → Customer portal**, activate and configure the portal. Customers use it to update payment details, cancel, or change a subscription.
6. Create a webhook endpoint:

   ```text
   https://app.your-domain.com/api/webhook.php
   ```

   Subscribe it to these events:

   ```text
   checkout.session.completed
   checkout.session.async_payment_succeeded
   customer.subscription.created
   customer.subscription.updated
   customer.subscription.deleted
   invoice.payment_failed
   ```

7. Copy that endpoint’s `whsec_...` signing secret into `stripe_webhook_secret`.
8. Set `app_url` exactly to the HTTPS URL customers use. It controls Checkout success/cancel URLs.

A successful Checkout session includes the authenticated Auralis user ID in Stripe metadata. The webhook verifies Stripe’s timestamped signature before it changes access. Subscription changes from the Stripe portal are kept in sync by `customer.subscription.updated` / `.deleted` events.

### Stripe test checklist

- Use a Stripe **test** key and test price IDs first.
- Create an Auralis account, choose a plan, and complete a test checkout with Stripe’s published test card.
- Confirm the return page says the paid plan is active.
- Confirm your Stripe webhook delivery is `200`.
- Open **Manage billing**, then cancel or change the test subscription and confirm access changes after the event.
- Only then replace test credentials and prices with live values.

> The code is payment-ready, but no one can legally or technically create your Stripe account, accept its terms, or add your private Stripe keys for you. Do those dashboard steps before making the checkout buttons public.

## GitHub Pages preview

A static, non-billable product preview lives in the `docs/` folder. It is designed for GitHub Pages and is intentionally separate from the PHP production app:

- It shows the full interface and supports local browser-only preview interactions.
- It is visibly labelled as a GitHub Pages demo.
- It **does not** call an LLM, create Stripe Checkout sessions, store accounts on a server, or accept payments.
- The real AI, account, and billing flow remains the PHP app deployed to Hostinger.

When GitHub Pages is configured to serve the `/docs` directory from the `arena/019ffab6-4` branch, it can be safely shared as a design/product demo without exposing secrets.

## 3. Deploy to Hostinger shared hosting

1. In Hostinger hPanel, use PHP **8.1+** (8.2+ recommended) and ensure these extensions are enabled: `curl`, `openssl`, `json`, and `mbstring` (the app has a fallback for basic string handling, but mbstring is recommended).
2. Point a domain or subdomain at the folder containing `index.php`.
3. Upload the project through File Manager/SFTP. Do **not** upload a local `config.php` to Git or a public repository.
4. Put `auralis-config.php` and the storage folder outside `public_html` as described above. Create the storage folder if needed and make it writable by the PHP user (typically `0750`, `0770`, or Hostinger’s recommended permission).
5. Ensure `.htaccess` files upload. They deny direct browsing of the default `storage` folder and configuration files and set basic headers.
6. Install an SSL certificate and force HTTPS before using Stripe live mode. Secure session cookies are automatically enabled on HTTPS.
7. Add LLM keys, Stripe credentials, and your final `app_url`; set `demo_mode` to `false`.
8. Finish the Stripe test checklist, then switch to live Stripe credentials.

For a quick local PHP check on a machine that has PHP installed:

```bash
cp config.example.php config.php
# Leave demo_mode true while designing.
php -S 0.0.0.0:8080
```

Open `http://localhost:8080`. With `demo_mode` set to `true`, account creation and the preview workflow work without billable provider calls. Do not expose that local server publicly.

### Running the app without PHP installed

`tools/` contains a development-only preview server that boots this same PHP app
through a WebAssembly PHP-CGI runtime hosted by Node.js:

```bash
npm --prefix tools install
npm --prefix tools start        # http://localhost:8080
```

It mounts the checkout read/write, so a fresh clone starts in the app's
non-billable preview mode and `storage/*.json` behaves as it does on hosting.
See `tools/README.md` for options. It is development tooling only: do not upload
`tools/` to production and never expose the preview server publicly.

## How a customer request flows

```text
Browser (same origin)
  └─ POST /api/chat.php with prompt + selected provider IDs
       ├─ authenticates PHP session + validates CSRF token
       ├─ checks the active Stripe-backed plan and reserves one quota unit
       ├─ runs configured providers concurrently from the server
       ├─ asks the configured editor to synthesize independent drafts
       ├─ returns one answer + non-secret model trace
       └─ refunds quota if all provider work fails
```

The browser never receives a provider key or Stripe secret key. Recent prompts are saved only in that browser’s `localStorage`; the PHP app does not persist conversation bodies. Runtime storage contains account records, plan usage, checkout correlation, webhook IDs, and sanitized operational error messages.

## Launch and safety checklist

Before charging real customers, replace the copy and contact information with your business details and have a qualified professional review what applies to your jurisdiction, including:

- Terms of service, privacy notice, refund/cancellation policy, and support email.
- Your permitted AI-provider use cases, data processing terms, and retention policy.
- Local consumer, tax, invoicing, and recurring-payment requirements.
- A real password-reset flow / transactional email provider.
- Monitoring, backups, rate limiting at Cloudflare/Hostinger, and abuse controls.

This lightweight JSON store is a strong shared-hosting MVP for modest traffic because every mutation is file-locked. Move accounts, subscriptions, and usage counters to MySQL/PostgreSQL before high concurrency, team workspaces, or enterprise customers. Keep the same API contracts while doing so.

## Customization points

- **Brand and pricing:** `index.php`, `assets/css/app.css`, and `plan_catalog()`.
- **Models and editor:** `config.php` / `auralis-config.php`.
- **Quota economics:** `plan_catalog()` (`limit`, `period`, `models`).
- **Payment gateway:** Stripe is implemented today. If your market requires another gateway, keep the browser flow and replace the server implementation in `api/checkout.php`, `api/portal.php`, and `api/webhook.php`; never move payment secrets into JavaScript.

## Security notes

- Never commit `config.php`, `auralis-config.php`, runtime JSON, vendor keys, or Stripe webhook secrets.
- Do not disable the webhook signature check just to make testing easier.
- Keep `app_url` HTTPS in production.
- The app uses same-origin requests and CSRF checks for every state-changing browser endpoint.
- The demo label is intentional. Do not market preview mode as live AI output.
