'use strict';
/**
 * Arrimo Network (addendum du 4 déc. 2026) : coordination multiorganisation.
 * - Réseaux de coordination : un établissement fonctionne seul OU rejoint plusieurs réseaux autorisés (groupe privé, territoire, région,
 *   province, réseau thématique). Configurés depuis Arrimo SH uniquement.
 * - Conventions de partage : relation explicite entre deux organisations, services couverts (parcours, interventions, transferts,
 *   messagerie, bourse, événements), niveau (référence seulement, ou fiche de liaison minimale), période. Sans convention active,
 *   aucune information ne traverse la frontière de l'établissement (sauf l'accès Passerelle nominatif, créé au cas par cas).
 * - Messagerie interétablissements : entre deux organisations sous convention « messagerie » ; numéros de dossier seulement.
 * - Réconciliation des identités : empreinte HMAC (nom, prénom, date de naissance) ; jamais le nom en clair entre organisations ;
 *   le lien entre deux dossiers est confirmé par une personne et tracé (identites_liens).
 * - Annuaire régional : établissements et organisations partenaires visibles (nom, type, ville, région, réseaux), jamais de résident.
 */
const crypto = require('node:crypto');
const { ErreurHttp, transaction } = require('./db');
const { exigerEtablissement } = require('./auth');

const SERVICES = ['parcours', 'interventions', 'transferts', 'messagerie', 'bourse', 'evenements'];
const TYPES_RESEAU = ['groupe_prive', 'territorial', 'regional', 'provincial', 'thematique'];
const RESPONSABLES = ['coordonnateur', 'admin_etab', 'gestionnaire'];
const entier = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const texte = (v, max) => { const t = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max); return t || null; };

/* ---------------------------------------------------------------- conventions */
/** Convention active entre un établissement et un partenaire (établissement ou organisation), dans un sens ou dans l'autre, pour un service. */
async function conventionActive(db, etabId, partenaire, service) {
  const { etablissement_id: pe = null, organisation_id: po = null } = partenaire || {};
  if (!pe && !po) return null;
  const r = (await db.query(`SELECT * FROM conventions_partage WHERE statut = 'active' AND debut <= current_date AND (fin IS NULL OR fin >= current_date)
      AND $4 = ANY(services) AND (
        (etablissement_id = $1 AND (partenaire_etablissement_id = $2 OR partenaire_organisation_id = $3))
        OR ($2::int IS NOT NULL AND etablissement_id = $2 AND partenaire_etablissement_id = $1))
      ORDER BY id LIMIT 1`, [etabId, pe, po, service])).rows[0];
  return r || null;
}
async function exigerConvention(db, etabId, partenaire, service) {
  const c = await conventionActive(db, etabId, partenaire, service);
  if (!c) throw new ErreurHttp(403, 'convention_absente', { service });
  return c;
}
/** Établissements partenaires à prévenir d'un événement (convention « evenements » active) : identifiants seulement. */
async function partenairesNotifies(db, ev) {
  const pe = Number(ev.charge?.partenaire_etablissement_id) || null;
  if (!pe || !ev.etablissement_id || pe === ev.etablissement_id) return [];
  return (await conventionActive(db, ev.etablissement_id, { etablissement_id: pe }, 'evenements')) ? [pe] : [];
}

