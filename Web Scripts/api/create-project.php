<?php
// POST (multipart form): creates a project with its floorplan PDFs and assigned people.
// Fields: name, location, floorplans[] (files), assignees[] (user ids). Header: X-CSRF-Token.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/new-project.php';

require_method('POST');
$user = require_login($pdo);

// PHP drops the whole body when it is bigger than post_max_size
if (empty($_POST) && empty($_FILES) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    json_out(['ok' => false, 'error' => 'The upload is larger than the server allows. Try fewer or smaller PDFs.'], 413);
}

require_csrf();

// Server-side permission check: hiding the button in React is not enough
if (!can_create_project($user['permissions'])) {
    json_out(['ok' => false, 'error' => 'Only Admins and Project Owners can create projects.'], 403);
}

$files = normalize_uploads($_FILES['floorplans'] ?? []);
$error = create_project($pdo, (int) $user['uid'], $_POST, $files);

if ($error !== '') {
    json_out(['ok' => false, 'error' => $error], 422);
}

json_out(['ok' => true]);
