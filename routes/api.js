const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { randomUUID: uuidv4 } = require('crypto');
const crypto = require('crypto');
const { db, nextInvoiceNumber } = require('../db');
const cryptoLib = require('../lib/crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'fp_jwt_dev_secret_change_in_production_2026';

// ===== AUTH MIDDLEWARE =====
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

router.use(auth);

// Vérifie qu'une référence (client, formation) appartient bien à l'utilisateur
// courant avant de l'accepter — évite qu'un formateur rattache ses propres
// sessions/factures au client d'un autre formateur (fuite du nom du tiers
// par enrichissement lors de l'affichage).
function ownsRecord(collection, id, uid) {
  if (!id) return true;
  return !!db.get(collection).find({ id, user_id: uid }).value();
}

// Taux de TVA : accepte 0 (formation exonérée). L'ancien `parseFloat(x) || 20`
// transformait 0 en 20 %.
function parseRate(value, fallback) {
  const n = parseFloat(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : fallback;
}

// Taux appliqué aux factures générées automatiquement : 0 % si le formateur
// est exonéré (ou en franchise) dans son profil, sinon le taux de la formation.
function invoiceRate(user, formationRate) {
  if (user.tva_exempt) return 0;
  return parseRate(formationRate, 20);
}

// ===== DASHBOARD =====
router.get('/dashboard', (req, res) => {
  const uid = req.user.id;
  const now = new Date();
  const mStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
  const yStart = `${now.getFullYear()}-01-01`;

  const invoices = db.get('invoices').filter({ user_id: uid }).value();
  const sessions = db.get('sessions').filter({ user_id: uid }).value();

  const caMonth = invoices.filter(i => i.status === 'payee' && i.payment_date >= mStart).reduce((s,i) => s + i.amount_ht, 0);
  const caYear = invoices.filter(i => i.status === 'payee' && i.payment_date >= yStart).reduce((s,i) => s + i.amount_ht, 0);
  const sessionsMonth = sessions.filter(s => s.start_datetime >= mStart).length;
  const overdue = invoices.filter(i => i.status === 'retard').length;
  const pending = invoices.filter(i => i.status === 'envoyee').reduce((s,i) => s + i.amount_ttc, 0);
  const total = invoices.filter(i => ['envoyee','payee'].includes(i.status)).length;
  const paid = invoices.filter(i => i.status === 'payee').length;
  const billingRate = total ? Math.round((paid/total)*100) : 0;

  // Revenue by month (last 9 months)
  const revenueByMonth = [];
  for (let i = 8; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const rev = invoices.filter(inv => inv.status === 'payee' && inv.payment_date && inv.payment_date.startsWith(monthStr)).reduce((s,inv) => s + inv.amount_ht, 0);
    revenueByMonth.push({ month: d.toLocaleString('fr-FR', { month: 'short' }), value: Math.round(rev) });
  }

  const upcomingSessions = sessions.filter(s => s.start_datetime >= now.toISOString().split('T')[0] && s.status === 'planifiee')
    .sort((a,b) => a.start_datetime.localeCompare(b.start_datetime)).slice(0,4)
    .map(s => {
      const client = db.get('clients').find({ id: s.client_id, user_id: uid }).value();
      return { ...s, client_name: client ? client.name : '—' };
    });

  const notifs = db.get('notifications').filter({ user_id: uid }).orderBy(['created_at'], ['desc']).value();
  const qualiopi_count = db.get('qualiopi').filter({ user_id: uid }).value().length;
  const learners = db.get('learners').filter({ user_id: uid }).value().length;

  res.json({ caMonth, caYear, sessionsMonth, billingRate, overdue, pending, revenueByMonth, upcomingSessions, notifications: notifs, qualiopi_count, learners });
});

// ===== CLIENTS =====
router.get('/clients', (req, res) => {
  const clients = db.get('clients').filter({ user_id: req.user.id }).value();
  res.json({ clients });
});

// Montant en euros arrondi au centime (évite 157.49999999).
function money(n) { return Math.round((parseFloat(n) || 0) * 100) / 100; }
// Taux horaire : nombre positif ou 0 (= pas de taux par défaut).
function parseHourly(v) { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? money(n) : 0; }

router.post('/clients', (req, res) => {
  const { name, siret, email, phone, address, city, postal_code, type, opco, notes, hourly_rate } = req.body;
  if (!name) return res.status(400).json({ error: 'Nom requis' });
  const client = { id: uuidv4(), user_id: req.user.id, name, siret: siret||'', email: email||'', phone: phone||'', address: address||'', city: city||'', postal_code: postal_code||'', type: type||'entreprise', opco: opco||'', notes: notes||'', hourly_rate: parseHourly(hourly_rate), is_active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  db.get('clients').push(client).write();
  res.status(201).json({ message: 'Client créé', client });
});

router.put('/clients/:id', (req, res) => {
  const c = db.get('clients').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!c) return res.status(404).json({ error: 'Client introuvable' });
  // Chaque champ envoyé remplace l'ancien, même vide : on peut donc retirer
  // une information (avant, un champ vidé gardait son ancienne valeur).
  const updates = { updated_at: new Date().toISOString() };
  ['siret', 'email', 'phone', 'address', 'city', 'postal_code', 'type', 'opco', 'notes'].forEach(k => {
    if (req.body[k] !== undefined) updates[k] = String(req.body[k] ?? '').trim();
  });
  if (req.body.name !== undefined) {
    const name = String(req.body.name).trim();
    if (!name) return res.status(400).json({ error: 'Nom requis' });
    updates.name = name;
  }
  if (req.body.hourly_rate !== undefined) updates.hourly_rate = parseHourly(req.body.hourly_rate);
  if (updates.type === '') updates.type = 'entreprise';
  db.get('clients').find({ id: req.params.id, user_id: req.user.id }).assign(updates).write();
  res.json({ message: 'Client mis à jour', client: db.get('clients').find({ id: req.params.id }).value() });
});

router.delete('/clients/:id', (req, res) => {
  const c = db.get('clients').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!c) return res.status(404).json({ error: 'Client introuvable' });
  db.get('clients').find({ id: req.params.id }).assign({ is_active: false, updated_at: new Date().toISOString() }).write();
  res.json({ message: 'Client archivé' });
});

// ===== FORMATIONS =====
router.get('/formations', (req, res) => res.json({ formations: db.get('formations').filter({ user_id: req.user.id, is_active: true }).value() }));

router.post('/formations', (req, res) => {
  const { title, description, duration_hours, price_ht, tva_rate, type, category } = req.body;
  if (!title) return res.status(400).json({ error: 'Titre requis' });
  const f = { id: uuidv4(), user_id: req.user.id, title, description: description||'', duration_hours: parseFloat(duration_hours)||0, price_ht: parseFloat(price_ht)||0, tva_rate: parseRate(tva_rate, req.user.tva_exempt ? 0 : 20), type: type||'presentiel', category: category||'', is_active: true, created_at: new Date().toISOString() };
  db.get('formations').push(f).write();
  res.status(201).json({ message: 'Formation créée', formation: f });
});

router.put('/formations/:id', (req, res) => {
  const f = db.get('formations').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!f) return res.status(404).json({ error: 'Formation introuvable' });
  const { title, description, duration_hours, price_ht, tva_rate, type, category } = req.body;
  const updates = { updated_at: new Date().toISOString() };
  if (title !== undefined) updates.title = title;
  if (description !== undefined) updates.description = description;
  if (duration_hours !== undefined) updates.duration_hours = parseFloat(duration_hours) || 0;
  if (price_ht !== undefined) updates.price_ht = parseFloat(price_ht) || 0;
  if (tva_rate !== undefined) updates.tva_rate = parseRate(tva_rate, f.tva_rate);
  if (type !== undefined) updates.type = type;
  if (category !== undefined) updates.category = category;
  db.get('formations').find({ id: req.params.id, user_id: req.user.id }).assign(updates).write();
  res.json({ message: 'Formation mise à jour' });
});

