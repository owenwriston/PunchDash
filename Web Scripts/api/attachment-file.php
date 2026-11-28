<?php
// GET ?aid=N: streams one task photo/video to someone allowed to see the project.
// Supports Range requests (needed for video seeking, and for Safari to play video at all).
// Not a JSON endpoint, so it does not load _common.php.
session_start();

if (!isset($_SESSION['uid'])) {
    http_response_code(401);
    exit('Log in first.');
}

require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/task-attachments.php';

$uid = (int) $_SESSION['uid'];
$aid = (int) ($_GET['aid'] ?? 0);

$stmt = $pdo->prepare('SELECT permissions FROM users WHERE uid = ?');
$stmt->execute([$uid]);
$me = $stmt->fetch();

$stmt = $pdo->prepare(
    'SELECT a.file_path, a.original_name, f.pid FROM attachments a
       JOIN tasks t ON t.tid = a.tid JOIN floorplans f ON f.fpid = t.fpid WHERE a.aid = ?'
);
$stmt->execute([$aid]);
$a = $stmt->fetch();

if (!$me || !$a || !can_view_project($pdo, $uid, $me['permissions'], (int) $a['pid'])) {
    http_response_code(404);
    exit('Not found.');
}

$path = resolve_task_media_path((string) $a['file_path']);
$mime = $path !== null ? task_media_mime($path) : null;
if ($path === null || $mime === null) {
    http_response_code(404);
    exit('The file is missing from the server.');
}

session_write_close();   // don't hold the session lock while a big file streams

$size  = filesize($path);
$start = 0;
$end   = $size - 1;
$code  = 200;
if (isset($_SERVER['HTTP_RANGE']) && preg_match('/^bytes=(\d*)-(\d*)$/', trim($_SERVER['HTTP_RANGE']), $m) && ($m[1] !== '' || $m[2] !== '')) {
    if ($m[1] === '') {                       // "last N bytes"
        $start = max(0, $size - (int) $m[2]);
    } else {
        $start = (int) $m[1];
        $end   = $m[2] !== '' ? min((int) $m[2], $size - 1) : $end;
    }
    if ($start > $end || $start >= $size) {
        http_response_code(416);
        header('Content-Range: bytes */' . $size);
        exit;
    }
    $code = 206;
}

$niceName = preg_replace('/[^A-Za-z0-9._ -]/', '_', (string) ($a['original_name'] ?: basename($path)));
http_response_code($code);
header('Content-Type: ' . $mime);
header('Accept-Ranges: bytes');
header('Content-Length: ' . ($end - $start + 1));
if ($code === 206) {
    header("Content-Range: bytes $start-$end/$size");
}
header('Content-Disposition: inline; filename="' . $niceName . '"');
header('X-Content-Type-Options: nosniff');
header("Content-Security-Policy: default-src 'none'; sandbox");
header('Cache-Control: private, max-age=300');

$fh = fopen($path, 'rb');
fseek($fh, $start);
$left = $end - $start + 1;
while ($left > 0 && !feof($fh)) {
    $chunk = fread($fh, min(65536, $left));
    if ($chunk === false) { break; }
    echo $chunk;
    $left -= strlen($chunk);
}
fclose($fh);
