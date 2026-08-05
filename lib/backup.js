// Sauvegarde/restauration du fichier de données lowdb via Supabase.
// Nécessaire sur les hébergeurs sans disque persistant (ex: Render free tier) :
// au démarrage on restaure la dernière sauvegarde, et à chaque écriture locale
// on pousse une copie en arrière-plan (debounced) sans bloquer les requêtes.
const fs = require('fs');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const TABLE = 'formapro_backup';
const ROW_ID = 'main';
const DEBOUNCE_MS = 3000;

const enabled = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

let pushTimer = null;
let latestData = null;

async function hydrate(dbPath) {
  if (!enabled) return;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?id=eq.${ROW_ID}&select=data`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    });
    if (!res.ok) { console.error('[backup] Restauration: réponse non-OK', res.status); return; }
    const rows = await res.json();
    if (rows[0] && rows[0].data) {
      fs.writeFileSync(dbPath, JSON.stringify(rows[0].data, null, 2));
      console.log('[backup] Données restaurées depuis Supabase');
    } else {
      console.log('[backup] Aucune sauvegarde distante — démarrage avec les données locales');
    }
  } catch (e) {
    console.error('[backup] Restauration échouée:', e.message);
  }
}

function schedulePush(data) {
  if (!enabled) return;
  latestData = data;
  if (pushTimer) return;
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    const payload = latestData;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({ id: ROW_ID, data: payload, updated_at: new Date().toISOString() }),
      });
      if (!res.ok) console.error('[backup] Sauvegarde: réponse non-OK', res.status, await res.text());
    } catch (e) {
      console.error('[backup] Sauvegarde échouée:', e.message);
    }
  }, DEBOUNCE_MS);
}

module.exports = { hydrate, schedulePush, enabled };
