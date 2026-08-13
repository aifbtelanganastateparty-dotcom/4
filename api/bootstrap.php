<?php
declare(strict_types=1);

/**
 * Shared application primitives for the Auralis PHP API.
 * This project deliberately uses no Composer package so it can run on ordinary
 * shared hosting. Keep this file outside a public route (api/.htaccess blocks it).
 */

function app_root(): string
{
    return dirname(__DIR__);
}

function app_config(): array
{
    static $config = null;
    if ($config !== null) {
        return $config;
    }

    // On shared hosting, prefer ../auralis-config.php (outside public_html).
    // A root-level config.php remains supported for simple deployments and is
    // blocked by the root .htaccess file.
    $externalConfigPath = dirname(app_root()) . '/auralis-config.php';
    $localConfigPath = app_root() . '/config.php';
    $configPath = is_file($externalConfigPath) ? $externalConfigPath : $localConfigPath;
    $hasLocalConfig = is_file($configPath);
    $defaults = [
        'app_name' => 'Auralis',
        'app_url' => '',
        'app_env' => 'production',
        // A fresh clone is safe to explore without spending provider credits.
        // Copying config.example.php switches this off unless explicitly enabled.
        'demo_mode' => !$hasLocalConfig,
        'storage_path' => app_root() . '/storage',
        'session_name' => 'auralis_session',
        'allowed_origins' => [],
        'openai_api_key' => '',
        'openai_model' => 'gpt-4.1-mini',
        'anthropic_api_key' => '',
        'anthropic_model' => 'claude-sonnet-4-20250514',
        'gemini_api_key' => '',
        'gemini_model' => 'gemini-2.5-flash',
        'refiner_provider' => 'openai',
        'llm_timeout_seconds' => 45,
        'stripe_secret_key' => '',
        'stripe_webhook_secret' => '',
        'stripe_price_starter' => '',
        'stripe_price_pro' => '',
        'stripe_price_studio' => '',
        'stripe_enable_automatic_tax' => false,
        'stripe_portal_return_url' => '',
    ];

    $custom = [];
    if ($hasLocalConfig) {
        $loaded = require $configPath;
        if (!is_array($loaded)) {
            throw new RuntimeException('config.php must return an array.');
        }
        $custom = $loaded;
    }

    $config = array_replace($defaults, $custom);
    return $config;
}

function config_value(string $key, mixed $fallback = null): mixed
{
    $config = app_config();
    return array_key_exists($key, $config) ? $config[$key] : $fallback;
}

function has_real_config_value(string $key): bool
{
    $value = trim((string) config_value($key, ''));
    if ($value === '' || str_contains($value, '...') || str_contains(strtolower($value), 'your-domain')) {
        return false;
    }
    return true;
}

function is_demo_mode(): bool
{
    return (bool) config_value('demo_mode', false);
}

function app_is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off')
        || ((string) ($_SERVER['SERVER_PORT'] ?? '') === '443');
}

function app_base_url(): string
{
    $configured = rtrim(trim((string) config_value('app_url', '')), '/');
    if ($configured !== '') {
        return $configured;
    }

    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    // Prevent a malformed Host header from being reflected into Checkout URLs.
    $host = preg_replace('/[^a-zA-Z0-9.\-:\[\]]/', '', $host) ?: 'localhost';
    return (app_is_https() ? 'https' : 'http') . '://' . $host;
}

function apply_api_headers(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: no-store, private');

    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    $allowed = config_value('allowed_origins', []);
    if ($origin !== '' && is_array($allowed) && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    }
}

function handle_options_request(): void
{
    if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) === 'OPTIONS') {
        apply_api_headers();
        http_response_code(204);
        exit;
    }
}

