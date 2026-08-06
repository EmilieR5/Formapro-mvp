const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { db } = require('../db');
const tokenCrypto = require('../lib/crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'fp_jwt_dev_secret_change_in_production_2026';
const BASE_URL = process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000';

function auth(req, res, next) {
  const token = (req.cookies && req.cookies.access_token) || (req.headers.authorization||'').replace('Bearer ','');
  if (!token) return res.status(401).json({ error: 'Authentification requise' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db.get('users').find({ id: decoded.sub, is_active: true }).value();
    if (!user) return res.status(401).json({ error: 'Utilisateur introuvable' });
    req.user = user;
    next();
  } catch(e) {
    if (e.name === 'TokenExpiredError') return res.status(401).json({ error: 'TOKEN_EXPIRED' });
    return res.status(401).json({ error: 'Token invalide' });
  }
}

// ===== PROVIDER CONFIG =====
function providerConfig(provider) {
  if (provider === 'google') {
    return {
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scope: 'https://www.googleapis.com/auth/calendar.readonly openid email',
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      redirectUri: process.env.GOOGLE_REDIRECT_URI || `${BASE_URL}/api/calendar/google/callback`,
    };
  }
  if (provider === 'outlook') {
    const tenant = process.env.MS_TENANT || 'common';
    return {
      authUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
      scope: 'offline_access Calendars.Read User.Read',
      clientId: process.env.MS_CLIENT_ID,
      clientSecret: process.env.MS_CLIENT_SECRET,
      redirectUri: process.env.MS_REDIRECT_URI || `${BASE_URL}/api/calendar/outlook/callback`,
    };
  }
  return null;
}

function buildAuthUrl(provider, state) {
  const cfg = providerConfig(provider);
  if (!cfg || !cfg.clientId) return null;
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: cfg.scope,
    state,
  });
  if (provider === 'google') { params.set('access_type', 'offline'); params.set('prompt', 'consent'); }
  if (provider === 'outlook') { params.set('response_mode', 'query'); }
  return `${cfg.authUrl}?${params.toString()}`;
}

async function exchangeCode(provider, code) {
  const cfg = providerConfig(provider);
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: cfg.redirectUri,
  });
  if (provider === 'outlook') body.set('scope', cfg.scope);
  const r = await fetch(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error_description || data.error || 'Échange du code OAuth échoué');
  return data;
}

async function refreshAccessToken(provider, refreshToken) {
  const cfg = providerConfig(provider);
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  if (provider === 'outlook') body.set('scope', cfg.scope);
  const r = await fetch(cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error_description || data.error || 'Rafraîchissement du token échoué');
  return data;
}

async function fetchAccountEmail(provider, accessToken) {
  try {
    if (provider === 'google') {
      const r = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: `Bearer ${accessToken}` } });
      const d = await r.json();
      return d.email || '';
    }
    if (provider === 'outlook') {
      const r = await fetch('https://graph.microsoft.com/v1.0/me', { headers: { Authorization: `Bearer ${accessToken}` } });
      const d = await r.json();
      return d.mail || d.userPrincipalName || '';
    }
  } catch(e) { return ''; }
  return '';
}

async function fetchEvents(provider, accessToken, timeMin, timeMax) {
  if (provider === 'google') {
    const params = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
    const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || 'Lecture Google Calendar échouée');
    return (d.items || [])
      .filter(e => e.status !== 'cancelled' && e.start?.dateTime && e.end?.dateTime)
      .map(e => ({
        external_event_id: e.id,
        title: e.summary || '(Sans titre)',
        description: e.description || '',
        start_datetime: e.start.dateTime,
        end_datetime: e.end.dateTime,
        location: e.location || '',
        attendees: (e.attendees || []).map(a => a.email).filter(Boolean),
      }));
  }
  if (provider === 'outlook') {
    const r = await fetch(`https://graph.microsoft.com/v1.0/me/calendarView?startDateTime=${encodeURIComponent(timeMin)}&endDateTime=${encodeURIComponent(timeMax)}&$orderby=start/dateTime&$top=250`, {
      headers: { Authorization: `Bearer ${accessToken}`, Prefer: 'outlook.timezone="UTC"' },
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || 'Lecture Outlook Calendar échouée');
    return (d.value || [])
      .filter(e => !e.isCancelled)
      .map(e => ({
        external_event_id: e.id,
        title: e.subject || '(Sans titre)',
        description: e.bodyPreview || '',
        start_datetime: e.start?.dateTime ? `${e.start.dateTime}Z` : null,
        end_datetime: e.end?.dateTime ? `${e.end.dateTime}Z` : null,
        location: e.location?.displayName || '',
        attendees: (e.attendees || []).map(a => a.emailAddress?.address).filter(Boolean),
      }))
      .filter(e => e.start_datetime && e.end_datetime);
  }
  return [];
}

