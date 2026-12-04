'use strict';
/**
 * Arrimo Passerelle (cahier ultime du 4 déc. 2026, §12) : coordonner avec des organisations connectées ET non connectées.
 * - Mode 1, autonome : fiche de liaison, consignation des communications reçues, suivi manuel (src/parcours-autonomes.js).
 * - Mode 2, accès externe sécurisé (ce fichier) : un partenaire précis consulte ou transmet le strict nécessaire pour UNE demande.
 *     · lien nominatif : jeton aléatoire de 256 bits placé après « # » (fragment jamais envoyé au serveur, absent des journaux Nginx),
 *       transmis ensuite dans l'en-tête X-Passerelle ; conservé haché ;
 *     · authentification du destinataire : code à 6 chiffres communiqué par un AUTRE canal (téléphone) ; 5 erreurs = accès verrouillé ;
 *     · durée de validité (72 h au plus), nombre d'ouvertures limité, révocation immédiate, journal de chaque tentative ;
 *     · aucune donnée sensible dans l'adresse ; aucune identité hors démonstration/recette ; aucun lien public.
 * - Mode 3, intégration : Arrimo Connect (src/connect.js, HL7 v2, FHIR) ; aucune intégration n'est déclarée opérationnelle sans test réel.
 */
const crypto = require('node:crypto');
const { ErreurHttp, transaction } = require('./db');
const K = require('./continuite-commun');
const EV = require('./evenements-metier');

const DUREE_MAX_H = 72; const ECHECS_MAX = 5;
const h = (s) => crypto.createHash('sha256').update(s).digest('hex');
const egal = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const ipEmpreinte = (ip) => (ip ? h(`arrimo-ip|${ip}`).slice(0, 16) : null);

async function objetDe(db, objet, id) {
  if (objet === 'parcours') return (await db.query('SELECT id, etablissement_id, numero, statut FROM parcours_hospitaliers WHERE id = $1', [id])).rows[0];
  if (objet === 'intervention') return (await db.query('SELECT id, etablissement_id, numero, statut, partenaire_organisation_id, partenaire_etablissement_id FROM interventions WHERE id = $1', [id])).rows[0];
  return null;
}
async function creer(pool, u, b = {}) {
  if (!['parcours', 'intervention'].includes(b.objet)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'objet' });
  const o = await objetDe(pool, b.objet, K.entier(b.objet_id));
  if (!o) throw new ErreurHttp(404, 'objet_introuvable');
  const e = await K.etabMilieu(pool, u, o.etablissement_id, { module: 'passerelle', roles: K.SOIGNER });
  if (['clos', 'annule', 'confirmee', 'annulee'].includes(o.statut)) throw new ErreurHttp(409, 'objet_clos');
  if (b.objet === 'intervention' && (o.partenaire_organisation_id || o.partenaire_etablissement_id)) throw new ErreurHttp(409, 'partenaire_deja_connecte');
  const nom = K.texte(b.destinataire_nom, 120); const org = K.texte(b.destinataire_organisation, 120);
  if (!nom || nom.length < 2 || !org || org.length < 2) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'destinataire' });
  const droits = [...new Set([].concat(b.droits || ['consulter']))];
  if (droits.some((d) => !['consulter', 'repondre'].includes(d))) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'droits' });
  if (!droits.includes('consulter')) droits.unshift('consulter');
  const duree = Number(b.duree_h ?? 24); if (!Number.isInteger(duree) || duree < 1 || duree > DUREE_MAX_H) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'duree_h' });
  const jeton = crypto.randomBytes(32).toString('base64url');
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  return transaction(pool, async (c) => {
    const a = (await c.query(`INSERT INTO passerelle_acces (etablissement_id, objet, objet_id, destinataire_nom, destinataire_organisation, jeton_hash, code_hash, droits, expire_le, max_utilisations, cree_par)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + make_interval(hours => $9), $10, $11) RETURNING id, expire_le, droits, max_utilisations`,
    [e.id, b.objet, o.id, nom, org, h(jeton), h(`${jeton}|${code}`), droits, duree, Math.min(Math.max(Number(b.max_utilisations) || 30, 1), 200), u.id])).rows[0];
    await K.journal(c, e.id, u, 'Accès Passerelle créé', `${o.numero} · accès n° ${a.id} · ${duree} h · ${droits.join('+')}`);
    await EV.emettre(c, { type: 'ExternalAccessGranted', objet: 'passerelle', objet_id: a.id, etablissement_id: e.id, par: u.id, charge: { numero: o.numero, objet: b.objet } });
    // Le lien et le code ne sont montrés qu'une fois ; ils ne sont jamais conservés en clair
    return { ...a, lien: `/passerelle#${jeton}`, code, consigne: 'Transmettez le lien et le code par deux canaux différents (par exemple le lien par courriel, le code par téléphone).' };
  });
}
async function revoquer(pool, u, id) {
  const a = (await pool.query('SELECT * FROM passerelle_acces WHERE id = $1', [K.entier(id)])).rows[0];
  if (!a) throw new ErreurHttp(404, 'objet_introuvable');
  await K.etabMilieu(pool, u, a.etablissement_id, { module: 'passerelle', roles: K.SOIGNER });
  return transaction(pool, async (c) => {
    const r = (await c.query('UPDATE passerelle_acces SET revoque_le = COALESCE(revoque_le, now()), revoque_par = COALESCE(revoque_par, $2) WHERE id = $1 RETURNING id, revoque_le', [a.id, u.id])).rows[0];
    await K.journal(c, a.etablissement_id, u, 'Accès Passerelle révoqué', `accès n° ${a.id}`);
    await EV.emettre(c, { type: 'ExternalAccessRevoked', objet: 'passerelle', objet_id: a.id, etablissement_id: a.etablissement_id, par: u.id, charge: {} });
    return r;
  });
}

