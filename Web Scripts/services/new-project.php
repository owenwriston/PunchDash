<?php
require_once __DIR__ . '/upload-fp.php';
require_once __DIR__ . '/floorplan-names.php';

// Backend service: validates the form, then saves a new project,
// its assigned people, and its floorplans in one transaction.
// Returns an error message, or '' on success.
function create_project(PDO $pdo, int $ownerUid, array $in, array $files): string
{
    $name     = trim($in['name'] ?? '');
    $location = trim($in['location'] ?? '');

    if ($name === '' || $location === '') {
        return 'Project name and location are required.';
    }
    if (mb_strlen($name) > 255 || mb_strlen($location) > 255) {
        return 'Name and location must be 255 characters or fewer.';
    }

    $error = validate_floorplans($files);
    if ($error !== '') {
        return $error;
    }

    // Optional floorplan names, in the same order as the files
    $rawNames = is_array($in['floorplan_names'] ?? null) ? array_values($in['floorplan_names']) : [];
    $names = [];
    foreach (array_keys($files) as $i) {
        [$n, $err] = fp_clean_name($rawNames[$i] ?? null);
        if ($err !== '') {
            return $err;
        }
        $names[$i] = $n;
    }

    // Selected people: keep valid ids, drop duplicates and the owner
    // (the owner is linked through projects.uid_owner already).
    $assignees = array_values(array_unique(array_filter(
        array_map('intval', (array) ($in['assignees'] ?? [])),
        fn($id) => $id > 0 && $id !== $ownerUid
    )));

    if ($assignees) {
        $marks = implode(',', array_fill(0, count($assignees), '?'));
        $stmt  = $pdo->prepare("SELECT COUNT(*) FROM users WHERE uid IN ($marks)");
        $stmt->execute($assignees);
        if ((int) $stmt->fetchColumn() !== count($assignees)) {
            return 'One of the selected people no longer has an account. Reload the page and try again.';
        }
    }

    try {
        $saved = store_floorplans($files);
    } catch (RuntimeException $e) {
        return 'Could not save the uploaded files. Try again.';
    }

    try {
        $pdo->beginTransaction();

        $pdo->prepare('INSERT INTO projects (uid_owner, name, location) VALUES (?, ?, ?)')
            ->execute([$ownerUid, $name, $location]);
        $pid = (int) $pdo->lastInsertId();

        $insUser = $pdo->prepare('INSERT INTO project_users (pid, uid) VALUES (?, ?)');
        foreach ($assignees as $uid) {
            $insUser->execute([$pid, $uid]);
        }

        if (fp_has_name($pdo)) {
            $insPlan = $pdo->prepare('INSERT INTO floorplans (pid, file_path, name) VALUES (?, ?, ?)');
            foreach (array_values($saved) as $i => $path) {
                $insPlan->execute([$pid, $path, $names[$i] ?? null]);
            }
        } else {
            $insPlan = $pdo->prepare('INSERT INTO floorplans (pid, file_path) VALUES (?, ?)');
            foreach ($saved as $path) {
                $insPlan->execute([$pid, $path]);
            }
        }

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        delete_stored_floorplans($saved);   // do not leave orphan files behind
        throw $e;
    }

    return '';
}