// ===== PUBLIC OAUTH CALLBACKS (no auth middleware) =====
router.get('/:provider/auth-url', auth, (req, res) => {
  const { provider } = req.params;
  if (!providerConfig(provider)) return res.status(400).json({ error: 'Fournisseur inconnu' });
  const cfg = providerConfig(provider);
  if (!cfg.clientId || !cfg.clientSecret) {
    return res.status(400).json({ error: `Intégration ${provider} non configurée côté serveur (variables d'environnement manquantes)` });
  }
  const state = jwt.sign({ sub: req.user.id, provider }, JWT_SECRET, { expiresIn: '10m' });
  const url = buildAuthUrl(provider, state);
  res.json({ url });
});

router.get('/:provider/callback', async (req, res) => {
  const { provider } = req.params;
  const { code, state, error } = req.query;
  if (error) return res.redirect(`/?calendar=error`);
  if (!providerConfig(provider) || !code || !state) return res.redirect(`/?calendar=error`);
  try {
    const decoded = jwt.verify(state, JWT_SECRET);
    if (decoded.provider !== provider) throw new Error('State invalide');
    const tokens = await exchangeCode(provider, code);
    const email = await fetchAccountEmail(provider, tokens.access_token);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();
    const existing = db.get('calendar_connections').find({ user_id: decoded.sub, provider }).value();
    const record = {
      user_id: decoded.sub, provider, account_email: email,
      access_token: tokenCrypto.encrypt(tokens.access_token),
      refresh_token: tokenCrypto.encrypt(tokens.refresh_token) || (existing?.refresh_token || null),
      expires_at: expiresAt, calendar_id: 'primary', status: 'active',
      last_synced_at: existing?.last_synced_at || null, updated_at: now,
    };
    if (existing) db.get('calendar_connections').find({ id: existing.id }).assign(record).write();
    else db.get('calendar_connections').push({ id: uuidv4(), ...record, created_at: now }).write();
    res.redirect(`/?calendar=connected&provider=${provider}`);
  } catch(e) {
    console.error(`[calendar] ${provider} callback error:`, e.message);
    res.redirect(`/?calendar=error`);
  }
});

// ===== PROTECTED ROUTES =====
router.use(auth);

router.get('/connections', (req, res) => {
  const connections = db.get('calendar_connections').filter({ user_id: req.user.id }).value()
    .map(c => ({ id: c.id, provider: c.provider, account_email: c.account_email, status: c.status, last_synced_at: c.last_synced_at }));
  res.json({ connections });
});

router.delete('/connections/:id', (req, res) => {
  const c = db.get('calendar_connections').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!c) return res.status(404).json({ error: 'Connexion introuvable' });
  db.get('calendar_connections').remove({ id: c.id }).write();
  db.get('calendar_pending_events').remove({ connection_id: c.id, status: 'pending' }).write();
  res.json({ message: 'Calendrier déconnecté' });
});

// Ensure a connection has a usable (decrypted) access token, refreshing if needed.
async function ensureFreshToken(connection) {
  const soon = Date.now() + 5 * 60 * 1000;
  if (new Date(connection.expires_at).getTime() > soon) return tokenCrypto.decrypt(connection.access_token);
  const refreshToken = tokenCrypto.decrypt(connection.refresh_token);
  if (!refreshToken) throw new Error('OAuth session expired and could not be refreshed');
  try {
    const tokens = await refreshAccessToken(connection.provider, refreshToken);
    const expiresAt = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();
    db.get('calendar_connections').find({ id: connection.id }).assign({
      access_token: tokenCrypto.encrypt(tokens.access_token),
      refresh_token: tokens.refresh_token ? tokenCrypto.encrypt(tokens.refresh_token) : connection.refresh_token,
      expires_at: expiresAt, status: 'active', updated_at: new Date().toISOString(),
    }).write();
    return tokens.access_token;
  } catch(e) {
    db.get('calendar_connections').find({ id: connection.id }).assign({ status: 'error', updated_at: new Date().toISOString() }).write();
    throw new Error('OAuth session expired and could not be refreshed');
  }
}

