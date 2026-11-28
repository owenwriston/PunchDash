<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/upload-fp.php';
require_once __DIR__ . '/floorplan-names.php';

// Adds floorplan PDFs to an existing project.
// $files is the output of normalize_uploads(). Returns ['error' => message or '', 'count' => n].
function add_floorplans(PDO $pdo, int $actorUid, int $pid, array $files, array $names = []): array
{
    $stmt = $pdo->prepare('SELECT permissions FROM users WHERE uid = ?');
    $stmt->execute([$actorUid]);
    $actor = $stmt->fetch();

    $stmt = $pdo->prepare('SELECT uid_owner FROM projects WHERE pid = ?');
    $stmt->execute([$pid]);
    $owner = $stmt->fetchColumn();

    if (!$actor || $owner === false || !can_add_floorplans($actor['permissions'], $actorUid, (int) $owner)) {
        return ['error' => "You can't add floorplans to this project.", 'count' => 0];
    }

    $error = validate_floorplans($files);
    if ($error !== '') {
        return ['error' => $error, 'count' => 0];
    }

    // Optional names, in the same order as the files (a missing or empty name means "Floorplan N")
    $clean = [];
    foreach (array_keys($files) as $i) {
        [$n, $err] = fp_clean_name($names[$i] ?? null);
        if ($err !== '') {
            return ['error' => $err, 'count' => 0];
        }
        $clean[$i] = $n;
    }

    $saved = store_floorplans($files);
    $pdo->beginTransaction();
    try {
        if (fp_has_name($pdo)) {
            $ins = $pdo->prepare('INSERT INTO floorplans (pid, file_path, name) VALUES (?, ?, ?)');
            foreach (array_values($saved) as $i => $path) {
                $ins->execute([$pid, $path, $clean[$i] ?? null]);
            }
        } else {
            $ins = $pdo->prepare('INSERT INTO floorplans (pid, file_path) VALUES (?, ?)');
            foreach ($saved as $path) {
                $ins->execute([$pid, $path]);
            }
        }
        $pdo->prepare('UPDATE projects SET last_update_date = CURRENT_TIMESTAMP WHERE pid = ?')->execute([$pid]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        delete_stored_floorplans($saved);   // no orphan files
        throw $e;
    }
    return ['error' => '', 'count' => count($saved)];
}
