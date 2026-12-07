<?php
require_once __DIR__ . '/lib/fpdf/fpdf.php';

// FPDF's built-in fonts use Windows-1252, so convert UTF-8 text before printing.
function pdf_text($s): string
{
    $s = (string) $s;
    $out = @iconv('UTF-8', 'windows-1252//TRANSLIT//IGNORE', $s);
    return $out === false ? preg_replace('/[^\x20-\x7E]/', '?', $s) : $out;
}

function pdf_label(?string $s): string
{
    return ucwords(str_replace('_', ' ', (string) $s));
}

function pdf_date(?string $s): string
{
    if ($s === null || $s === '' || $s === '0000-00-00 00:00:00') {
        return '-';
    }
    $t = strtotime($s);
    return $t ? date('M j, Y g:i A', $t) : $s;
}

class ProjectReportPDF extends FPDF
{
    public string $projectName = '';

    public function Header(): void
    {
        $this->SetFont('Helvetica', '', 8);
        $this->SetTextColor(120);
        $this->Cell(0, 5, pdf_text('PunchDash project report - ' . $this->projectName), 0, 0, 'L');
        $this->Cell(0, 5, pdf_text('Generated ' . date('M j, Y g:i A')), 0, 1, 'R');
        $this->SetDrawColor(200);
        $this->Line($this->lMargin, $this->GetY(), $this->GetPageWidth() - $this->rMargin, $this->GetY());
        $this->Ln(4);
        $this->SetTextColor(0);
    }

    public function Footer(): void
    {
        $this->SetY(-12);
        $this->SetFont('Helvetica', '', 8);
        $this->SetTextColor(120);
        $this->Cell(0, 5, 'Page ' . $this->PageNo() . ' of {nb}', 0, 0, 'C');
        $this->SetTextColor(0);
    }

    // Start a new page if less than $mm millimetres remain.
    public function ensureSpace(float $mm): void
    {
        if ($this->GetY() + $mm > $this->PageBreakTrigger) {
            $this->AddPage();
        }
    }

    public function h1(string $s): void
    {
        $this->SetFont('Helvetica', 'B', 20);
        $this->MultiCell(0, 9, pdf_text($s));
        $this->Ln(1);
    }

    public function h2(string $s): void
    {
        $this->ensureSpace(25);
        $this->SetFont('Helvetica', 'B', 14);
        $this->SetFillColor(235, 238, 242);
        $this->Cell(0, 8, pdf_text($s), 0, 1, 'L', true);
        $this->Ln(2);
    }

    public function kv(string $k, string $v): void
    {
        $this->SetFont('Helvetica', 'B', 10);
        $this->Cell(30, 5.5, pdf_text($k), 0, 0);
        $this->SetFont('Helvetica', '', 10);
        $this->MultiCell(0, 5.5, pdf_text($v));
    }

    // A round stamp like the ones on the floorplan: coloured by status, with the initials (or task id) inside.
    public function stampBadge(float $cx, float $cy, float $r, string $status, string $text): void
    {
        $colors = ['open' => [211, 47, 47], 'pending' => [245, 124, 0], 'closed' => [56, 142, 60], 'in_review' => [25, 118, 210]];
        [$cr, $cg, $cb] = $colors[$status] ?? [96, 96, 96];
        $this->SetFillColor($cr, $cg, $cb);
        $this->SetDrawColor(255);
        $this->SetLineWidth(0.4);
        $this->circle($cx, $cy, $r, 'DF');
        $this->SetLineWidth(0.2);
        $this->SetTextColor(255);
        $this->SetFont('Helvetica', 'B', mb_strlen($text) > 3 ? 5.5 : 8);
        $this->SetXY($cx - $r, $cy - 2);
        $this->Cell($r * 2, 4, pdf_text($text), 0, 0, 'C');
        $this->SetTextColor(0);
        $this->SetDrawColor(200);
    }

    // FPDF has no circle, so draw one with four curves.
    public function circle(float $cx, float $cy, float $r, string $style = 'D'): void
    {
        $k = $this->k;
        $h = $this->h;
        $c = 0.5523 * $r;
        $op = $style === 'F' ? 'f' : (($style === 'FD' || $style === 'DF') ? 'B' : 'S');
        $pt = fn(float $x, float $y) => sprintf('%.2F %.2F', $x * $k, ($h - $y) * $k);
        $this->_out($pt($cx + $r, $cy) . ' m');
        $this->_out($pt($cx + $r, $cy + $c) . ' ' . $pt($cx + $c, $cy + $r) . ' ' . $pt($cx, $cy + $r) . ' c');
        $this->_out($pt($cx - $c, $cy + $r) . ' ' . $pt($cx - $r, $cy + $c) . ' ' . $pt($cx - $r, $cy) . ' c');
        $this->_out($pt($cx - $r, $cy - $c) . ' ' . $pt($cx - $c, $cy - $r) . ' ' . $pt($cx, $cy - $r) . ' c');
        $this->_out($pt($cx + $c, $cy - $r) . ' ' . $pt($cx + $r, $cy - $c) . ' ' . $pt($cx + $r, $cy) . ' c');
        $this->_out($op);
    }

