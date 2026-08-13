<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

try {
    require_method('POST');
    require_csrf();
    $account = require_account();
    if (!stripe_ready() || empty($account['stripe_customer_id'])) {
        api_error('There is no Stripe billing profile to manage yet.', 422, 'billing_profile_missing');
    }
    $returnUrl = trim((string) config_value('stripe_portal_return_url', ''));
    if ($returnUrl === '') {
        $returnUrl = app_base_url() . '/#billing';
    }
    $portal = stripe_request('POST', '/v1/billing_portal/sessions', [
        'customer' => (string) $account['stripe_customer_id'],
        'return_url' => $returnUrl,
    ]);
    if (empty($portal['url']) || !is_string($portal['url'])) {
        throw new RuntimeException('Stripe did not return a billing portal link.');
    }
    send_json(['ok' => true, 'url' => $portal['url']]);
} catch (Throwable $exception) {
    log_safe_error('portal', $exception);
    api_error('We could not open the billing portal. Please try again.', 502, 'portal_failed');
}
