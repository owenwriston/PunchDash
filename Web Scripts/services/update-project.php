<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/display-projs.php';
require_once __DIR__ . '/floorplan-names.php';

// Updates a project's name, status, and location.
// Returns ['error' => message or '', 'http' => status, 'project' => saved fields].
function update_project(PDO $pdo, int $uid, ?string $permissions, int $pid, array $fields): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http, 'project' => null];

    $stmt = $pdo->prepare('SELECT uid_owner, name, status, location FROM projects WHERE pid = ?');
    $stmt->execute([$pid]);
    $current = $stmt->fetch();
    if ($pid <= 0 || !$current || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Project not found.', 404);
    }
    if (!can_edit_project($permissions, $uid, (int) $current['uid_owner'])) {
        return $fail('Only an Admin or the project owner can edit this project.', 403);
    }

    // Use submitted values when provided, otherwise keep current values
    $rawName     = array_key_exists('name', $fields) ? $fields['name'] : $current['name'];
    $rawStatus   = array_key_exists('status', $fields) ? $fields['status'] : $current['status'];
    $rawLocation = array_key_exists('location', $fields) ? $fields['location'] : $current['location'];

    if (!is_string($rawName)) {
        return $fail('Please enter a project name.');
    }
    $name = trim(preg_replace('/\s+/u', ' ', $rawName) ?? '');
    if ($name === '') {
        return $fail('Please enter a project name.');
    }
    if (preg_match('/[\x00-\x1F\x7F]/', $name)) {
        return $fail('The project name contains invalid characters.');
    }
    if (mb_strlen($name) > 255) {
        return $fail('The project name is too long (255 characters at most).');
    }

    if (!is_string($rawStatus) || !in_array($rawStatus, PROJECT_STATUSES, true)) {
        return $fail('Please choose a valid project status.');
    }

    if (!is_string($rawLocation)) {
        return $fail('Please enter a project location.');
    }
    $location = trim(preg_replace('/\s+/u', ' ', $rawLocation) ?? '');
    if ($location === '') {
        return $fail('Please enter a project location.');
    }
    if (preg_match('/[\x00-\x1F\x7F]/', $location)) {
        return $fail('The project location contains invalid characters.');
    }
    if (mb_strlen($location) > 255) {
        return $fail('The project location is too long (255 characters at most).');
    }

    $pdo->prepare('UPDATE projects SET name = ?, status = ?, location = ?, last_update_date = CURRENT_TIMESTAMP WHERE pid = ?')
        ->execute([$name, $rawStatus, $location, $pid]);

    return [
        'error'   => '',
        'http'    => 200,
        'project' => ['name' => $name, 'status' => $rawStatus, 'location' => $location],
    ];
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
