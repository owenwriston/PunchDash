<?php
// JSON login endpoint for the React frontend.
// Place in CMSC447/api/login.php. Reuses the same service as frontend/login.php.
require __DIR__ . '/_common.php';

require_method('POST');

require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-login.php';

$in       = json_body();
$email    = is_string($in['email'] ?? null) ? trim($in['email']) : '';
$password = is_string($in['password'] ?? null) ? $in['password'] : '';

if ($email === '' || $password === '') {
    json_out(['ok' => false, 'error' => 'Enter your email and password.'], 400);
}

$user = login_user($pdo, $email, $password);

if (!$user) {
    json_out([
        'ok'    => false,
        'error' => "That email and password don't match an account. Check both and try again.",
    ], 401);
}

session_regenerate_id(true);      // prevents session fixation
$_SESSION['uid'] = $user['uid'];  // same key the PHP pages check

json_out([
    'ok'   => true,
    'user' => ['fname' => $user['fname'], 'lname' => $user['lname']],
]);