/* ---------------------------------------------------------------- annuaire et réseaux (lecture) */
async function annuaire(pool, u, q = {}) {
  const id = entier(q.etablissement_id); if (!id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'etablissement_id' });
  exigerEtablissement(u, id);
  const e = (await pool.query('SELECT id, region_id, groupe_id FROM etablissements WHERE id = $1', [id])).rows[0];
  if (!e) throw new ErreurHttp(404, 'etab_introuvable');
  const reseaux = (await pool.query(`SELECT r.id, r.code, r.nom, r.type, m.statut FROM reseau_membres m JOIN reseaux_coordination r ON r.id = m.reseau_id
    WHERE m.etablissement_id = $1 AND r.actif ORDER BY r.nom`, [id])).rows;
  const ids = reseaux.filter((r) => r.statut === 'actif').map((r) => r.id);
  // Membres des réseaux actifs + établissements de la même région (annuaire régional) : nom, type, ville seulement
  const etabs = (await pool.query(`SELECT e.id, e.nom, e.ville, e.type_etablissement, e.type_local_code, rg.nom AS region,
      COALESCE((SELECT array_agg(DISTINCT r.nom) FROM reseau_membres m JOIN reseaux_coordination r ON r.id = m.reseau_id WHERE m.etablissement_id = e.id AND m.reseau_id = ANY($2) AND m.statut = 'actif'), '{}') AS reseaux_communs
    FROM etablissements e LEFT JOIN regions rg ON rg.id = e.region_id
    WHERE e.actif AND e.id <> $1 AND (e.id IN (SELECT etablissement_id FROM reseau_membres WHERE reseau_id = ANY($2) AND statut = 'actif' AND etablissement_id IS NOT NULL)
      OR ($3::int IS NOT NULL AND e.region_id = $3)) ORDER BY e.nom LIMIT 400`, [id, ids, e.region_id])).rows;
  const orgs = (await pool.query(`SELECT o.id, o.nom, o.type, o.profils, rg.nom AS region FROM organisations_secours o LEFT JOIN regions rg ON rg.id = o.region_id
    WHERE o.actif AND (o.id IN (SELECT organisation_id FROM reseau_membres WHERE reseau_id = ANY($1) AND statut = 'actif' AND organisation_id IS NOT NULL)
      OR ($2::int IS NOT NULL AND o.region_id = $2)) ORDER BY o.nom LIMIT 200`, [ids, e.region_id])).rows;
  const conventions = (await pool.query(`SELECT c.id, c.services, c.niveau, c.debut, c.fin, c.statut, c.reseau_id,
      COALESCE(pe.nom, po.nom, ce.nom) AS partenaire, c.partenaire_etablissement_id, c.partenaire_organisation_id, c.etablissement_id
    FROM conventions_partage c LEFT JOIN etablissements pe ON pe.id = c.partenaire_etablissement_id AND c.etablissement_id = $1
    LEFT JOIN organisations_secours po ON po.id = c.partenaire_organisation_id LEFT JOIN etablissements ce ON ce.id = c.etablissement_id AND c.etablissement_id <> $1
    WHERE c.etablissement_id = $1 OR c.partenaire_etablissement_id = $1 ORDER BY c.statut, partenaire`, [id])).rows;
  const marque = (x, cle) => ({ ...x, convention: conventions.find((c) => c.statut === 'active' && (cle === 'e'
    ? (c.partenaire_etablissement_id === x.id || c.etablissement_id === x.id) : c.partenaire_organisation_id === x.id))?.services || null });
  return { reseaux, autonome: !ids.length, etablissements: etabs.map((x) => marque(x, 'e')), organisations: orgs.map((x) => marque(x, 'o')), conventions };
}

