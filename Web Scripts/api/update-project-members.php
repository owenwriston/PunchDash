<?php
// POST (JSON {pid, action: "add"|"remove", uids: [..]}): adds or removes project members, all or nothing.
// Header: X-CSRF-Token. The rules live in the project-members service.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/_members.php';

require_method('POST');
$me = require_login($pdo);
require_csrf();

$uid    = (int) $me['uid'];
$in     = json_body();
$pid    = (int) ($in['pid'] ?? 0);
$action = (string) ($in['action'] ?? '');
$uids   = is_array($in['uids'] ?? null) ? $in['uids'] : [];

if ($pid <= 0 || !can_view_project($pdo, $uid, $me['permissions'], $pid)) {
    json_out(['ok' => false, 'error' => 'Project not found.'], 404);
}
if (count(manageable_member_roles($pdo, $uid, $me['permissions'], $pid)) === 0) {
    json_out(['ok' => false, 'error' => "You can't manage members of this project."], 403);
}

if ($action === 'add') {
    $r = add_project_members($pdo, $uid, $pid, $uids);
} elseif ($action === 'remove') {
    $r = remove_project_members($pdo, $uid, $pid, $uids);
} else {
    json_out(['ok' => false, 'error' => 'Unknown action.'], 422);
}

if ($r['error'] !== '') {
    json_out(['ok' => false, 'error' => $r['error']], 422);
}
json_out(['ok' => true, 'count' => $r['count']]);
