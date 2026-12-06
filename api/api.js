const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;

const admin = supabaseUrl && serviceKey
  ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;
const publicAuth = supabaseUrl && anonKey
  ? createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const json = (res, status, body) => {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};
const ok = (res, data = {}) => json(res, 200, { success: true, data });
const fail = (res, status, error) => json(res, status, { success: false, error });
const text = value => typeof value === 'string' ? value.trim() : '';
const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const asNumber = value => value === null || value === undefined || value === '' ? null : Number(value);
const requestId = req => text(req.query.id || req.query.request_id);

async function getUser(req) {
  if (!admin || !publicAuth) throw Object.assign(new Error('Supabase server configuration is incomplete.'), { status: 503 });
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) throw Object.assign(new Error('Please sign in to continue.'), { status: 401 });
  const { data: authData, error: authError } = await publicAuth.auth.getUser(token);
  if (authError || !authData.user) throw Object.assign(new Error('Your session is invalid or expired. Please sign in again.'), { status: 401 });
  const { data: profile, error } = await admin.from('profiles').select('*').eq('id', authData.user.id).maybeSingle();
  if (error) throw Object.assign(new Error('Could not load your account profile.'), { status: 500 });
  if (!profile) throw Object.assign(new Error('Your account profile is unavailable.'), { status: 403 });
  return { auth: authData.user, profile, token };
}
function requireRole(user, roles) {
  if (!roles.includes(user.profile.role)) throw Object.assign(new Error('You are not authorized to perform this action.'), { status: 403 });
}
async function runQuery(result, message = 'The requested operation could not be completed.') {
  const { data, error } = await result;
  if (error) {
    console.error('Supabase operation failed:', error.code || 'unknown');
    throw Object.assign(new Error(message), { status: 500 });
  }
  return data;
}
async function ownedRequest(user, id) {
  if (!id) throw Object.assign(new Error('A request ID is required.'), { status: 400 });
  let q = admin.from('fastaid_requests').select('*').eq('id', id);
  if (user.profile.role === 'patient') q = q.eq('user_id', user.auth.id);
  else if (user.profile.role === 'volunteer') q = q.or(`volunteer_id.eq.${user.auth.id},status.eq.requested`);
  else requireRole(user, ['admin', 'care_staff', 'doctor', 'nurse', 'receptionist', 'lab', 'pharmacist']);
  const data = await runQuery(q.maybeSingle(), 'Could not load this request.');
  if (!data || (user.profile.role === 'volunteer' && data.status !== 'requested' && data.volunteer_id !== user.auth.id)) {
    throw Object.assign(new Error('Request not found or access denied.'), { status: 404 });
  }
  return data;
}
function distanceKm(aLat, aLon, bLat, bLon) {
  const radians = value => value * Math.PI / 180;
  const dLat = radians(bLat - aLat), dLon = radians(bLon - aLon);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function isInDnd(profile) {
  if (!profile.dnd_start || !profile.dnd_end || !profile.dnd_timezone) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: profile.dnd_timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const current = Number(parts.find(x => x.type === 'hour').value) * 60 + Number(parts.find(x => x.type === 'minute').value);
    const parse = value => { const [h, m] = value.slice(0, 5).split(':').map(Number); return h * 60 + m; };
    const start = parse(profile.dnd_start), end = parse(profile.dnd_end);
    return start === end ? true : start < end ? current >= start && current < end : current >= start || current < end;
  } catch (_) { return false; }
}
async function notifyUsers(ids, title, message, requestIdValue) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return;
  const { error } = await admin.from('notifications').insert(unique.map(user_id => ({ user_id, title, message, request_id: requestIdValue || null })));
  if (error) console.error('Notification delivery failed:', error.code || 'unknown');
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(204).end();
  }
  if (!['GET', 'POST'].includes(req.method)) return fail(res, 405, 'Method not allowed.');
  const action = text(req.query.action);
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (_) { body = {}; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};

  try {
    if (!admin || !publicAuth) return fail(res, 503, 'Supabase is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in the private Vercel environment settings.');

    if (action === 'register') {
      if (req.method !== 'POST') return fail(res, 405, 'Use POST to register.');
      const email = text(body.email).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const fullName = text(body.name || body.full_name);
      const role = text(body.role).toLowerCase();
      if (!isEmail(email) || password.length < 8 || fullName.length < 2) return fail(res, 400, 'Enter a valid email, a password with at least 8 characters, and your full name.');
      if (!['patient', 'volunteer'].includes(role)) return fail(res, 403, 'Only patient and volunteer accounts can be self-registered. Contact an administrator for a staff account.');
      const created = await publicAuth.auth.signUp({ email, password, options: { data: { full_name: fullName, name: fullName, role } } });
      if (created.error || !created.data.user || (created.data.user.identities && created.data.user.identities.length === 0)) {
        console.error('Supabase registration failed:', created.error?.code || 'unknown');
        return fail(res, 400, created.error?.message || 'Could not create the account. Check the details or use a different email.');
      }
      const authUser = created.data.user;
      const profileData = {
        id: authUser.id, email, full_name: fullName, role,
        phone: text(body.phone) || null,
        certification_type: role === 'volunteer' ? text(body.certification) || null : null,
        certification_number: role === 'volunteer' ? text(body.certNumber) || null : null,
        years_experience: role === 'volunteer' ? Math.max(0, Math.min(50, Number(body.yearsExp) || 0)) : null,
        verified_status: role === 'volunteer' ? 'pending' : 'approved',
        available: false
      };
      const profile = await admin.from('profiles').upsert(profileData, { onConflict: 'id' });
      if (profile.error) {
        console.error('Profile creation failed:', profile.error.code || 'unknown');
        return fail(res, 500, profile.error.message || 'Account setup failed. Please try again.');
      }
      return ok(res, { user: { id: authUser.id, email, name: fullName, role }, access_token: created.data.session?.access_token || null, refresh_token: created.data.session?.refresh_token || null, expires_at: created.data.session?.expires_at || null, requiresEmailConfirmation: !created.data.session });
    }

    if (action === 'login') {
      if (req.method !== 'POST') return fail(res, 405, 'Use POST to sign in.');
      const email = text(body.email || body.username).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      if (!isEmail(email) || !password) return fail(res, 400, 'Enter your registered email and password.');
      const signed = await publicAuth.auth.signInWithPassword({ email, password });
      if (signed.error || !signed.data.session) return fail(res, 401, 'Invalid email or password, or email confirmation is still required.');
      const profile = await admin.from('profiles').select('id,email,full_name,role,verified_status').eq('id', signed.data.user.id).maybeSingle();
      if (profile.error || !profile.data) return fail(res, 403, 'Account profile is unavailable.');
      if (body.role && text(body.role) !== profile.data.role && !(text(body.role) === 'care_staff' && ['doctor','nurse','receptionist','lab','pharmacist'].includes(profile.data.role))) return fail(res, 403, 'The selected role does not match this account.');
      if (profile.data.role === 'volunteer' && profile.data.verified_status !== 'approved') return fail(res, 403, 'Your volunteer account is awaiting administrator approval.');
      return ok(res, { user: { ...profile.data, name: profile.data.full_name }, access_token: signed.data.session.access_token, refresh_token: signed.data.session.refresh_token, expires_at: signed.data.session.expires_at });
    }
    if (action === 'refresh') {
      if (req.method !== 'POST') return fail(res, 405, 'Use POST to refresh your session.');
      const refreshToken = text(body.refresh_token);
      if (!refreshToken) return fail(res, 401, 'Your session has expired. Please sign in again.');
      const refreshed = await publicAuth.auth.refreshSession({ refresh_token: refreshToken });
      if (refreshed.error || !refreshed.data.session) return fail(res, 401, 'Your session has expired. Please sign in again.');
      const profile = await admin.from('profiles').select('id,email,full_name,role,verified_status').eq('id', refreshed.data.user.id).maybeSingle();
      if (profile.error || !profile.data) return fail(res, 403, 'Account profile is unavailable.');
      return ok(res, { user: { ...profile.data, name: profile.data.full_name }, access_token: refreshed.data.session.access_token, refresh_token: refreshed.data.session.refresh_token, expires_at: refreshed.data.session.expires_at });
    }

    if (action === 'get_me') {
      const user = await getUser(req);
      return ok(res, { user: { ...user.profile, name: user.profile.full_name } });
    }
    if (action === 'logout') {
      const user = await getUser(req);
      const { error } = await admin.auth.admin.signOut(user.token, 'global');
      if (error) return fail(res, 401, 'Could not end the current session.');
      return ok(res);
    }
    if (action === 'change_password') {
      const user = await getUser(req);
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 8) return fail(res, 400, 'New password must be at least 8 characters.');
      const updated = await admin.auth.admin.updateUserById(user.auth.id, { password });
      if (updated.error) return fail(res, 400, 'Could not update the password.');
      return ok(res);
    }

    const user = await getUser(req);
    const role = user.profile.role;
    const volunteerRoles = ['volunteer'];
    const staffRoles = ['admin', 'care_staff', 'doctor', 'nurse', 'receptionist', 'lab', 'pharmacist'];
    const adminRoles = ['admin'];

    if (action === 'create_request') {
      requireRole(user, ['patient']);
      const type = text(body.type || body.emergency_type).slice(0, 100);
      const description = text(body.description).slice(0, 4000);
      const address = text(body.location || body.address).slice(0, 1000);
      const latitude = asNumber(body.latitude), longitude = asNumber(body.longitude);
      if (!type || !address || (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) || (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180))) return fail(res, 400, 'Provide an emergency type, location, and valid coordinates when supplied.');
      const row = await runQuery(admin.from('fastaid_requests').insert({ user_id: user.auth.id, emergency_type: type, description, address, latitude, longitude, conscious_breathing: Boolean(body.conscious_breathing), status: 'requested' }).select('id').single(), 'Could not submit your request.');
      if (latitude !== null && longitude !== null) {
        const volunteers = await admin.from('profiles').select('id,latitude,longitude,dnd_start,dnd_end,dnd_timezone').eq('role', 'volunteer').eq('verified_status', 'approved').eq('available', true);
        if (!volunteers.error) {
          const matched = volunteers.data.filter(v => v.latitude !== null && v.longitude !== null && !isInDnd(v) && distanceKm(latitude, longitude, v.latitude, v.longitude) <= 50).map(v => v.id);
          await notifyUsers(matched, 'Nearby FastAid request', `A ${type} assistance request is available within 50 km.`, row.id);
        }
      }
      return ok(res, { requestId: row.id });
    }
    if (action === 'get_my_requests') {
      requireRole(user, ['patient']);
      const rows = await runQuery(admin.from('fastaid_requests').select('*').eq('user_id', user.auth.id).order('created_at', { ascending: false }));
      return ok(res, { requests: rows });
    }
    if (action === 'get_request_status' || action === 'get_case_report') {
      const row = await ownedRequest(user, requestId(req));
      if (action === 'get_case_report') {
        if (row.status !== 'completed') return fail(res, 409, 'The case report is available after the request is completed.');
        const [rating, debrief, patient, volunteer] = await Promise.all([
          runQuery(admin.from('request_ratings').select('stars,comment,created_at').eq('request_id', row.id).maybeSingle()),
          runQuery(admin.from('request_debriefs').select('answers,created_at').eq('request_id', row.id).maybeSingle()),
          runQuery(admin.from('profiles').select('full_name,email').eq('id', row.user_id).maybeSingle()),
          row.volunteer_id ? runQuery(admin.from('profiles').select('full_name,certification_type,certification_number,years_experience').eq('id', row.volunteer_id).maybeSingle()) : Promise.resolve(null)
        ]);
        return ok(res, { report: {
          id: row.id, emergencyType: row.emergency_type, type: row.emergency_type, description: row.description,
          address: row.address, latitude: row.latitude, longitude: row.longitude,
          consciousBreathing: row.conscious_breathing, status: row.status, createdAt: row.created_at,
          patient: patient ? { name: patient.full_name, email: patient.email } : null,
          volunteer: volunteer ? { name: volunteer.full_name, certification: volunteer.certification_type, certNumber: volunteer.certification_number, yearsExp: volunteer.years_experience, assignedAt: row.accepted_at, arrivedAt: row.arrived_at, completedAt: row.completed_at } : null,
          rating, debrief
        } });
      }
      const volunteer = row.volunteer_id ? await runQuery(admin.from('profiles').select('full_name').eq('id', row.volunteer_id).maybeSingle()) : null;
      return ok(res, { request: { ...row, type: row.emergency_type, volunteerName: volunteer?.full_name || null } });
    }
    if (action === 'get_incoming_requests') {
      requireRole(user, volunteerRoles);
      if (user.profile.verified_status !== 'approved') return fail(res, 403, 'Volunteer approval is required.');
      if (!user.profile.available || user.profile.latitude === null || user.profile.longitude === null || isInDnd(user.profile)) return ok(res, { requests: [] });
      const rows = await runQuery(admin.from('fastaid_requests').select('*').eq('status', 'requested').is('volunteer_id', null).not('latitude', 'is', null).not('longitude', 'is', null).order('created_at', { ascending: true }));
      const nearby = rows.filter(row => distanceKm(user.profile.latitude, user.profile.longitude, row.latitude, row.longitude) <= 50);
      return ok(res, { requests: nearby });
    }
    if (action === 'get_my_assignments') {
      requireRole(user, volunteerRoles);
      const rows = await runQuery(admin.from('fastaid_requests').select('*').eq('volunteer_id', user.auth.id).not('status', 'in', '(completed,cancelled)').order('created_at', { ascending: false }));
      return ok(res, { assignments: rows });
    }
    if (action === 'accept_request') {
      requireRole(user, volunteerRoles);
      if (user.profile.verified_status !== 'approved') return fail(res, 403, 'Volunteer approval is required.');
      const id = text(body.id);
      const row = await runQuery(admin.from('fastaid_requests').update({ volunteer_id: user.auth.id, status: 'accepted', accepted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'requested').is('volunteer_id', null).select('*').maybeSingle());
      if (!row) return fail(res, 409, 'This request was already accepted or is no longer available.');
      await notifyUsers([row.user_id], 'Volunteer accepted your request', 'A volunteer has accepted your FastAid request.', row.id);
      return ok(res, { request: row });
    }
    if (action === 'update_request_status') {
      requireRole(user, [...volunteerRoles, ...staffRoles]);
      const transitions = { accepted: ['on_the_way'], on_the_way: ['arrived'], arrived: ['completed'] };
      const id = text(body.id), nextStatus = text(body.status);
      const current = await ownedRequest(user, id);
      if (role === 'volunteer' && current.volunteer_id !== user.auth.id) return fail(res, 403, 'Only the assigned volunteer can update this request.');
      if (!transitions[current.status]?.includes(nextStatus)) return fail(res, 409, 'That request status transition is not allowed.');
      const timestamp = new Date().toISOString();
      const fields = { status: nextStatus, updated_at: timestamp };
      if (nextStatus === 'arrived') fields.arrived_at = timestamp;
      if (nextStatus === 'completed') fields.completed_at = timestamp;
      const updated = await runQuery(admin.from('fastaid_requests').update(fields).eq('id', id).eq('status', current.status).select('*').maybeSingle());
      if (!updated) return fail(res, 409, 'Request status changed; reload and try again.');
      await notifyUsers([updated.user_id], 'FastAid request updated', `Your request status is now ${nextStatus.replaceAll('_', ' ')}.`, updated.id);
      return ok(res, { request: updated });
    }
    if (action === 'update_availability') {
      requireRole(user, volunteerRoles);
      const data = await runQuery(admin.from('profiles').update({ available: Boolean(body.available) }).eq('id', user.auth.id).select('available').single());
      return ok(res, data);
    }
    if (action === 'update_volunteer_location') {
      requireRole(user, volunteerRoles);
      const latitude = asNumber(body.latitude), longitude = asNumber(body.longitude);
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return fail(res, 400, 'Valid latitude and longitude are required.');
      const data = await runQuery(admin.from('profiles').update({ latitude, longitude }).eq('id', user.auth.id).select('id').single());
      return ok(res, data);
    }
    if (action === 'clear_volunteer_location') {
      requireRole(user, volunteerRoles);
      await runQuery(admin.from('profiles').update({ latitude: null, longitude: null }).eq('id', user.auth.id));
      return ok(res);
    }
    if (action === 'set_dnd_hours') {
      requireRole(user, volunteerRoles);
      const start = text(body.start), end = text(body.end);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end)) return fail(res, 400, 'Enter valid start and end times.');
      const timezone = text(body.timezone) || 'UTC';
      try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); } catch (_) { return fail(res, 400, 'A valid time zone is required.'); }
      await runQuery(admin.from('profiles').update({ dnd_start: start, dnd_end: end, dnd_timezone: timezone }).eq('id', user.auth.id));
      return ok(res);
    }
    if (action === 'submit_rating') {
      requireRole(user, ['patient']);
      const id = text(body.request_id), stars = Number(body.stars);
      const request = await ownedRequest(user, id);
      if (request.status !== 'completed' || !Number.isInteger(stars) || stars < 1 || stars > 5) return fail(res, 400, 'A completed request and a rating from 1 to 5 are required.');
      await runQuery(admin.from('request_ratings').upsert({ request_id: id, user_id: user.auth.id, stars, comment: text(body.comment).slice(0, 2000) }, { onConflict: 'request_id' }));
      return ok(res);
    }
    if (action === 'submit_debrief') {
      requireRole(user, volunteerRoles);
      const id = text(body.request_id);
      const request = await ownedRequest(user, id);
      if (request.volunteer_id !== user.auth.id || request.status !== 'completed') return fail(res, 403, 'Only the assigned volunteer can debrief a completed request.');
      const answers = Array.isArray(body.answers) ? body.answers.slice(0, 10).map(x => text(x).slice(0, 2000)) : [];
      await runQuery(admin.from('request_debriefs').upsert({ request_id: id, volunteer_id: user.auth.id, answers }, { onConflict: 'request_id' }));
      return ok(res);
    }
    if (action === 'get_notifications') {
      const rows = await runQuery(admin.from('notifications').select('*').eq('user_id', user.auth.id).order('created_at', { ascending: false }).limit(100));
      return ok(res, { notifications: rows });
    }
    if (action === 'mark_read') {
      await runQuery(admin.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', text(body.id)).eq('user_id', user.auth.id));
      return ok(res);
    }
    if (action === 'mark_all_read') {
      await runQuery(admin.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.auth.id).is('read_at', null));
      return ok(res);
    }
    if (action === 'admin_stats') {
      requireRole(user, adminRoles);
      const [pending, volunteers, patients, requests] = await Promise.all([
        admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'volunteer').eq('verified_status', 'pending'),
        admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'volunteer').eq('verified_status', 'approved'),
        admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'patient'),
        admin.from('fastaid_requests').select('id', { count: 'exact', head: true }).in('status', ['requested', 'accepted', 'on_the_way', 'arrived'])
      ]);
      if ([pending, volunteers, patients, requests].some(x => x.error)) throw Object.assign(new Error('Could not load administrator statistics.'), { status: 500 });
      return ok(res, { pendingVerifications: pending.count || 0, volunteers: volunteers.count || 0, patients: patients.count || 0, activeRequests: requests.count || 0 });
    }
    if (action === 'admin_users' || action === 'admin_pending_volunteers') {
      requireRole(user, adminRoles);
      let query = admin.from('profiles').select('id,email,full_name,role,phone,certification_type,verified_status,created_at,years_experience').order('created_at', { ascending: false });
      if (action === 'admin_pending_volunteers') query = query.eq('role', 'volunteer').eq('verified_status', 'pending');
      const rows = await runQuery(query);
      return ok(res, { users: rows.map(row => ({ ...row, registered_at: row.created_at })) });
    }
    if (action === 'admin_verify_volunteer' || action === 'admin_reject_volunteer') {
      requireRole(user, adminRoles);
      const id = text(body.id);
      const updated = await runQuery(admin.from('profiles').update({ verified_status: action === 'admin_verify_volunteer' ? 'approved' : 'rejected' }).eq('id', id).eq('role', 'volunteer').select('id,verified_status').maybeSingle());
      if (!updated) return fail(res, 404, 'Volunteer account not found.');
      return ok(res, { user: updated });
    }
    if (action === 'admin_requests') {
      requireRole(user, adminRoles);
      const rows = await runQuery(admin.from('fastaid_requests').select('*').order('created_at', { ascending: false }).limit(500));
      const patientIds = [...new Set(rows.map(row => row.user_id))];
      const patients = patientIds.length ? await runQuery(admin.from('profiles').select('id,full_name').in('id', patientIds)) : [];
      const names = new Map(patients.map(patient => [patient.id, patient.full_name]));
      return ok(res, { requests: rows.map(row => ({ ...row, type: row.emergency_type, patient_name: names.get(row.user_id) || '—' })) });
    }
    if (action === 'admin_create_care_staff') {
      requireRole(user, adminRoles);
      const email = text(body.email).toLowerCase(), password = typeof body.password === 'string' ? body.password : '', name = text(body.name);
      const allowedStaffRoles = ['care_staff','doctor','nurse','receptionist','lab','pharmacist'];
      const staffRole = allowedStaffRoles.includes(text(body.role)) ? text(body.role) : 'care_staff';
      if (!isEmail(email) || password.length < 12 || name.length < 2) return fail(res, 400, 'Provide a valid email, name, and temporary password of at least 12 characters.');
      const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
      if (created.error || !created.data.user) return fail(res, 400, 'Could not create the staff account. Check whether the email is already registered.');
      const profile = await admin.from('profiles').insert({ id: created.data.user.id, email, full_name: name, role: staffRole, verified_status: 'approved' });
      if (profile.error) { await admin.auth.admin.deleteUser(created.data.user.id); return fail(res, 500, 'Staff profile setup failed.'); }
      return ok(res, { user: { id: created.data.user.id, email, full_name: name, role: staffRole } });
    }
    if (action === 'caretrack_sync') {
      requireRole(user, ['admin', 'care_staff', 'doctor', 'nurse', 'receptionist', 'lab', 'pharmacist']);
      const categories = ['patients','history','medications','reports','vitals','care','emergency','icu','observations','notes','family'];
      if (req.method === 'POST') {
        const incoming = body.records && typeof body.records === 'object' ? body.records : {};
        for (const category of categories) {
          if (!Object.prototype.hasOwnProperty.call(incoming, category)) continue;
          const payload = Array.isArray(incoming[category]) ? incoming[category] : [];
          await runQuery(admin.from('caretrack_records').upsert({ workspace_id: user.profile.workspace_id, category, payload, updated_at: new Date().toISOString() }, { onConflict: 'workspace_id,category' }));
        }
      }
      const rows = await runQuery(admin.from('caretrack_records').select('category,payload,updated_at').eq('workspace_id', user.profile.workspace_id));
      const records = Object.fromEntries(categories.map(category => [category, []]));
      for (const row of rows) if (categories.includes(row.category) && Array.isArray(row.payload)) records[row.category] = row.payload;
      return ok(res, { records });
    }

    if (action === 'stream') return fail(res, 501, 'Live streaming is unavailable on this deployment. Refreshing clients can poll request status.');
    return fail(res, 404, 'This API action is not available.');
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error('API request failed:', error.message);
    return fail(res, status, status >= 500 ? 'The service could not complete the request. Please try again later.' : error.message);
  }
};