/* ---------------------------------------------------------------- administration (console SH seulement) */
async function shReseaux(pool) {
  const reseaux = (await pool.query(`SELECT r.*, (SELECT count(*)::int FROM reseau_membres m WHERE m.reseau_id = r.id AND m.statut = 'actif') AS membres FROM reseaux_coordination r ORDER BY r.nom`)).rows;
  const membres = (await pool.query(`SELECT m.*, e.code AS etab_code, e.nom AS etab_nom, o.code AS org_code, o.nom AS org_nom FROM reseau_membres m
    LEFT JOIN etablissements e ON e.id = m.etablissement_id LEFT JOIN organisations_secours o ON o.id = m.organisation_id ORDER BY m.reseau_id`)).rows;
  const conventions = (await pool.query(`SELECT c.*, e.code AS etab_code, pe.code AS partenaire_etab_code, po.code AS partenaire_org_code FROM conventions_partage c
    JOIN etablissements e ON e.id = c.etablissement_id LEFT JOIN etablissements pe ON pe.id = c.partenaire_etablissement_id LEFT JOIN organisations_secours po ON po.id = c.partenaire_organisation_id ORDER BY c.id`)).rows;
  return { reseaux, membres, conventions, services: SERVICES, types: TYPES_RESEAU };
}
async function shEnregistrerReseau(pool, b = {}) {
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,24}$/.test(code)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'code' });
  const nom = texte(b.nom, 120); if (!nom || nom.length < 2) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'nom' });
  if (!TYPES_RESEAU.includes(b.type)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type' });
  const region = b.region_code ? (await pool.query('SELECT id FROM regions WHERE code = $1', [String(b.region_code)])).rows[0]?.id : null;
  if (b.region_code && !region) throw new ErreurHttp(404, 'region_introuvable');
  const province = b.province ? String(b.province).toUpperCase() : null;
  if (province && !/^[A-Z]{2}(-[A-Z]{2})?$/.test(province)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'province' });
  return (await pool.query(`INSERT INTO reseaux_coordination (code, nom, type, region_id, province, actif) VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (code) DO UPDATE SET nom = EXCLUDED.nom, type = EXCLUDED.type, region_id = EXCLUDED.region_id, province = EXCLUDED.province, actif = EXCLUDED.actif RETURNING *`,
  [code, nom, b.type, region || null, province, b.actif !== false])).rows[0];
}
/** Membre d'un réseau (établissement ou organisation, par code) ; statut actif, invité ou suspendu. Aucune suppression des historiques. */
async function shMembre(pool, b = {}) {
  const r = (await pool.query('SELECT id FROM reseaux_coordination WHERE code = $1', [String(b.reseau_code || '')])).rows[0];
  if (!r) throw new ErreurHttp(404, 'reseau_introuvable');
  if (!['invite', 'actif', 'suspendu'].includes(b.statut || 'actif')) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'statut' });
  const e = b.etablissement_code ? (await pool.query('SELECT id FROM etablissements WHERE code = $1', [String(b.etablissement_code)])).rows[0] : null;
  const o = b.organisation_code ? (await pool.query('SELECT id FROM organisations_secours WHERE code = $1', [String(b.organisation_code)])).rows[0] : null;
  if (!e === !o) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'membre' });
  const conflit = e ? '(reseau_id, etablissement_id) WHERE etablissement_id IS NOT NULL' : '(reseau_id, organisation_id) WHERE organisation_id IS NOT NULL';
  return (await pool.query(`INSERT INTO reseau_membres (reseau_id, etablissement_id, organisation_id, statut) VALUES ($1, $2, $3, $4)
    ON CONFLICT ${conflit} DO UPDATE SET statut = EXCLUDED.statut RETURNING *`, [r.id, e?.id || null, o?.id || null, b.statut || 'actif'])).rows[0];
}
/** Convention de partage (création ou mise à jour par identifiant). Services et niveau explicites ; jamais de partage implicite. */
async function shConvention(pool, b = {}) {
  const services = [...new Set([].concat(b.services || []))];
  if (!services.length || services.some((s) => !SERVICES.includes(s))) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'services' });
  if (!['reference', 'liaison_minimale'].includes(b.niveau || 'reference')) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'niveau' });
  if (!['active', 'suspendue', 'terminee'].includes(b.statut || 'active')) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'statut' });
  const e = (await pool.query('SELECT id FROM etablissements WHERE code = $1', [String(b.etablissement_code || '')])).rows[0];
  if (!e) throw new ErreurHttp(404, 'etab_introuvable');
  const pe = b.partenaire_etablissement_code ? (await pool.query('SELECT id FROM etablissements WHERE code = $1', [String(b.partenaire_etablissement_code)])).rows[0] : null;
  const po = b.partenaire_organisation_code ? (await pool.query('SELECT id FROM organisations_secours WHERE code = $1', [String(b.partenaire_organisation_code)])).rows[0] : null;
  if (!pe === !po || pe?.id === e.id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'partenaire' });
  const reseau = b.reseau_code ? (await pool.query('SELECT id FROM reseaux_coordination WHERE code = $1', [String(b.reseau_code)])).rows[0]?.id : null;
  const vals = [e.id, pe?.id || null, po?.id || null, reseau || null, services, b.niveau || 'reference', b.debut || null, b.fin || null, b.statut || 'active'];
  // Début par défaut : la date du jour de la base (heure locale), jamais la date UTC (une convention créée le soir n'était active que le lendemain)
  if (entier(b.id)) {
    const r = (await pool.query(`UPDATE conventions_partage SET etablissement_id = $2, partenaire_etablissement_id = $3, partenaire_organisation_id = $4, reseau_id = $5, services = $6,
      niveau = $7, debut = COALESCE($8::date, current_date), fin = $9, statut = $10, modifie_le = now() WHERE id = $1 RETURNING *`, [entier(b.id), ...vals])).rows[0];
    if (!r) throw new ErreurHttp(404, 'objet_introuvable');
    return r;
  }
  return (await pool.query(`INSERT INTO conventions_partage (etablissement_id, partenaire_etablissement_id, partenaire_organisation_id, reseau_id, services, niveau, debut, fin, statut)
    VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::date, current_date), $8, $9) RETURNING *`, vals)).rows[0];
}

