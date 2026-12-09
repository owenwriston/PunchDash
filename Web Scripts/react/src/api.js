import { API_BASE } from './config.js';

// CSRF token handed out by session.php; sent with every state-changing request.
let csrfToken = '';
export const setCsrf = (token) => { csrfToken = token || ''; };

// Called when the server says the session is gone (so the app can show the login screen).
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// Sends a request to a PHP endpoint and always returns an object like { ok, error, ... }.
async function request(method, endpoint, { json, form } = {}) {
  const headers = {};
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form; // the browser sets the multipart boundary itself
  }
  if (method !== 'GET' && csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}/${endpoint}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check that Apache is running." };
  }

  // Read as text first so that a non-JSON reply (an HTML page, a PHP error) can be reported clearly
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    console.error(`PunchDash: ${method} ${endpoint} returned HTTP ${res.status} instead of JSON:`, text.slice(0, 500));
    const hint = res.status === 404
      ? ` The file api/${endpoint.split('?')[0]} was not found.`
      : ' Open the browser console (F12) to see what the server sent.';
    return { ok: false, error: `The server sent an unexpected response (HTTP ${res.status}).${hint}` };
  }

  if (res.status === 401 && data.auth === false) {
    onUnauthorized();
  }
  return data;
}

export const login = (email, password) => request('POST', 'login.php', { json: { email, password } });
export const register = (fields) => request('POST', 'register.php', { json: fields });
export const logout = () => request('POST', 'logout.php', { json: {} });
export const getSession = () => request('GET', 'session.php');

export const getProjects = (filters) => {
  const qs = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => { if (v) qs.set(k, v); });
  return request('GET', `projects.php?${qs}`);
};
export const deleteProject = (pid) => request('POST', 'delete-project.php', { json: { pid } });

export const getAssignableUsers = () => request('GET', 'assignable-users.php');
export const createProject = (formData) => request('POST', 'create-project.php', { form: formData });

// Manage Users
export const getUsers = () => request('GET', 'users.php');
export const saveUserRoles = (roles) => request('POST', 'update-user-roles.php', { json: { roles } });

// Project details, floorplans and members
export const getProject = (pid) => request('GET', `project.php?pid=${pid}`);
export const addFloorplans = (formData) => request('POST', 'add-floorplans.php', { form: formData });
export const getProjectMembers = (pid) => request('GET', `project-members.php?pid=${pid}`);
export const changeProjectMembers = (pid, action, uids) =>
  request('POST', 'update-project-members.php', { json: { pid, action, uids } });

// Floorplan viewer: tasks (stamps) for one floorplan, and the PDF itself (same origin, so PDF.js can fetch it)
export const getFloorplan = (fpid) => request('GET', `floorplan.php?fpid=${fpid}`);
export const floorplanPdfUrl = (fpid) => `${API_BASE}/floorplan-pdf.php?fpid=${fpid}`;

// Floorplan task editing: create a task at a spot on a page, move a stamp (x and y are % of the page)
export const createTask = (task) => request('POST', 'create-task.php', { json: task });
export const moveTask = (tid, x, y) => request('POST', 'move-task.php', { json: { tid, x, y } });

// Task photos / videos, and deleting a floorplan
export const attachmentUrl = (aid) => `${API_BASE}/attachment-file.php?aid=${aid}`;
export const addTaskAttachments = (tid, files) => {
  const form = new FormData();
  form.append('tid', String(tid));
  files.forEach((f) => form.append('media[]', f));
  return request('POST', 'add-task-attachments.php', { form });
};
export const deleteAttachment = (aid) => request('POST', 'delete-attachment.php', { json: { aid } });
export const deleteFloorplan = (fpid) => request('POST', 'delete-floorplan.php', { json: { fpid } });

// Updating project details and renaming floorplans
export const updateProject = (pid, fields) => request('POST', 'update-project.php', { json: { pid, ...fields } });
export const renameFloorplan = (fpid, name) => request('POST', 'rename-floorplan.php', { json: { fpid, name } });

// Editing and deleting a task (the stamp's details, status, initials, dates, assignees)
export const updateTask = (task) => request('POST', 'update-task.php', { json: task });
export const deleteTask = (tid) => request('POST', 'delete-task.php', { json: { tid } });

// The signed-in person's own account
export const getProfile = () => request('GET', 'profile.php');
export const updateProfile = (fields) => request('POST', 'update-profile.php', { json: fields });
export const changePassword = (fields) => request('POST', 'change-password.php', { json: fields });

// One PDF with the report(s). Unlike the others this answers with a file, so it returns { ok, blob, filename } or { ok: false, error }.
export async function requestReportPdf(payload) {
  let res;
  try {
    res = await fetch(`${API_BASE}/export-pdf.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(payload),
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check that Apache is running." };
  }
  if (res.ok && (res.headers.get('content-type') || '').includes('application/pdf')) {
    const match = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '');
    return { ok: true, blob: await res.blob(), filename: match ? match[1] : 'punchdash-report.pdf' };
  }
  const text = await res.text();
  try {
    const data = JSON.parse(text);
    if (res.status === 401 && data.auth === false) onUnauthorized();
    return data;
  } catch {
    console.error(`PunchDash: export-pdf.php returned HTTP ${res.status} instead of a PDF:`, text.slice(0, 500));
    return { ok: false, error: `The server sent an unexpected response (HTTP ${res.status}). Open the browser console (F12) to see what it sent.` };
  }
}
