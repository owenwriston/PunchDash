<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/task-attachments.php';

// Creating and moving tasks on a floorplan.
// Same rule as the PHP viewer: Admin, Project Owner and Contractor may; Subcontractors may not.
// On top of that the person must be able to see the project (admin, its owner, or assigned to it).

const TASK_TYPES = ['issue', 'planned_work', 'other'];

function can_edit_tasks(?string $permissions): bool
{
    return in_array(normalize_role($permissions), ['admin', 'project owner', 'contractor'], true);
}

// Turns "2026-11-30T17:00" (datetime-local) or "2026-11-30 17:00:00" into "2026-11-30 17:00:00".
// Empty -> null. Anything else -> false.
function parse_task_datetime($value)
{
    $value = trim((string) $value);
    if ($value === '') {
        return null;
    }
    $d = DateTime::createFromFormat('Y-m-d\TH:i', $value)
        ?: DateTime::createFromFormat('Y-m-d\TH:i:s', $value)
        ?: DateTime::createFromFormat('Y-m-d H:i:s', $value)
        ?: DateTime::createFromFormat('Y-m-d H:i', $value);
    return $d ? $d->format('Y-m-d H:i:s') : false;
}

// Position as a percentage of the page (0-100), kept to the 4 decimals the column stores.
function clean_task_position($v): ?float
{
    if (!is_int($v) && !is_float($v) && !(is_string($v) && is_numeric($v))) {
        return null;
    }
    $v = (float) $v;
    if (!is_finite($v) || $v < 0 || $v > 100) {
        return null;
    }
    return round($v, 4);
}

// Project id a floorplan belongs to, or 0.
function floorplan_project_id(PDO $pdo, int $fpid): int
{
    $stmt = $pdo->prepare('SELECT pid FROM floorplans WHERE fpid = ?');
    $stmt->execute([$fpid]);
    return (int) $stmt->fetchColumn();
}

// Creates a task (status "open") at a spot on a floorplan page, optionally with assignees.
// $in keys: fpid, page, x, y, title, description, task_type, room, stamp, root_cause, start, due, assignees[]
// Returns ['error' => string, 'tid' => int, 'http' => int]. error === '' means success.
const TASK_STATUSES = ['open', 'pending', 'closed'];   // the values the tasks.status column allows

// Validates the text fields shared by "new task" and "edit task".
// $keep = people already assigned to the task: they stay allowed even if they have left the project since.
// Returns ['error' => message or '', 'f' => cleaned fields].
function task_fields(PDO $pdo, int $pid, array $in, array $keep = []): array
{
    $bad = fn(string $msg) => ['error' => $msg, 'f' => []];

    $title = trim((string) ($in['title'] ?? ''));
    if ($title === '') {
        return $bad('Please enter a title.');
    }
    if (mb_strlen($title) > 255) {
        return $bad('The title is too long (255 characters at most).');
    }
    $description = trim((string) ($in['description'] ?? ''));
    if (mb_strlen($description) > 5000) {
        return $bad('The description is too long (5000 characters at most).');
    }
    $type = (string) ($in['task_type'] ?? 'issue');
    if (!in_array($type, TASK_TYPES, true)) {
        return $bad('Invalid task type.');
    }
    $room  = trim((string) ($in['room'] ?? ''));
    $stamp = trim((string) ($in['stamp'] ?? ''));
    $cause = trim((string) ($in['root_cause'] ?? ''));
    if (mb_strlen($room) > 50)   { return $bad('The room number is too long (50 characters at most).'); }
    if (mb_strlen($stamp) > 10)  { return $bad('Stamp initials can be 10 characters at most.'); }
    if (mb_strlen($cause) > 255) { return $bad('The root cause is too long (255 characters at most).'); }

    $start = parse_task_datetime($in['start'] ?? '');
    $due   = parse_task_datetime($in['due'] ?? '');
    if ($start === false || $due === false) {
        return $bad('Invalid date.');
    }
    if ($start !== null && $due !== null && $due < $start) {
        return $bad('The due date cannot be before the start date.');
    }

    $assignees = [];
    foreach ((array) ($in['assignees'] ?? []) as $a) {
        $a = (int) $a;
        if ($a > 0 && !in_array($a, $assignees, true)) {
            $assignees[] = $a;
        }
    }
    if (count($assignees) > 2) {
        return $bad('A task can have a maximum of two assignees.');
    }
    $check = array_values(array_diff($assignees, $keep));
    if ($check) {
        $marks = implode(',', array_fill(0, count($check), '?'));
        $stmt  = $pdo->prepare("SELECT COUNT(*) FROM project_users WHERE pid = ? AND uid IN ($marks)");
        $stmt->execute(array_merge([$pid], $check));
        if ((int) $stmt->fetchColumn() !== count($check)) {
            return $bad('Assignees must be members of this project.');
        }
    }

    return ['error' => '', 'f' => [
        'title' => $title, 'description' => $description, 'type' => $type, 'room' => $room, 'stamp' => $stamp,
        'cause' => $cause, 'start' => $start, 'due' => $due, 'assignees' => $assignees,
    ]];
}

