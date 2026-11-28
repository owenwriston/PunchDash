<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/floorplan-names.php';

// Everything the project page needs, as plain arrays (used by api/project.php).
// Returns null when the project does not exist or this user may not see it.
// (Same answer for both, so project ids can't be probed.)
function get_project_details(PDO $pdo, int $uid, ?string $permissions, int $pid): ?array
{
    if ($pid <= 0 || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return null;
    }

    $stmt = $pdo->prepare(
        'SELECT p.pid, p.name, p.location, p.status, p.create_date, p.last_update_date, p.uid_owner,
                u.fname, u.lname
           FROM projects p JOIN users u ON u.uid = p.uid_owner
          WHERE p.pid = ?'
    );
    $stmt->execute([$pid]);
    $p = $stmt->fetch();
    if (!$p) {
        return null;
    }

    $stmt = $pdo->prepare('SELECT f.fpid, f.upload_date, ' . fp_name_sql($pdo) . ' AS name FROM floorplans f WHERE f.pid = ? ORDER BY f.fpid');
    $stmt->execute([$pid]);
    $plans = $stmt->fetchAll();

    $stmt = $pdo->prepare(
        'SELECT t.tid, t.fpid, t.title, t.description, t.status, t.page
           FROM tasks t JOIN floorplans f ON f.fpid = t.fpid
          WHERE f.pid = ? ORDER BY t.fpid, t.page, t.tid'
    );
    $stmt->execute([$pid]);
    $tasksByPlan = [];
    foreach ($stmt->fetchAll() as $t) {
        $tasksByPlan[(int) $t['fpid']][] = [
            'tid'         => (int) $t['tid'],
            'title'       => $t['title'],
            'description' => (string) $t['description'],
            'status'      => $t['status'],
            'page'        => (int) $t['page'],
        ];
    }

    // How many photos/videos hang off each floorplan's tasks (shown in the delete confirmation)
    $stmt = $pdo->prepare(
        'SELECT t.fpid, COUNT(a.aid) AS n
           FROM attachments a JOIN tasks t ON t.tid = a.tid JOIN floorplans f ON f.fpid = t.fpid
          WHERE f.pid = ? GROUP BY t.fpid'
    );
    $stmt->execute([$pid]);
    $attachByPlan = [];
    foreach ($stmt->fetchAll() as $r) {
        $attachByPlan[(int) $r['fpid']] = (int) $r['n'];
    }

    $floorplans = [];
    foreach ($plans as $i => $f) {
        $floorplans[] = [
            'fpid'        => (int) $f['fpid'],
            'number'      => $i + 1,
            'name'        => $f['name'],                                   // null = not named
            'display_name' => fp_display_name($f['name'], $i + 1),
            'upload_date' => $f['upload_date'],
            'tasks'       => $tasksByPlan[(int) $f['fpid']] ?? [],
            'attachment_count' => $attachByPlan[(int) $f['fpid']] ?? 0,
        ];
    }

    return [
        'pid'         => (int) $p['pid'],
        'name'        => $p['name'] !== '' ? $p['name'] : '(Untitled)',
        'location'    => $p['location'],
        'status'      => $p['status'],
        'created'     => $p['create_date'],
        'updated'     => $p['last_update_date'],
        'owner'       => trim($p['fname'] . ' ' . $p['lname']),
        'floorplans'  => $floorplans,
        'can_manage_members' => count(manageable_member_roles($pdo, $uid, $permissions, $pid)) > 0,
        'can_add_floorplans' => can_add_floorplans($permissions, $uid, (int) $p['uid_owner']),
        'can_rename'  => can_edit_project($permissions, $uid, (int) $p['uid_owner']),
        'names_ready' => fp_has_name($pdo),   // false until punchdash-migration-names.sql has been run
    ];
}
