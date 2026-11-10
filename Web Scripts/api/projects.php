<?php
// GET: the projects this user can see, with optional filters (q, status, scope, sort).
// Same rules as the PHP dashboard: admins see all, others see owned or assigned projects.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/display-projs.php';
require __DIR__ . '/../services/auth-permissions.php';

require_method('GET');
$user    = require_login($pdo);
$uid     = (int) $user['uid'];
$filters = normalize_project_filters($_GET);

$rows = get_user_projects($pdo, $uid, $user['permissions'], $filters);

$projects = [];
foreach ($rows as $p) {
    $projects[] = [
        'pid'        => (int) $p['pid'],
        'name'       => $p['name'] !== '' ? $p['name'] : '(Untitled)',
        'location'   => $p['location'],
        'status'     => $p['status'],
        'updated'    => $p['last_update_date'],
        'can_delete' => can_delete_project($user['permissions'], $uid, (int) $p['uid_owner']),
    ];
}

json_out([
    'ok'             => true,
    'projects'       => $projects,
    'filters'        => $filters,
    'filters_active' => project_filters_active($filters),
]);
