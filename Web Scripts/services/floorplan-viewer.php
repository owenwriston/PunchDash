<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/task-edit.php';
require_once __DIR__ . '/task-attachments.php';
require_once __DIR__ . '/floorplan-names.php';

// Everything the React floorplan viewer needs: the plan, and every task (stamp) on it.
// Returns null when the floorplan does not exist or this user may not see its project
// (same answer for both, so ids can't be probed).
function get_floorplan_view(PDO $pdo, int $uid, ?string $permissions, int $fpid): ?array
{
    if ($fpid <= 0) {
        return null;
    }

    $stmt = $pdo->prepare('SELECT f.fpid, f.pid, p.name, ' . fp_name_sql($pdo) . ' AS fp_name FROM floorplans f JOIN projects p ON p.pid = f.pid WHERE f.fpid = ?');
    $stmt->execute([$fpid]);
    $plan = $stmt->fetch();
    if (!$plan || !can_view_project($pdo, $uid, $permissions, (int) $plan['pid'])) {
        return null;
    }

    // "Floorplan N" = its position among the project's floorplans
    $stmt = $pdo->prepare('SELECT fpid FROM floorplans WHERE pid = ? ORDER BY fpid');
    $stmt->execute([(int) $plan['pid']]);
    $number = array_search($fpid, array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN)), true);

    $stmt = $pdo->prepare(
        'SELECT t.tid, t.title, t.description, t.status, t.task_type, t.room_number, t.stamp_initials,
                t.root_cause, t.start_date, t.due_date, t.pos_x, t.pos_y, t.page,
                t.create_date, t.last_update_date,
                c.fname AS creator_fname, c.lname AS creator_lname,
                e.fname AS editor_fname,  e.lname AS editor_lname
           FROM tasks t
           LEFT JOIN users c ON c.uid = t.uid_creator
           LEFT JOIN users e ON e.uid = t.uid_last_editor
          WHERE t.fpid = ?
          ORDER BY t.page, t.tid'
    );
    $stmt->execute([$fpid]);
    $rows = $stmt->fetchAll();

    $attachments = [];
    if (count($rows) > 0) {
        $ids   = array_map(fn($r) => (int) $r['tid'], $rows);
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $stmt  = $pdo->prepare("SELECT aid, tid, original_name, file_path FROM attachments WHERE tid IN ($marks) ORDER BY upload_date, aid");
        $stmt->execute($ids);
        foreach ($stmt->fetchAll() as $a) {
            $attachments[(int) $a['tid']][] = [
                'aid'  => (int) $a['aid'],
                'name' => $a['original_name'] !== null && $a['original_name'] !== '' ? $a['original_name'] : basename($a['file_path']),
                'kind' => task_media_kind($a['file_path']),   // image | video | file
            ];
        }
    }

    // Who each task is assigned to
    $assignees = [];
    if (count($rows) > 0) {
        $ids   = array_map(fn($r) => (int) $r['tid'], $rows);
        $marks = implode(',', array_fill(0, count($ids), '?'));
        $stmt  = $pdo->prepare(
            "SELECT tu.tid, u.uid, u.fname, u.lname FROM task_users tu JOIN users u ON u.uid = tu.uid
              WHERE tu.tid IN ($marks) ORDER BY tu.assigned_date, u.uid"
        );
        $stmt->execute($ids);
        foreach ($stmt->fetchAll() as $a) {
            $assignees[(int) $a['tid']][] = ['uid' => (int) $a['uid'], 'name' => trim($a['fname'] . ' ' . $a['lname'])];
        }
    }

    $name = fn($f, $l) => trim(((string) $f) . ' ' . ((string) $l));
    $tasks = [];
    foreach ($rows as $r) {
        $tasks[] = [
            'tid'         => (int) $r['tid'],
            'title'       => $r['title'],
            'description' => (string) $r['description'],
            'status'      => $r['status'],
            'type'        => $r['task_type'],
            'room'        => (string) $r['room_number'],
            'initials'    => (string) $r['stamp_initials'],   // what was typed (blank = the stamp shows the task id)
            'stamp'       => $r['stamp_initials'] !== null && $r['stamp_initials'] !== '' ? $r['stamp_initials'] : (string) (int) $r['tid'],
            'root_cause'  => (string) $r['root_cause'],
            'start'       => $r['start_date'],
            'due'         => $r['due_date'],
            'page'        => max(1, (int) $r['page']),
            // Positions are percentages of the page. No saved position = centre (same as the PHP viewer).
            'x'           => $r['pos_x'] !== null ? (float) $r['pos_x'] : 50.0,
            'y'           => $r['pos_y'] !== null ? (float) $r['pos_y'] : 50.0,
            'created'     => $r['create_date'],
            'updated'     => $r['last_update_date'],
            'creator'     => $name($r['creator_fname'], $r['creator_lname']),
            'editor'      => $name($r['editor_fname'], $r['editor_lname']),
            'attachments' => $attachments[(int) $r['tid']] ?? [],
            'assignees'   => $assignees[(int) $r['tid']] ?? [],
        ];
    }

    // People a new task can be assigned to: this project's members (only needed by people who can create tasks)
    $canEdit = can_edit_tasks($permissions);
    $members = [];
    if ($canEdit) {
        $stmt = $pdo->prepare(
            'SELECT u.uid, u.fname, u.lname, u.permissions
               FROM project_users pu JOIN users u ON u.uid = pu.uid
              WHERE pu.pid = ? ORDER BY u.lname, u.fname'
        );
        $stmt->execute([(int) $plan['pid']]);
        foreach ($stmt->fetchAll() as $m) {
            $members[] = [
                'uid'  => (int) $m['uid'],
                'name' => trim($m['fname'] . ' ' . $m['lname']),
                'role' => role_label(normalize_role($m['permissions'])),
            ];
        }
    }

    return [
        'fpid'       => (int) $plan['fpid'],
        'pid'        => (int) $plan['pid'],
        'project'    => $plan['name'] !== '' ? $plan['name'] : '(Untitled)',
        'number'     => $number === false ? 1 : $number + 1,
        'name'       => $plan['fp_name'],
        'display_name' => fp_display_name($plan['fp_name'], $number === false ? 1 : $number + 1),
        'tasks'      => $tasks,
        'can_edit'   => $canEdit,   // may create and move tasks
        'members'    => $members,   // assignable people
    ];
}
