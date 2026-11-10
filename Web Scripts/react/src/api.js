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

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, error: 'The server sent an unexpected response.' };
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
