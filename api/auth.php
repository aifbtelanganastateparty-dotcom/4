<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';

try {
    $action = strtolower((string) ($_GET['action'] ?? 'me'));

    if ($action === 'me') {
        require_method('GET');
        send_json(auth_payload(current_account()));
    }

    require_method('POST');
    require_csrf();
    $input = request_json();

    if ($action === 'register') {
        $user = create_account(
            clean_text((string) ($input['name'] ?? ''), 80),
            clean_text((string) ($input['email'] ?? ''), 190),
            (string) ($input['password'] ?? '')
        );
        begin_user_session($user);
        send_json(auth_payload($user), 201);
    }

    if ($action === 'login') {
        $email = normalize_email(clean_text((string) ($input['email'] ?? ''), 190));
        $password = (string) ($input['password'] ?? '');
        $user = account_by_email($email);
        if ($user === null || !password_verify($password, (string) ($user['password_hash'] ?? ''))) {
            api_error('The email or password is not correct.', 401, 'invalid_credentials');
        }
        begin_user_session($user);
        send_json(auth_payload($user));
    }

    if ($action === 'logout') {
        end_user_session();
        send_json(auth_payload(null));
    }

    api_error('Unknown account action.', 404, 'unknown_action');
} catch (DomainException $exception) {
    api_error($exception->getMessage(), 409, 'account_exists');
} catch (InvalidArgumentException $exception) {
    api_error($exception->getMessage(), 422, 'validation_error');
} catch (Throwable $exception) {
    log_safe_error('auth', $exception);
    api_error('We could not complete that account request. Please try again.', 500, 'server_error');
}
