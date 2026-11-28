<?php
// Floorplan names live in floorplans.name (added by punchdash-migration-names.sql).
// These helpers keep the app working even before that column has been added.

// True when the floorplans table has the "name" column.
function fp_has_name(PDO $pdo): bool
{
    static $has = null;
    if ($has === null) {
        try {
            $pdo->query('SELECT name FROM floorplans WHERE 1 = 0');
            $has = true;
        } catch (Throwable $e) {
            $has = false;
        }
    }
    return $has;
}

// SQL expression for a floorplan's stored name (NULL when the column does not exist yet).
function fp_name_sql(PDO $pdo, string $alias = 'f'): string
{
    return fp_has_name($pdo) ? "$alias.name" : 'NULL';
}

// Cleans a name typed by a person. Returns [name or null, error message].
// An empty name means "no name": the app then shows "Floorplan N".
function fp_clean_name($value): array
{
    if ($value === null) {
        return [null, ''];
    }
    if (!is_string($value)) {
        return [null, 'Invalid floorplan name.'];
    }
    $name = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
    if (preg_match('/[\x00-\x1F\x7F]/', $name)) {
        return [null, 'The floorplan name contains invalid characters.'];
    }
    if (mb_strlen($name) > 100) {
        return [null, 'The floorplan name is too long (100 characters at most).'];
    }
    return [$name === '' ? null : $name, ''];
}

// What people see: the name, or "Floorplan N" when it has none.
function fp_display_name(?string $name, int $number): string
{
    return ($name !== null && trim($name) !== '') ? $name : 'Floorplan ' . $number;
}
