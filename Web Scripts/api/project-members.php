<?php
// GET ?pid=N: the members of a project, and the users who could be added.
// Allowed for people who can manage this project's members (Admin, its Project Owner,
// or a Contractor assigned to it).
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/_members.php';

require_method('GET');
$me  = require_login($pdo);
$uid = (int) $me['uid'];
$pid = (int) ($_GET['pid'] ?? 0);

if ($pid <= 0 || !can_view_project($pdo, $uid, $me['permissions'], $pid)) {
    json_out(['ok' => false, 'error' => 'Project not found.'], 404);
}

$roles = manageable_member_roles($pdo, $uid, $me['permissions'], $pid);
if (count($roles) === 0) {
    json_out(['ok' => false, 'error' => "You can't manage members of this project."], 403);
}

$stmt = $pdo->prepare(
    'SELECT p.name, u.fname, u.lname FROM projects p JOIN users u ON u.uid = p.uid_owner WHERE p.pid = ?'
);
$stmt->execute([$pid]);
$project = $stmt->fetch();

$shape = function (array $u, bool $removable = false): array {
    $role = normalize_role($u['permissions']);
    return [
        'uid'        => (int) $u['uid'],
        'name'       => trim($u['fname'] . ' ' . $u['lname']),
        'email'      => $u['email'],
        'company'    => (string) $u['company'],
        'role'       => $role,
        'role_label' => role_label($role),
        'can_remove' => $removable,
    ];
};

$members = [];
foreach (get_project_members($pdo, $pid) as $m) {
    $members[] = $shape($m, in_array(normalize_role($m['permissions']), $roles, true));
}
$addable = array_map($shape, get_addable_users($pdo, $pid, $roles));

json_out([
    'ok'      => true,
    'project' => [
        'pid'   => $pid,
        'name'  => $project['name'] !== '' ? $project['name'] : '(Untitled)',
        'owner' => trim($project['fname'] . ' ' . $project['lname']),
    ],
    'can_add_roles' => array_map('role_label', $roles),
    'members'       => $members,
    'addable'       => $addable,
]);