    // Label and value in a column that starts at $x and is $w wide.
    public function kvAt(float $x, float $w, string $k, string $v): void
    {
        $this->SetX($x);
        $this->SetFont('Helvetica', 'B', 10);
        $this->Cell(30, 5.5, pdf_text($k), 0, 0);
        $this->SetFont('Helvetica', '', 10);
        $this->MultiCell($w - 30, 5.5, pdf_text($v));
    }

    public function para(string $s, float $h = 5): void
    {
        $this->SetFont('Helvetica', '', 10);
        $this->MultiCell(0, $h, pdf_text($s));
    }
}

// Draws one project's report onto $pdf, starting on a new page.
// $snips maps a task id to the path of a small JPEG showing that stamp on its floorplan (made in the browser); optional.
function render_project_report(ProjectReportPDF $pdf, array $r, array $snips = []): void
{
    $p = $r['project'];
    $title = $p['name'] !== '' ? $p['name'] : '(Untitled)';

    $pdf->projectName = $title;
    $pdf->AddPage();

    // ----- Project overview
    $pdf->h1($title);
    $pdf->kv('Location', $p['location']);
    $pdf->kv('Status', pdf_label($p['status']));
    $pdf->kv('Owner', $p['owner'] . ' (' . $p['owner_email'] . ')');
    $pdf->kv('Created', pdf_date($p['created']));
    $pdf->kv('Last updated', pdf_date($p['updated']));
    $pdf->Ln(3);

    // ----- Summary
    $c = $r['counts'];
    $pdf->h2('Summary');
    $pdf->kv('Floorplans', (string) $c['floorplans']);
    $pdf->kv('Tasks', (string) $c['tasks']);
    foreach ($c['by_status'] as $st => $n) {
        $pdf->kv('   ' . pdf_label($st), (string) $n);
    }
    $pdf->kv('Attachments', (string) $c['attachments']);
    $pdf->Ln(3);

    // ----- Members
    $pdf->h2('Assigned members');
    if (count($r['members']) === 0) {
        $pdf->para('No one has been assigned to this project.');
    } else {
        $pdf->SetFont('Helvetica', 'B', 9);
        $pdf->SetFillColor(245);
        $pdf->Cell(45, 6, 'Name', 0, 0, 'L', true);
        $pdf->Cell(60, 6, 'Email', 0, 0, 'L', true);
        $pdf->Cell(35, 6, 'Role', 0, 0, 'L', true);
        $pdf->Cell(0, 6, 'Assigned', 0, 1, 'L', true);
        $pdf->SetFont('Helvetica', '', 9);
        foreach ($r['members'] as $m) {
            $pdf->ensureSpace(8);
            $pdf->Cell(45, 5.5, pdf_text(mb_strimwidth($m['name'], 0, 26, '...')), 0, 0);
            $pdf->Cell(60, 5.5, pdf_text(mb_strimwidth($m['email'], 0, 36, '...')), 0, 0);
            $pdf->Cell(35, 5.5, pdf_text($m['role']), 0, 0);
            $pdf->Cell(0, 5.5, pdf_text(pdf_date($m['assigned'])), 0, 1);
        }
    }

    // ----- Floorplans, tasks, attachments
    if (count($r['floorplans']) === 0) {
        $pdf->Ln(4);
        $pdf->h2('Floorplans');
        $pdf->para('This project has no floorplans.');
    }

    foreach ($r['floorplans'] as $f) {
        $pdf->AddPage();
        $custom = $f['name'] !== 'Floorplan ' . $f['number'];
        $pdf->h2($custom ? $f['name'] . ' (Floorplan ' . $f['number'] . ')' : $f['name']);
        $pdf->kv('Uploaded', pdf_date($f['uploaded']));
        $pdf->kv('Assigned to', count($f['assigned']) ? implode(', ', $f['assigned']) : 'No one');
        $pdf->kv('Tasks', (string) count($f['tasks']));
        $pdf->Ln(3);

        if (count($f['tasks']) === 0) {
            $pdf->para('No tasks on this floorplan.');
            continue;
        }

        $lm = $pdf->GetX();
        $contentW = $pdf->GetPageWidth() - $lm - 16;

        foreach ($f['tasks'] as $t) {
            $snip = $snips[$t['tid']] ?? null;
            $snipH = 0.0;
            $snipW = 62.0;
            if ($snip !== null && ($size = @getimagesize($snip)) && $size[0] > 0) {
                $snipH = $snipW * $size[1] / $size[0];
            } else {
                $snip = null;
            }
            $pdf->ensureSpace(max(45, $snipH + 22));

            // Task header bar: the stamp as it looks on the floorplan, then the title and status
            $y0 = $pdf->GetY();
            $pdf->SetFillColor(247);
            $pdf->Rect($lm, $y0, $contentW, 9, 'F');
            $pdf->stampBadge($lm + 6, $y0 + 4.5, 3.8, (string) $t['status'], $t['initials'] !== '' ? $t['initials'] : (string) $t['tid']);
            $pdf->SetXY($lm + 12, $y0);
            $pdf->SetFont('Helvetica', 'B', 11);
            $pdf->Cell(118, 9, pdf_text(mb_strimwidth('#' . $t['tid'] . '  ' . $t['title'], 0, 62, '...')), 0, 0, 'L');
            $pdf->SetFont('Helvetica', 'B', 10);
            $pdf->Cell(0, 9, pdf_text(strtoupper(pdf_label($t['status']))), 0, 1, 'R');
            $pdf->SetX($lm);

            // Floorplan snippet on the left (when we have one); details beside it
            $y1 = $pdf->GetY() + 1.5;
            $x  = $lm;
            $w  = $contentW;
            if ($snip !== null) {
                $pdf->Image($snip, $lm, $y1, $snipW, $snipH, 'JPG');
                $pdf->SetDrawColor(190);
                $pdf->Rect($lm, $y1, $snipW, $snipH);
                $x = $lm + $snipW + 4;
                $w = $contentW - $snipW - 4;
            }
            $pdf->SetY($y1);

            $pdf->SetFont('Helvetica', '', 9);
            $line = [pdf_label($t['type']), 'PDF page ' . $t['page']];
            if ($t['room'] !== '')     { $line[] = 'Room ' . $t['room']; }
            if ($t['initials'] !== '') { $line[] = 'Stamp ' . $t['initials']; }
            if ($t['x'] !== null && $t['y'] !== null) {
                $line[] = 'Position (' . rtrim(rtrim(sprintf('%.4F', (float) $t['x']), '0'), '.') . ', ' . rtrim(rtrim(sprintf('%.4F', (float) $t['y']), '0'), '.') . ')';
            }
            $pdf->SetX($x);
            $pdf->SetTextColor(90);
            $pdf->MultiCell($w, 5, pdf_text(implode('  |  ', $line)));
            $pdf->SetTextColor(0);

            $pdf->kvAt($x, $w, 'Assigned to', count($t['assigned']) ? implode(', ', $t['assigned']) : 'No one');
            if ($t['start'] !== null || $t['due'] !== null) {
                $pdf->kvAt($x, $w, 'Schedule', 'Start ' . pdf_date($t['start']) . '   Due ' . pdf_date($t['due']));
            }
            if ($t['root_cause'] !== '') {
                $pdf->kvAt($x, $w, 'Root cause', $t['root_cause']);
            }
            if ($snip !== null) {
                // continue below whichever is taller: the picture or the text beside it
                $pdf->SetY(max($pdf->GetY(), $y1 + $snipH + 1.5));
            }
            $pdf->SetX($lm);
            $pdf->kv('Created', pdf_date($t['created']) . ($t['creator'] !== '' ? ' by ' . $t['creator'] : ''));
            $pdf->kv('Last edited', pdf_date($t['updated']) . ($t['editor'] !== '' ? ' by ' . $t['editor'] : ''));

            if ($t['description'] !== '') {
                $pdf->ensureSpace(22);
                $pdf->Ln(1);
                $pdf->SetFont('Helvetica', 'B', 10);
                $pdf->Cell(0, 5.5, 'Description', 0, 1);
                $pdf->para($t['description']);
            }

            if (count($t['attachments'])) {
                $pdf->ensureSpace(18);
                $pdf->Ln(1);
                $pdf->SetFont('Helvetica', 'B', 10);
                $pdf->Cell(0, 5.5, 'Attachments (' . count($t['attachments']) . ')', 0, 1);
                foreach ($t['attachments'] as $a) {
                    $pdf->SetFont('Helvetica', '', 9);
                    $pdf->MultiCell(0, 5, pdf_text('  - ' . $a['name'] . ' (' . pdf_date($a['uploaded']) . ($a['by'] !== '' ? ', ' . $a['by'] : '') . ')'));
                }
            }

            $pdf->Ln(2);
            $pdf->SetDrawColor(220);
            $pdf->Line($pdf->GetX(), $pdf->GetY(), $pdf->GetPageWidth() - 16, $pdf->GetY());
            $pdf->Ln(4);
        }
    }
}

