<?php
// POST (JSON {roles: {"<uid>": "<role>", ...}}): saves several role changes at once, all or nothing.
// Header: X-CSRF-Token. The rules live in services/edit-permissions.php.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/edit-permissions.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

if (!can_manage_users($me['permissions'])) {
    json_out(['ok' => false, 'error' => 'Only Admins and Project Owners can manage users.'], 403);
}

$in    = json_body();
$roles = is_array($in['roles'] ?? null) ? $in['roles'] : [];

$result = update_user_permissions($pdo, (int) $me['uid'], $roles);
if ($result['error'] !== '') {
    json_out(['ok' => false, 'error' => $result['error']], 422);
}

json_out(['ok' => true, 'count' => $result['count']]);
