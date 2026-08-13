<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

try {
    require_method('POST');
    require_csrf();
    $account = require_account();
    $input = request_json();
    $planId = strtolower(clean_text((string) ($input['plan'] ?? ''), 24));
    $plans = plan_catalog();

    if (!isset($plans[$planId]) || $planId === 'free') {
        api_error('Choose one of the paid plans to continue.', 422, 'invalid_plan');
    }
    if (!stripe_ready() || !has_real_config_value('stripe_price_' . $planId)) {
        api_error('Billing is not configured for that plan yet. Add the Stripe price ID in config.php.', 503, 'billing_not_configured');
    }
    if (effective_plan($account) !== 'free' && !empty($account['stripe_customer_id'])) {
        api_error('Use Manage billing to change an existing subscription.', 409, 'manage_existing_subscription');
    }

    $params = [
        'mode' => 'subscription',
        'success_url' => app_base_url() . '/success.php?session_id={CHECKOUT_SESSION_ID}',
        'cancel_url' => app_base_url() . '/?billing=cancelled#billing',
        'client_reference_id' => $account['id'],
        'line_items[0][price]' => (string) config_value('stripe_price_' . $planId),
        'line_items[0][quantity]' => 1,
        'metadata[user_id]' => $account['id'],
        'metadata[plan]' => $planId,
        'subscription_data[metadata][user_id]' => $account['id'],
        'subscription_data[metadata][plan]' => $planId,
        'allow_promotion_codes' => 'true',
    ];
    if (!empty($account['stripe_customer_id'])) {
        $params['customer'] = $account['stripe_customer_id'];
    } else {
        $params['customer_email'] = $account['email'];
    }
    if ((bool) config_value('stripe_enable_automatic_tax', false)) {
        $params['automatic_tax[enabled]'] = 'true';
    }

    $session = stripe_request('POST', '/v1/checkout/sessions', $params);
    $checkoutId = (string) ($session['id'] ?? '');
    $checkoutUrl = (string) ($session['url'] ?? '');
    if ($checkoutId === '' || $checkoutUrl === '') {
        throw new RuntimeException('Stripe did not return a checkout link.');
    }

    storage_mutate('checkout_sessions', function (&$sessions) use ($checkoutId, $account, $planId): void {
        $sessions += ['sessions' => []];
        $sessions['sessions'][$checkoutId] = [
            'user_id' => $account['id'],
            'plan' => $planId,
            'created_at' => gmdate('c'),
        ];
        if (count($sessions['sessions']) > 500) {
            $sessions['sessions'] = array_slice($sessions['sessions'], -400, null, true);
        }
    }, ['sessions' => []]);

    send_json(['ok' => true, 'url' => $checkoutUrl]);
} catch (Throwable $exception) {
    log_safe_error('checkout', $exception);
    api_error('We could not start checkout. Please try again or check the billing configuration.', 502, 'checkout_failed');
}
