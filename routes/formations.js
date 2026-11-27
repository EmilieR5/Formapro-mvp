const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { randomUUID: uuidv4 } = require('crypto');
const { db } = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'fp_jwt_dev_secret_change_in_production_2026';

function auth(req, res, next) {
  const token = (req.cookies && req.cookies.access_token) || (req.headers.authorization||'').replace('Bearer ','');
  if (!token) return res.status(401).json({ error: 'Authentification requise' });
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = db.get('users').find({ id: decoded.sub, is_active: true }).value();
    if (!req.user) return res.status(401).json({ error: 'Introuvable' });
    next();
  } catch { res.status(401).json({ error: 'TOKEN_EXPIRED' }); }
}
router.use(auth);

// Taux de TVA : accepte 0 (formation exonérée).
function parseRate(value, fallback) {
  const n = parseFloat(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : fallback;
}

router.get('/', (req, res) => {
  res.json({ formations: db.get('formations').filter({ user_id: req.user.id, is_active: true }).value() });
});

router.post('/', (req, res) => {
  const { title, description, duration_hours, price_ht, tva_rate, type, category } = req.body;
  if (!title) return res.status(400).json({ error: 'Titre requis' });
  const f = { id: uuidv4(), user_id: req.user.id, title, description: description||'', duration_hours: parseFloat(duration_hours)||0, price_ht: parseFloat(price_ht)||0, tva_rate: parseRate(tva_rate, req.user.tva_exempt ? 0 : 20), type: type||'presentiel', category: category||'', is_active: true, created_at: new Date().toISOString() };
  db.get('formations').push(f).write();
  res.status(201).json({ message: 'Formation créée', formation: f });
});

router.put('/:id', (req, res) => {
  const f = db.get('formations').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!f) return res.status(404).json({ error: 'Formation introuvable' });
  const updates = { ...req.body, updated_at: new Date().toISOString() };
  if (updates.tva_rate !== undefined) updates.tva_rate = parseRate(updates.tva_rate, f.tva_rate);
  db.get('formations').find({ id: req.params.id }).assign(updates).write();
  res.json({ message: 'Formation mise à jour' });
});

router.delete('/:id', (req, res) => {
  const f = db.get('formations').find({ id: req.params.id, user_id: req.user.id }).value();
  if (!f) return res.status(404).json({ error: 'Formation introuvable' });
  db.get('formations').find({ id: req.params.id }).assign({ is_active: false }).write();
  res.json({ message: 'Formation archivée' });
});

module.exports = router;
