<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/floorplan-names.php';

// Renames a project. Returns ['error' => message or '', 'http' => status, 'name' => saved name].
function rename_project(PDO $pdo, int $uid, ?string $permissions, int $pid, $newName): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http, 'name' => ''];

    $stmt = $pdo->prepare('SELECT uid_owner FROM projects WHERE pid = ?');
    $stmt->execute([$pid]);
    $owner = $stmt->fetchColumn();
    if ($pid <= 0 || $owner === false || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Project not found.', 404);
    }
    if (!can_edit_project($permissions, $uid, (int) $owner)) {
        return $fail('Only an Admin or the project owner can rename this project.', 403);
    }
    if (!is_string($newName)) {
        return $fail('Please enter a project name.');
    }
    $name = trim(preg_replace('/\s+/u', ' ', $newName) ?? '');
    if ($name === '') {
        return $fail('Please enter a project name.');
    }
    if (preg_match('/[\x00-\x1F\x7F]/', $name)) {
        return $fail('The project name contains invalid characters.');
    }
    if (mb_strlen($name) > 255) {
        return $fail('The project name is too long (255 characters at most).');
    }

    $pdo->prepare('UPDATE projects SET name = ?, last_update_date = CURRENT_TIMESTAMP WHERE pid = ?')->execute([$name, $pid]);
    return ['error' => '', 'http' => 200, 'name' => $name];
}

// Names or renames a floorplan. An empty name clears it (the app then shows "Floorplan N").
// Returns ['error' => message or '', 'http' => status, 'name' => saved name or null].
function rename_floorplan(PDO $pdo, int $uid, ?string $permissions, int $fpid, $newName): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http, 'name' => null];

    $stmt = $pdo->prepare('SELECT f.pid, p.uid_owner FROM floorplans f JOIN projects p ON p.pid = f.pid WHERE f.fpid = ?');
    $stmt->execute([$fpid]);
    $row = $stmt->fetch();
    if ($fpid <= 0 || !$row || !can_view_project($pdo, $uid, $permissions, (int) $row['pid'])) {
        return $fail('Floorplan not found.', 404);
    }
    if (!can_add_floorplans($permissions, $uid, (int) $row['uid_owner'])) {
        return $fail('Only an Admin or the project owner can rename floorplans.', 403);
    }
    if (!fp_has_name($pdo)) {
        return $fail('Floorplan names need a one-time database update. Run punchdash-migration-names.sql in phpMyAdmin, then try again.', 500);
    }
    [$name, $err] = fp_clean_name($newName);
    if ($err !== '') {
        return $fail($err);
    }

    $pdo->prepare('UPDATE floorplans SET name = ? WHERE fpid = ?')->execute([$name, $fpid]);
    $pdo->prepare('UPDATE projects SET last_update_date = CURRENT_TIMESTAMP WHERE pid = ?')->execute([(int) $row['pid']]);
    return ['error' => '', 'http' => 200, 'name' => $name];
}
