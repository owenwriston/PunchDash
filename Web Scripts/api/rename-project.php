<?php
// POST {pid, name}: renames a project. Admins, or the project's owner.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/rename-project.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = rename_project($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['pid'] ?? 0), $in['name'] ?? null);
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'name' => $r['name']]);