function send_json(array $payload, int $status = 200): never
{
    apply_api_headers();
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function api_error(string $message, int $status = 400, string $code = 'request_error', array $extra = []): never
{
    send_json(array_merge([
        'ok' => false,
        'error' => $message,
        'code' => $code,
    ], $extra), $status);
}

function request_method(): string
{
    return strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
}

function require_method(string $method): void
{
    if (request_method() !== strtoupper($method)) {
        api_error('Method not allowed.', 405, 'method_not_allowed');
    }
}

function request_json(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    try {
        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        api_error('Please send a valid JSON request.', 400, 'invalid_json');
    }

    if (!is_array($decoded)) {
        api_error('The JSON request must be an object.', 400, 'invalid_json');
    }
    return $decoded;
}

function request_header(string $name): string
{
    $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    return (string) ($_SERVER[$serverKey] ?? '');
}

function start_app_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $name = preg_replace('/[^a-zA-Z0-9_]/', '', (string) config_value('session_name', 'auralis_session'));
    if ($name === '') {
        $name = 'auralis_session';
    }

    session_name($name);
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => app_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();

    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
}

function csrf_token(): string
{
    start_app_session();
    return (string) $_SESSION['csrf_token'];
}

function require_csrf(): void
{
    start_app_session();
    $provided = request_header('X-CSRF-Token');
    $expected = (string) ($_SESSION['csrf_token'] ?? '');
    if ($provided === '' || $expected === '' || !hash_equals($expected, $provided)) {
        api_error('Your session check failed. Refresh the page and try again.', 419, 'csrf_failed');
    }
}

function storage_dir(): string
{
    $directory = rtrim((string) config_value('storage_path', app_root() . '/storage'), '/\\');
    if ($directory === '') {
        throw new RuntimeException('A writable storage_path is required.');
    }
    if (!is_dir($directory) && !mkdir($directory, 0775, true) && !is_dir($directory)) {
        throw new RuntimeException('Could not create the application storage directory.');
    }
    if (!is_writable($directory)) {
        throw new RuntimeException('The application storage directory is not writable.');
    }
    return $directory;
}

function storage_file(string $name): string
{
    if (!preg_match('/^[a-z0-9_-]+$/', $name)) {
        throw new InvalidArgumentException('Invalid storage collection.');
    }
    return storage_dir() . '/' . $name . '.json';
}

function decode_storage_value(string $raw, array $fallback): array
{
    if (trim($raw) === '') {
        return $fallback;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : $fallback;
}

function storage_read(string $name, array $fallback = []): array
{
    $handle = fopen(storage_file($name), 'c+');
    if ($handle === false) {
        throw new RuntimeException('Could not open application storage.');
    }

    try {
        if (!flock($handle, LOCK_SH)) {
            throw new RuntimeException('Could not lock application storage.');
        }
        rewind($handle);
        $raw = stream_get_contents($handle);
        flock($handle, LOCK_UN);
        return decode_storage_value($raw === false ? '' : $raw, $fallback);
    } finally {
        fclose($handle);
    }
}

/**
 * Atomically read, mutate, and save a JSON collection. The callback receives the
 * collection by reference and may return any value to the caller.
 */
function storage_mutate(string $name, callable $callback, array $fallback = []): mixed
{
    $handle = fopen(storage_file($name), 'c+');
    if ($handle === false) {
        throw new RuntimeException('Could not open application storage.');
    }

    try {
        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Could not lock application storage.');
        }
        rewind($handle);
        $raw = stream_get_contents($handle);
        $data = decode_storage_value($raw === false ? '' : $raw, $fallback);
        $result = $callback($data);
        $encoded = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        if ($encoded === false) {
            throw new RuntimeException('Could not encode application storage.');
        }
        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, $encoded);
        fflush($handle);
        flock($handle, LOCK_UN);
        return $result;
    } finally {
        fclose($handle);
    }
}

function accounts_default(): array
{
    return ['users' => [], 'email_index' => []];
}

function normalize_email(string $email): string
{
    return strtolower(trim($email));
}

function app_text_length(string $value): int
{
    return function_exists('mb_strlen') ? mb_strlen($value) : strlen($value);
}

function app_text_slice(string $value, int $maxLength): string
{
    return function_exists('mb_substr') ? mb_substr($value, 0, $maxLength) : substr($value, 0, $maxLength);
}