function new_report_pdf(string $title): ProjectReportPDF
{
    $pdf = new ProjectReportPDF('P', 'mm', 'Letter');
    $pdf->projectName = $title;
    $pdf->AliasNbPages();
    $pdf->SetAutoPageBreak(true, 16);
    $pdf->SetMargins(16, 16, 16);
    $pdf->SetTitle($title, true);
    $pdf->SetCreator('PunchDash');
    return $pdf;
}

// Builds one project's report PDF and returns the raw bytes.
function build_project_pdf(array $r, array $snips = []): string
{
    $name = $r['project']['name'] !== '' ? $r['project']['name'] : '(Untitled)';
    $pdf  = new_report_pdf($name . ' - project report');
    render_project_report($pdf, $r, $snips);
    return $pdf->Output('S');
}

// One PDF with a summary page followed by every project's report.
// Accept an optional list of active dashboard filters
function build_projects_pdf(array $reports, array $snips = [], array $filters = []): string
{
	// Track whether this export is filtered or unfiltered
    $isFiltered = count($filters) > 0;
	
    // Set the default title for unfiltered exports
    $title = 'All projects';
    
	// Switch the title when dashboard filters are active
    if ($isFiltered) {
        // Use the filtered projects title
        $title = 'Filtered projects';
    }
	
    $pdf = new_report_pdf('PunchDash - all projects report');
    $pdf->projectName = $title;
    $pdf->AddPage();

    $pdf->h1($title);
    $pdf->kv('Generated', date('M j, Y g:i A'));
    $pdf->kv('Projects', (string) count($reports));
    $tasks = 0;
    foreach ($reports as $r) { $tasks += $r['counts']['tasks']; }
    $pdf->kv('Tasks', (string) $tasks);
	
	// Check if we need to show active dashboard filter details
    if ($isFiltered) {
        // Create a list to hold each active filter description
        $parts = [];
		
        // Check if a search term was used
        if (isset($filters['q']) && $filters['q'] !== '') {
            // Add the search text to our filter list
            $parts[] = 'Search: "' . $filters['q'] . '"';
        }
		
        // Check if a project status filter was used
        if (isset($filters['status']) && $filters['status'] !== '') {
            // Add the formatted status label to our filter list
            $parts[] = 'Status: ' . pdf_label($filters['status']);
        }
        
		// Check if a project ownership scope filter was used
        if (isset($filters['scope']) && $filters['scope'] !== 'all') {
            // Add the formatted scope label to our filter list
            $parts[] = 'Show: ' . pdf_label($filters['scope']);
        }
        
		// Check if a sort option was provided
        if (isset($filters['sort']) && $filters['sort'] !== '') {
            // Add the formatted sort label to our filter list
            $parts[] = 'Sort: ' . pdf_label($filters['sort']);
        }
        
		// Check if we have any filter descriptions to show
        if (count($parts) > 0) {
            // Print all active filters on one clean line
            $pdf->kv('Filters', implode(' | ', $parts));
        }
    }
	
    $pdf->Ln(3);
    $pdf->h2('Projects');
    if (count($reports) === 0) {
        $pdf->para('There are no projects to report.');
    } else {
        $cols = [['Project', 64], ['Status', 22], ['Floorplans', 22], ['Tasks', 14], ['Open', 14], ['Pending', 18], ['Closed', 0]];
        $pdf->SetFont('Helvetica', 'B', 9);
        $pdf->SetFillColor(245);
        foreach ($cols as [$h, $w]) { $pdf->Cell($w, 6, $h, 0, $w === 0 ? 1 : 0, 'L', true); }
        $pdf->SetFont('Helvetica', '', 9);
        foreach ($reports as $r) {
            $pdf->ensureSpace(8);
            $bs = $r['counts']['by_status'];
            $name = $r['project']['name'] !== '' ? $r['project']['name'] : '(Untitled)';
            $vals = [mb_strimwidth($name, 0, 36, '...'), pdf_label($r['project']['status']), (string) $r['counts']['floorplans'],
                     (string) $r['counts']['tasks'], (string) ($bs['open'] ?? 0), (string) ($bs['pending'] ?? 0), (string) ($bs['closed'] ?? 0)];
            foreach ($cols as $i => [$h, $w]) { $pdf->Cell($w, 5.5, pdf_text($vals[$i]), 0, $w === 0 ? 1 : 0); }
        }
    }

    foreach ($reports as $r) {
        render_project_report($pdf, $r, $snips);
    }
    return $pdf->Output('S');
}
