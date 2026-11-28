<?php
// POST (JSON): creates a task at a spot on a floorplan page. Header: X-CSRF-Token.
// Body: { fpid, page, x, y, title, description, task_type, room, stamp, root_cause, start, due, assignees: [uid, ...] }
// x and y are percentages (0-100) of the page width and height.
// Rules live in services/task-edit.php.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/task-edit.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$r = create_task($pdo, (int) $me['uid'], $me['permissions'], json_body());
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'tid' => $r['tid']]);