// ===== SESSIONS =====
router.get('/sessions', (req, res) => {
  const sessions = db.get('sessions').filter({ user_id: req.user.id }).orderBy(['start_datetime'], ['desc']).value();
  const enriched = sessions.map(s => {
    const client = db.get('clients').find({ id: s.client_id, user_id: req.user.id }).value();
    const formation = db.get('formations').find({ id: s.formation_id, user_id: req.user.id }).value();
    return { ...s, client_name: client ? client.name : '—', formation_title: formation ? formation.title : s.title };
  });
  res.json({ sessions: enriched });
});

router.post('/sessions', (req, res) => {
  const { formation_id, client_id, title, start_datetime, end_datetime, type, location, learners_count, notes } = req.body;
  if (!title || !start_datetime || !end_datetime) return res.status(400).json({ error: 'Titre, début et fin requis' });
  if (!ownsRecord('clients', client_id, req.user.id)) return res.status(400).json({ error: 'Client introuvable' });
  if (!ownsRecord('formations', formation_id, req.user.id)) return res.status(400).json({ error: 'Formation introuvable' });
  const s = { id: uuidv4(), user_id: req.user.id, formation_id: formation_id||null, client_id: client_id||null, title, start_datetime, end_datetime, type: type||'presentiel', location: location||'', status: 'planifiee', learners_count: parseInt(learners_count)||0, notes: notes||'', invoice_id: null, source: 'manual', calendar_event_id: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  db.get('sessions').push(s).write();
  res.status(201).json({ message: 'Session créée', session: s });
});

router.put('/sessions/:id', (req, res) => {
  const s = db.get('sessions').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  const { formation_id, client_id, title, start_datetime, end_datetime, type, location, status, learners_count, notes } = req.body;
  if (client_id !== undefined && !ownsRecord('clients', client_id, req.user.id)) return res.status(400).json({ error: 'Client introuvable' });
  if (formation_id !== undefined && !ownsRecord('formations', formation_id, req.user.id)) return res.status(400).json({ error: 'Formation introuvable' });
  const updates = { updated_at: new Date().toISOString() };
  if (formation_id !== undefined) updates.formation_id = formation_id;
  if (client_id !== undefined) updates.client_id = client_id;
  if (title !== undefined) updates.title = title;
  if (start_datetime !== undefined) updates.start_datetime = start_datetime;
  if (end_datetime !== undefined) updates.end_datetime = end_datetime;
  if (type !== undefined) updates.type = type;
  if (location !== undefined) updates.location = location;
  if (status !== undefined) updates.status = status;
  if (learners_count !== undefined) updates.learners_count = parseInt(learners_count) || 0;
  if (notes !== undefined) updates.notes = notes;
  db.get('sessions').find({ id: req.params.id, user_id: req.user.id }).assign(updates).write();
  res.json({ message: 'Session mise à jour', session: db.get('sessions').find({ id: req.params.id }).value() });
});

router.delete('/sessions/:id', (req, res) => {
  const s = db.get('sessions').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!s) return res.status(404).json({ error: 'Session introuvable' });
  db.get('sessions').find({ id: req.params.id }).assign({ status: 'annulee', updated_at: new Date().toISOString() }).write();
  res.json({ message: 'Session annulée' });
});

