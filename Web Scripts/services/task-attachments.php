<?php
require_once __DIR__ . '/auth-permissions.php';
require_once __DIR__ . '/task-edit.php';
require_once __DIR__ . '/upload-fp.php';   // normalize_uploads()

// Photos and videos attached to tasks.
// Files live where the PHP task form already puts them (uploads/task-media/), and the database keeps the
// relative path "uploads/task-media/<name>", so tasks made in either UI work in both.

const TASK_MEDIA_DIR         = __DIR__ . '/../uploads/task-media';
const LEGACY_ATTACHMENT_DIR  = __DIR__ . '/../storage/attachments';   // older location, still served and cleaned
const MAX_ATTACHMENT_BYTES   = 20 * 1024 * 1024;   // 20 MB per file
const MAX_ATTACHMENTS_PER_TASK = 10;

// What we accept: detected MIME type => file extension
const TASK_MEDIA_TYPES = [
    'image/jpeg'      => 'jpg',
    'image/png'       => 'png',
    'image/gif'       => 'gif',
    'image/webp'      => 'webp',
    'video/mp4'       => 'mp4',
    'video/webm'      => 'webm',
    'video/quicktime' => 'mov',
];

// Extension => type to send when serving (never trust anything stored by a user)
function task_media_mime(string $filename): ?string
{
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    $map = ['jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'gif' => 'image/gif',
            'webp' => 'image/webp', 'mp4' => 'video/mp4', 'webm' => 'video/webm', 'mov' => 'video/quicktime'];
    return $map[$ext] ?? null;
}

// "image", "video" or "file" - used by the UI to choose how to show it
function task_media_kind(string $filename): string
{
    $mime = task_media_mime($filename);
    return $mime === null ? 'file' : (str_starts_with($mime, 'video/') ? 'video' : 'image');
}

// Full path of a stored attachment, or null. Only our generated names are accepted, so a bad
// value in the database can never point at some other file on the server.
function resolve_task_media_path(string $dbPath): ?string
{
    $name = basename($dbPath);
    if (!preg_match('/^[a-f0-9]{32}\.(jpg|jpeg|png|gif|webp|mp4|webm|mov)$/i', $name)) {
        return null;
    }
    foreach ([TASK_MEDIA_DIR, LEGACY_ATTACHMENT_DIR] as $dir) {
        $path = $dir . '/' . $name;
        if (is_file($path)) {
            return $path;
        }
    }
    return null;
}

// Removes attachment files from disk (after their database rows are gone).
function delete_task_media_files(array $dbPaths): void
{
    foreach ($dbPaths as $p) {
        $path = resolve_task_media_path((string) $p);
        if ($path !== null) {
            @unlink($path);
        }
    }
}

// Checks every uploaded file. Returns an error message, or '' if all are fine.
function validate_task_media(array $files): string
{
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    foreach ($files as $f) {
        $name = (string) $f['name'];
        if ($f['error'] !== UPLOAD_ERR_OK) {
            return 'Could not upload "' . $name . '". The file may be larger than the server allows.';
        }
        if ($f['size'] <= 0 || $f['size'] > MAX_ATTACHMENT_BYTES) {
            return '"' . $name . '" must be between 1 byte and 20 MB.';
        }
        if (strlen(basename($name)) > 255) {
            return 'The file name "' . substr($name, 0, 40) . '..." is too long.';
        }
        if (!isset(TASK_MEDIA_TYPES[$finfo->file($f['tmp_name'])])) {
            return '"' . $name . '" is not a supported photo or video (JPG, PNG, GIF, WebP, MP4, WebM or MOV).';
        }
    }
    return '';
}

