'use strict';
/**
 * Chiffre au repos les secrets encore stockés en clair (audit du 3 déc. 2026, point S4), une fois ARRIMO_MFA_ENCRYPTION_KEY réglée :
 * secrets de double authentification, secrets Arrimo Connect, secrets de webhooks, contenus de remise non récupérés.
 * Idempotent : une valeur déjà chiffrée (enc:v1:) n'est pas touchée. N'affiche jamais de secret, seulement des nombres.
 *   ARRIMO_MFA_ENCRYPTION_KEY=… DATABASE_URL=… node db/chiffrer-secrets.js
 */
const { creerPool, transaction } = require('../src/db');
const { chiffrerSecretMfa, lireSecretMfa } = require('../src/auth');

const CIBLES = [['utilisateurs', 'totp_secret'], ['connecteurs_secours', 'secret'], ['webhooks', 'secret'], ['remises_secrets', 'contenu']];

async function chiffrerSecrets(pool) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(String(process.env.ARRIMO_MFA_ENCRYPTION_KEY || ''))) throw new Error('ARRIMO_MFA_ENCRYPTION_KEY absente ou invalide');
  const bilan = {};
  for (const [table, col] of CIBLES) {
    const existe = (await pool.query('SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2', [table, col])).rowCount;
    if (!existe) { bilan[`${table}.${col}`] = 'absente'; continue; }
    bilan[`${table}.${col}`] = await transaction(pool, async (c) => {
      const lignes = (await c.query(`SELECT id, ${col} AS v FROM ${table} WHERE ${col} IS NOT NULL AND ${col} NOT LIKE 'enc:v1:%' FOR UPDATE`)).rows;
      for (const l of lignes) {
        const chiffre = chiffrerSecretMfa(l.v);
        if (lireSecretMfa(chiffre) !== l.v) throw new Error(`Vérification du chiffrement impossible (${table})`);
        await c.query(`UPDATE ${table} SET ${col} = $2 WHERE id = $1`, [l.id, chiffre]);
      }
      return lignes.length;
    });
  }
  return bilan;
}
module.exports = { chiffrerSecrets };

if (require.main === module) {
  const pool = creerPool(process.env.DATABASE_URL);
  chiffrerSecrets(pool).then((b) => { console.log('Secrets chiffrés :', JSON.stringify(b)); return pool.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
