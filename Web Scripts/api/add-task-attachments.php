<?php
// POST (multipart form): adds photos/videos to an existing task.
// Fields: tid, media[] (files). Header: X-CSRF-Token. Rules live in services/task-attachments.php.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/task-attachments.php';

require_method('POST');
$me = require_login($pdo);

// PHP drops the whole body when it is bigger than post_max_size
if (empty($_POST) && empty($_FILES) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    json_out(['ok' => false, 'error' => 'The upload is larger than the server allows. Try fewer or smaller files.'], 413);
}

require_csrf();

$r = add_task_attachments(
    $pdo, (int) $me['uid'], $me['permissions'], (int) ($_POST['tid'] ?? 0),
    normalize_uploads($_FILES['media'] ?? [])
);
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'count' => $r['count']]);