// ===== INVOICES =====
router.get('/invoices', (req, res) => {
  const invoices = db.get('invoices').filter({ user_id: req.user.id }).orderBy(['date_emission'], ['desc']).value();
  const enriched = invoices.map(i => {
    const client = db.get('clients').find({ id: i.client_id, user_id: req.user.id }).value();
    return { ...i, client_name: client ? client.name : '—' };
  });
  res.json({ invoices: enriched });
});

router.post('/invoices', (req, res) => {
  const { client_id, session_id, description, amount_ht, tva_rate, date_echeance, notes, hours, hourly_rate } = req.body;
  if (!client_id || !amount_ht) return res.status(400).json({ error: 'Client et montant HT requis' });
  if (!ownsRecord('clients', client_id, req.user.id)) return res.status(400).json({ error: 'Client introuvable' });
  if (!ownsRecord('sessions', session_id, req.user.id)) return res.status(400).json({ error: 'Session introuvable' });
  const ht = money(amount_ht);
  if (ht <= 0) return res.status(400).json({ error: 'Montant HT invalide' });
  const tva = parseRate(tva_rate, req.user.tva_exempt ? 0 : 20);
  const tvaAmt = money(ht * tva / 100);
  const ttc = money(ht + tvaAmt);
  const h = parseFloat(hours);
  const line = { session_id: session_id || null, description: description || '', hours: Number.isFinite(h) && h > 0 ? h : null, hourly_rate: parseHourly(hourly_rate) || null, amount_ht: ht };
  const num = nextInvoiceNumber(req.user.id);
  const hash = crypto.createHash('sha256').update(num + req.user.id + ht).digest('hex').substring(0, 32);
  const now = new Date().toISOString();
  const ech = date_echeance || new Date(Date.now() + (db.get('settings').find({ user_id: req.user.id }).value()?.default_payment_terms || 30) * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const invoice = { id: uuidv4(), user_id: req.user.id, client_id, session_id: session_id||null, invoice_number: num, status: 'brouillon', date_emission: now.split('T')[0], date_echeance: ech, amount_ht: ht, tva_rate: tva, amount_tva: tvaAmt, amount_ttc: ttc, description: description||'', lines: [line], payment_date: null, nf525_hash: hash, reminder_count: 0, notes: notes||'', created_at: now, updated_at: now };
  db.get('invoices').push(invoice).write();
  res.status(201).json({ message: 'Facture créée', invoice });
});

const CONTENT_FIELDS = ['client_id', 'description', 'lines', 'tva_rate'];

router.put('/invoices/:id', (req, res) => {
  const uid = req.user.id;
  const inv = db.get('invoices').find({ id: req.params.id, user_id: uid }).value();
  if (!inv) return res.status(404).json({ error: 'Facture introuvable' });
  if (['payee'].includes(inv.status) && req.body.status !== 'avoir') return res.status(400).json({ error: 'Facture payée — non modifiable' });
  const { status, notes, date_echeance } = req.body;
  const updates = { updated_at: new Date().toISOString() };
  if (status !== undefined && !['brouillon', 'envoyee', 'payee', 'retard', 'annulee', 'avoir'].includes(status)) return res.status(400).json({ error: 'Statut invalide' });
  if (status === 'brouillon' && inv.status !== 'brouillon') return res.status(400).json({ error: 'Une facture émise ne peut pas redevenir un brouillon' });

  // Contenu (client, lignes, montants, TVA) : modifiable uniquement tant que la
  // facture est en brouillon, c'est-à-dire pas encore émise. Une fois envoyée,
  // le montant, le numéro et le hash ne bougent plus (intégrité légale).
  const touchesContent = CONTENT_FIELDS.some(k => req.body[k] !== undefined);
  if (touchesContent) {
    if (inv.status !== 'brouillon') return res.status(400).json({ error: 'Seul un brouillon peut être modifié' });
    if (req.body.client_id !== undefined) {
      if (!req.body.client_id || !ownsRecord('clients', req.body.client_id, uid)) return res.status(400).json({ error: 'Client introuvable' });
      updates.client_id = req.body.client_id;
    }
    if (req.body.description !== undefined) updates.description = String(req.body.description || '');
    const oldLines = Array.isArray(inv.lines) && inv.lines.length
      ? inv.lines
      : [{ session_id: inv.session_id || null, description: inv.description || '', hours: null, hourly_rate: null, amount_ht: inv.amount_ht }];
    let lines = oldLines;
    if (req.body.lines !== undefined) {
      if (!Array.isArray(req.body.lines) || !req.body.lines.length) return res.status(400).json({ error: 'Au moins une ligne est requise' });
      const oldSessionIds = new Set(oldLines.map(l => l.session_id).filter(Boolean));
      lines = req.body.lines.map(l => {
        const hours = parseFloat(l.hours);
        const rate = parseFloat(l.hourly_rate);
        return {
          // On ne garde un lien de session que s'il existait déjà sur cette facture.
          session_id: l.session_id && oldSessionIds.has(l.session_id) ? l.session_id : null,
          description: String(l.description || '').trim(),
          hours: Number.isFinite(hours) && hours > 0 ? hours : null,
          hourly_rate: Number.isFinite(rate) && rate > 0 ? money(rate) : null,
          amount_ht: money(l.amount_ht),
        };
      });
      if (lines.some(l => l.amount_ht < 0)) return res.status(400).json({ error: 'Montant négatif interdit' });
      // Sessions retirées de la facture : elles redeviennent facturables.
      const keptIds = new Set(lines.map(l => l.session_id).filter(Boolean));
      oldSessionIds.forEach(sid => {
        if (!keptIds.has(sid)) db.get('sessions').find({ id: sid, user_id: uid }).assign({ invoice_id: null, updated_at: updates.updated_at }).write();
      });
      updates.lines = lines;
      updates.session_ids = [...keptIds];
      updates.session_id = updates.session_ids[0] || null;
    }
    const tva = req.body.tva_rate !== undefined ? parseRate(req.body.tva_rate, inv.tva_rate) : inv.tva_rate;
    const ht = money(lines.reduce((s, l) => s + (parseFloat(l.amount_ht) || 0), 0));
    if (ht <= 0) return res.status(400).json({ error: 'Le montant total doit être supérieur à 0' });
    updates.tva_rate = tva;
    updates.amount_ht = ht;
    updates.amount_tva = money(ht * tva / 100);
    updates.amount_ttc = money(ht + updates.amount_tva);
    updates.nf525_hash = crypto.createHash('sha256').update(inv.invoice_number + uid + ht).digest('hex').substring(0, 32);
  }

  if (status !== undefined) updates.status = status;
  if (notes !== undefined) updates.notes = notes;
  if (date_echeance !== undefined) updates.date_echeance = date_echeance;
  if (status === 'payee' && !inv.payment_date) updates.payment_date = new Date().toISOString().split('T')[0];
  db.get('invoices').find({ id: req.params.id, user_id: uid }).assign(updates).write();
  res.json({ message: 'Facture mise à jour', invoice: db.get('invoices').find({ id: req.params.id }).value() });
});

// POST invoice from session (one-click)
router.post('/invoices/from-session/:sessionId', (req, res) => {
  const uid = req.user.id;
  const session = db.get('sessions').find({ id: req.params.sessionId, user_id: uid }).value();
  if (!session) return res.status(404).json({ error: 'Session introuvable' });
  if (session.invoice_id) return res.status(400).json({ error: 'Cette session a déjà une facture' });
  const formation = session.formation_id ? db.get('formations').find({ id: session.formation_id, user_id: uid }).value() : null;
  const ht = formation ? formation.price_ht : 0;
  const tva = invoiceRate(req.user, formation ? formation.tva_rate : undefined);
  const tvaAmt = money(ht * tva / 100);
  const ttc = money(ht + tvaAmt);
  const num = nextInvoiceNumber(uid);
  const hash = crypto.createHash('sha256').update(num + uid + ht).digest('hex').substring(0, 32);
  const now = new Date().toISOString();
  const settings = db.get('settings').find({ user_id: uid }).value();
  const ech = new Date(Date.now() + (settings?.default_payment_terms || 30) * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const desc = `${session.title} — ${session.learners_count} participant(s)`;
  // Créée en brouillon pour pouvoir la vérifier (et la corriger) avant envoi.
  const invoice = { id: uuidv4(), user_id: uid, client_id: session.client_id, session_id: session.id, invoice_number: num, status: 'brouillon', date_emission: now.split('T')[0], date_echeance: ech, amount_ht: ht, tva_rate: tva, amount_tva: tvaAmt, amount_ttc: ttc, description: desc, lines: [{ session_id: session.id, description: desc, hours: null, hourly_rate: null, amount_ht: ht }], payment_date: null, nf525_hash: hash, reminder_count: 0, notes: '', created_at: now, updated_at: now };
  db.get('invoices').push(invoice).write();
  db.get('sessions').find({ id: session.id }).assign({ invoice_id: invoice.id, updated_at: now }).write();
  res.status(201).json({ message: 'Facture générée', invoice });
});

// Monthly invoice proposal — sessions réalisées, non facturées, groupées par client
router.get('/invoices/monthly-proposal', (req, res) => {
  const uid = req.user.id;
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const sessions = db.get('sessions')
    .filter(s => s.user_id === uid && s.status === 'realisee' && !s.invoice_id && s.start_datetime.slice(0, 7) === month)
    .value();

  const groups = {};
  sessions.forEach(s => {
    if (!s.client_id) return;
    if (!groups[s.client_id]) {
      const client = db.get('clients').find({ id: s.client_id, user_id: uid }).value();
      groups[s.client_id] = { client_id: s.client_id, client_name: client ? client.name : '—', hourly_rate: client ? (client.hourly_rate || 0) : 0, lines: [], subtotal_ht: 0 };
    }
    const g = groups[s.client_id];
    const formation = s.formation_id ? db.get('formations').find({ id: s.formation_id, user_id: uid }).value() : null;
    const hours = Math.round(((new Date(s.end_datetime) - new Date(s.start_datetime)) / 3600000) * 100) / 100;
    // Taux horaire du client s'il est renseigné (cas des écoles payées à l'heure),
    // sinon prix forfaitaire de la formation.
    const amount_ht = g.hourly_rate > 0 ? money(hours * g.hourly_rate) : (formation ? formation.price_ht : 0);
    g.lines.push({ session_id: s.id, description: s.title, start_datetime: s.start_datetime, hours, hourly_rate: g.hourly_rate || null, amount_ht });
    g.subtotal_ht = money(g.subtotal_ht + amount_ht);
  });

  res.json({ month, groups: Object.values(groups) });
});

// Monthly invoice generation — one consolidated invoice per client group
router.post('/invoices/monthly-generate', (req, res) => {
  const uid = req.user.id;
  const { groups } = req.body;
  if (!Array.isArray(groups) || !groups.length) return res.status(400).json({ error: 'Aucun groupe à facturer' });

  const settings = db.get('settings').find({ user_id: uid }).value();
  const created = [];

  groups.forEach(g => {
    if (!g.client_id || !Array.isArray(g.lines) || !g.lines.length) return;
    if (!ownsRecord('clients', g.client_id, uid)) return;
    const sessionIdsRaw = g.lines.map(l => l.session_id).filter(Boolean);
    // Ne rattache que les sessions qui appartiennent bien à l'utilisateur —
    // sinon un id de session d'un autre formateur pourrait se voir attribuer
    // un invoice_id qui n'est pas le sien.
    const ownedSessionIds = new Set(sessionIdsRaw.filter(sid => ownsRecord('sessions', sid, uid)));
    const lines = g.lines.filter(l => !l.session_id || ownedSessionIds.has(l.session_id));
    if (!lines.length) return;
    const ht = money(lines.reduce((s, l) => s + (parseFloat(l.amount_ht) || 0), 0));
    // Taux de la formation de la première session (une facture = un seul taux).
    const firstSession = sessionIdsRaw.length ? db.get('sessions').find({ id: sessionIdsRaw[0], user_id: uid }).value() : null;
    const firstFormation = firstSession && firstSession.formation_id ? db.get('formations').find({ id: firstSession.formation_id, user_id: uid }).value() : null;
    const tva = invoiceRate(req.user, firstFormation ? firstFormation.tva_rate : undefined);
    const tvaAmt = money(ht * tva / 100);
    const ttc = money(ht + tvaAmt);
    const num = nextInvoiceNumber(uid);
    const hash = crypto.createHash('sha256').update(num + uid + ht).digest('hex').substring(0, 32);
    const now = new Date().toISOString();
    const ech = new Date(Date.now() + (settings?.default_payment_terms || 30) * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const sessionIds = [...ownedSessionIds];
    const invoice = {
      id: uuidv4(), user_id: uid, client_id: g.client_id, session_id: sessionIds[0] || null, session_ids: sessionIds,
      invoice_number: num, status: 'brouillon', date_emission: now.split('T')[0], date_echeance: ech,
      amount_ht: ht, tva_rate: tva, amount_tva: tvaAmt, amount_ttc: ttc,
      description: `Facturation mensuelle — ${lines.length} session(s)`,
      lines: lines.map(l => ({ session_id: l.session_id, description: l.description, hours: parseFloat(l.hours) || null, hourly_rate: parseHourly(l.hourly_rate) || null, amount_ht: money(l.amount_ht) })),
      payment_date: null, nf525_hash: hash, reminder_count: 0, notes: '', created_at: now, updated_at: now,
    };
    db.get('invoices').push(invoice).write();
    sessionIds.forEach(sid => db.get('sessions').find({ id: sid, user_id: uid }).assign({ invoice_id: invoice.id, updated_at: now }).write());
    created.push(invoice);
  });

  res.status(201).json({ message: `${created.length} facture(s) générée(s)`, invoices: created });
});

// ===== QUALIOPI =====
router.get('/qualiopi', (req, res) => {
  const evidences = db.get('qualiopi').filter({ user_id: req.user.id }).orderBy(['criterion', 'evidence_date'], ['asc', 'desc']).value();
  const bycriterion = [1,2,3,4,5,6,7].map(n => ({ criterion: n, count: evidences.filter(e => e.criterion === n).length, items: evidences.filter(e => e.criterion === n) }));
  const score = Math.round((evidences.length / 14) * 100);
  res.json({ evidences, by_criterion: bycriterion, score: Math.min(score, 100), total: evidences.length });
});

router.post('/qualiopi', (req, res) => {
  const { criterion, title, description, evidence_date, sub_criterion, session_id } = req.body;
  if (!criterion || !title) return res.status(400).json({ error: 'Critère et titre requis' });
  if (!ownsRecord('sessions', session_id, req.user.id)) return res.status(400).json({ error: 'Session introuvable' });
  const e = { id: uuidv4(), user_id: req.user.id, criterion: parseInt(criterion), sub_criterion: sub_criterion||'', title, description: description||'', file_name: '', evidence_date: evidence_date || new Date().toISOString().split('T')[0], session_id: session_id||null, created_at: new Date().toISOString() };
  db.get('qualiopi').push(e).write();
  res.status(201).json({ message: 'Preuve ajoutée', evidence: e });
});

router.delete('/qualiopi/:id', (req, res) => {
  const e = db.get('qualiopi').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!e) return res.status(404).json({ error: 'Preuve introuvable' });
  db.get('qualiopi').remove({ id: req.params.id }).write();
  res.json({ message: 'Preuve supprimée' });
});

// ===== LEARNERS =====
router.get('/learners', (req, res) => res.json({ learners: db.get('learners').filter({ user_id: req.user.id }).value() }));

router.post('/learners', (req, res) => {
  const { first_name, last_name, email, phone, client_id } = req.body;
  if (!first_name || !last_name) return res.status(400).json({ error: 'Prénom et nom requis' });
  if (!ownsRecord('clients', client_id, req.user.id)) return res.status(400).json({ error: 'Client introuvable' });
  const l = { id: uuidv4(), user_id: req.user.id, client_id: client_id||null, first_name, last_name, email: email||'', phone: phone||'', status: 'actif', created_at: new Date().toISOString() };
  db.get('learners').push(l).write();
  res.status(201).json({ message: 'Apprenant créé', learner: l });
});

// ===== BPF =====
router.get('/bpf', (req, res) => {
  const uid = req.user.id;
  const year = parseInt(req.query.year) || new Date().getFullYear() - 1;
  const start = `${year}-01-01`, end = `${year}-12-31`;
  const sessions = db.get('sessions').filter(s => s.user_id === uid && s.status === 'realisee' && s.start_datetime >= start && s.start_datetime <= end+'T23:59:59').value();
  const invoices = db.get('invoices').filter(i => i.user_id === uid && i.status === 'payee' && i.date_emission >= start && i.date_emission <= end).value();
  const totalHours = sessions.reduce((s,sess) => { const diff = (new Date(sess.end_datetime) - new Date(sess.start_datetime)) / 3600000; return s + diff; }, 0);
  const caTotal = invoices.reduce((s,i) => s + i.amount_ttc, 0);
  const clientIds = [...new Set(invoices.map(i => i.client_id))];
  res.json({ year, sessions_count: sessions.length, total_hours: Math.round(totalHours * 10) / 10, learners_count: sessions.reduce((s,sess) => s + (sess.learners_count||0), 0), ca_total: caTotal, clients_count: clientIds.length, sessions, invoices });
});

// ===== NOTIFICATIONS =====
router.get('/notifications', (req, res) => {
  const notifs = db.get('notifications').filter({ user_id: req.user.id }).orderBy(['created_at'], ['desc']).value();
  res.json({ notifications: notifs, unread: notifs.filter(n => !n.is_read).length });
});

router.put('/notifications/:id/read', (req, res) => {
  db.get('notifications').find({ id: req.params.id, user_id: req.user.id }).assign({ is_read: true }).write();
  res.json({ message: 'OK' });
});

router.put('/notifications/read-all', (req, res) => {
  db.get('notifications').filter({ user_id: req.user.id }).each(n => { n.is_read = true; }).write();
  res.json({ message: 'Toutes lues' });
});

// ===== SETTINGS =====
router.get('/settings', (req, res) => {
  const uid = req.user.id;
  const user = db.get('users').find({ id: uid }).value();
  const settings = db.get('settings').find({ user_id: uid }).value() || {};
  const { password_hash, mfa_secret, ...safeUser } = user;
  res.json({ user: safeUser, settings: { ...settings, bank_iban: cryptoLib.decrypt(settings.bank_iban) || '', bank_bic: cryptoLib.decrypt(settings.bank_bic) || '' } });
});

router.put('/settings', (req, res) => {
  const uid = req.user.id;
  const { first_name, last_name, phone, siret, tva_number, tva_exempt, address, city, postal_code, invoice_prefix, default_payment_terms, bank_iban, bank_bic, notif_invoice_reminder, notif_session_reminder, notif_email } = req.body;
  const now = new Date().toISOString();
  // Avant : le régime de TVA n'était enregistré que si nom, téléphone ou SIRET
  // étaient envoyés en même temps.
  const exemptFlag = tva_exempt === undefined ? undefined : (tva_exempt === true || tva_exempt === 'true' || tva_exempt === '1');
  if (first_name || last_name || phone || siret || exemptFlag !== undefined) {
    db.get('users').find({ id: uid }).assign({ ...(first_name && { first_name }), ...(last_name && { last_name }), ...(phone !== undefined && { phone }), ...(siret !== undefined && { siret }), ...(tva_number !== undefined && { tva_number }), ...(exemptFlag !== undefined && { tva_exempt: exemptFlag }), ...(address !== undefined && { address }), ...(city !== undefined && { city }), ...(postal_code !== undefined && { postal_code }), updated_at: now }).write();
  }
  const encIban = bank_iban !== undefined ? cryptoLib.encrypt(bank_iban) : undefined;
  const encBic = bank_bic !== undefined ? cryptoLib.encrypt(bank_bic) : undefined;
  const existingSettings = db.get('settings').find({ user_id: uid }).value();
  if (existingSettings) {
    db.get('settings').find({ user_id: uid }).assign({ ...(invoice_prefix !== undefined && { invoice_prefix }), ...(default_payment_terms !== undefined && { default_payment_terms: parseInt(default_payment_terms) }), ...(encIban !== undefined && { bank_iban: encIban }), ...(encBic !== undefined && { bank_bic: encBic }), ...(notif_invoice_reminder !== undefined && { notif_invoice_reminder }), ...(notif_session_reminder !== undefined && { notif_session_reminder }), ...(notif_email !== undefined && { notif_email }), updated_at: now }).write();
  } else {
    db.get('settings').push({ user_id: uid, invoice_prefix: invoice_prefix||'FP', default_payment_terms: parseInt(default_payment_terms)||30, bank_iban: encIban||'', bank_bic: encBic||'', notif_invoice_reminder: true, notif_session_reminder: true, notif_email: true, created_at: now, updated_at: now }).write();
  }
  res.json({ message: 'Paramètres sauvegardés' });
});

// ===== AUDIT LOG (admin) =====
router.get('/audit', (req, res) => {
  const logs = db.get('audit_log').filter({ user_id: req.user.id }).orderBy(['created_at'], ['desc']).take(50).value();
  res.json({ logs });
});

module.exports = router;
