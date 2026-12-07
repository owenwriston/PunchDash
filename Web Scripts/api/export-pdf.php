<?php
// POST JSON {pids: [1, 2] | scope: "all", snips: {"<task id>": "data:image/jpeg;base64,..."}}:
// returns ONE PDF report. With scope "all" (or no pids) it covers every project this person can see.
// "snips" are small pictures of each stamp on its floorplan, made in the browser; they are optional.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';
require __DIR__ . '/../services/display-projs.php';
require __DIR__ . '/../services/project-report.php';
require __DIR__ . '/../services/project-pdf.php';

require_method('POST');
$me = require_login($pdo);

// PHP drops the whole body when it is bigger than post_max_size
$raw = file_get_contents('php://input');
if ($raw === '' && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    json_out(['ok' => false, 'error' => 'The report data is larger than the server allows (post_max_size in php.ini). Export fewer projects at a time.'], 413);
}
require_csrf();

$in = json_decode($raw, true);
if (!is_array($in)) {
    json_out(['ok' => false, 'error' => 'Invalid request.'], 400);
}

$uid = (int) $me['uid'];
const EXPORT_MAX_PROJECTS = 200;

// Default to an empty list if no filters came in
$rawFilters = [];

// Check if the browser sent a valid filters array
if (isset($in['filters']) && is_array($in['filters'])) {
    // Save the raw filters sent from the browser
    $rawFilters = $in['filters'];
}

// Clean the raw filter values using our existing helper
$filters = normalize_project_filters($rawFilters);

// Track if any search, status, scope, or sort is active
$hasFilters = false;

// Check if search, status, or scope filters are active
if (project_filters_active($filters)) {
    // Mark filters as active
    $hasFilters = true;
}

// Check if a non-default sort order was chosen
if ($filters['sort'] !== 'recent') {
    // Mark filters as active for custom sorting
    $hasFilters = true;
}

// Check if we should load projects using dashboard filters
if ($hasFilters) {
    // Get matching projects using the cleaned dashboard filters
    $rows = get_user_projects($pdo, $uid, $me['permissions'], $filters);
    // Extract just the project ID numbers from the rows
    $pids = array_map(fn($r) => (int) $r['pid'], $rows);
} elseif (($in['scope'] ?? '') === 'all' || !is_array($in['pids'] ?? null) || count($in['pids']) === 0) {
    $rows = get_user_projects($pdo, $uid, $me['permissions'], ['sort' => 'name']);
    $pids = array_map(fn($r) => (int) $r['pid'], $rows);
} else {
    $pids = array_values(array_unique(array_filter(array_map('intval', $in['pids']), fn($n) => $n > 0)));
}
$pids = array_slice($pids, 0, EXPORT_MAX_PROJECTS);

$reports = [];
foreach ($pids as $pid) {
    $r = get_project_report($pdo, $uid, $me['permissions'], $pid);   // null = missing or not allowed: skipped
    if ($r !== null) {
        $reports[] = $r;
    }
}
if (count($reports) === 0) {
    json_out(['ok' => false, 'error' => 'There are no projects to export.'], 404);
}

// Only keep pictures for tasks that are really in this report, and only real, small JPEGs
$taskIds = [];
foreach ($reports as $r) {
    foreach ($r['floorplans'] as $f) {
        foreach ($f['tasks'] as $t) {
            $taskIds[(int) $t['tid']] = true;
        }
    }
}
$tmpFiles = [];
$snips    = [];
if (is_array($in['snips'] ?? null)) {
    foreach ($in['snips'] as $tid => $data) {
        $tid = (int) $tid;
        if (!isset($taskIds[$tid]) || !is_string($data) || strlen($data) > 200000
            || !preg_match('#^data:image/jpeg;base64,([A-Za-z0-9+/=]+)$#', $data, $m)) {
            continue;
        }
        $bytes = base64_decode($m[1], true);
        $info  = $bytes !== false && strlen($bytes) <= 150000 ? @getimagesizefromstring($bytes) : false;
        if (!$info || $info[2] !== IMAGETYPE_JPEG || $info[0] < 20 || $info[1] < 20 || $info[0] > 1000 || $info[1] > 800) {
            continue;
        }
        $tmp = tempnam(sys_get_temp_dir(), 'pdsnip');
        if ($tmp !== false && file_put_contents($tmp, $bytes) !== false) {
            $tmpFiles[] = $tmp;
            $snips[$tid] = $tmp;
        }
    }
}

try {
    // Check if this is a single unfiltered project export
    if (count($reports) === 1 && ($in['scope'] ?? '') !== 'all' && !$hasFilters) {
        $pdf = build_project_pdf($reports[0], $snips);
    } else {
        // Prepare active filters to pass to the multi-project builder
        $activeFilters = [];
        // Only pass filters if at least one filter is active
        if ($hasFilters) {
            // Store the cleaned filters for the PDF summary page
            $activeFilters = $filters;
        }
        // Build the multi-project PDF report with optional filter details
        $pdf = build_projects_pdf($reports, $snips, $activeFilters);
    }
} finally {
    foreach ($tmpFiles as $f) {
        @unlink($f);
    }
}

if (count($reports) === 1 && !(($in['scope'] ?? '') === 'all')) {
    $base = preg_replace('/[^A-Za-z0-9_-]+/', '_', (string) $reports[0]['project']['name']);
    $base = trim($base, '_') !== '' ? trim($base, '_') . '-report' : 'project-' . $reports[0]['project']['pid'] . '-report';
} else {
    $base = 'punchdash-all-projects-' . date('Y-m-d');
}

while (ob_get_level() > 0) {
    ob_end_clean();
}
header('Content-Type: application/pdf');
header('Content-Disposition: attachment; filename="' . $base . '.pdf"');
header('Content-Length: ' . strlen($pdf));
header('Cache-Control: private, no-store');
echo $pdf;
exit;