// Returns ['error' => string, 'tid' => int, 'http' => int]. error === '' means success.
function create_task(PDO $pdo, int $uid, ?string $permissions, array $in): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'tid' => 0, 'http' => $http];

    $fpid = (int) ($in['fpid'] ?? 0);
    $pid  = $fpid > 0 ? floorplan_project_id($pdo, $fpid) : 0;
    if ($pid <= 0 || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Floorplan not found.', 404);
    }
    if (!can_edit_tasks($permissions)) {
        return $fail('You do not have permission to create tasks.', 403);
    }

    $page = (int) ($in['page'] ?? 0);
    if ($page < 1 || $page > 65535) {
        return $fail('Invalid page number.');
    }
    $x = clean_task_position($in['x'] ?? null);
    $y = clean_task_position($in['y'] ?? null);
    if ($x === null || $y === null) {
        return $fail('Invalid task position.');
    }

    $v = task_fields($pdo, $pid, $in);
    if ($v['error'] !== '') {
        return $fail($v['error']);
    }
    $f = $v['f'];

    try {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare(
            'INSERT INTO tasks (fpid, uid_creator, uid_last_editor, title, description, status, task_type,
                                room_number, stamp_initials, root_cause, start_date, due_date, pos_x, pos_y, page)
             VALUES (?, ?, ?, ?, ?, \'open\', ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$fpid, $uid, $uid, $f['title'], $f['description'], $f['type'], $f['room'], $f['stamp'],
                        $f['cause'], $f['start'], $f['due'], $x, $y, $page]);
        $tid = (int) $pdo->lastInsertId();

        $link = $pdo->prepare('INSERT INTO task_users (tid, uid) VALUES (?, ?)');
        foreach ($f['assignees'] as $a) {
            $link->execute([$tid, $a]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('create_task failed: ' . $e->getMessage());
        return $fail('Unable to save the task.', 500);
    }

    return ['error' => '', 'tid' => $tid, 'http' => 200];
}

// Which project a task belongs to (0 when there is no such task)
function task_pid(PDO $pdo, int $tid): int
{
    $stmt = $pdo->prepare('SELECT f.pid FROM tasks t JOIN floorplans f ON f.fpid = t.fpid WHERE t.tid = ?');
    $stmt->execute([$tid]);
    return (int) $stmt->fetchColumn();
}

