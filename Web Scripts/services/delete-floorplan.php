<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/upload-fp.php';
require_once __DIR__ . '/task-attachments.php';

// Permanently deletes one floorplan: its PDF, its tasks, their assignments and their photos/videos.
// Who: the same people who may add floorplans (Admin, or the project's own Project Owner).
// A project must keep at least one floorplan (creating a project requires one), so the last one is refused.
// Returns ['error' => string, 'http' => int, 'tasks' => int, 'attachments' => int].
function delete_floorplan(PDO $pdo, int $uid, ?string $permissions, int $fpid): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http, 'tasks' => 0, 'attachments' => 0];

    $stmt = $pdo->prepare(
        'SELECT f.pid, f.file_path, p.uid_owner FROM floorplans f JOIN projects p ON p.pid = f.pid WHERE f.fpid = ?'
    );
    $stmt->execute([$fpid]);
    $plan = $stmt->fetch();
    if (!$plan || !can_view_project($pdo, $uid, $permissions, (int) $plan['pid'])) {
        return $fail('Floorplan not found.', 404);
    }
    if (!can_add_floorplans($permissions, $uid, (int) $plan['uid_owner'])) {
        return $fail("You can't delete floorplans on this project. Admins can on any project, and Project Owners on their own.", 403);
    }

    $stmt = $pdo->prepare('SELECT COUNT(*) FROM floorplans WHERE pid = ?');
    $stmt->execute([(int) $plan['pid']]);
    if ((int) $stmt->fetchColumn() <= 1) {
        return $fail('A project needs at least one floorplan. Add the new floorplan first, then delete this one.');
    }

    // Remember what has to be removed from disk; the rows disappear below
    $stmt = $pdo->prepare('SELECT a.file_path FROM attachments a JOIN tasks t ON t.tid = a.tid WHERE t.fpid = ?');
    $stmt->execute([$fpid]);
    $mediaFiles = $stmt->fetchAll(PDO::FETCH_COLUMN);

    $stmt = $pdo->prepare('SELECT COUNT(*) FROM tasks WHERE fpid = ?');
    $stmt->execute([$fpid]);
    $taskCount = (int) $stmt->fetchColumn();

    // Delete the dependent rows explicitly (works whether or not foreign-key cascades are active), all or nothing
    try {
        $pdo->beginTransaction();
        $pdo->prepare('DELETE FROM attachments WHERE tid IN (SELECT tid FROM tasks WHERE fpid = ?)')->execute([$fpid]);
        $pdo->prepare('DELETE FROM task_users  WHERE tid IN (SELECT tid FROM tasks WHERE fpid = ?)')->execute([$fpid]);
        $pdo->prepare('DELETE FROM tasks WHERE fpid = ?')->execute([$fpid]);
        $pdo->prepare('DELETE FROM floorplan_users WHERE fpid = ?')->execute([$fpid]);
        $pdo->prepare('DELETE FROM floorplans WHERE fpid = ?')->execute([$fpid]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('delete_floorplan failed: ' . $e->getMessage());
        return $fail('Unable to delete the floorplan.', 500);
    }

    // Files last, so a failure can never leave a floorplan pointing at a missing file
    delete_stored_floorplans([basename((string) $plan['file_path'])]);
    delete_task_media_files($mediaFiles);

    return ['error' => '', 'http' => 200, 'tasks' => $taskCount, 'attachments' => count($mediaFiles)];
}