/** Convention assurée sans doublon (démonstrations rejouables) : une convention active du même couple (dans un sens ou l'autre entre
 *  établissements) est complétée par les services manquants ; sinon elle est créée. */
async function shConventionAssuree(pool, b = {}) {
  const e = (await pool.query('SELECT id FROM etablissements WHERE code = $1', [String(b.etablissement_code || '')])).rows[0];
  const pe = b.partenaire_etablissement_code ? (await pool.query('SELECT id FROM etablissements WHERE code = $1', [String(b.partenaire_etablissement_code)])).rows[0] : null;
  const po = b.partenaire_organisation_code ? (await pool.query('SELECT id FROM organisations_secours WHERE code = $1', [String(b.partenaire_organisation_code)])).rows[0] : null;
  if (!e || (!pe && !po)) return shConvention(pool, b);
  const x = (await pool.query(`SELECT c.*, r.code AS reseau_code FROM conventions_partage c LEFT JOIN reseaux_coordination r ON r.id = c.reseau_id WHERE c.statut = 'active' AND (
      (c.etablissement_id = $1 AND (c.partenaire_etablissement_id = $2 OR c.partenaire_organisation_id = $3)) OR ($2::int IS NOT NULL AND c.etablissement_id = $2 AND c.partenaire_etablissement_id = $1))
    ORDER BY c.id LIMIT 1`, [e.id, pe?.id || null, po?.id || null])).rows[0];
  if (!x) return shConvention(pool, b);
  const manque = [].concat(b.services || []).filter((s) => !x.services.includes(s));
  if (!manque.length) return x;
  const codes = async (id) => (id ? (await pool.query('SELECT code FROM etablissements WHERE id = $1', [id])).rows[0].code : null);
  return shConvention(pool, { id: x.id, etablissement_code: await codes(x.etablissement_id), partenaire_etablissement_code: await codes(x.partenaire_etablissement_id),
    partenaire_organisation_code: x.partenaire_organisation_id ? (await pool.query('SELECT code FROM organisations_secours WHERE id = $1', [x.partenaire_organisation_id])).rows[0].code : null,
    reseau_code: x.reseau_code, services: [...x.services, ...manque], niveau: b.niveau === 'liaison_minimale' || x.niveau === 'liaison_minimale' ? 'liaison_minimale' : 'reference',
    debut: x.debut, fin: x.fin, statut: 'active' });
}

