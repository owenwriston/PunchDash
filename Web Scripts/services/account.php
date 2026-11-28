<?php
// A person's own account: profile details, email and password.
// Nobody can change their own role here (admins do that on the Manage users screen).

const PROFILE_MAX_LEN = 100;
const PASSWORD_MIN_LEN = 8;

// Profile as the React settings screen shows it, or null when the account is gone.
function get_profile(PDO $pdo, int $uid): ?array
{
    $stmt = $pdo->prepare('SELECT uid, email, fname, lname, company, `com-role` AS com_role, permissions FROM users WHERE uid = ?');
    $stmt->execute([$uid]);
    $u = $stmt->fetch();
    if (!$u) {
        return null;
    }
    return [
        'fname'    => (string) $u['fname'],
        'lname'    => (string) $u['lname'],
        'email'    => (string) $u['email'],
        'company'  => (string) $u['company'],
        'com_role' => (string) $u['com_role'],
        'role'     => role_label(normalize_role($u['permissions'])),
    ];
}

// Counts wrong "current password" answers for this login session: five misses lock the checks for 15 minutes.
function password_attempts_blocked(): bool
{
    $t = $_SESSION['pw_fail'] ?? null;
    if (!is_array($t)) {
        return false;
    }
    if (time() - (int) $t['since'] > 900) {
        unset($_SESSION['pw_fail']);
        return false;
    }
    return (int) $t['n'] >= 5;
}

function password_attempt_failed(): void
{
    $t = $_SESSION['pw_fail'] ?? ['n' => 0, 'since' => time()];
    $t['n'] = (int) $t['n'] + 1;
    $_SESSION['pw_fail'] = $t;
}

// True when $password is this account's current password.
function current_password_ok(PDO $pdo, int $uid, string $password): bool
{
    $stmt = $pdo->prepare('SELECT passhash FROM users WHERE uid = ?');
    $stmt->execute([$uid]);
    $hash = $stmt->fetchColumn();
    return is_string($hash) && $password !== '' && password_verify($password, $hash);
}

// Saves name, email, company and company role.
// Changing the email also needs the current password. Returns ['error' => message or '', 'email_changed' => bool].
function update_profile(PDO $pdo, int $uid, array $in): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http, 'email_changed' => false];

    foreach (['fname', 'lname', 'email', 'company', 'com_role', 'current_password'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) {
            return $fail('Invalid request.', 400);
        }
    }
    $fname   = trim((string) ($in['fname'] ?? ''));
    $lname   = trim((string) ($in['lname'] ?? ''));
    $email   = trim((string) ($in['email'] ?? ''));
    $company = trim((string) ($in['company'] ?? ''));
    $comRole = trim((string) ($in['com_role'] ?? ''));
    $current = (string) ($in['current_password'] ?? '');

    if ($fname === '' || $lname === '' || $email === '' || $company === '' || $comRole === '') {
        return $fail('All fields are required.');
    }
    foreach ([$fname, $lname, $company, $comRole] as $v) {
        if (mb_strlen($v) > PROFILE_MAX_LEN) {
            return $fail('Names, company and company role must be ' . PROFILE_MAX_LEN . ' characters or fewer.');
        }
    }
    if (mb_strlen($email) > 255 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return $fail('Please enter a valid email address.');
    }

    $stmt = $pdo->prepare('SELECT email FROM users WHERE uid = ?');
    $stmt->execute([$uid]);
    $old = $stmt->fetchColumn();
    if ($old === false) {
        return $fail('Account not found.', 404);
    }
    $changed = strcasecmp((string) $old, $email) !== 0;

    if ($changed) {
        $stmt = $pdo->prepare('SELECT 1 FROM users WHERE LOWER(email) = LOWER(?) AND uid <> ?');
        $stmt->execute([$email, $uid]);
        if ($stmt->fetchColumn()) {
            return $fail('Another account already uses that email.');
        }
        if (password_attempts_blocked()) {
            return $fail('Too many wrong passwords. Wait 15 minutes and try again.', 429);
        }
        if (!current_password_ok($pdo, $uid, $current)) {
            password_attempt_failed();
            return $fail('To change your email, enter your current password correctly.', 403);
        }
        unset($_SESSION['pw_fail']);
    }

    try {
        $pdo->prepare('UPDATE users SET fname = ?, lname = ?, email = ?, company = ?, `com-role` = ? WHERE uid = ?')
            ->execute([$fname, $lname, $email, $company, $comRole, $uid]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {   // two people saving the same email at once
            return $fail('Another account already uses that email.');
        }
        throw $e;
    }
    return ['error' => '', 'http' => 200, 'email_changed' => $changed];
}

// Changes the password after checking the current one. Returns ['error' => message or '', 'http' => status].
function change_password(PDO $pdo, int $uid, array $in): array
{
    $fail = fn(string $msg, int $http = 422) => ['error' => $msg, 'http' => $http];

    foreach (['current_password', 'new_password', 'confirm'] as $k) {
        if (isset($in[$k]) && !is_string($in[$k])) {
            return $fail('Invalid request.', 400);
        }
    }
    $current = (string) ($in['current_password'] ?? '');
    $new     = (string) ($in['new_password'] ?? '');
    $confirm = (string) ($in['confirm'] ?? '');

    if ($current === '' || $new === '' || $confirm === '') {
        return $fail('Fill in your current password, the new password and its confirmation.');
    }
    if (password_attempts_blocked()) {
        return $fail('Too many wrong passwords. Wait 15 minutes and try again.', 429);
    }
    if (!current_password_ok($pdo, $uid, $current)) {
        password_attempt_failed();
        return $fail('Your current password is not correct.', 403);
    }
    if (strlen($new) < PASSWORD_MIN_LEN) {
        return $fail('The new password must be at least ' . PASSWORD_MIN_LEN . ' characters.');
    }
    if ($new !== $confirm) {
        return $fail('The new passwords do not match.');
    }
    if ($new === $current) {
        return $fail('Choose a password that is different from your current one.');
    }

    unset($_SESSION['pw_fail']);
    $pdo->prepare('UPDATE users SET passhash = ? WHERE uid = ?')->execute([password_hash($new, PASSWORD_DEFAULT), $uid]);
    return ['error' => '', 'http' => 200];
}
