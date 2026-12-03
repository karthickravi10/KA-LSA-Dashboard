/* LSA Dashboard: Supabase backend adapter.
 * Standard web equivalents of what the original single-file dashboard got from its hosting sandbox:
 *   shared database        -> Supabase tables (datasets, uploads, app_state) + Realtime
 *   user / edit permission -> Supabase Auth + profiles.role (admin | viewer | pending)
 *   file download          -> browser download (see app.js)
 * Only the public anon key is used here. All access control is enforced by Row Level Security
 * and by the publish_upload() database function (see supabase/schema.sql).
 */
(function (root) {
  'use strict';
  const cfg = root.LSA_CONFIG || {};
  let sb = null;

  function isConfigured() {
    return !!(cfg.supabaseUrl && cfg.supabaseAnonKey && /^https?:\/\//.test(cfg.supabaseUrl) && !/YOUR[-_ ]/i.test(cfg.supabaseUrl + cfg.supabaseAnonKey));
  }
  function client() {
    if (sb) return sb;
    if (!isConfigured()) throw new Error('The dashboard is not connected to Supabase yet (SUPABASE_URL / SUPABASE_ANON_KEY are missing).');
    if (!root.supabase || !root.supabase.createClient) throw new Error('The Supabase library did not load.');
    sb = root.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'lsa-dashboard-auth' },
      realtime: { params: { eventsPerSecond: 5 } },
    });
    return sb;
  }

  // Turn Supabase / network errors into messages an administrator can act on.
  function friendly(e) {
    const m = String((e && (e.message || e.error_description || e.details)) || e || 'Unknown error');
    if (/row-level security|permission denied|42501|Only administrators/i.test(m)) return 'You do not have administrator permission for this action.';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'Could not reach the database. Check your internet connection and try again.';
    if (/Invalid login credentials/i.test(m)) return 'Email or password is incorrect.';
    if (/Email not confirmed/i.test(m)) return 'This email address has not been confirmed yet. Use the confirmation link sent to it, or ask an administrator to confirm it.';
    if (/payload too large|413|Request Entity Too Large/i.test(m)) return 'The processed data is too large for the database request limit.';
    if (/JWT expired|invalid JWT/i.test(m)) return 'Your session expired. Please sign in again.';
    return m;
  }
  function fail(e) { const err = new Error(friendly(e)); err.cause = e; throw err; }

  // ---------- auth ----------
  async function getSession() {
    const { data, error } = await client().auth.getSession();
    if (error) fail(error);
    return data.session || null;
  }
  function onAuthChange(cb) {
    const { data } = client().auth.onAuthStateChange((event, session) => cb(event, session));
    return () => data.subscription.unsubscribe();
  }
  async function signIn(email, password) {
    const { data, error } = await client().auth.signInWithPassword({ email: String(email || '').trim(), password });
    if (error) fail(error);
    return data.session;
  }
  async function signOut() { await client().auth.signOut(); }
  async function sendPasswordReset(email) {
    const redirectTo = location.origin + location.pathname;
    const { error } = await client().auth.resetPasswordForEmail(String(email || '').trim(), { redirectTo });
    if (error) fail(error);
  }
  async function setPassword(pw) {
    const { error } = await client().auth.updateUser({ password: pw });
    if (error) fail(error);
  }
  // returns {id,email,role} ; role is 'admin' | 'viewer' | 'pending'
  async function getProfile(session) {
    const uid = session.user.id;
    const { data, error } = await client().from('profiles').select('id,email,role').eq('id', uid).maybeSingle();
    if (error) fail(error);
    return { id: uid, email: (data && data.email) || session.user.email, role: (data && data.role) || 'pending' };
  }

  // ---------- reading the live dataset ----------
  async function fetchState() {
    const { data, error } = await client().from('app_state').select('*').eq('id', true).maybeSingle();
    if (error) fail(error);
    return data || null;
  }
  // returns {state, dataset|null}
  async function fetchCurrent(state) {
    state = state || (await fetchState());
    if (!state || !state.current_upload_id) return { state, dataset: null };
    const { data, error } = await client().from('datasets').select('data').eq('upload_id', state.current_upload_id).maybeSingle();
    if (error) fail(error);
    if (!data) throw new Error('The live dataset could not be found. An administrator may need to upload the workbook again.');
    return { state, dataset: data.data };
  }

  // ---------- publishing (administrators) ----------
  const MAX_JSON_BYTES = 40 * 1024 * 1024;
  const uuid = () => (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

  /* Saves the cleaned dataset and, only if every step works, makes it the live one.
   * onStep(key, message) is called as the upload advances.
   * If anything fails after the upload row exists, the row is marked failed and the previous
   * dataset stays live (the switch happens inside publish_upload, in one database transaction). */
  async function publish(dataset, file, onStep) {
    const step = (k, m) => { try { onStep && onStep(k, m); } catch (e) { /* UI only */ } };
    const c = client();
    const json = JSON.stringify(dataset);
    if (json.length > MAX_JSON_BYTES) throw new Error('The processed dataset is ' + Math.round(json.length / 1048576) + ' MB, over the ' + (MAX_JSON_BYTES / 1048576) + ' MB limit.');

    const id = uuid();
    let workbookPath = null, storageNote = '';
    step('store', 'Keeping a copy of the original workbook…');
    try {
      const safe = (file.name || 'workbook.xlsx').replace(/[^A-Za-z0-9._-]+/g, '_');
      const path = id + '/' + safe;
      const { error } = await c.storage.from('workbooks').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (error) throw error;
      workbookPath = path;
    } catch (e) { storageNote = 'The original workbook copy could not be stored (' + friendly(e) + '). The dashboard data is unaffected.'; }

    step('record', 'Creating the upload record…');
    const fixes = Object.values(dataset.fixes || {}).reduce((a, b) => a + b, 0);
    const warns = (dataset.issues || []).filter((i) => i.sev === 'warn').length;
    {
      const { error } = await c.from('uploads').insert({
        id, original_filename: file.name || 'workbook.xlsx', status: 'processing',
        latest_data_date: dataset.latest || null, records_processed: dataset.records.length, rows_read: dataset.rawRows,
        warnings_count: warns, fixes_count: fixes, size_bytes: json.length, workbook_path: workbookPath,
      });
      if (error) fail(error);
    }
    try {
      step('save', 'Saving the processed data (' + (json.length / 1048576).toFixed(1) + ' MB)…');
      const { error: e1 } = await c.from('datasets').insert({ upload_id: id, data: dataset });
      if (e1) throw e1;
      step('publish', 'Validating and switching the dashboard to the new data…');
      const { error: e2 } = await c.rpc('publish_upload', { p_upload_id: id });
      if (e2) throw e2;
    } catch (e) {
      const msg = friendly(e);
      try { await c.rpc('mark_upload_failed', { p_upload_id: id, p_message: msg }); } catch (x) { /* best effort */ }
      throw new Error(msg + ' The previous dataset is still live.');
    }
    return { uploadId: id, storageNote };
  }

  async function history(limit) {
    const { data, error } = await client().from('uploads')
      .select('id,original_filename,uploaded_by_email,uploaded_at,latest_data_date,records_processed,rows_read,warnings_count,fixes_count,status,error_message,workbook_path')
      .order('uploaded_at', { ascending: false }).limit(limit || 100);
    if (error) fail(error);
    return data || [];
  }

  // ---------- keeping open dashboards up to date ----------
  /* Realtime on app_state, plus a 60 s poll and a check when the tab becomes visible again.
   * onChange(state) fires whenever the live version number differs from the last one seen. */
  function subscribe(onChange, getKnownVersion) {
    const c = client();
    let stopped = false, ch = null, timer = null, busy = false;
    const check = async (st) => {
      if (stopped || busy) return;
      busy = true;
      try {
        st = st || (await fetchState());
        if (st && Number(st.version) !== Number(getKnownVersion())) onChange(st);
      } catch (e) { /* offline: try again on the next tick */ }
      busy = false;
    };
    try {
      ch = c.channel('lsa-app-state')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_state' }, (p) => check(p && p.new && p.new.version != null ? p.new : null))
        .subscribe();
    } catch (e) { /* polling still works */ }
    timer = setInterval(() => check(), 60000);
    const vis = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', vis);
    return function stop() {
      stopped = true; clearInterval(timer);
      document.removeEventListener('visibilitychange', vis);
      try { if (ch) c.removeChannel(ch); } catch (e) { /* ignore */ }
    };
  }

  root.LSABackend = { isConfigured, friendly, getSession, onAuthChange, signIn, signOut, sendPasswordReset, setPassword, getProfile, fetchState, fetchCurrent, publish, history, subscribe };
})(typeof window !== 'undefined' ? window : globalThis);
