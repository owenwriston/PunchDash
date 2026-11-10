<?php
// Shared helpers for the JSON API endpoints. This file is not an endpoint itself.
// Every endpoint that needs a logged-in user includes it, then calls require_login().
header('Content-Type: application/json');
header('Cache-Control: no-store');
session_start();

function json_out(array $data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data);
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