router.post('/sync', async (req, res) => {
  const uid = req.user.id;
  const month = req.body?.month || new Date().toISOString().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const timeMin = new Date(Date.UTC(y, m - 1, 1)).toISOString();
  const timeMax = new Date(Date.UTC(y, m, 1)).toISOString();

  const connections = db.get('calendar_connections').filter({ user_id: uid }).value();
  let imported = 0;
  const errors = [];

  for (const conn of connections) {
    try {
      const accessToken = await ensureFreshToken(conn);
      const events = await fetchEvents(conn.provider, accessToken, timeMin, timeMax);
      const existingIds = new Set(
        db.get('calendar_pending_events').filter({ user_id: uid, connection_id: conn.id }).value().map(e => e.external_event_id)
      );
      const now = new Date().toISOString();
      for (const evt of events) {
        if (existingIds.has(evt.external_event_id)) continue;
        db.get('calendar_pending_events').push({
          id: uuidv4(), user_id: uid, connection_id: conn.id, provider: conn.provider,
          ...evt, status: 'pending', session_id: null, created_at: now,
        }).write();
        imported++;
      }
      db.get('calendar_connections').find({ id: conn.id }).assign({ last_synced_at: now }).write();
    } catch(e) {
      errors.push({ provider: conn.provider, message: e.message });
    }
  }
  res.json({ message: `${imported} événement(s) importé(s)`, imported, errors });
});

router.get('/pending', (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const events = db.get('calendar_pending_events')
    .filter(e => e.user_id === req.user.id && e.status === 'pending' && e.start_datetime.slice(0, 7) === month)
    .orderBy(['start_datetime'], ['asc'])
    .value();
  res.json({ events });
});

router.post('/pending/:id/confirm', (req, res) => {
  const pending = db.get('calendar_pending_events').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!pending) return res.status(404).json({ error: 'Événement introuvable' });
  if (pending.status !== 'pending') return res.status(400).json({ error: 'Événement déjà traité' });
  const { client_id, formation_id, learners_count, prestataire_name, prestataire_type } = req.body;
  if (!client_id) return res.status(400).json({ error: 'Client requis' });
  if (!db.get('clients').find({ id: client_id, user_id: req.user.id }).value()) return res.status(400).json({ error: 'Client introuvable' });
  if (formation_id && !db.get('formations').find({ id: formation_id, user_id: req.user.id }).value()) return res.status(400).json({ error: 'Formation introuvable' });

  const now = new Date().toISOString();
  const status = new Date(pending.end_datetime) < new Date() ? 'realisee' : 'planifiee';
  const session = {
    id: uuidv4(), user_id: req.user.id, formation_id: formation_id || null, client_id,
    title: pending.title, start_datetime: pending.start_datetime, end_datetime: pending.end_datetime,
    type: 'presentiel', location: pending.location || '', status,
    learners_count: parseInt(learners_count) || 0, notes: pending.description || '',
    invoice_id: null, source: 'calendar', calendar_event_id: pending.id,
    prestataire_name: prestataire_name || null, prestataire_type: prestataire_type || 'interne',
    created_at: now, updated_at: now,
  };
  db.get('sessions').push(session).write();
  db.get('calendar_pending_events').find({ id: pending.id }).assign({ status: 'confirmed', session_id: session.id }).write();
  res.status(201).json({ message: 'Session créée', session });
});

router.post('/pending/:id/dismiss', (req, res) => {
  const pending = db.get('calendar_pending_events').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!pending) return res.status(404).json({ error: 'Événement introuvable' });
  db.get('calendar_pending_events').find({ id: pending.id }).assign({ status: 'dismissed' }).write();
  res.json({ message: 'Événement ignoré' });
});

module.exports = router;
