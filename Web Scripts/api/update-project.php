<?php
// POST {pid, name?, status?, location?}: updates a project. Admins, or the project's owner.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/update-project.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$in = json_body();
$r  = update_project($pdo, (int) $me['uid'], $me['permissions'], (int) ($in['pid'] ?? 0), $in);
if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], $r['http']);
}
json_out(['ok' => true, 'project' => $r['project']]);