/** Contrôle d'un accès externe (sans session) : jeton, code, validité, révocation, utilisations, verrouillage ; chaque tentative est journalisée. */
async function controler(pool, jeton, code, ip, action) {
  const j = String(jeton || '');
  const refus = async (aId, raison) => {
    await pool.query("INSERT INTO passerelle_journal (acces_id, action, resultat, ip_empreinte) VALUES ($1, $2, 'refuse', $3)", [aId, `${action}:${raison}`, ipEmpreinte(ip)]);
    throw new ErreurHttp(raison === 'code' ? 401 : 403, raison === 'code' ? 'passerelle_code_incorrect' : 'passerelle_acces_invalide');
  };
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(j)) await refus(null, 'jeton');
  const a = (await pool.query('SELECT * FROM passerelle_acces WHERE jeton_hash = $1', [h(j)])).rows[0];
  if (!a) await refus(null, 'jeton');
  if (a.revoque_le || new Date(a.expire_le) <= new Date() || a.echecs >= ECHECS_MAX || a.utilisations >= a.max_utilisations) await refus(a.id, 'expire');
  if (!/^\d{6}$/.test(String(code || '')) || !egal(h(`${j}|${code}`), a.code_hash)) {
    await pool.query('UPDATE passerelle_acces SET echecs = echecs + 1 WHERE id = $1', [a.id]);
    await refus(a.id, 'code');
  }
  await pool.query('UPDATE passerelle_acces SET utilisations = utilisations + 1, derniere_utilisation_le = now() WHERE id = $1', [a.id]);
  await pool.query("INSERT INTO passerelle_journal (acces_id, action, resultat, ip_empreinte) VALUES ($1, $2, 'ok', $3)", [a.id, action, ipEmpreinte(ip)]);
  return a;
}
/** Utilisateur technique de l'établissement émetteur pour enregistrer une réponse externe (droits réduits ; l'auteur réel est l'accès). */
const auteurPasserelle = (a) => ({ id: null, role: 'coordonnateur', etabs: [a.etablissement_id], langue: 'fr', passerelle: a.id });

