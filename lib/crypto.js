// Chiffrement au repos pour les champs sensibles (jetons OAuth calendrier,
// coordonnées bancaires) — AES-256-GCM, sans dépendance supplémentaire.
// ENCRYPTION_KEY peut être une chaîne aléatoire de longueur quelconque (ex:
// générée par l'hébergeur) : on en dérive une clé de 32 octets via SHA-256.
const crypto = require('crypto');

const KEY = process.env.ENCRYPTION_KEY
  ? crypto.createHash('sha256').update(process.env.ENCRYPTION_KEY).digest()
  : null;

const PREFIX = 'enc:';

function encrypt(plaintext) {
  if (!KEY || plaintext === null || plaintext === undefined || plaintext === '') return plaintext;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, enc]).toString('base64');
}

function decrypt(value) {
  if (!KEY || typeof value !== 'string' || !value.startsWith(PREFIX)) return value;
  try {
    const buf = Buffer.from(value.slice(PREFIX.length), 'base64');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const data = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch (e) {
    console.error('[crypto] Déchiffrement échoué:', e.message);
    return null;
  }
}

module.exports = { encrypt, decrypt, enabled: !!KEY };
