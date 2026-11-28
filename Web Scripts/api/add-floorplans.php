<?php
// POST (multipart form): adds floorplan PDFs to an existing project.
// Fields: pid, floorplans[] (files), floorplan_names[] (optional, same order as the files). Header: X-CSRF-Token.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/add-floorplans.php';

require_method('POST');
$me = require_login($pdo);

// PHP drops the whole body when it is bigger than post_max_size
if (empty($_POST) && empty($_FILES) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    json_out(['ok' => false, 'error' => 'The upload is larger than the server allows. Try fewer or smaller PDFs.'], 413);
}

require_csrf();

$uid = (int) $me['uid'];
$pid = (int) ($_POST['pid'] ?? 0);
if ($pid <= 0 || !can_view_project($pdo, $uid, $me['permissions'], $pid)) {
    json_out(['ok' => false, 'error' => 'Project not found.'], 404);
}

$files = normalize_uploads($_FILES['floorplans'] ?? []);
$names = is_array($_POST['floorplan_names'] ?? null) ? array_values($_POST['floorplan_names']) : [];
$r     = add_floorplans($pdo, $uid, $pid, $files, $names);   // re-checks permission and every file

if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], 422);
}
json_out(['ok' => true, 'count' => $r['count']]);
