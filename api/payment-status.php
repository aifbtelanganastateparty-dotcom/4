<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

function update_account_from_checkout(array $account, array $session): ?array
{
    $metadata = is_array($session['metadata'] ?? null) ? $session['metadata'] : [];
    $owner = (string) ($session['client_reference_id'] ?? ($metadata['user_id'] ?? ''));
    if ($owner === '' || !hash_equals((string) $account['id'], $owner)) {
        return null;
    }
    $plan = (string) ($metadata['plan'] ?? '');
    if (!isset(plan_catalog()[$plan]) || $plan === 'free') {
        return null;
    }

    $subscription = $session['subscription'] ?? null;
    $subscriptionId = is_string($subscription) ? $subscription : (string) ($subscription['id'] ?? '');
    $subscriptionStatus = is_array($subscription) ? (string) ($subscription['status'] ?? 'active') : 'active';
    $periodEnd = is_array($subscription) && isset($subscription['current_period_end'])
        ? gmdate('c', (int) $subscription['current_period_end'])
        : null;
    $paymentStatus = (string) ($session['payment_status'] ?? '');
    if (!in_array($paymentStatus, ['paid', 'no_payment_required'], true) && $subscriptionStatus !== 'trialing') {
        return null;
    }

    return update_account((string) $account['id'], function (array $user) use ($plan, $session, $subscriptionId, $subscriptionStatus, $periodEnd): array {
        $user['plan'] = $plan;
        $user['subscription_status'] = $subscriptionStatus;
        $user['stripe_customer_id'] = is_string($session['customer'] ?? null) ? $session['customer'] : ($user['stripe_customer_id'] ?? null);
        $user['stripe_subscription_id'] = $subscriptionId !== '' ? $subscriptionId : ($user['stripe_subscription_id'] ?? null);
        $user['subscription_current_period_end'] = $periodEnd ?? ($user['subscription_current_period_end'] ?? null);
        return $user;
    });
}

try {
    require_method('GET');
    $account = require_account();
    $sessionId = clean_text((string) ($_GET['session_id'] ?? ''), 255);
    if ($sessionId !== '' && stripe_ready() && preg_match('/^cs_[A-Za-z0-9_]+$/', $sessionId)) {
        $session = stripe_request('GET', '/v1/checkout/sessions/' . rawurlencode($sessionId), ['expand[]' => 'subscription']);
        $updated = update_account_from_checkout($account, $session);
        if ($updated !== null) {
            $account = $updated;
        }
    }
    $fresh = account_by_id((string) $account['id']) ?? $account;
    send_json(['ok' => true, 'user' => public_account($fresh)]);
} catch (Throwable $exception) {
    log_safe_error('payment-status', $exception);
    api_error('We could not confirm that payment yet. If you paid, refresh in a moment.', 502, 'payment_status_failed');
}
