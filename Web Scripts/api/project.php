<?php
// GET ?pid=N: one project with its floorplans, their tasks, and what this person may do on it.
// Answers 404 for both "missing" and "not yours".
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/project-details.php';

require_method('GET');
$me  = require_login($pdo);
$pid = (int) ($_GET['pid'] ?? 0);

$project = get_project_details($pdo, (int) $me['uid'], $me['permissions'], $pid);
if ($project === null) {
    json_out(['ok' => false, 'error' => 'Project not found.'], 404);
}

json_out(['ok' => true, 'project' => $project]);
