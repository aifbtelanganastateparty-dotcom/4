<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

function webhook_metadata(array $object): array
{
    return is_array($object['metadata'] ?? null) ? $object['metadata'] : [];
}

function webhook_account(array $object): ?array
{
    $metadata = webhook_metadata($object);
    $userId = (string) ($metadata['user_id'] ?? '');
    if ($userId !== '') {
        $account = account_by_id($userId);
        if ($account !== null) {
            return $account;
        }
    }
    $customer = is_string($object['customer'] ?? null) ? $object['customer'] : null;
    $subscription = is_string($object['id'] ?? null) && str_starts_with((string) $object['id'], 'sub_')
        ? (string) $object['id']
        : (is_string($object['subscription'] ?? null) ? $object['subscription'] : null);
    return account_by_stripe_reference($customer, $subscription);
}

function usable_subscription_status(string $status): bool
{
    return in_array($status, ['active', 'trialing', 'past_due'], true);
}

function sync_subscription_to_account(array $account, array $subscription, bool $forceFree = false): ?array
{
    $metadata = webhook_metadata($subscription);
    $plans = plan_catalog();
    $requestedPlan = (string) ($metadata['plan'] ?? ($account['plan'] ?? 'free'));
    if (!isset($plans[$requestedPlan]) || $requestedPlan === 'free') {
        $requestedPlan = 'free';
    }
    $status = (string) ($subscription['status'] ?? ($forceFree ? 'canceled' : 'active'));
    $periodEnd = isset($subscription['current_period_end'])
        ? gmdate('c', (int) $subscription['current_period_end'])
        : ($account['subscription_current_period_end'] ?? null);

    return update_account((string) $account['id'], function (array $user) use ($requestedPlan, $status, $periodEnd, $subscription, $forceFree): array {
        $user['stripe_customer_id'] = is_string($subscription['customer'] ?? null) ? $subscription['customer'] : ($user['stripe_customer_id'] ?? null);
        $user['stripe_subscription_id'] = is_string($subscription['id'] ?? null) ? $subscription['id'] : ($user['stripe_subscription_id'] ?? null);
        $user['subscription_status'] = $status;
        $user['subscription_current_period_end'] = $periodEnd;
        $user['plan'] = (!$forceFree && usable_subscription_status($status)) ? $requestedPlan : 'free';
        return $user;
    });
}

function sync_checkout_to_account(array $account, array $session): ?array
{
    $metadata = webhook_metadata($session);
    $plan = (string) ($metadata['plan'] ?? '');
    if (!isset(plan_catalog()[$plan]) || $plan === 'free') {
        return null;
    }
    $paymentStatus = (string) ($session['payment_status'] ?? '');
    if (!in_array($paymentStatus, ['paid', 'no_payment_required'], true)) {
        return null;
    }
    $subscription = $session['subscription'] ?? null;
    $subscriptionId = is_string($subscription) ? $subscription : (string) ($subscription['id'] ?? '');
    $subscriptionStatus = is_array($subscription) ? (string) ($subscription['status'] ?? 'active') : 'active';
    $periodEnd = is_array($subscription) && isset($subscription['current_period_end'])
        ? gmdate('c', (int) $subscription['current_period_end'])
        : null;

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
    require_method('POST');
    $payload = file_get_contents('php://input');
    if ($payload === false || $payload === '' || strlen($payload) > 2_000_000) {
        api_error('Invalid webhook payload.', 400, 'invalid_payload');
    }
    if (!validate_stripe_signature($payload, request_header('Stripe-Signature'))) {
        api_error('Invalid Stripe signature.', 400, 'invalid_signature');
    }
    $event = json_decode($payload, true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($event) || !is_array($event['data']['object'] ?? null)) {
        api_error('Invalid Stripe event.', 400, 'invalid_event');
    }

    $eventId = (string) ($event['id'] ?? '');
    if (webhook_event_seen($eventId)) {
        send_json(['ok' => true, 'duplicate' => true]);
    }

    $type = (string) ($event['type'] ?? '');
    $object = $event['data']['object'];
    $updated = null;

    if (in_array($type, ['checkout.session.completed', 'checkout.session.async_payment_succeeded'], true)) {
        $account = webhook_account($object);
        if ($account !== null) {
            $updated = sync_checkout_to_account($account, $object);
        }
    } elseif (in_array($type, ['customer.subscription.created', 'customer.subscription.updated'], true)) {
        $account = webhook_account($object);
        if ($account !== null) {
            $updated = sync_subscription_to_account($account, $object);
        }
    } elseif ($type === 'customer.subscription.deleted') {
        $account = webhook_account($object);
        if ($account !== null) {
            $updated = sync_subscription_to_account($account, $object, true);
        }
    } elseif ($type === 'invoice.payment_failed') {
        $account = webhook_account($object);
        if ($account !== null) {
            $updated = update_account((string) $account['id'], function (array $user): array {
                // Keep access during Stripe’s retry window, but surface the state.
                $user['subscription_status'] = 'past_due';
                return $user;
            });
        }
    }

    remember_webhook_event($eventId);
    send_json([
        'ok' => true,
        'received' => $type,
        'account_updated' => $updated !== null,
    ]);
} catch (JsonException) {
    api_error('Invalid JSON webhook payload.', 400, 'invalid_payload');
} catch (Throwable $exception) {
    log_safe_error('stripe-webhook', $exception);
    // A non-2xx response tells Stripe to retry a transient persistence failure.
    api_error('Webhook processing failed.', 500, 'webhook_failed');
}