function account_by_id(string $id): ?array
{
    $accounts = storage_read('accounts', accounts_default());
    $user = $accounts['users'][$id] ?? null;
    return is_array($user) ? $user : null;
}

function account_by_email(string $email): ?array
{
    $accounts = storage_read('accounts', accounts_default());
    $id = $accounts['email_index'][normalize_email($email)] ?? null;
    $user = is_string($id) ? ($accounts['users'][$id] ?? null) : null;
    return is_array($user) ? $user : null;
}

function create_account(string $name, string $email, string $password): array
{
    $name = trim(preg_replace('/\s+/', ' ', $name) ?? '');
    $email = normalize_email($email);
    if ($name === '' || app_text_length($name) > 80) {
        throw new InvalidArgumentException('Enter a name of up to 80 characters.');
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || app_text_length($email) > 190) {
        throw new InvalidArgumentException('Enter a valid email address.');
    }
    if (strlen($password) < 8 || strlen($password) > 200) {
        throw new InvalidArgumentException('Use a password between 8 and 200 characters.');
    }

    return storage_mutate('accounts', function (&$accounts) use ($name, $email, $password): array {
        $accounts += accounts_default();
        $accounts['users'] = is_array($accounts['users'] ?? null) ? $accounts['users'] : [];
        $accounts['email_index'] = is_array($accounts['email_index'] ?? null) ? $accounts['email_index'] : [];
        if (isset($accounts['email_index'][$email])) {
            throw new DomainException('An account already exists for that email.');
        }
        $id = 'usr_' . bin2hex(random_bytes(16));
        $now = gmdate('c');
        $user = [
            'id' => $id,
            'name' => $name,
            'email' => $email,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
            'created_at' => $now,
            'plan' => 'free',
            'subscription_status' => 'free',
            'stripe_customer_id' => null,
            'stripe_subscription_id' => null,
            'subscription_current_period_end' => null,
        ];
        $accounts['users'][$id] = $user;
        $accounts['email_index'][$email] = $id;
        return $user;
    }, accounts_default());
}

function update_account(string $id, callable $callback): ?array
{
    return storage_mutate('accounts', function (&$accounts) use ($id, $callback): ?array {
        $accounts += accounts_default();
        if (!isset($accounts['users'][$id]) || !is_array($accounts['users'][$id])) {
            return null;
        }
        $user = $accounts['users'][$id];
        $updated = $callback($user);
        if (!is_array($updated)) {
            throw new RuntimeException('Account update did not return an account.');
        }
        $accounts['users'][$id] = $updated;
        return $updated;
    }, accounts_default());
}

function begin_user_session(array $user): void
{
    start_app_session();
    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['id'];
}

function end_user_session(): void
{
    start_app_session();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'] ?? '/', $params['domain'] ?? '', (bool) ($params['secure'] ?? false), (bool) ($params['httponly'] ?? true));
    }
    session_destroy();
}

function current_account(): ?array
{
    start_app_session();
    $id = $_SESSION['user_id'] ?? null;
    return is_string($id) ? account_by_id($id) : null;
}

function require_account(): array
{
    $user = current_account();
    if ($user === null) {
        api_error('Create an account or sign in to run a synthesis.', 401, 'authentication_required');
    }
    return $user;
}

