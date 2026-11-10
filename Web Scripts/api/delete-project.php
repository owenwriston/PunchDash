<?php
// POST (JSON {pid}): permanently deletes a project the user is allowed to delete.
// Header: X-CSRF-Token. The permission rules live in services/delete-project.php.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/delete-project.php';

require_method('POST');
$user = require_login($pdo);
require_csrf();

$in    = json_body();
$error = delete_project($pdo, (int) $user['uid'], (int) ($in['pid'] ?? 0));

if ($error !== '') {
    json_out(['ok' => false, 'error' => $error], 422);
}

json_out(['ok' => true]);
