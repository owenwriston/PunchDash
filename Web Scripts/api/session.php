<?php
// GET: who is logged in? Used by the React app on load and after login.
// Returns the user's name, role, what they may do, and the CSRF token for later POSTs.
require __DIR__ . '/_common.php';
require __DIR__ . '/../services/db-connect.php';
require __DIR__ . '/../services/auth-permissions.php';

require_method('GET');
$user = require_login($pdo);
$role = normalize_role($user['permissions']);

json_out([
    'ok'   => true,
    'csrf' => csrf_token(),
    'user' => [
        'fname'              => $user['fname'],
        'lname'              => $user['lname'],
        'email'              => $user['email'],
        'role'               => $role,
        'role_label'         => role_label($role),
        'can_create_project' => can_create_project($user['permissions']),
        'can_manage_users'   => can_manage_users($user['permissions']),
    ],
]);
