<?php
//JSON create-account endpoint for the React frontend
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Use POST to create an account.']);
    exit;
}

require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-register.php';

$in = json_decode(file_get_contents('php://input'), true);
if (!is_array($in)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Invalid request.']);
    exit;
}

foreach (['fname', 'lname', 'email', 'company', 'com_role', 'password', 'confirm'] as $key) {
    if (isset($in[$key]) && !is_string($in[$key])) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Invalid request.']);
        exit;
    }
}

$error = register_user($pdo, $in);

if ($error !== '') {
    http_response_code(422);
    echo json_encode(['ok' => false, 'error' => $error]);
    exit;
}

echo json_encode(['ok' => true]);
