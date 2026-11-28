// Shared by the screens that upload floorplan PDFs.
export const MAX_BYTES = 20 * 1024 * 1024; // keep in sync with MAX_PDF_BYTES in services/upload-fp.php

export const isPdf = (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');

export const fileSize = (b) =>
  b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

// Adds newly picked files to the list. Returns { files, problem }.
export function mergePickedFiles(existing, picked) {
  const problems = [];
  const next = [...existing];
  for (const f of picked) {
    if (!isPdf(f)) { problems.push(`"${f.name}" is not a PDF.`); continue; }
    if (f.size > MAX_BYTES) { problems.push(`"${f.name}" is larger than 20 MB.`); continue; }
    if (next.some((x) => x.name === f.name && x.size === f.size)) continue; // already added
    next.push(f);
  }
  return { files: next, problem: problems.join(' ') };
}

// ---- Task photos and videos (keep in sync with services/task-attachments.php)
export const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
export const MEDIA_MAX_FILES = 10;
const MEDIA_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'webm', 'mov'];

const extOf = (name) => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

// Adds newly picked photos/videos to the list. `room` = how many more files are allowed in total.
// Returns { files, problem }.
export function mergePickedMedia(existing, picked, room = MEDIA_MAX_FILES) {
  const problems = [];
  const next = [...existing];
  for (const f of picked) {
    if (!MEDIA_EXT.includes(extOf(f.name))) { problems.push(`"${f.name}" is not a supported photo or video (JPG, PNG, GIF, WebP, MP4, WebM, MOV).`); continue; }
    if (f.size <= 0 || f.size > MEDIA_MAX_BYTES) { problems.push(`"${f.name}" must be under 20 MB.`); continue; }
    if (next.some((x) => x.name === f.name && x.size === f.size)) continue;   // already added
    if (next.length >= room) { problems.push(`Only ${room} more file${room === 1 ? '' : 's'} can be added to this task.`); break; }
    next.push(f);
  }
  return { files: next, problem: problems.join(' ') };
}
