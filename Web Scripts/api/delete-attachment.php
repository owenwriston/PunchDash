<?php
// POST (JSON {aid}): deletes one attachment (database row and file). Header: X-CSRF-Token.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/task-attachments.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = delete_attachment($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['aid'] ?? 0));
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true]);