// Saves changes to an existing task (details, status, stamp initials, dates, assignees).
// Returns ['error' => string, 'http' => int].
function update_task(PDO $pdo, int $uid, ?string $permissions, int $tid, array $in): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http];

    $pid = $tid > 0 ? task_pid($pdo, $tid) : 0;
    if ($pid <= 0 || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Task not found.', 404);
    }
    if (!can_edit_tasks($permissions)) {
        return $fail('You do not have permission to edit tasks.', 403);
    }

    $status = (string) ($in['status'] ?? '');
    if (!in_array($status, TASK_STATUSES, true)) {
        return $fail('Invalid task status.');
    }

    $stmt = $pdo->prepare('SELECT uid FROM task_users WHERE tid = ?');
    $stmt->execute([$tid]);
    $current = array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));

    $v = task_fields($pdo, $pid, $in, $current);
    if ($v['error'] !== '') {
        return $fail($v['error']);
    }
    $f = $v['f'];

    try {
        $pdo->beginTransaction();
        $pdo->prepare(
            'UPDATE tasks SET title = ?, description = ?, status = ?, task_type = ?, room_number = ?, stamp_initials = ?,
                    root_cause = ?, start_date = ?, due_date = ?, uid_last_editor = ?, last_update_date = CURRENT_TIMESTAMP
              WHERE tid = ?'
        )->execute([$f['title'], $f['description'], $status, $f['type'], $f['room'], $f['stamp'], $f['cause'],
                    $f['start'], $f['due'], $uid, $tid]);

        $del = $pdo->prepare('DELETE FROM task_users WHERE tid = ? AND uid = ?');
        foreach (array_diff($current, $f['assignees']) as $gone) {
            $del->execute([$tid, $gone]);
        }
        $add = $pdo->prepare('INSERT INTO task_users (tid, uid) VALUES (?, ?)');
        foreach (array_diff($f['assignees'], $current) as $new) {
            $add->execute([$tid, $new]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('update_task failed: ' . $e->getMessage());
        return $fail('Unable to save the task.', 500);
    }
    return ['error' => '', 'http' => 200];
}

// Deletes a task with its assignments and attachments (rows and files).
function delete_task(PDO $pdo, int $uid, ?string $permissions, int $tid): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http];

    $pid = $tid > 0 ? task_pid($pdo, $tid) : 0;
    if ($pid <= 0 || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Task not found.', 404);
    }
    if (!can_edit_tasks($permissions)) {
        return $fail('You do not have permission to delete tasks.', 403);
    }

    $stmt = $pdo->prepare('SELECT file_path FROM attachments WHERE tid = ?');
    $stmt->execute([$tid]);
    $files = $stmt->fetchAll(PDO::FETCH_COLUMN);

    try {
        $pdo->beginTransaction();
        $pdo->prepare('DELETE FROM attachments WHERE tid = ?')->execute([$tid]);
        $pdo->prepare('DELETE FROM task_users WHERE tid = ?')->execute([$tid]);
        $pdo->prepare('DELETE FROM tasks WHERE tid = ?')->execute([$tid]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('delete_task failed: ' . $e->getMessage());
        return $fail('Unable to delete the task.', 500);
    }
    delete_task_media_files($files);   // only after the rows are gone, so a failure never leaves broken attachments
    return ['error' => '', 'http' => 200];
}

function move_task(PDO $pdo, int $uid, ?string $permissions, int $tid, $x, $y): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http];

    $x = clean_task_position($x);
    $y = clean_task_position($y);
    if ($x === null || $y === null) {
        return $fail('Invalid task position.');
    }

    $stmt = $pdo->prepare('SELECT f.pid FROM tasks t JOIN floorplans f ON f.fpid = t.fpid WHERE t.tid = ?');
    $stmt->execute([$tid]);
    $pid = (int) $stmt->fetchColumn();
    if ($tid <= 0 || $pid <= 0 || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Task not found.', 404);
    }
    if (!can_edit_tasks($permissions)) {
        return $fail('You do not have permission to move tasks.', 403);
    }

    $stmt = $pdo->prepare('UPDATE tasks SET pos_x = ?, pos_y = ?, uid_last_editor = ? WHERE tid = ?');
    $stmt->execute([$x, $y, $uid, $tid]);

    return ['error' => '', 'http' => 200];
}
