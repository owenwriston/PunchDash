<?php
// POST {tid}: deletes a task and its attachments.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/task-edit.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = delete_task($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['tid'] ?? 0));
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true]);