async function ouvrir(pool, jeton, b = {}, ip = null) {
  const a = await controler(pool, jeton, b.code, ip, 'consulter');
  const e = (await pool.query('SELECT nom, ville FROM etablissements WHERE id = $1', [a.etablissement_id])).rows[0];
  const base = { acces: { destinataire: a.destinataire_nom, organisation: a.destinataire_organisation, droits: a.droits, expire_le: a.expire_le }, emetteur: e };
  if (a.objet === 'parcours') {
    const PA = require('./parcours-autonomes');
    const p = (await pool.query('SELECT * FROM parcours_hospitaliers WHERE id = $1', [a.objet_id])).rows[0];
    const liaison = await PA.ficheLiaison(pool, auteurPasserelle(a), p.id).catch(() => null);
    const infos = (await pool.query('SELECT etape, niveau, source, survenu_le FROM parcours_informations WHERE parcours_id = $1 ORDER BY survenu_le DESC, id DESC LIMIT 10', [p.id])).rows;
    return { ...base, objet: 'parcours', parcours: { numero: p.numero, etape: p.etape, statut: p.statut, retour_prevu_le: p.retour_prevu_le }, fiche_liaison: liaison, informations: infos,
      reponses_possibles: a.droits.includes('repondre') && p.statut === 'ouvert'
        ? ['arrivee_urgences', 'hospitalisation', 'retour_annonce'].filter((x) => PA.ETAPES.indexOf(x) > PA.ETAPES.indexOf(p.etape)).concat('information') : [] };
  }
  const i = (await pool.query('SELECT i.*, e.nom AS etablissement_nom, e.ville FROM interventions i JOIN etablissements e ON e.id = i.etablissement_id WHERE i.id = $1', [a.objet_id])).rows[0];
  const IV = require('./interventions');
  const poss = { demandee: ['accepter', 'refuser'], transmise: ['accepter', 'refuser'], recue: ['accepter', 'refuser'], acceptee: ['planifier', 'realiser', 'non_realiser'],
    planifiee: ['planifier', 'realiser', 'non_realiser'], en_cours: ['realiser', 'non_realiser'] }[i.statut] || [];
  return { ...base, objet: 'intervention', intervention: IV.vuePartenaire(i), reponses_possibles: a.droits.includes('repondre') ? poss : [], motifs: IV.MOTIFS };
}
/** Réponse d'un partenaire non connecté : enregistrée « déclarée », source « passerelle », attribuée à l'accès nominatif. */
async function repondre(pool, jeton, b = {}, ip = null) {
  const a = await controler(pool, jeton, b.code, ip, `repondre:${String(b.reponse || '').slice(0, 30)}`);
  if (!a.droits.includes('repondre')) throw new ErreurHttp(403, 'passerelle_lecture_seule');
  const auteur = auteurPasserelle(a);
  const detail = `Transmis par ${a.destinataire_nom} (${a.destinataire_organisation}) via Arrimo Passerelle`;
  if (a.objet === 'parcours') {
    const PA = require('./parcours-autonomes');
    if (b.reponse === 'information') {
      const contenu = K.texte(b.contenu, 500); if (!contenu) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'contenu' });
      return PA.informer(pool, auteur, a.objet_id, { niveau: 'declare', source: 'passerelle', source_detail: detail.slice(0, 120), contenu, _passerelle: a.id });
    }
    if (!['arrivee_urgences', 'hospitalisation', 'retour_annonce'].includes(b.reponse)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'reponse' });
    return PA.avancer(pool, auteur, a.objet_id, { etape: b.reponse, niveau: 'declare', source: 'passerelle', source_detail: detail.slice(0, 120), contenu: K.texte(b.contenu, 500),
      retour_prevu_le: b.retour_prevu_le, survenu_le: b.survenu_le, _passerelle: a.id });
  }
  // Intervention d'un partenaire non connecté : mêmes transitions que dans l'application, même historique
  const IV = require('./interventions');
  const t = IV.TRANSITIONS[b.reponse];
  if (!t || !['accepter', 'refuser', 'planifier', 'realiser', 'non_realiser'].includes(b.reponse)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'reponse' });
  if (t.motif && !IV.MOTIFS.includes(b.motif)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'motif' });
  const prevue = b.reponse === 'planifier' ? K.date(b.prevue_le, 'prevue_le') : null;
  if (b.reponse === 'planifier' && !prevue) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'prevue_le' });
  const res = await transaction(pool, async (c) => {
    const i = (await c.query('SELECT * FROM interventions WHERE id = $1 FOR UPDATE', [a.objet_id])).rows[0];
    if (i.statut === t.vers && b.reponse !== 'planifier') return { i, evs: [] };
    if (!t.de.includes(i.statut)) throw new ErreurHttp(409, 'intervention_statut_incompatible', { statut: i.statut });
    const n = (await c.query(`UPDATE interventions SET statut = $2, motif = COALESCE($3, motif), prevue_le = COALESCE($4, prevue_le), realisee_le = CASE WHEN $2 = 'realisee' THEN now() ELSE realisee_le END,
      version = version + 1, modifie_le = now() WHERE id = $1 RETURNING *`, [i.id, t.vers, b.motif || null, prevue])).rows[0];
    await c.query('INSERT INTO intervention_historique (intervention_id, de, vers, motif, commentaire, par_organisation) VALUES ($1, $2, $3, $4, $5, $6)',
      [i.id, i.statut, t.vers, b.motif || null, 'Réponse déclarée via Arrimo Passerelle', a.destinataire_organisation]);
    const essentiels = t.vers === 'non_realisee' || t.vers === 'refusee' ? [['taches', (cc) => K.tache(cc, i.etablissement_id, null, { type: 'relance',
      titre: `Vérifier et réaffecter l’intervention ${i.numero} (réponse du partenaire via la Passerelle)`, resident_id: i.resident_id, assigne_role: 'coordonnateur',
      echeance: new Date(Date.now() + 2 * 3600000), origine_type: 'intervention', origine_id: i.id })]] : [];
    const ev = t.ev ? await EV.emettre(c, { type: t.ev, cle: `intervention:${i.id}:${t.vers}:${n.version}`, objet: 'intervention', objet_id: i.id, resident_id: i.resident_id,
      etablissement_id: i.etablissement_id, niveau: 'declare', source: 'passerelle', charge: { numero: i.numero, resident_ref: i.resident_ref, motif: b.motif || null } }, essentiels) : null;
    await K.journal(c, i.etablissement_id, null, 'Intervention (Passerelle)', `${i.numero} · ${i.statut} → ${t.vers} · accès n° ${a.id}`);
    return { i: n, evs: ev ? [ev.evenement] : [] };
  });
  await EV.diffuser(pool, res.evs);
  return IV.vuePartenaire(res.i);
}
async function journalAcces(pool, u, id) {
  const a = (await pool.query('SELECT * FROM passerelle_acces WHERE id = $1', [K.entier(id)])).rows[0];
  if (!a) throw new ErreurHttp(404, 'objet_introuvable');
  await K.etabMilieu(pool, u, a.etablissement_id, { module: 'passerelle', roles: K.SOIGNER });
  const j = (await pool.query('SELECT action, resultat, le FROM passerelle_journal WHERE acces_id = $1 ORDER BY le DESC LIMIT 200', [a.id])).rows;
  const { jeton_hash, code_hash, ...visible } = a;
  return { acces: visible, journal: j };
}

module.exports = { creer, revoquer, ouvrir, repondre, controler, journalAcces, DUREE_MAX_H };
