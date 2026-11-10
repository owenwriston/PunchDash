<?php
// GET: people who can be assigned when creating a project (everyone except the current user).
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';

require_method('GET');
$user = require_login($pdo);

if (!can_create_project($user['permissions'])) {
    json_out(['ok' => false, 'error' => 'Only Admins and Project Owners can create projects.'], 403);
}

$stmt = $pdo->prepare(
    'SELECT uid, fname, lname, email, company, permissions FROM users WHERE uid <> ? ORDER BY lname, fname'
);
$stmt->execute([(int) $user['uid']]);

$people = [];
foreach ($stmt->fetchAll() as $p) {
    $people[] = [
        'uid'     => (int) $p['uid'],
        'name'    => trim($p['fname'] . ' ' . $p['lname']),
        'email'   => $p['email'],
        'company' => (string) $p['company'],
        'role'    => role_label(normalize_role($p['permissions'])),
    ];
}

json_out(['ok' => true, 'people' => $people]);