/* ---------------------------------------------------------------- messagerie interétablissements */
const OBJETS_MSG = ['parcours', 'intervention', 'transfert', 'general'];
/** Arrimo Network activé depuis SH pour cet établissement (module optionnel « reseau_coordination ») */
async function exigerModuleReseau(db, etabId) {
  const e = (await db.query('SELECT id, type_etablissement, modules FROM etablissements WHERE id = $1', [etabId])).rows[0];
  if (!e || !require('./types-etablissement').moduleActif(e, 'reseau_coordination')) throw new ErreurHttp(403, 'module_desactive', { module: 'reseau_coordination' });
}
async function orgsDe(db, u) {
  return (await db.query('SELECT organisation_id FROM utilisateur_organisations WHERE utilisateur_id = $1', [u.id])).rows.map((r) => r.organisation_id);
}
/** Côté de l'utilisateur : son établissement (etablissement_id) ou son organisation (organisation_id). */
async function cote(db, u, b) {
  const e = entier(b.etablissement_id); const o = entier(b.organisation_id);
  if (e) {
    exigerEtablissement(u, e); if (u.role === 'entretien') throw new ErreurHttp(403, 'role_insuffisant');
    await exigerModuleReseau(db, e);
    return { etablissement_id: e };
  }
  const orgs = await orgsDe(db, u);
  if (o && orgs.includes(o)) return { organisation_id: o };
  if (!o && orgs.length === 1) return { organisation_id: orgs[0] };   // intervenant d'une seule organisation : côté implicite
  throw new ErreurHttp(403, 'etab_interdit');
}
async function envoyerMessage(pool, u, b = {}) {
  const de = await cote(pool, u, b);
  const a = { etablissement_id: entier(b.a_etablissement_id), organisation_id: entier(b.a_organisation_id) };
  if (!a.etablissement_id === !a.organisation_id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'destinataire' });
  if (a.etablissement_id && a.etablissement_id === de.etablissement_id) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'destinataire' });
  if (a.etablissement_id) await exigerModuleReseau(pool, a.etablissement_id);
  // Convention « messagerie » : vue depuis l'établissement émetteur, ou depuis l'établissement destinataire si l'émetteur est une organisation
  const conv = de.etablissement_id ? await conventionActive(pool, de.etablissement_id, a, 'messagerie')
    : a.etablissement_id ? await conventionActive(pool, a.etablissement_id, { organisation_id: de.organisation_id }, 'messagerie') : null;
  if (!conv) throw new ErreurHttp(403, 'convention_absente', { service: 'messagerie' });
  const corps = texte(b.corps, 2000); if (!corps) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'corps' });
  const objet = b.objet ? String(b.objet) : null; if (objet && !OBJETS_MSG.includes(objet)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'objet' });
  const numero = b.objet_numero ? String(b.objet_numero).trim().toUpperCase() : null;
  if (numero && !/^[A-Z]{2}-[0-9]{4,6}$/.test(numero)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'objet_numero' });
  const fil = entier(b.fil_id);
  return transaction(pool, async (c) => {
    if (fil) {
      const f = (await c.query('SELECT * FROM messages_inter WHERE id = $1', [fil])).rows[0];
      const parties = f && [f.de_etablissement_id, f.a_etablissement_id, f.de_organisation_id && `o${f.de_organisation_id}`, f.a_organisation_id && `o${f.a_organisation_id}`];
      if (!f || !parties.includes(de.etablissement_id || `o${de.organisation_id}`)) throw new ErreurHttp(404, 'objet_introuvable');
    }
    const m = (await c.query(`INSERT INTO messages_inter (fil_id, de_etablissement_id, de_organisation_id, a_etablissement_id, a_organisation_id, objet, objet_numero, sujet, corps, auteur_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`, [fil, de.etablissement_id || null, de.organisation_id || null, a.etablissement_id, a.organisation_id,
      objet, numero, texte(b.sujet, 120), corps, u.id])).rows[0];
    if (a.etablissement_id) await require('./services').notifier(c, a.etablissement_id, null, 'reseau_message', { numero: numero || '' });
    // Journal : jamais le contenu (il peut contenir un nom) ; numéro et parties seulement
    if (de.etablissement_id) await c.query("INSERT INTO journal (etablissement_id, utilisateur_id, action, detail) VALUES ($1, $2, 'Message interétablissements', $3)", [de.etablissement_id, u.id, `n° ${m.id}${numero ? ` · ${numero}` : ''}`]);
    await require('./evenements-metier').emettre(c, { type: 'NetworkMessageSent', objet: 'message', objet_id: Number(m.id), etablissement_id: de.etablissement_id || a.etablissement_id, par: u.id,
      charge: { numero: numero || null, partenaire_etablissement_id: a.etablissement_id } });
    require('./flux').signaler();
    return { ...m, id: Number(m.id) };
  });
}
async function messages(pool, u, q = {}) {
  const moi = await cote(pool, u, q);
  const cond = moi.etablissement_id ? '(m.de_etablissement_id = $1 OR m.a_etablissement_id = $1)' : '(m.de_organisation_id = $1 OR m.a_organisation_id = $1)';
  const rows = (await pool.query(`SELECT m.id, m.fil_id, m.objet, m.objet_numero, m.sujet, m.corps, m.cree_le, m.lu_le, a.nom AS auteur,
      COALESCE(de.nom, dorg.nom) AS de_nom, COALESCE(ae.nom, aorg.nom) AS a_nom, m.de_etablissement_id, m.a_etablissement_id, m.de_organisation_id, m.a_organisation_id
    FROM messages_inter m JOIN utilisateurs a ON a.id = m.auteur_id LEFT JOIN etablissements de ON de.id = m.de_etablissement_id LEFT JOIN organisations_secours dorg ON dorg.id = m.de_organisation_id
    LEFT JOIN etablissements ae ON ae.id = m.a_etablissement_id LEFT JOIN organisations_secours aorg ON aorg.id = m.a_organisation_id
    WHERE ${cond} ORDER BY m.cree_le DESC LIMIT 200`, [moi.etablissement_id || moi.organisation_id])).rows;
  const recu = (m) => (moi.etablissement_id ? m.a_etablissement_id === moi.etablissement_id : m.a_organisation_id === moi.organisation_id);
  return { messages: rows.map((m) => ({ ...m, id: Number(m.id), fil_id: m.fil_id && Number(m.fil_id), recu: recu(m) })), non_lus: rows.filter((m) => recu(m) && !m.lu_le).length };
}
/** Accusé de lecture : seul le destinataire le pose ; un message envoyé n'est pas « reçu » tant qu'il n'est pas lu. */
async function lireMessage(pool, u, id, b = {}) {
  const moi = await cote(pool, u, b);
  const m = (await pool.query('SELECT * FROM messages_inter WHERE id = $1', [entier(id)])).rows[0];
  if (!m || !(moi.etablissement_id ? m.a_etablissement_id === moi.etablissement_id : m.a_organisation_id === moi.organisation_id)) throw new ErreurHttp(404, 'objet_introuvable');
  const r = (await pool.query('UPDATE messages_inter SET lu_le = COALESCE(lu_le, now()), lu_par = COALESCE(lu_par, $2) WHERE id = $1 RETURNING id, lu_le', [m.id, u.id])).rows[0];
  return { id: Number(r.id), lu_le: r.lu_le };
}

