<?php
// Shared helpers for the JSON API endpoints. This file is not an endpoint itself.
// Every endpoint includes it FIRST, so errors in anything it loads afterwards are caught too.

// While you are building: true shows the real PHP error message in the JSON reply.
// Set to false before showing the site to anyone else.
const API_DEBUG = true;

// Never print PHP warnings into the response (that would break the JSON); log them instead.
ini_set('display_errors', '0');
ini_set('log_errors', '1');

// Collect any stray output so only clean JSON is ever sent.
ob_start();

header('Content-Type: application/json');
header('Cache-Control: no-store');

function api_fail_json(string $message, int $status = 500): void
{
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json');
    }
    echo json_encode(['ok' => false, 'error' => $message]);
}

// Uncaught exceptions (database errors, etc.) become a JSON error instead of a blank page.
set_exception_handler(function (Throwable $e) {
    error_log('PunchDash API: ' . $e);
    api_fail_json(API_DEBUG
        ? 'Server error: ' . $e->getMessage() . ' (' . basename($e->getFile()) . ':' . $e->getLine() . ')'
        : 'Something went wrong on the server. Try again.');
});

// Fatal errors (missing file, undefined function) skip the handler above, so catch them here.
register_shutdown_function(function () {
    $e = error_get_last();
    if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
        error_log('PunchDash API fatal: ' . $e['message'] . ' in ' . $e['file'] . ':' . $e['line']);
        api_fail_json(API_DEBUG
            ? 'Server error: ' . $e['message'] . ' (' . basename($e['file']) . ':' . $e['line'] . ')'
            : 'Something went wrong on the server. Try again.');
    }
});

session_start();

function json_out(array $data, int $status = 200): void
{
    // Throw away anything printed earlier (warnings, stray whitespace) so the body is pure JSON
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code($status);
    $json = json_encode($data, JSON_INVALID_UTF8_SUBSTITUTE);
    echo $json !== false ? $json : '{"ok":false,"error":"Could not encode the response."}';
    exit;
}

function require_method(string $method): void
{
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        json_out(['ok' => false, 'error' => "Use $method for this request."], 405);
    }
}

// Returns the logged-in user's row, or answers 401 and stops.
// `auth => false` tells the React app to send the person back to the login screen.
function require_login(PDO $pdo): array
{
    $uid = (int) ($_SESSION['uid'] ?? 0);
    if ($uid > 0) {
        $stmt = $pdo->prepare('SELECT uid, email, fname, lname, permissions FROM users WHERE uid = ?');
        $stmt->execute([$uid]);
        $user = $stmt->fetch();
        if ($user) {
            return $user;
        }
        session_destroy();
    }
    json_out(['ok' => false, 'auth' => false, 'error' => 'Please log in.'], 401);
}

// One token per session, shared with the PHP pages (same $_SESSION['csrf'] key).
function csrf_token(): string
{
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf'];
}

// State-changing requests must send the token in the X-CSRF-Token header.
function require_csrf(): void
{
    $sent = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if (!hash_equals(csrf_token(), $sent)) {
        json_out(['ok' => false, 'error' => 'Your session expired. Reload the page and try again.'], 403);
    }
}

// Request body for JSON endpoints, as an array ([] when missing or invalid).
function json_body(): array
{
    $in = json_decode(file_get_contents('php://input'), true);
    return is_array($in) ? $in : [];
}
