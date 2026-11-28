<?php
// GET ?fpid=N: one floorplan with all its tasks (stamp text, position, status, details).
// Answers 404 for both "missing" and "not yours".
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/floorplan-viewer.php';

require_method('GET');
$me   = require_login($pdo);
$fpid = (int) ($_GET['fpid'] ?? 0);

$view = get_floorplan_view($pdo, (int) $me['uid'], $me['permissions'], $fpid);
if ($view === null) {
    json_out(['ok' => false, 'error' => 'Floorplan not found.'], 404);
}

json_out(['ok' => true, 'floorplan' => $view]);
