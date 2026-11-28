<?php
// POST {tid, title, description, status, task_type, room, stamp, root_cause, start, due, assignees[]}:
// saves changes to a task. Admins, project owners and contractors on the project.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/task-edit.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = update_task($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['tid'] ?? 0), $in);
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true]);