/* ---------------------------------------------------------------- réconciliation des identités */
// Clé de l'empreinte : secret de l'environnement (jamais dans le code en production) ; repli de démonstration documenté
const cleEmpreinte = () => process.env.ARRIMO_IDENTITE_CLE || process.env.ARRIMO_MFA_ENCRYPTION_KEY || 'arrimo-demo-identite';
const normaliser = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
function empreinte(r) {
  const d = r.date_naissance instanceof Date ? r.date_naissance.toISOString().slice(0, 10) : String(r.date_naissance || '').slice(0, 10);
  return crypto.createHmac('sha256', cleEmpreinte()).update(`${normaliser(r.nom)}|${normaliser(r.prenom)}|${d}`).digest('hex');
}
async function assurerEmpreintes(db, etabIds) {
  const rows = (await db.query('SELECT id, nom, prenom, date_naissance FROM residents WHERE etablissement_id = ANY($1) AND identite_empreinte IS NULL LIMIT 5000', [etabIds])).rows;
  for (const r of rows) await db.query('UPDATE residents SET identite_empreinte = $2 WHERE id = $1', [r.id, empreinte(r)]);
}
/**
 * Dossiers probablement de la même personne dans les établissements partenaires (convention « transferts » ou « parcours ») :
 * référence et établissement seulement, jamais le nom. Le lien n'est créé que sur confirmation (`lierIdentites`).
 */
