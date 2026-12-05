/* FastAid API client for the Vercel serverless function. */
const API_BASE = window.FASTAID_API_BASE || '/api/api';
const AUTH_KEY = 'caretrack_fastaid_session_v1';

function readAuth() {
  try { return JSON.parse(sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY) || 'null'); }
  catch (_) { return null; }
}
function storeAuth(data, remember = true) {
  if (data && data.access_token) {
    clearAuth();
    const store = remember ? localStorage : sessionStorage;
    store.setItem(AUTH_KEY, JSON.stringify({ access_token: data.access_token, refresh_token: data.refresh_token || '', expires_at: data.expires_at || null, user: data.user || null }));
    if (data.user) store.setItem('caretrackUser', JSON.stringify(data.user));
  }
}
function clearAuth() { localStorage.removeItem(AUTH_KEY); sessionStorage.removeItem(AUTH_KEY); localStorage.removeItem('caretrackUser'); sessionStorage.removeItem('caretrackUser'); }
async function callApi(action, method = 'GET', payload = {}, query = '') {
  const session = readAuth();
  const url = `${API_BASE}?action=${encodeURIComponent(action)}${query}`;
  const send = token => {
    const headers = { Accept: 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const options = { method, headers, cache: 'no-store' };
    if (method === 'POST') { headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(payload || {}); }
    return fetch(url, options);
  };
  let response;
  try {
    response = await send(session && session.access_token);
    if (response.status === 401 && session && session.refresh_token && !['login','register','logout','refresh'].includes(action)) {
      const refreshedResponse = await fetch(`${API_BASE}?action=refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) });
      const refreshed = await refreshedResponse.json();
      if (refreshedResponse.ok && refreshed.success && refreshed.data) {
        const remember = Boolean(localStorage.getItem(AUTH_KEY));
        storeAuth(refreshed.data, remember);
        response = await send(refreshed.data.access_token);
      }
    }
  } catch (_) {
    return { success: false, error: 'Could not connect to the service. Check your connection and try again.' };
  }
  let result;
  try { result = await response.json(); }
  catch (_) { return { success: false, error: 'The service returned an invalid response.' }; }
  if (['login','register'].includes(action) && response.ok && result.success && result.data) storeAuth(result.data, payload.remember !== false);
  if (action === 'logout') clearAuth();
  return result;
}
function post(action, payload) { return callApi(action, 'POST', payload); }
function get(action, query = '') { return callApi(action, 'GET', {}, query); }

const api = {
  register: data => post('register', data),
  login: data => post('login', data),
  logout: async () => { const result = await post('logout'); clearAuth(); return result; },
  get_me: () => get('get_me'),
  change_password: data => post('change_password', data),
  create_request: data => post('create_request', data),
  get_request_status: data => get('get_request_status', '&id=' + encodeURIComponent(data.id || '')),
  get_my_requests: () => get('get_my_requests'),
  get_incoming_requests: () => get('get_incoming_requests'),
  get_my_assignments: () => get('get_my_assignments'),
  accept_request: data => post('accept_request', data),
  update_request_status: data => post('update_request_status', data),
  update_availability: data => post('update_availability', data),
  update_volunteer_location: data => post('update_volunteer_location', data),
  clear_volunteer_location: () => post('clear_volunteer_location'),
  set_dnd_hours: data => post('set_dnd_hours', data),
  submit_rating: data => post('submit_rating', data),
  submit_debrief: data => post('submit_debrief', data),
  get_case_report: id => get('get_case_report', '&id=' + encodeURIComponent(id || '')),
  get_notifications: () => get('get_notifications'),
  mark_read: data => post('mark_read', data),
  mark_all_read: () => post('mark_all_read'),
  admin_stats: () => get('admin_stats'),
  admin_users: () => get('admin_users'),
  admin_pending_volunteers: () => get('admin_pending_volunteers'),
  admin_verify_volunteer: data => post('admin_verify_volunteer', data),
  admin_reject_volunteer: data => post('admin_reject_volunteer', data),
  admin_create_care_staff: data => post('admin_create_care_staff', data),
  admin_requests: () => get('admin_requests'),
  caretrack_sync: records => post('caretrack_sync', { records }),
  caretrack_load: () => get('caretrack_sync'),
  subscribeStream(requestId, callbacks = {}) {
    // Vercel Functions are short-lived; use bounded polling instead of a
    // connection that cannot be reliably held open for server-sent events.
    let active = true;
    const poll = async () => {
      if (!active) return;
      const result = await api.get_request_status({ id: requestId });
      if (active && result.success && result.data && result.data.request && callbacks.onRequestUpdate) callbacks.onRequestUpdate(result.data.request);
      if (active) window.setTimeout(poll, 10000);
    };
    poll();
    return { close() { active = false; } };
  }
};
window.api = api;

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = String(value == null ? '' : value);
  return div.innerHTML;
}
window.escapeHtml = escapeHtml;
