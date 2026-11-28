<?php
// POST {current_password, new_password, confirm}: changes the person's own password.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/account.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$r = change_password($pdo, (int) $me['uid'], json_body());
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
session_regenerate_id(true);   // a fresh session id after a password change; the person stays logged in
json_out(['ok' => true]);