async function rapprocher(pool, u, residentId) {
  const r = (await pool.query('SELECT id, etablissement_id, reference, nom, prenom, date_naissance FROM residents WHERE id = $1', [entier(residentId)])).rows[0];
  if (!r) throw new ErreurHttp(404, 'resident_introuvable');
  exigerEtablissement(u, r.etablissement_id);
  if (!RESPONSABLES.includes(u.role) && u.role !== 'equipe_soins') throw new ErreurHttp(403, 'role_insuffisant');
  const partenaires = (await pool.query(`SELECT DISTINCT CASE WHEN etablissement_id = $1 THEN partenaire_etablissement_id ELSE etablissement_id END AS id FROM conventions_partage
    WHERE statut = 'active' AND (fin IS NULL OR fin >= current_date) AND services && ARRAY['transferts', 'parcours']::text[]
      AND (etablissement_id = $1 OR partenaire_etablissement_id = $1)`, [r.etablissement_id])).rows.map((x) => x.id).filter(Boolean);
  const emp = empreinte(r);
  await pool.query('UPDATE residents SET identite_empreinte = $2 WHERE id = $1 AND identite_empreinte IS DISTINCT FROM $2', [r.id, emp]);
  const tous = [r.etablissement_id, ...partenaires];
  await assurerEmpreintes(pool, tous);
  const candidats = (await pool.query(`SELECT x.id, x.reference, x.statut, e.nom AS etablissement, x.etablissement_id,
      EXISTS (SELECT 1 FROM identites_liens l WHERE (l.resident_source_id = $1 AND l.resident_cible_id = x.id) OR (l.resident_source_id = x.id AND l.resident_cible_id = $1)) AS deja_lie
    FROM residents x JOIN etablissements e ON e.id = x.etablissement_id WHERE x.identite_empreinte = $2 AND x.id <> $1 AND x.etablissement_id = ANY($3) ORDER BY x.id`, [r.id, emp, tous])).rows;
  return { resident: { id: r.id, reference: r.reference }, candidats, partenaires: partenaires.length };
}
async function lierIdentites(pool, u, b = {}) {
  const src = entier(b.resident_id); const cible = entier(b.cible_id);
  const r = (await pool.query('SELECT id, etablissement_id FROM residents WHERE id = $1', [src])).rows[0];
  if (!r) throw new ErreurHttp(404, 'resident_introuvable');
  exigerEtablissement(u, r.etablissement_id);
  if (!RESPONSABLES.includes(u.role)) throw new ErreurHttp(403, 'role_insuffisant');
  const ok = (await rapprocher(pool, u, src)).candidats.find((x) => x.id === cible);
  if (!ok) throw new ErreurHttp(409, 'identite_non_concordante');
  return transaction(pool, async (c) => {
    const l = (await c.query(`INSERT INTO identites_liens (resident_source_id, resident_cible_id, methode, confirme_par) VALUES ($1, $2, 'empreinte_confirmee', $3)
      ON CONFLICT (resident_source_id, resident_cible_id) DO UPDATE SET confirme_le = identites_liens.confirme_le RETURNING *`, [src, cible, u.id])).rows[0];
    await c.query("INSERT INTO journal (etablissement_id, utilisateur_id, action, detail) VALUES ($1, $2, 'Identités reliées', $3)", [r.etablissement_id, u.id, `lien n° ${l.id}`]);
    await require('./evenements-metier').emettre(c, { type: 'IdentityLinked', objet: 'resident', objet_id: src, resident_id: src, etablissement_id: r.etablissement_id, par: u.id, discriminant: cible, charge: { lien: l.id } });
    return l;
  });
}

module.exports = { shConventionAssuree, SERVICES, conventionActive, exigerConvention, partenairesNotifies, annuaire, shReseaux, shEnregistrerReseau, shMembre, shConvention,
  envoyerMessage, messages, lireMessage, empreinte, rapprocher, lierIdentites };
