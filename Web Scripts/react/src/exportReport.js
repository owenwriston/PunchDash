import { floorplanPdfUrl, getFloorplan, getProject, getProjects, requestReportPdf } from './api.js';

// Colours of the round stamps (same as the floorplan viewer and the PDF report)
export const STAMP_COLORS = { open: '#d32f2f', pending: '#f57c00', closed: '#388e3c', in_review: '#1976d2' };

const PAGE_PX = 1600;        // the page is drawn this wide before cropping
const CROP_W = 400;          // the cut-out around a stamp, in those pixels
const CROP_H = 250;
const OUT_W = 320;           // picture size sent to the server
const OUT_H = 200;
const MAX_BODY_CHARS = 20 * 1024 * 1024;

// Draws a stamp (coloured circle with initials) like the ones on the floorplan.
export function drawStamp(ctx, x, y, r, status, text) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = STAMP_COLORS[status] || '#606060';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = r * 0.3;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1.5, r * 0.12);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const t = String(text);
  ctx.font = `bold ${Math.round(r * (t.length > 3 ? 0.7 : 1))}px Helvetica, Arial, sans-serif`;
  ctx.fillText(t, x, y + r * 0.04, r * 1.7);
  ctx.restore();
}

// Cuts a picture of one stamp, on its floorplan page, out of an already drawn page canvas.
function cutSnippet(pageCanvas, task) {
  const W = pageCanvas.width;
  const H = pageCanvas.height;
  const cw = Math.min(CROP_W, W);
  const ch = Math.min(CROP_H, H);
  const cx = (task.x / 100) * W;
  const cy = (task.y / 100) * H;
  const sx = Math.min(Math.max(cx - cw / 2, 0), W - cw);
  const sy = Math.min(Math.max(cy - ch / 2, 0), H - ch);
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  ctx.drawImage(pageCanvas, sx, sy, cw, ch, 0, 0, OUT_W, OUT_H);
  const k = OUT_W / cw;
  drawStamp(ctx, (cx - sx) * k, (cy - sy) * k, Math.max(11, 0.0155 * W * k), task.status, task.stamp);
  let q = 0.8;
  let url = out.toDataURL('image/jpeg', q);
  while (url.length > 140000 && q > 0.4) { q -= 0.15; url = out.toDataURL('image/jpeg', q); }
  return url;
}

// Pictures for every task on one floorplan: { taskId: 'data:image/jpeg;base64,...' }
async function snippetsForFloorplan(pdfjsLib, plan) {
  const out = {};
  const doc = await pdfjsLib.getDocument({ url: floorplanPdfUrl(plan.fpid), withCredentials: true }).promise;
  try {
    const pages = [...new Set(plan.tasks.map((t) => t.page))].filter((n) => n >= 1 && n <= doc.numPages);
    for (const n of pages) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(PAGE_PX / base.width, 3000 / base.height);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      plan.tasks.filter((t) => t.page === n).forEach((t) => { out[t.tid] = cutSnippet(canvas, t); });
      canvas.width = 0;   // free the memory
    }
  } finally {
    doc.destroy();
  }
  return out;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Makes and downloads a PDF report: one project ({ pids: [id] }) or every project you can see ({ all: true }).
// Each task gets a picture of its stamp on the floorplan; if a floorplan cannot be read the report is still made without it.
// onProgress(text) is called with a short status message. Returns { ok, error, pictures, skipped }.
// Accepts optional dashboard filters in the export options.
export async function exportReport({ pids, all = false, projectFilters = null, onProgress = () => {} }) {
  // Track whether active dashboard filters were passed in
  let hasFilters = false;
  
  // Check if projectFilters is a valid non-empty object
  if (projectFilters && typeof projectFilters === 'object' && Object.keys(projectFilters).length > 0) {
    // Mark filters as active for this export
    hasFilters = true;
  }

  let ids = pids || [];
  
  // Check if we should load projects using dashboard filters
  if (hasFilters) {
    // Show progress message while loading filtered projects
    onProgress('Finding matching projects…');
	
    // Load projects from the server using active dashboard filters
    const list = await getProjects(projectFilters);
	
    // Check if the filtered project list failed to load
    if (!list.ok) {
      // Return the error message to the caller
      return { ok: false, error: list.error || 'Could not load your projects.' };
    }
	
    // Extract the project IDs from the matching projects
    ids = list.projects.map((p) => p.pid);
	
    // Check if zero projects matched the active filters
    if (ids.length === 0) {
      // Stop and tell the user no projects matched
      return { ok: false, error: 'No projects match your current filters.' };
    }
  } else if (all) {
    onProgress('Finding your projects…');
    const list = await getProjects({ sort: 'name' });
    if (!list.ok) return { ok: false, error: list.error || 'Could not load your projects.' };
    ids = list.projects.map((p) => p.pid);
    if (ids.length === 0) return { ok: false, error: 'You have no projects to export.' };
  }

  // Which floorplans have tasks (only those need pictures)
  const plans = [];
  for (let i = 0; i < ids.length; i += 1) {
    onProgress(`Reading project ${i + 1} of ${ids.length}…`);
    const res = await getProject(ids[i]);
    if (!res.ok) {
      if (res.auth === false) return { ok: false, error: res.error };
      continue;
    }
    res.project.floorplans.filter((f) => f.tasks.length > 0).forEach((f) => plans.push(f.fpid));
  }

  const snips = {};
  let skipped = 0;
  if (plans.length > 0) {
    let pdfjsLib = null;
    try {
      pdfjsLib = (await import('./pdfSetup.js')).default;
    } catch (err) {
      console.error('PunchDash: could not load PDF.js for the report pictures', err);
    }
    for (let i = 0; i < plans.length && pdfjsLib; i += 1) {
      onProgress(`Capturing stamps: floorplan ${i + 1} of ${plans.length}…`);
      try {
        const res = await getFloorplan(plans[i]);
        if (!res.ok) { skipped += 1; continue; }
        Object.assign(snips, await snippetsForFloorplan(pdfjsLib, res.floorplan));
      } catch (err) {
        console.error('PunchDash: could not capture stamps for floorplan', plans[i], err);
        skipped += 1;
      }
    }
    if (!pdfjsLib) skipped = plans.length;
  }

  // Create request payload with project IDs and stamp images
  let payload = { pids: ids, snips };
  
  // Include all of the scope only when exporting every project unfiltered
  if (all && !hasFilters) {
    // Set scope to all so backend exports every project
    payload.scope = 'all';
  }
  
  // Check if dashboard filters are active for this export
  if (hasFilters) {
    // Send active filters so backend prints them on PDF
    payload.filters = projectFilters;
  }
  
  if (JSON.stringify(payload).length > MAX_BODY_CHARS) {
    payload = { ...payload, snips: {} };    // too big to send: make the report without pictures
    skipped = plans.length;
  }
  onProgress('Building the PDF…');
  const res = await requestReportPdf(payload);
  if (!res.ok) return { ok: false, error: res.error || 'Could not create the PDF.' };
  saveBlob(res.blob, res.filename);
  return { ok: true, pictures: Object.keys(payload.snips).length, skipped };
}