// Moves validated files into storage under random names.
// Returns [['stored' => name, 'original' => name, 'path' => path stored in the database], ...]
function store_task_media(array $files): array
{
    if (!is_dir(TASK_MEDIA_DIR) && !mkdir(TASK_MEDIA_DIR, 0775, true) && !is_dir(TASK_MEDIA_DIR)) {
        throw new RuntimeException('Could not create the upload folder.');
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $saved = [];
    foreach ($files as $f) {
        $ext    = TASK_MEDIA_TYPES[$finfo->file($f['tmp_name'])];
        $stored = bin2hex(random_bytes(16)) . '.' . $ext;
        if (!move_uploaded_file($f['tmp_name'], TASK_MEDIA_DIR . '/' . $stored)) {
            foreach ($saved as $s) { @unlink(TASK_MEDIA_DIR . '/' . $s['stored']); }
            throw new RuntimeException('Could not save the uploaded file.');
        }
        $saved[] = ['stored' => $stored, 'original' => mb_substr(basename((string) $f['name']), 0, 255), 'path' => 'uploads/task-media/' . $stored];
    }
    return $saved;
}

// Project a task belongs to, or 0.
function task_project_id(PDO $pdo, int $tid): int
{
    $stmt = $pdo->prepare('SELECT f.pid FROM tasks t JOIN floorplans f ON f.fpid = t.fpid WHERE t.tid = ?');
    $stmt->execute([$tid]);
    return (int) $stmt->fetchColumn();
}

// Adds photos/videos to an existing task. Same people who may edit tasks may do this.
// Returns ['error' => string, 'count' => int, 'http' => int].
function add_task_attachments(PDO $pdo, int $uid, ?string $permissions, int $tid, array $files): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'count' => 0, 'http' => $http];

    $pid = $tid > 0 ? task_project_id($pdo, $tid) : 0;
    if ($pid <= 0 || !can_view_project($pdo, $uid, $permissions, $pid)) {
        return $fail('Task not found.', 404);
    }
    if (!can_edit_tasks($permissions)) {
        return $fail('You do not have permission to add attachments.', 403);
    }
    if (count($files) === 0) {
        return $fail('Choose at least one photo or video.');
    }

    $stmt = $pdo->prepare('SELECT COUNT(*) FROM attachments WHERE tid = ?');
    $stmt->execute([$tid]);
    $have = (int) $stmt->fetchColumn();
    if ($have + count($files) > MAX_ATTACHMENTS_PER_TASK) {
        return $fail('A task can have at most ' . MAX_ATTACHMENTS_PER_TASK . ' attachments (this one has ' . $have . ').');
    }

    $error = validate_task_media($files);
    if ($error !== '') {
        return $fail($error);
    }

    $saved = [];
    try {
        $saved = store_task_media($files);
        $pdo->beginTransaction();
        $ins = $pdo->prepare('INSERT INTO attachments (tid, uid_uploader, file_path, original_name) VALUES (?, ?, ?, ?)');
        foreach ($saved as $s) {
            $ins->execute([$tid, $uid, $s['path'], $s['original']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        foreach ($saved as $s) { @unlink(TASK_MEDIA_DIR . '/' . $s['stored']); }
        error_log('add_task_attachments failed: ' . $e->getMessage());
        return $fail('Unable to save the attachments.', 500);
    }

    return ['error' => '', 'count' => count($saved), 'http' => 200];
}

// Removes one attachment (row first, then the file). Returns ['error' => string, 'http' => int].
function delete_attachment(PDO $pdo, int $uid, ?string $permissions, int $aid): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http];

    $stmt = $pdo->prepare(
        'SELECT a.file_path, f.pid FROM attachments a
           JOIN tasks t ON t.tid = a.tid JOIN floorplans f ON f.fpid = t.fpid WHERE a.aid = ?'
    );
    $stmt->execute([$aid]);
    $a = $stmt->fetch();
    if (!$a || !can_view_project($pdo, $uid, $permissions, (int) $a['pid'])) {
        return $fail('Attachment not found.', 404);
    }
    if (!can_edit_tasks($permissions)) {
        return $fail('You do not have permission to delete attachments.', 403);
    }

    $pdo->prepare('DELETE FROM attachments WHERE aid = ?')->execute([$aid]);
    delete_task_media_files([$a['file_path']]);
    return ['error' => '', 'http' => 200];
}
