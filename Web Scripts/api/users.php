<?php
// GET: every user with their role, plus which ones this person may change and the roles they may hand out.
// Only Admins and Project Owners (same rule as the PHP Manage Users page).
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';

require_method('GET');
$me  = require_login($pdo);
$uid = (int) $me['uid'];

if (!can_manage_users($me['permissions'])) {
    json_out(['ok' => false, 'error' => 'Only Admins and Project Owners can manage users.'], 403);
}

$rows = $pdo->query(
    'SELECT uid, fname, lname, email, company, `com-role` AS com_role, permissions
       FROM users ORDER BY lname, fname'
)->fetchAll();

$people = [];
foreach ($rows as $u) {
    $role = normalize_role($u['permissions']);
    $people[] = [
        'uid'        => (int) $u['uid'],
        'name'       => trim($u['fname'] . ' ' . $u['lname']),
        'email'      => $u['email'],
        'company'    => (string) $u['company'],
        'role'       => $role,
        'role_label' => role_label($role),
        'is_me'      => (int) $u['uid'] === $uid,
        'can_edit'   => can_edit_user($me['permissions'], $u['permissions'], $uid, (int) $u['uid']),
    ];
}

$roles = array_map(
    fn($r) => ['value' => $r, 'label' => role_label($r)],
    assignable_roles($me['permissions'])
);

json_out(['ok' => true, 'people' => $people, 'roles' => $roles]);