function plan_catalog(): array
{
    return [
        'free' => [
            'id' => 'free', 'name' => 'Explorer', 'price' => '$0', 'cadence' => 'forever',
            'limit' => 6, 'period' => 'day', 'models' => 1,
            'description' => 'Try the synthesis workspace before you commit.',
            'features' => ['6 syntheses a day', 'One model at a time', 'Private local history'],
        ],
        'starter' => [
            'id' => 'starter', 'name' => 'Starter', 'price' => '$19', 'cadence' => 'per month',
            'limit' => 180, 'period' => 'month', 'models' => 2,
            'description' => 'For independent operators who need sharper first drafts.',
            'features' => ['180 syntheses each month', 'Compare two models', 'Priority orchestration'],
        ],
        'pro' => [
            'id' => 'pro', 'name' => 'Pro', 'price' => '$49', 'cadence' => 'per month',
            'limit' => 700, 'period' => 'month', 'models' => 3,
            'description' => 'For teams that make AI a daily part of the work.',
            'features' => ['700 syntheses each month', 'Three-model refinement', 'Faster support'],
        ],
        'studio' => [
            'id' => 'studio', 'name' => 'Studio', 'price' => '$119', 'cadence' => 'per month',
            'limit' => 2200, 'period' => 'month', 'models' => 3,
            'description' => 'For high-volume client work and growing studios.',
            'features' => ['2,200 syntheses each month', 'Three-model refinement', 'Priority support'],
        ],
    ];
}

function paid_subscription_is_usable(array $account): bool
{
    return in_array((string) ($account['subscription_status'] ?? ''), ['active', 'trialing', 'past_due'], true);
}

function effective_plan(array $account): string
{
    $plans = plan_catalog();
    $plan = (string) ($account['plan'] ?? 'free');
    if ($plan === 'free' || !isset($plans[$plan]) || !paid_subscription_is_usable($account)) {
        return 'free';
    }
    return $plan;
}

function plan_for_account(array $account): array
{
    $plans = plan_catalog();
    return $plans[effective_plan($account)];
}

function usage_period_key(array $plan): string
{
    return ($plan['period'] ?? 'day') === 'day' ? gmdate('Y-m-d') : gmdate('Y-m');
}

function usage_snapshot(array $account): array
{
    $plan = plan_for_account($account);
    $period = usage_period_key($plan);
    $usage = storage_read('usage', ['entries' => []]);
    $key = $account['id'] . ':' . $period;
    $used = (int) ($usage['entries'][$key]['used'] ?? 0);
    $limit = (int) $plan['limit'];
    return [
        'used' => max(0, $used),
        'limit' => $limit,
        'remaining' => max(0, $limit - $used),
        'period' => $plan['period'],
        'period_key' => $period,
    ];
}

function reserve_usage_slot(array $account): array
{
    $plan = plan_for_account($account);
    $period = usage_period_key($plan);
    $limit = (int) $plan['limit'];
    $id = (string) $account['id'];

    return storage_mutate('usage', function (&$usage) use ($id, $period, $limit, $plan): array {
        $usage += ['entries' => []];
        $usage['entries'] = is_array($usage['entries'] ?? null) ? $usage['entries'] : [];
        $key = $id . ':' . $period;
        $current = (int) ($usage['entries'][$key]['used'] ?? 0);
        if ($current >= $limit) {
            return ['allowed' => false, 'used' => $current, 'limit' => $limit, 'remaining' => 0, 'period' => $plan['period'], 'period_key' => $period];
        }
        $current++;
        $usage['entries'][$key] = ['used' => $current, 'updated_at' => gmdate('c')];
        return ['allowed' => true, 'used' => $current, 'limit' => $limit, 'remaining' => max(0, $limit - $current), 'period' => $plan['period'], 'period_key' => $period];
    }, ['entries' => []]);
}

function refund_usage_slot(array $account): void
{
    $plan = plan_for_account($account);
    $period = usage_period_key($plan);
    $id = (string) $account['id'];
    storage_mutate('usage', function (&$usage) use ($id, $period): void {
        $usage += ['entries' => []];
        $key = $id . ':' . $period;
        if (isset($usage['entries'][$key])) {
            $usage['entries'][$key]['used'] = max(0, (int) ($usage['entries'][$key]['used'] ?? 0) - 1);
            $usage['entries'][$key]['updated_at'] = gmdate('c');
        }
    }, ['entries' => []]);
}

