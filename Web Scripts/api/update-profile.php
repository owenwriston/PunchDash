<?php
// POST {fname, lname, email, company, com_role, current_password?}: updates the person's own profile.
// current_password is required only when the email changes.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/account.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$r = update_profile($pdo, (int) $me['uid'], json_body());
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'profile' => get_profile($pdo, (int) $me['uid']), 'email_changed' => $r['email_changed']]);
