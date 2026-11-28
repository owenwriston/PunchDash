<?php
// POST (JSON {tid, x, y}): moves a task to a new spot on its page. Header: X-CSRF-Token.
// x and y are percentages (0-100) of the page width and height.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/task-edit.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = move_task($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['tid'] ?? 0), $in['x'] ?? null, $in['y'] ?? null);
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true]);
