<?php
// GET: the logged-in person's own profile (name, email, company, company role, role).
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/account.php';

require_method('GET');
$me      = require_login($pdo);
$profile = get_profile($pdo, (int) $me['uid']);
if ($profile === null) {
    json_out(['ok' => false, 'auth' => false, 'error' => 'Please log in.'], 401);
}
json_out(['ok' => true, 'profile' => $profile]);
