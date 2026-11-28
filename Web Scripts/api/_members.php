<?php
// Loads the project-members service. If you renamed services/project-members.php to
// services/edit-project-members.php, this finds it either way.
$__svc = is_file(__DIR__ . '/../services/project-members.php')
    ? 'project-members.php'
    : 'edit-project-members.php';
require_once __DIR__ . '/../services/' . $__svc;
unset($__svc);
