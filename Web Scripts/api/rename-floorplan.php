<?php
// POST {fpid, name}: names or renames a floorplan (empty name = back to "Floorplan N").
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/rename-project.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = rename_floorplan($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['fpid'] ?? 0), $in['name'] ?? null);
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'name' => $r['name']]);