function provider_catalog(): array
{
    $providers = [
        'openai' => [
            'id' => 'openai', 'label' => 'OpenAI', 'accent' => 'coral',
            'model' => (string) config_value('openai_model', 'gpt-4.1-mini'),
            'available' => has_real_config_value('openai_api_key'),
        ],
        'anthropic' => [
            'id' => 'anthropic', 'label' => 'Claude', 'accent' => 'amber',
            'model' => (string) config_value('anthropic_model', 'claude-sonnet-4-20250514'),
            'available' => has_real_config_value('anthropic_api_key'),
        ],
        'gemini' => [
            'id' => 'gemini', 'label' => 'Gemini', 'accent' => 'violet',
            'model' => (string) config_value('gemini_model', 'gemini-2.5-flash'),
            'available' => has_real_config_value('gemini_api_key'),
        ],
    ];

    // The local preview uses explicitly labelled virtual engines only when no
    // real provider has been configured. It never calls a vendor API.
    $hasRealProvider = false;
    foreach ($providers as $provider) {
        $hasRealProvider = $hasRealProvider || $provider['available'];
    }
    if (is_demo_mode() && !$hasRealProvider) {
        foreach ($providers as $id => $provider) {
            $providers[$id]['available'] = true;
            $providers[$id]['demo'] = true;
        }
    }
    return $providers;
}

function available_provider_ids(): array
{
    return array_keys(array_filter(provider_catalog(), static fn (array $provider): bool => (bool) $provider['available']));
}

function public_plan_catalog(): array
{
    $plans = plan_catalog();
    foreach ($plans as $id => $plan) {
        $plans[$id]['checkout_available'] = $id === 'free' || (stripe_ready() && has_real_config_value('stripe_price_' . $id));
    }
    return $plans;
}

function public_account(array $account): array
{
    $plan = plan_for_account($account);
    return [
        'id' => $account['id'],
        'name' => $account['name'],
        'email' => $account['email'],
        'created_at' => $account['created_at'],
        'plan' => effective_plan($account),
        'plan_name' => $plan['name'],
        'subscription_status' => $account['subscription_status'] ?? 'free',
        'billing_period_end' => $account['subscription_current_period_end'] ?? null,
        'usage' => usage_snapshot($account),
        'has_billing_portal' => !empty($account['stripe_customer_id']) && stripe_ready(),
    ];
}

function auth_payload(?array $account = null): array
{
    return [
        'ok' => true,
        'authenticated' => $account !== null,
        'user' => $account === null ? null : public_account($account),
        'csrf_token' => csrf_token(),
        'providers' => array_values(provider_catalog()),
        'plans' => public_plan_catalog(),
        'demo_mode' => is_demo_mode(),
        'app_name' => (string) config_value('app_name', 'Auralis'),
    ];
}

function stripe_ready(): bool
{
    return has_real_config_value('stripe_secret_key');
}

function require_curl(): void
{
    if (!function_exists('curl_init')) {
        throw new RuntimeException('PHP cURL is required. Enable the cURL extension in your hosting panel.');
    }
}

/** @return array{status:int,body:string,json:array|null,error:string} */
function curl_request(string $method, string $url, array $headers = [], ?string $body = null, int $timeout = 45): array
{
    require_curl();
    $handle = curl_init($url);
    if ($handle === false) {
        throw new RuntimeException('Could not initialize an outbound request.');
    }
    curl_setopt_array($handle, [
        CURLOPT_CUSTOMREQUEST => strtoupper($method),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_CONNECTTIMEOUT => 12,
        CURLOPT_TIMEOUT => max(15, $timeout),
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_USERAGENT => 'Auralis/1.0 (+shared-hosting PHP)',
    ]);
    if ($body !== null) {
        curl_setopt($handle, CURLOPT_POSTFIELDS, $body);
    }
    $response = curl_exec($handle);
    $error = curl_error($handle);
    $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    curl_close($handle);
    $response = is_string($response) ? $response : '';
    $decoded = json_decode($response, true);
    return ['status' => $status, 'body' => $response, 'json' => is_array($decoded) ? $decoded : null, 'error' => $error];
}

