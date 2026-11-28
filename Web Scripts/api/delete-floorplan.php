<?php
// POST (JSON {fpid}): permanently deletes a floorplan with its tasks and attachments. Header: X-CSRF-Token.
// Rules live in services/delete-floorplan.php.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/delete-floorplan.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = delete_floorplan($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['fpid'] ?? 0));
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'tasks' => $r['tasks'], 'attachments' => $r['attachments']]);