function stripe_error_message(array $response): string
{
    $message = $response['json']['error']['message'] ?? '';
    if (is_string($message) && $message !== '') {
        return $message;
    }
    return 'Stripe could not complete that request.';
}

function stripe_request(string $method, string $path, array $params = []): array
{
    if (!stripe_ready()) {
        throw new RuntimeException('Stripe is not configured yet. Add your secret key in config.php.');
    }
    $url = 'https://api.stripe.com' . $path;
    $method = strtoupper($method);
    $body = null;
    if ($method === 'GET' && $params !== []) {
        $url .= '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    } elseif ($params !== []) {
        $body = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    }
    $response = curl_request($method, $url, [
        'Authorization: Bearer ' . (string) config_value('stripe_secret_key'),
        'Content-Type: application/x-www-form-urlencoded',
    ], $body, 45);
    if ($response['error'] !== '' || $response['status'] < 200 || $response['status'] >= 300 || $response['json'] === null) {
        throw new RuntimeException(stripe_error_message($response));
    }
    return $response['json'];
}

function validate_stripe_signature(string $payload, string $signature): bool
{
    $secret = (string) config_value('stripe_webhook_secret', '');
    if (!has_real_config_value('stripe_webhook_secret') || $signature === '') {
        return false;
    }
    $parts = [];
    foreach (explode(',', $signature) as $item) {
        $pair = explode('=', trim($item), 2);
        if (count($pair) === 2) {
            $parts[$pair[0]][] = $pair[1];
        }
    }
    $timestamp = isset($parts['t'][0]) ? (int) $parts['t'][0] : 0;
    if ($timestamp <= 0 || abs(time() - $timestamp) > 300 || empty($parts['v1'])) {
        return false;
    }
    $expected = hash_hmac('sha256', $timestamp . '.' . $payload, $secret);
    foreach ($parts['v1'] as $candidate) {
        if (hash_equals($expected, $candidate)) {
            return true;
        }
    }
    return false;
}

function account_by_stripe_reference(?string $customerId = null, ?string $subscriptionId = null): ?array
{
    $accounts = storage_read('accounts', accounts_default());
    foreach (($accounts['users'] ?? []) as $account) {
        if (!is_array($account)) {
            continue;
        }
        if ($subscriptionId !== null && $subscriptionId !== '' && ($account['stripe_subscription_id'] ?? '') === $subscriptionId) {
            return $account;
        }
        if ($customerId !== null && $customerId !== '' && ($account['stripe_customer_id'] ?? '') === $customerId) {
            return $account;
        }
    }
    return null;
}

function webhook_event_seen(string $eventId): bool
{
    if ($eventId === '') {
        return false;
    }
    $events = storage_read('webhook_events', ['ids' => []]);
    return isset($events['ids'][$eventId]);
}

function remember_webhook_event(string $eventId): void
{
    if ($eventId === '') {
        return;
    }
    storage_mutate('webhook_events', function (&$events) use ($eventId): void {
        $events += ['ids' => []];
        $events['ids'] = is_array($events['ids'] ?? null) ? $events['ids'] : [];
        $events['ids'][$eventId] = gmdate('c');
        // Bound the JSON file on inexpensive shared hosting.
        if (count($events['ids']) > 800) {
            asort($events['ids']);
            $events['ids'] = array_slice($events['ids'], -600, null, true);
        }
    }, ['ids' => []]);
}

function clean_text(string $value, int $maxLength): string
{
    $value = trim(str_replace("\0", '', $value));
    return app_text_slice($value, $maxLength);
}

function log_safe_error(string $context, Throwable $exception): void
{
    // Keep operational diagnostics private and do not put request content or keys here.
    try {
        $line = gmdate('c') . ' [' . $context . '] ' . $exception->getMessage() . PHP_EOL;
        file_put_contents(storage_dir() . '/app-errors.log', $line, FILE_APPEND | LOCK_EX);
    } catch (Throwable) {
        // The user still receives a useful JSON failure even when storage is unavailable.
    }
}

handle_options_request();
