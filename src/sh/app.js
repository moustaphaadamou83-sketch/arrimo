/**
 * Console SH (siège) : application séparée, servie sur sh.<domaine>, avec sa propre base (arrimo_sh).
 * Accès réservé à l'équipe SH ; double authentification obligatoire dès la première connexion ; journal immuable.
 * Elle pilote les hôpitaux clients dans chaque environnement par son API (clé de service), sans jamais voir de donnée de patient.
 */
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const QRCode = require('qrcode');
const { transaction, ErreurHttp } = require('../db');
const { hacherAsync, verifierAsync, motDePasseTemporaire, verifierRobustesse } = require('../auth');
const totp = require('../totp');
// Types d'établissement et organisations de secours (source unique) : liaison, modules et activation
const TE = require('../types-etablissement');
const { limiteur } = require('../limites');
const { version } = require('../../package.json');
const { ETAPES, RANG_GOLIVE, ELEMENT_IMPORT, FORMATION, ELEMENTS_AUTOMATIQUES, creerEtapes } = require('./etapes');
const { rapportGolive } = require('./rapport');
const { nomsEnvironnements, estCodeProduction, cibles, appeler, lienAcces, ErreurCible } = require('./cibles');
const { empreinte, chiffrerSecret, dechiffrerSecret } = require('./security');
const { autoriser, ROLES_SH, JOURNAL_OPERATIONNEL } = require('./permissions');
const invitations = require('./invitations');
const acces = require('./acces');
const recuperation = require('./recuperation');
const presence=require('./presence');
const commercial = require('./commercial');
const erp = require('./erp');
const { terminerTacheAuto, nombre } = require('./automatisations');
const xlsx = require('./xlsx');
const { lireCsv } = require('../import');
const { traduire:traduireSH } = require('../../public-sh/i18n/localisation');
const {creerPoolPerimetre}=require('./perimetre-pool');
const rolesPerimetres=require('./roles-perimetres');
const profilsPays=require('../profils-pays');

/** Erreur de la console : statut HTTP et message en français (console interne, en français seulement). */
class ErreurSh extends Error {
  constructor(statut, message) { super(message); this.statut = statut; }
}

// Fuseau du Québec : date du jour d'une étape terminée
const FUSEAU = process.env.SH_FUSEAU || 'America/Toronto';
const DUREE_SESSION_H = Number(process.env.SH_SESSION_HEURES || 8);
const STATUTS = ['prospect', 'implantation', 'actif', 'suspendu'];
const TYPES_IMPORT = Object.keys(ELEMENT_IMPORT);
const COURRIEL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_ETAB = /^[A-Z0-9-]{2,12}$/;
const SOUS_DOMAINE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
const RESERVES = ['www', 'sh', 'pilote', 'recette', 'api', 'demo', 'admin', 'mail'];
const PUBLIC_SH = path.join(__dirname, '..', '..', 'public-sh');
const PUBLIC = path.join(__dirname, '..', '..', 'public');

// Colonnes « date » : PostgreSQL les rend en minuit local ; on renvoie AAAA-MM-JJ pour éviter tout décalage de fuseau
const jourIso = (d) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d);
const texte = (v, max = 200) => { const s = String(v ?? '').trim(); return s ? s.slice(0, max) : null; };
const entier = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new ErreurSh(400, 'Paramètre invalide.'); return n; };
const dateOuNull = (v) => {
  if (v == null || v === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || Number.isNaN(new Date(v).getTime())) throw new ErreurSh(400, 'Date invalide (AAAA-MM-JJ).');
  return String(v);
};

async function journal(db, u, action, cible, detail, hopitalId = null) {
  await db.query('INSERT INTO sh_journal (utilisateur_id, hopital_id, action, cible, detail) VALUES ($1, $2, $3, $4, $5)',
    [u ? u.id : null, hopitalId, action, cible, detail]);
}

function creerAppSh(pool, { env = process.env } = {}) {
  const poolService=pool;
  pool=creerPoolPerimetre(pool);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use((req,res,next)=>{req.langue=req.get('x-langue')==='en'?'en':'fr';next();});
  app.use('/api', limiteur());
  app.use('/api/hopitaux/:id/import', express.json({ limit: '2mb' }));
  app.use('/api/documents', express.json({ limit: '15mb' }));
  app.use('/api/portail-support', express.json({ limit: '15mb' }));
  app.use(express.json({ limit: '50kb' }));
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    });
    next();
  });
  // Interface de la console, et les fichiers partagés avec Arrimo (charte, icônes, police, mise en forme des nombres)
  app.use(express.static(PUBLIC_SH));
  for (const f of ['style.css', 'design-arrimo.css', 'apparence.js', 'icones.svg', 'logo.svg', 'i18n/format.js', 'i18n/fr.js', 'formation/polices/inter-latin-wght-normal.woff2', 'formation/polices/inter-latin-ext-wght-normal.woff2']) app.get(`/${f}`, (req, res) => res.sendFile(path.join(PUBLIC, f)));
  app.use('/polices', express.static(path.join(PUBLIC, 'polices')));
  // Registre universel des modules : même fichier qu'Arrimo (une seule source pour SH, les environnements et les interfaces)
  app.get('/registre-modules.js', (req, res) => res.type('application/javascript').sendFile(path.join(__dirname, '..', 'registre-modules.js')));

  const ciblesSh = () => cibles(env);
  const cible = (code) => {
    const c = ciblesSh().find((x) => x.code === code);
    if (!c) throw new ErreurSh(400, `L’environnement « ${code} » n’est pas relié à la console.`);
    return c;
  };

  require('./demandes-site').brancherDepot(app, poolService, env);
  const api = express.Router();
  const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).then((r) => res.json(r ?? { ok: true })).catch(async (e) => {
    if (req.goliveOperationId) {
      await pool.query(`UPDATE sh_golive_operations SET statut='interrompu',phase='interrompu',code_erreur=$2,modifie_le=now() WHERE id=$1`,
        [req.goliveOperationId, String(e.code || 'operation_echouee').slice(0, 80)]).catch(() => {});
    }
    next(e);
  });

  api.get('/sante', async (req, res) => {
    try { await pool.query('SELECT 1'); res.json({ etat: 'ok', version, base: 'ok' }); } catch { res.status(503).json({ etat: 'degrade', base: 'injoignable' }); }
  });

  /* ---------------------------------------------------------------- connexion */
  const tentatives = new Map();
  async function ouvrirSession(u) {
    const token = crypto.randomBytes(32).toString('hex');
    await pool.query(`INSERT INTO sh_sessions (token, token_hache, utilisateur_id, expire_le,presence_le) VALUES ($1, true, $2, now() + make_interval(hours => $3),now())`, [empreinte(token), u.id, Number((await require('./parametres').envEffectif(pool, env)).SH_SESSION_HEURES || DUREE_SESSION_H)]);
    await pool.query('UPDATE sh_utilisateurs SET derniere_connexion = now() WHERE id = $1', [u.id]);
    await pool.query('DELETE FROM sh_sessions WHERE expire_le < now()');
    await pool.query('DELETE FROM sh_connexions_2fa WHERE expire_le < now()');
    await journal(pool, u, 'Connexion', u.email, null);
    return { token };
  }
  api.post('/connexion', route(async (req) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const t = tentatives.get(email);
    if (t && t.bloque > Date.now()) throw new ErreurSh(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
    const u = (await pool.query('SELECT * FROM sh_utilisateurs WHERE email = $1 AND actif', [email])).rows[0];
    // Adresse inconnue : même calcul qu'un mauvais mot de passe (pas d'énumération des comptes par le temps de réponse)
    const motDePasseOk = await verifierAsync(String(req.body.mot_de_passe || ''), u ? u.mot_de_passe_hash : `${'0'.repeat(32)}:${'0'.repeat(128)}`);
    if (!u || !motDePasseOk) {
      const n = (t ? t.n : 0) + 1;
      tentatives.set(email, n >= 5 ? { n: 0, bloque: Date.now() + 15 * 60000 } : { n, bloque: 0 });
      throw new ErreurSh(401, 'Adresse courriel ou mot de passe incorrect.');
    }
    tentatives.delete(email);
    if (u.totp_actif) {
      const jeton = crypto.randomBytes(24).toString('hex');
      await pool.query(`INSERT INTO sh_connexions_2fa (jeton, jeton_hache, utilisateur_id, expire_le) VALUES ($1, true, $2, now() + interval '5 minutes')`, [empreinte(jeton), u.id]);
      return { etape: '2fa', jeton };
    }
    return ouvrirSession(u);
  }));
  api.post('/connexion/2fa', route(async (req) => {
    const jetonHash = empreinte(req.body.jeton || '');
    const r = await pool.query(`UPDATE sh_connexions_2fa SET essais = essais + 1 WHERE jeton = $1 AND jeton_hache AND expire_le > now() RETURNING utilisateur_id, essais`, [jetonHash]);
    if (!r.rows[0]) throw new ErreurSh(401, 'Étape expirée. Reprenez la connexion.');
    if (r.rows[0].essais > 5) { await pool.query('DELETE FROM sh_connexions_2fa WHERE jeton = $1', [jetonHash]); throw new ErreurSh(429, 'Trop d’essais. Reprenez la connexion.'); }
    const u = (await pool.query('SELECT * FROM sh_utilisateurs WHERE id = $1 AND actif', [r.rows[0].utilisateur_id])).rows[0];
    const pas = u && totp.verifierCode(dechiffrerSecret(u.totp_secret, env), req.body.code, u.totp_dernier_pas);
    if (!pas) throw new ErreurSh(401, 'Code incorrect. Vérifiez l’heure de votre téléphone et réessayez.');
    await pool.query('UPDATE sh_utilisateurs SET totp_dernier_pas = $2 WHERE id = $1', [u.id, pas]);
    await pool.query('DELETE FROM sh_connexions_2fa WHERE jeton = $1', [jetonHash]);
    return ouvrirSession(u);
  }));
  api.post('/invitations/consommer', route((req) => invitations.consommer(pool, req.body, env)));
  api.get('/connexion/configuration', route(() => ({ recuperation_disponible:recuperation.disponible(env),validation_fictive:env.SH_VALIDATION_FICTIVE==='1' })));
  api.post('/mot-de-passe/demander', route(req => recuperation.demander(pool,req.body.email,env)));
  api.post('/mot-de-passe/reinitialiser', route(req => recuperation.consommer(pool,req.body.jeton,req.body.nouveau)));

  // Serveurs ajoutés depuis SH : registre chargé au démarrage ; appairage d'un serveur (code à usage unique, sans session)
  const serveurs = require('./serveurs');
  serveurs.charger(poolService, env).catch((e) => console.error('Registre des serveurs :', e.code || e.name));
  serveurs.brancherPublic(api, poolService, env);
  /* ---------------------------------------------------------------- session obligatoire pour la suite */
  require('./portail-support').brancher(api,poolService,env);
  // Réponse d'un participant à une invitation de formation (lien personnel à usage unique, sans session)
  require('./formation-invitations').brancherPublic(api, poolService, { notifier: require('./automatisations').notifier, journal });
  api.use(async (req, res, next) => {
    try {
      const entete = req.get('authorization') || '';
      const token = entete.startsWith('Bearer ') ? entete.slice(7) : null;
      if (!token) throw new ErreurSh(401, 'Connexion requise.');
      const u = (await pool.query(`SELECT u.id, u.email, u.nom,u.fonction,u.presence_manuelle,u.role_personnalise_id,r.permissions droits_personnalises,r.actif role_personnalise_actif, u.role, u.langue,u.fuseau_horaire,u.apparence, u.mdp_temporaire, u.totp_actif FROM sh_sessions s
        JOIN sh_utilisateurs u ON u.id = s.utilisateur_id AND u.actif LEFT JOIN sh_roles_personnalises r ON r.id=u.role_personnalise_id
        WHERE s.token = $1 AND s.token_hache AND s.expire_le > now()`, [empreinte(token)])).rows[0];
      if (!u) throw new ErreurSh(401, 'Session expirée. Reconnectez-vous.');
      if(u.role_personnalise_id&&!u.role_personnalise_actif)throw new ErreurSh(403,'Le rôle attribué est désactivé.');
    req.u = { ...u, token };
    if(!req.get('x-langue'))req.langue=u.langue||'fr';
      // Première connexion : choisir son mot de passe, puis activer la double authentification ; rien d'autre avant
      const p = `${req.method} ${req.path}`;
      if (u.mdp_temporaire && !['GET /moi', 'PUT /moi/mot-de-passe', 'POST /deconnexion'].includes(p)) throw new ErreurSh(403, 'Choisissez d’abord votre propre mot de passe.');
      if (!u.totp_actif && !['GET /moi', 'PUT /moi/mot-de-passe', 'POST /moi/2fa/preparer', 'POST /moi/2fa/activer', 'POST /deconnexion'].includes(p)) {
        throw new ErreurSh(403, 'Activez d’abord la double authentification.');
      }
      if (!autoriser(req.u, req)) throw new ErreurSh(403, 'Votre rôle ne permet pas cette action.');
      pool.executer({...req.u,methode:req.method},()=>next());
    } catch (e) { next(e); }
  });

  api.post('/deconnexion', route(async (req) => { await pool.query('DELETE FROM sh_sessions WHERE token = $1', [empreinte(req.u.token)]); }));
  api.post('/moi/sessions/fermer', route(async (req) => {
    const r = await pool.query('DELETE FROM sh_sessions WHERE utilisateur_id = $1 AND token <> $2', [req.u.id, empreinte(req.u.token)]);
    await journal(pool, req.u, 'Autres sessions fermées', req.u.email, String(r.rowCount));
    return { fermees: r.rowCount };
  }));
  api.get('/moi', route(async (req) => ({
    utilisateur: { id: req.u.id, nom: req.u.nom,fonction:req.u.fonction,presence_manuelle:req.u.presence_manuelle,role_personnalise_id:req.u.role_personnalise_id,droits_personnalises:req.u.droits_personnalises, email: req.u.email, role: req.u.role, langue: req.u.langue || 'fr', apparence:req.u.apparence||'automatique',fuseau_horaire:req.u.fuseau_horaire||'America/Toronto', mdp_temporaire: req.u.mdp_temporaire, totp_actif: req.u.totp_actif },
    environnements: ciblesSh().map((c) => ({ code: c.code, nom: c.nom, public: c.public })),
    etapes: ETAPES.map((e, i) => ({ rang: i + 1, code: e.code, nom: e.nom })),
    types_import: TYPES_IMPORT,
  })));
  // Météo réelle de la ville de référence (Montréal par défaut, ARRIMO_METEO_LIEU) : seules des coordonnées fixes partent vers Open-Meteo
  api.get('/meteo', route(() => require('../meteo').meteoSiege()));
  api.get('/references/internationales',route(req=>require('./international').references(req.langue)));
  api.put('/moi/langue', route(async (req) => {
    const langue = String(req.body.langue || '');
    if (!['fr', 'en'].includes(langue)) throw new ErreurSh(400, 'Langue invalide.');
    await pool.query('UPDATE sh_utilisateurs SET langue=$2 WHERE id=$1', [req.u.id, langue]);
    req.u.langue = langue;
    await journal(pool, req.u, 'Préférence linguistique modifiée', req.u.email, langue);
    return { langue };
  }));
  api.put('/moi/apparence', route(async (req) => {
    const apparence=String(req.body.apparence||'');
    if(!require('./apparence-migrations').APPARENCES.includes(apparence))throw new ErreurSh(400,'Apparence invalide.');
    await pool.query('UPDATE sh_utilisateurs SET apparence=$2 WHERE id=$1',[req.u.id,apparence]);req.u.apparence=apparence;
    await journal(pool,req.u,'Préférence d’apparence modifiée',req.u.email,apparence);
    return {apparence};
  }));
  api.put('/moi/fuseau-horaire', route(async (req) => {
    const fuseau=String(req.body.fuseau_horaire||'').trim();
    if(!fuseau||fuseau.length>80||!(await pool.query('SELECT 1 FROM pg_timezone_names WHERE name=$1',[fuseau])).rowCount)throw new ErreurSh(400,'Fuseau horaire invalide.');
    await pool.query('UPDATE sh_utilisateurs SET fuseau_horaire=$2 WHERE id=$1',[req.u.id,fuseau]);req.u.fuseau_horaire=fuseau;
    await journal(pool,req.u,'Préférence de fuseau horaire modifiée',req.u.email,fuseau);
    return {fuseau_horaire:fuseau};
  }));
  api.put('/moi/mot-de-passe', route(async (req) => {
    return transaction(pool, async c => {
    const u = (await c.query('SELECT mot_de_passe_hash FROM sh_utilisateurs WHERE id = $1 FOR UPDATE', [req.u.id])).rows[0];
    if (!(await verifierAsync(String(req.body.actuel || ''), u.mot_de_passe_hash))) throw new ErreurSh(401, 'Mot de passe actuel incorrect.');
    verifierRobustesse(req.body.nouveau);
    if (req.body.actuel === req.body.nouveau) throw new ErreurSh(400, 'Choisissez un mot de passe différent de l’actuel.');
    await c.query('UPDATE sh_utilisateurs SET mot_de_passe_hash = $2, mdp_temporaire = false WHERE id = $1', [req.u.id, await hacherAsync(req.body.nouveau)]);
    await c.query('DELETE FROM sh_sessions WHERE utilisateur_id = $1 AND token <> $2', [req.u.id, empreinte(req.u.token)]);
    await c.query('DELETE FROM sh_connexions_2fa WHERE utilisateur_id=$1',[req.u.id]);
    await c.query('UPDATE sh_recuperations SET revoque_le=now() WHERE utilisateur_id=$1 AND utilise_le IS NULL',[req.u.id]);
    await journal(c, req.u, 'Mot de passe changé', req.u.email, null);
    });
  }));
  api.post('/moi/2fa/preparer', route(async (req) => {
    if (req.u.totp_actif) throw new ErreurSh(409, 'La double authentification est déjà active.');
    const secret = totp.nouveauSecret();
    await pool.query('UPDATE sh_utilisateurs SET totp_secret = $2, totp_dernier_pas = 0 WHERE id = $1', [req.u.id, chiffrerSecret(secret, env)]);
    const lien = totp.uri(secret, req.u.email, 'Arrimo SH');
    return { secret, qr_svg: await QRCode.toString(lien, { type: 'svg', margin: 1, width: 200 }) };
  }));
  api.post('/moi/2fa/activer', route(async (req) => {
    const u = (await pool.query('SELECT totp_secret, totp_actif FROM sh_utilisateurs WHERE id = $1', [req.u.id])).rows[0];
    if (u.totp_actif) throw new ErreurSh(409, 'La double authentification est déjà active.');
    if (!u.totp_secret) throw new ErreurSh(400, 'Commencez par afficher le code QR.');
    const pas = totp.verifierCode(dechiffrerSecret(u.totp_secret, env), req.body.code, 0);
    if (!pas) throw new ErreurSh(400, 'Code incorrect.');
    await pool.query('UPDATE sh_utilisateurs SET totp_actif = true, totp_dernier_pas = $2 WHERE id = $1', [req.u.id, pas]);
    await journal(pool, req.u, 'Double authentification activée', req.u.email, null);
  }));

  // Modules commerciaux et de collaboration. Les mutations restent internes à SH et auditées.
  require('./support-sla').brancher(api,pool,route,journal);
  commercial.brancher(api, pool, route, journal);
  erp.brancher(api, pool, route, journal, { cibles: () => ciblesSh(), appeler, env });
  require('./retrait-clients').brancher(api, pool, route, journal);
  acces.brancher(api,pool,route,journal,env);
  serveurs.brancher(api, pool, route, journal, { env, ErreurSh, appeler });
  require('./pays-profils').brancher(api, pool, route, journal, { env, ErreurSh, appeler, cibles: () => ciblesSh(), entier });
  presence.brancher(api,pool,route,journal);
  rolesPerimetres.brancher(api,pool,route,journal);

  /* ---------------------------------------------------------------- environnements */
  /** Établissements de chaque environnement (par code), ou null s'il ne répond pas. */
  async function etablissementsDistants(codes) {
    const res = {};
    await Promise.all(ciblesSh().filter((c) => !codes || codes.includes(c.code)).map(async (c) => {
      try { res[c.code] = Object.fromEntries((await appeler(c, 'GET', '/sh/etablissements')).map((e) => [e.code, e])); } catch { res[c.code] = null; }
    }));
    return res;
  }
  api.get('/environnements', route(async () => {
    const dist = await etablissementsDistants();
    return ciblesSh().map((c) => ({ code: c.code, nom: c.nom, public: c.public, joignable: !!dist[c.code], etablissements: dist[c.code] ? Object.keys(dist[c.code]).length : null }));
  }));

  /* ---------------------------------------------------------------- hôpitaux */
  const SELECT_HOPITAL = `SELECT h.*,
      (SELECT count(*)::int FROM verifications v JOIN etapes e ON e.id = v.etape_id WHERE e.hopital_id = h.id) AS total,
      (SELECT count(*)::int FROM verifications v JOIN etapes e ON e.id = v.etape_id WHERE e.hopital_id = h.id AND v.faite) AS faites,
      (SELECT min(e.rang) FROM etapes e WHERE e.hopital_id = h.id AND EXISTS (SELECT 1 FROM verifications v WHERE v.etape_id = e.id AND NOT v.faite)) AS etape_en_cours
    FROM hopitaux h`;
  const presenter = (h, dist) => {
    const c = ciblesSh().find((x) => x.code === h.environnement);
    const d = dist && dist[h.environnement];
    return { ...h, lien: lienAcces(c, h.sous_domaine), environnement_relie: !!c,
      distant: d === undefined ? undefined : d === null ? { injoignable: true } : (d[h.code_etab] || null) };
  };
  async function hopital(id, db = pool) {
    const h = (await db.query(`${SELECT_HOPITAL} WHERE h.id = $1`, [id])).rows[0];
    if (!h) throw new ErreurSh(404, 'Hôpital introuvable.');
    return h;
  }

  api.get('/hopitaux', route(async (req) => {
    const vals = []; const conds = [];
    if (req.query.q) { vals.push(`%${String(req.query.q).trim().toLowerCase()}%`); conds.push(`(lower(h.nom) LIKE $${vals.length} OR lower(coalesce(h.ville, '')) LIKE $${vals.length} OR lower(h.code_etab) LIKE $${vals.length})`); }
    if (STATUTS.includes(req.query.statut) || req.query.statut === 'retire') { vals.push(req.query.statut); conds.push(`h.statut = $${vals.length}`); }
    else conds.push(`h.statut <> 'retire'`);   // un client retiré (créé par erreur) n'apparaît que sur demande
    if (typeof req.query.environnement === 'string' && Object.hasOwn(nomsEnvironnements(env),req.query.environnement)) { vals.push(req.query.environnement); conds.push(`h.environnement = $${vals.length}`); }
    const rows = (await pool.query(`${SELECT_HOPITAL} ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''} ORDER BY h.nom`, vals)).rows;
    const dist = await etablissementsDistants([...new Set(rows.map((h) => h.environnement))]);
    return rows.map((h) => presenter(h, dist));
  }));

  /* Catalogue de modules par type : communs, propres au type, optionnels (à venir ou à l'étude, jamais souscriptibles). */
  // Chrono universel et DSN hôpitaux seulement (27 nov. 2026) : pour ces deux modules, les types autorisés viennent du code
  // (src/types-etablissement.js, source unique) ; le catalogue en base n'est jamais réécrit. Autres modules : catalogue en base.
  const REGLES_CODE = ['chrono', 'dsn'];
  const permisCode = (type) => require('../types-etablissement').MODULES.filter((m) => REGLES_CODE.includes(m.code) && m.types.includes(type)).map((m) => m.code);
  const typeOk = (a, pType, pCode) => `(CASE WHEN ${a}code = ANY($${pCode}::text[]) THEN ${a}code = ANY($${pCode + 1}::text[]) ELSE $${pType} = ANY(${a}types) END)`;
  const catalogueType = async (db, type) => (await db.query(`SELECT code, nom, nom_en, description, ARRAY(SELECT d FROM unnest(dependances) d WHERE d IN (SELECT x.code FROM sh_modules_catalogue x WHERE x.actif AND ${typeOk('x.', 1, 2)})) AS dependances, categorie, types, statut, ordre, note
      FROM sh_modules_catalogue WHERE actif AND ${typeOk('', 1, 2)} ORDER BY ordre, nom`, [type, REGLES_CODE, permisCode(type)])).rows;
  api.get('/catalogue-modules', route(async (req) => {
    const TE = require('../types-etablissement');
    const type = String(req.query.type || 'hopital');
    if (!Object.hasOwn(TE.TYPES, type)) throw new ErreurSh(400, 'Type d’établissement invalide.');
    return { types: Object.entries(TE.TYPES).map(([code, t]) => ({ code, ...t })), type, modules: await catalogueType(pool, type) };
  }));
  require('./demandes-site').brancherEcran(api, pool, route, entier, journal, ErreurSh);
  /* Types propres à un pays : un nom affiché et un modèle opérationnel. Le modèle fixe le comportement, il ne change plus une fois le type utilisé. */
  const champsTypeLocal = (b) => {
    const nom = String(b.nom ?? '').trim(); const brut = b.nom_en == null ? '' : String(b.nom_en).trim();
    if (nom.length < 2 || nom.length > 80) throw new ErreurSh(400, 'Le nom du type doit compter de 2 à 80 caractères.');
    if (brut && (brut.length < 2 || brut.length > 80)) throw new ErreurSh(400, 'Le nom anglais du type doit compter de 2 à 80 caractères.');
    const TE = require('../types-etablissement');
    if (!TE.TYPES_OPERATIONNELS.includes(b.modele)) throw new ErreurSh(400, 'Le modèle doit être un type opérationnel : Hôpital ou CHSLD.');
    return { nom, nom_en: brut || null, modele: b.modele };
  };
  api.get('/types-locaux', route(async (req) => {
    const pays = req.query.pays === undefined ? null : require('./international').normaliserPays(req.query.pays);
    return (await pool.query(`SELECT t.*, (SELECT count(*)::int FROM hopitaux h WHERE h.type_local_id = t.id) AS utilisations FROM sh_types_locaux t
      WHERE ($1::text IS NULL OR t.pays_code = $1) ORDER BY t.pays_code, t.nom`, [pays])).rows;
  }));
  api.post('/types-locaux', route(async (req) => {
    const v = champsTypeLocal(req.body || {});
    const pays = require('./international').normaliserPays(req.body?.pays_code);
    const code = String(req.body?.code ?? '').trim();
    if (!/^[A-Z]{2}$/.test(pays)) throw new ErreurSh(400, 'Indiquez le pays (code ISO à 2 lettres).');
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(code)) throw new ErreurSh(400, 'Code invalide : minuscules, chiffres et tirets bas, 2 à 40 caractères.');
    return transaction(pool, async (c) => {
      const t = (await c.query(`INSERT INTO sh_types_locaux (pays_code, code, nom, nom_en, modele) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (pays_code, code) DO NOTHING RETURNING *`, [pays, code, v.nom, v.nom_en, v.modele])).rows[0];
      if (!t) throw new ErreurSh(409, 'Ce code existe déjà pour ce pays.');
      await journal(c, req.u, 'Type local créé', `${pays} · ${code}`, `${v.nom} · modèle ${v.modele}`);
      return t;
    });
  }));
  api.put('/types-locaux/:id', route(async (req) => {
    const id = entier(req.params.id);
    return transaction(pool, async (c) => {
      const avant = (await c.query('SELECT * FROM sh_types_locaux WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!avant) throw new ErreurSh(404, 'Type local introuvable.');
      const v = champsTypeLocal({ nom: avant.nom, nom_en: avant.nom_en, modele: avant.modele, ...req.body });
      const actif = req.body?.actif === undefined ? avant.actif : req.body.actif;
      if (typeof actif !== 'boolean') throw new ErreurSh(400, 'État du type invalide.');
      if (v.modele !== avant.modele && (await c.query('SELECT 1 FROM hopitaux WHERE type_local_id = $1 LIMIT 1 FOR SHARE', [id])).rowCount) {
        throw new ErreurSh(409, 'Le modèle ne change plus : ce type est déjà utilisé par un établissement.');
      }
      const t = (await c.query('UPDATE sh_types_locaux SET nom=$2, nom_en=$3, modele=$4, actif=$5 WHERE id=$1 RETURNING *', [id, v.nom, v.nom_en, v.modele, actif])).rows[0];
      await journal(c, req.u, 'Type local modifié', `${avant.pays_code} · ${avant.code}`, `${v.nom} · modèle ${v.modele} · ${actif ? 'actif' : 'désactivé'}`);
      return t;
    });
  }));
  /* Type local choisi sur une fiche : même pays, même modèle que le type de la fiche, actif (sauf s'il était déjà celui de la fiche). */
  const resoudreTypeLocal = async (db, b, v, existant = {}) => {
    const brut = b.type_local_id === undefined ? existant.type_local_id : b.type_local_id;
    if (brut === null || brut === undefined || brut === '') return null;
    const id = Number(brut);
    if (!Number.isInteger(id) || id <= 0) throw new ErreurSh(400, 'Type local invalide.');
    const t = (await db.query('SELECT * FROM sh_types_locaux WHERE id = $1', [id])).rows[0];
    if (!t) throw new ErreurSh(400, 'Type local invalide.');
    if (t.pays_code !== v.pays_code) throw new ErreurSh(409, 'Ce type local appartient à un autre pays.');
    if (t.modele !== v.type_etablissement) throw new ErreurSh(409, 'Ce type local ne correspond pas au type de l’établissement.');
    if (!t.actif && t.id !== existant.type_local_id) throw new ErreurSh(409, 'Ce type local est désactivé.');
    return t.id;
  };
  /* Libellé transmis à l'environnement : un instantané, resynchronisé à chaque « relier ». */
  const libelleTypeLocal = async (db, h) => {
    if (!h.type_local_id) return { type_libelle: null, type_libelle_en: null, type_local_code: null };
    const t = (await db.query('SELECT code, nom, nom_en FROM sh_types_locaux WHERE id = $1', [h.type_local_id])).rows[0];
    return { type_libelle: t?.nom ?? null, type_libelle_en: t?.nom_en ?? null, type_local_code: t?.code ?? null };
  };
  /**
   * Démonstration CHSLD : l'administration crée les deux CHSLD fictifs dans un environnement fictif, par le parcours SH
   * habituel (type CHSLD et modules, relier, import de la structure et des comptes, liste de contrôle, activation), exécuté
   * avec sa propre session ; puis l'environnement saisit les scénarios. Tout est journalisé au nom de l'administration.
   */
  // Une création à la fois par environnement ; l'écran suit l'état (la création complète dépasse le délai d'un proxy web).
  const DEMO_CHSLD = new Map();
  api.get('/demo-chsld', route(async (req) => DEMO_CHSLD.get(String(req.query.environnement || '')) || { statut: 'aucune' }));
  api.post('/demo-chsld', route(async (req) => {
    const environnement = String(req.body.environnement || '');
    if (DEMO_CHSLD.get(environnement)?.statut === 'en_cours') throw new ErreurSh(409, 'Une création est déjà en cours dans cet environnement.');
    if (!['demo_abc', 'pilote'].includes(environnement)) throw new ErreurSh(409, 'La démonstration CHSLD se crée seulement dans un environnement fictif (Démo ABC ou pilote).');
    const { provisionner, CHSLD } = require('../../db/provisionner-chsld');
    // Une installation interrompue (fiche CHSLD non activée) est reprise ; une fiche active ou d'un autre type est refusée.
    const deja = (await pool.query('SELECT id, code_etab, statut, type_etablissement FROM hopitaux WHERE environnement = $1 AND code_etab = ANY($2)', [environnement, CHSLD.map((c) => c.code)])).rows;
    const bloquants = deja.filter((x) => x.type_etablissement !== 'chsld' || !['prospect', 'implantation'].includes(x.statut));
    if (bloquants.length) throw new ErreurSh(409, `Déjà créés dans cet environnement : ${bloquants.map((x) => x.code_etab).join(', ')}.`);
    const existants = Object.fromEntries(deja.map((x) => [x.code_etab, x.id]));
    const base = `http://127.0.0.1:${req.socket.localPort}`;
    const sh = async (methode, chemin, corps) => {
      const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', Authorization: req.get('authorization') }, body: corps ? JSON.stringify(corps) : undefined });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new ErreurSh(r.status, (d && d.erreur) || `Étape SH refusée (${r.status}).`);
      return d;
    };
    const etat = { statut: 'en_cours', debut: new Date().toISOString() }; DEMO_CHSLD.set(environnement, etat);
    (async () => {
      // Reprise : structure lue en lecture seule auprès de l'environnement fictif (l'éditeur de structure SH reste réservé à la recette)
      const lireStructure = (h) => appeler(cible(environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/structure/detaillee`);
      const crees = await provisionner(sh, { environnement, modules: { portail_proches: true, messagerie_securisee: true }, existants, lireStructure });
      // Le peuplement saisit environ 130 résidents par l'API : délai prolongé pour cet appel seulement
      const peuplement = await appeler(cible(environnement), 'POST', '/sh/demo-chsld/peupler', {}, { delaiMs: 600000 });
      // Continuité des soins et Arrimo Network : réseau fictif, CLSC, conventions et scénarios (rejouable ; un échec n'annule pas la démonstration)
      await appeler(cible(environnement), 'POST', '/sh/demo-continuite/peupler', {}, { delaiMs: 300000 }).catch(() => null);
      await journal(pool, req.u, 'Démonstration CHSLD créée', crees.map((c) => c.code).join(', '), `environnement ${environnement} · ${peuplement.comptes.length} comptes`, null);
      Object.assign(etat, { statut: 'termine', fin: new Date().toISOString(), etablissements: crees.map((c) => ({ id: c.hopital_id, code: c.code, nom: c.nom, reprise: c.reprise })), comptes: peuplement.comptes, proche: peuplement.proche, scenarios: peuplement.scenarios });
    })().catch((e) => Object.assign(etat, { statut: 'echec', fin: new Date().toISOString(), erreur: e.message }));
    return etat;
  }));
  /**
   * Écosystème de démonstration (demande du 5 déc. 2026) : RPA avec soins, RI, RTF, CLSC, soutien à domicile et agence de soins infirmiers,
   * créés ou repris par le parcours SH habituel (fiche, type local, modules, structure, comptes, liste de contrôle, activation), puis réseau
   * régional, conventions, groupe et données du quotidien saisies dans l'environnement (fictif seulement). Rejouable : ce qui existe est conservé.
   */
  const DEMO_ECO = new Map();
  api.get('/demo-ecosysteme', route(async (req) => DEMO_ECO.get(String(req.query.environnement || '')) || { statut: 'aucune' }));
  api.post('/demo-ecosysteme', route(async (req) => {
    if (req.u.role !== 'administration') throw new ErreurSh(403, 'Réservé à l’administration.');
    const environnement = String(req.body.environnement || '');
    if (!['demo_abc', 'pilote'].includes(environnement)) throw new ErreurSh(409, 'L’écosystème de démonstration se crée seulement dans un environnement fictif (Démo ABC ou pilote).');
    if (DEMO_ECO.get(environnement)?.statut === 'en_cours') throw new ErreurSh(409, 'Une création est déjà en cours dans cet environnement.');
    const ECO = require('../../db/provisionner-ecosysteme'); const PC = require('../../db/provisionner-chsld');
    const base = `http://127.0.0.1:${req.socket.localPort}`;
    const sh = async (methode, chemin, corps) => {
      const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', Authorization: req.get('authorization') }, body: corps ? JSON.stringify(corps) : undefined });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new ErreurSh(r.status, `${methode} ${chemin.split('?')[0]} : ${(d && d.erreur) || `refus (${r.status})`}`);
      return d;
    };
    const etat = { statut: 'en_cours', debut: new Date().toISOString(), etapes: [] }; DEMO_ECO.set(environnement, etat);
    const noter = (x) => etat.etapes.push(x);
    (async () => {
      const fiche = async (code) => (await pool.query('SELECT id, code_etab, statut, type_etablissement, relie, golive_le FROM hopitaux WHERE environnement = $1 AND code_etab = $2', [environnement, code])).rows[0];
      // Licences : codes réels du catalogue SH du type, dépendances comprises
      const licences = async (type, codes) => {
        const cat = new Map((await sh('GET', `/catalogue-modules?type=${type}`)).modules.map((m) => [m.code, m])); const choisis = new Set();
        const ajouter = (c) => { const m = cat.get(c); if (!m || choisis.has(c) || !['disponible', 'inclus'].includes(m.statut)) return; choisis.add(c); (m.dependances || []).forEach(ajouter); };
        codes.forEach(ajouter);
        return [...choisis].map((code) => ({ code, licence: 'souscrit' }));
      };
      const lireStructure = (h) => appeler(cible(environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/structure/detaillee`);
      // 1. Milieux de vie (RPA avec soins, RI, RTF) : création ou reprise d'une fiche en implantation ; une fiche déjà active est conservée telle quelle
      for (const m of ECO.MILIEUX) {
        const f = await fiche(m.code);
        if (f && (f.statut === 'actif' || f.golive_le)) { noter(`${m.code} : déjà actif, conservé`); continue; }
        const [r] = await PC.provisionner(sh, { environnement, modules: m.modules || {}, existants: f ? { [m.code]: f.id } : {}, lireStructure, liste: [m] });
        await sh('PUT', `/hopitaux/${r.hopital_id}/modules`, { modules: await licences('chsld', ECO.LICENCES[m.profil]) });
        noter(`${m.code} : ${f ? 'repris et complété' : 'créé'}, modules souscrits, activé`);
      }
      // 2. Établissements existants complétés : comptes ajoutés par l'import SH (aucune modification des comptes présents)
      for (const c of ECO.COMPLEMENTS) {
        const f = await fiche(c.code); if (!f || !f.relie) { noter(`${c.code} : fiche absente ou non reliée, ignorée`); continue; }
        const contenu = `nom;courriel;role;profil\n${c.comptes.map(([nom, cle, role, profil]) => `${nom} · ${c.nom};${PC.courrielDe(c, cle)};${role};${profil}`).join('\n')}\n`;
        const v = await sh('POST', `/hopitaux/${f.id}/import/verifier`, { type: 'utilisateurs', contenu });
        if (v.nb_erreurs) throw new ErreurSh(409, `${c.code} : ${JSON.stringify(v.erreurs).slice(0, 300)}`);
        if (v.resume.creer) await sh('POST', `/hopitaux/${f.id}/import/importer`, { type: 'utilisateurs', contenu, empreinte: v.empreinte });
        noter(`${c.code} : ${v.resume.creer} compte(s) ajouté(s)`);
      }
      // 3. Partenaires (CLSC, soutien à domicile, agence) : fiche « prestataire de soins », profil Visites et Chrono, relier, activer
      for (const p of ECO.PRESTATAIRES) {
        let f = await fiche(p.code); const nouveau = !f;
        const type = p.type || 'prestataire_soins';
        if (!f) f = await sh('POST', '/hopitaux', { type_etablissement: type, modules: {}, nom: p.nom, code_etab: p.code, environnement, pays_code: 'CA', ville: p.ville,
          latitude: p.latitude, longitude: p.longitude, utilisateurs_prevus: p.comptes.length, utilisateurs_autorises: p.comptes.length + 2, contact_nom: `Direction fictive · ${p.nom}` });
        const h = await sh('GET', `/hopitaux/${f.id}`);
        if (!h.relie) await sh('POST', `/hopitaux/${h.id}/relier`, {});
        await sh('PUT', `/hopitaux/${h.id}/modules`, { modules: await licences(type, ECO.LICENCES[p.licence || 'prestataire']) });
        if (h.statut !== 'actif') await PC.activer(sh, h.id);
        noter(`${p.code} : ${nouveau ? 'créé' : 'existant'}, ${p.licence === 'mah' ? 'profil MAH' : 'profil Visites et Chrono'}, actif`);
      }
      // 3 bis. Trajectoires interétablissements : licence souscrite pour les milieux de vie et les hôpitaux partenaires
      for (const code of ECO.TRAJECTOIRES_SH) { const f = await fiche(code); if (f) { await sh('PUT', `/hopitaux/${f.id}/modules`, { modules: [{ code: 'trajectoires', licence: 'souscrit' }] }); noter(`${code} : Trajectoires souscrit`); } }
      // 4. Environnement : comptes des partenaires, réseau régional, conventions, groupe, données du quotidien ; puis scénarios de continuité
      const peuplement = await appeler(cible(environnement), 'POST', '/sh/demo-ecosysteme/peupler', {}, { delaiMs: 900000 });
      const continuite = await appeler(cible(environnement), 'POST', '/sh/demo-continuite/peupler', {}, { delaiMs: 600000 }).catch((e) => ({ erreur: e.message }));
      etat.trajectoires = await appeler(cible(environnement), 'POST', '/sh/demo-trajectoires/peupler', {}, { delaiMs: 600000 }).catch((e) => ({ erreur: e.message }));
      await journal(pool, req.u, 'Écosystème de démonstration créé', environnement, `${etat.etapes.length} étapes · ${(peuplement.comptes || []).length} comptes`, null);
      Object.assign(etat, { statut: 'termine', fin: new Date().toISOString(), peuplement, continuite });
    })().catch((e) => Object.assign(etat, { statut: 'echec', fin: new Date().toISOString(), erreur: e.message }));
    return etat;
  }));
  // Trajectoires interétablissements sur un écosystème déjà créé (5 déc. 2026) : fiche MAH, licences, comptes, scénarios ; rejouable, journalisée
  api.post('/demo-trajectoires', route(async (req) => {
    if (req.u.role !== 'administration') throw new ErreurSh(403, 'Réservé à l’administration.');
    const environnement = String(req.body.environnement || '');
    if (!['demo_abc', 'pilote'].includes(environnement)) throw new ErreurSh(409, 'Seulement dans un environnement fictif (Démo ABC ou pilote).');
    const ECO = require('../../db/provisionner-ecosysteme'); const PC = require('../../db/provisionner-chsld');
    const base = `http://127.0.0.1:${req.socket.localPort}`;
    const sh = async (methode, chemin, corps) => {
      const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', Authorization: req.get('authorization') }, body: corps ? JSON.stringify(corps) : undefined });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new ErreurSh(r.status, `${methode} ${chemin.split('?')[0]} : ${(d && d.erreur) || `refus (${r.status})`}`);
      return d;
    };
    const fiche = async (code) => (await pool.query('SELECT id FROM hopitaux WHERE environnement = $1 AND code_etab = $2', [environnement, code])).rows[0];
    const etapes = [];
    for (const p of ECO.PRESTATAIRES.filter((x) => x.type === 'mecanisme_acces')) {
      let f = await fiche(p.code);
      if (!f) f = await sh('POST', '/hopitaux', { type_etablissement: p.type, modules: {}, nom: p.nom, code_etab: p.code, environnement, pays_code: 'CA', ville: p.ville,
        latitude: p.latitude, longitude: p.longitude, utilisateurs_prevus: p.comptes.length, utilisateurs_autorises: p.comptes.length + 2, contact_nom: `Direction fictive · ${p.nom}` });
      const h = await sh('GET', `/hopitaux/${f.id}`);
      if (!h.relie) await sh('POST', `/hopitaux/${h.id}/relier`, {});
      await sh('PUT', `/hopitaux/${h.id}/modules`, { modules: [{ code: 'profil_mah', licence: 'souscrit' }] });
      if (h.statut !== 'actif') await PC.activer(sh, h.id);
      etapes.push(`${p.code} : profil MAH, actif`);
    }
    for (const code of ECO.TRAJECTOIRES_SH) { const f = await fiche(code); if (f) { await sh('PUT', `/hopitaux/${f.id}/modules`, { modules: [{ code: 'trajectoires', licence: 'souscrit' }] }); etapes.push(`${code} : Trajectoires souscrit`); } }
    const r = await appeler(cible(environnement), 'POST', '/sh/demo-trajectoires/peupler', {}, { delaiMs: 600000 });
    await journal(pool, req.u, 'Démonstration trajectoires interétablissements', environnement, `${etapes.length} étapes · ${(r.scenarios || []).length} scénarios`, null);
    return { etapes, ...r };
  }));
  // Démonstration Continuité / Arrimo Network sur un environnement fictif déjà peuplé (4 déc. 2026) : rejouable, journalisée
  api.post('/demo-continuite', route(async (req) => {
    if (req.u.role !== 'administration') throw new ErreurSh(403, 'Réservé à l’administration.');
    const environnement = String(req.body.environnement || '');
    if (!['demo', 'demo_abc', 'pilote', 'recette'].includes(environnement)) throw new ErreurSh(409, 'Seulement dans un environnement fictif.');
    const r = await appeler(cible(environnement), 'POST', '/sh/demo-continuite/peupler', {}, { delaiMs: 300000 });
    await journal(pool, req.u, 'Démonstration continuité des soins', environnement, r.deja ? 'déjà en place' : `${(r.etablissements || []).join(', ')} · ${r.organisation}`);
    return r;
  }));
  /**
   * Démonstration RPA : « Résidence des Pins », type local RPA (moteur CHSLD), créée par le parcours SH habituel dans un
   * environnement fictif (fiche, type local, relier, import, liste de contrôle, activation), puis résidents fictifs.
   */
  const DEMO_RPA = new Map();
  api.get('/demo-rpa', route(async (req) => DEMO_RPA.get(String(req.query.environnement || '')) || { statut: 'aucune' }));
  api.post('/demo-rpa', route(async (req) => {
    const environnement = String(req.body.environnement || '');
    if (DEMO_RPA.get(environnement)?.statut === 'en_cours') throw new ErreurSh(409, 'Une création est déjà en cours dans cet environnement.');
    if (!['demo_abc', 'pilote'].includes(environnement)) throw new ErreurSh(409, 'La démonstration RPA se crée seulement dans un environnement fictif (Démo ABC ou pilote).');
    const { provisionner, RPA } = require('../../db/provisionner-chsld');
    const deja = (await pool.query('SELECT id, code_etab, statut, type_etablissement FROM hopitaux WHERE environnement = $1 AND code_etab = ANY($2)', [environnement, RPA.map((c) => c.code)])).rows;
    const bloquants = deja.filter((x) => x.type_etablissement !== 'chsld' || !['prospect', 'implantation'].includes(x.statut));
    if (bloquants.length) throw new ErreurSh(409, `Déjà créée dans cet environnement : ${bloquants.map((x) => x.code_etab).join(', ')}.`);
    const existants = Object.fromEntries(deja.map((x) => [x.code_etab, x.id]));
    const base = `http://127.0.0.1:${req.socket.localPort}`;
    const sh = async (methode, chemin, corps) => {
      const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', Authorization: req.get('authorization') }, body: corps ? JSON.stringify(corps) : undefined });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new ErreurSh(r.status, (d && d.erreur) || `Étape SH refusée (${r.status}).`);
      return d;
    };
    const etat = { statut: 'en_cours', debut: new Date().toISOString() }; DEMO_RPA.set(environnement, etat);
    (async () => {
      const lireStructure = (h) => appeler(cible(environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/structure/detaillee`);
      const crees = await provisionner(sh, { environnement, liste: RPA, modules: { portail_proches: true, messagerie_securisee: true }, existants, lireStructure });
      const peuplement = await appeler(cible(environnement), 'POST', '/sh/demo-rpa/peupler', {}, { delaiMs: 600000 });
      // Continuité des soins et Arrimo Network : réseau fictif, CLSC, conventions et scénarios (rejouable ; un échec n'annule pas la démonstration)
      await appeler(cible(environnement), 'POST', '/sh/demo-continuite/peupler', {}, { delaiMs: 300000 }).catch(() => null);
      await journal(pool, req.u, 'Démonstration RPA créée', crees.map((c) => c.code).join(', '), `environnement ${environnement} · ${peuplement.residents} résidents fictifs · ${peuplement.comptes.length} compte(s)`, null);
      Object.assign(etat, { statut: 'termine', fin: new Date().toISOString(), etablissements: crees.map((c) => ({ id: c.hopital_id, code: c.code, nom: c.nom, reprise: c.reprise })), comptes: peuplement.comptes, proche: peuplement.proche, residents: peuplement.residents });
    })().catch((e) => Object.assign(etat, { statut: 'echec', fin: new Date().toISOString(), erreur: e.message }));
    return etat;
  }));
  /** Licences proposées à la création : modules inclus souscrits, modules disponibles selon le choix, les autres non sélectionnés. */
  async function licencesInitiales(c, h, type, choix = {}, u) {
    for (const m of await catalogueType(c, type)) {
      // OG : licence décidée à part (fonctions détaillées) ; sans décision, l'établissement garde sa licence par défaut.
      if (m.code === 'og') continue;
      const voulu = choix && typeof choix === 'object' ? choix[m.code] : undefined;
      if (voulu !== undefined && typeof voulu !== 'boolean') throw new ErreurSh(400, 'Choix de module invalide.');
      if (voulu === true && ['a_venir', 'etude'].includes(m.statut)) throw new ErreurSh(409, `Le module « ${m.nom} » n’est pas encore disponible.`);
      // Optionnels : souscrits seulement sur choix explicite ; autres modules disponibles : souscrits sauf refus.
      // Profils d'une organisation de secours : par défaut selon son type (CCS → CCS ; entreprise ambulancière → Ambulance ;
      // Urgences-santé → les deux) ; un choix explicite l'emporte.
      const PROFIL_DEFAUT = { ccs: ['profil_ccs'], entreprise_ambulanciere: ['profil_ambulance'], urgences_sante: ['profil_ccs', 'profil_ambulance'], premiers_repondants: [] };
      const parDefaut = m.categorie === 'secours' ? (PROFIL_DEFAUT[type] || []).includes(m.code) : m.categorie !== 'optionnel';
      const licence = m.statut === 'inclus' || (m.statut === 'disponible' && (voulu === undefined ? parDefaut : voulu === true)) ? 'souscrit' : 'non_selectionne';
      await c.query(`INSERT INTO sh_hopital_modules(hopital_id,module_code,licence,modifie_par) VALUES($1,$2,$3,$4) ON CONFLICT(hopital_id,module_code) DO NOTHING`,
        [h, m.code, licence, u.email]);
    }
    const souscrits = (await c.query(`SELECT m.code FROM sh_hopital_modules l JOIN sh_modules_catalogue m ON m.code = l.module_code WHERE l.hopital_id = $1 AND l.licence = 'souscrit'`, [h])).rows.map((r) => r.code);
    for (const m of await catalogueType(c, type)) {
      const manque = souscrits.includes(m.code) ? m.dependances.filter((d) => !souscrits.includes(d)) : [];
      if (manque.length) throw new ErreurSh(409, `Le module ${m.nom} requiert : ${manque.join(', ')}.`);
    }
  }
  /** Choix de modules à transmettre à l'environnement (codes du référentiel Arrimo → actif ou non). */
  async function choixModulesEnvironnement(db, h) {
    const SH_VERS_ARRIMO = { civieres: 'urgence' };
    const rows = (await db.query(`SELECT c.code, c.statut, COALESCE(l.licence, 'non_selectionne') licence FROM sh_modules_catalogue c
      LEFT JOIN sh_hopital_modules l ON l.module_code = c.code AND l.hopital_id = $1 WHERE c.actif AND ${typeOk('c.', 2, 3)} AND c.statut = 'disponible'`, [h.id, h.type_etablissement || 'hopital', REGLES_CODE, permisCode(h.type_etablissement || 'hopital')])).rows;
    return Object.fromEntries(rows.map((r) => [SH_VERS_ARRIMO[r.code] || r.code, r.licence === 'souscrit']));
  }
  function champsHopital(b, existant = {}) {
    const v = {
      nom: texte(b.nom ?? existant.nom, 120),
      adresse: texte(b.adresse ?? existant.adresse),
      ville: texte(b.ville ?? existant.ville, 80),
      contact_nom: texte(b.contact_nom ?? existant.contact_nom, 120),
      contact_courriel: texte(b.contact_courriel ?? existant.contact_courriel, 120),
      contact_telephone: texte(b.contact_telephone ?? existant.contact_telephone, 40),
      environnement: String(b.environnement ?? existant.environnement ?? ''),
      code_etab: String(b.code_etab ?? existant.code_etab ?? '').trim().toUpperCase(),
      sous_domaine: b.sous_domaine !== undefined ? (texte(b.sous_domaine, 32) || '').toLowerCase() || null : existant.sous_domaine ?? null,
      latitude: b.latitude !== undefined ? b.latitude : existant.latitude,
      longitude: b.longitude !== undefined ? b.longitude : existant.longitude,
      raison_sociale: texte(b.raison_sociale ?? existant.raison_sociale, 180),
      identifiant_legal: texte(b.identifiant_legal ?? existant.identifiant_legal, 80),
      pays_code: require('./international').normaliserPays(b.pays_code??existant.pays_code??'CA'),
      region: texte(b.region ?? existant.region, 100),
      fuseau_horaire: String(b.fuseau_horaire ?? existant.fuseau_horaire ?? 'America/Toronto').trim(),
      utilisateurs_prevus: Number(b.utilisateurs_prevus ?? existant.utilisateurs_prevus ?? 0),
      utilisateurs_autorises: Number(b.utilisateurs_autorises ?? existant.utilisateurs_autorises ?? 0),
      type_etablissement: String(b.type_etablissement ?? existant.type_etablissement ?? 'hopital'),
    };
    // Type d'établissement : choisi en premier, seulement parmi les types opérationnels ; fixé une fois l'établissement relié.
    const TE = require('../types-etablissement');
    if (!Object.hasOwn(TE.TYPES, v.type_etablissement)) throw new ErreurSh(400, 'Type d’établissement invalide.');
    if (existant.type_etablissement !== v.type_etablissement && TE.TYPES[v.type_etablissement].statut !== 'operationnel') throw new ErreurSh(409, `Le type « ${TE.TYPES[v.type_etablissement].nom} » est prévu mais pas encore opérationnel : ses parcours ne sont pas développés.`);
    if (existant.id && existant.relie && existant.type_etablissement !== v.type_etablissement) throw new ErreurSh(409, 'Le type ne change plus une fois l’établissement créé dans son environnement.');
    if (!v.nom) throw new ErreurSh(400, 'Le nom de l’établissement est requis.');
    if (!Object.hasOwn(nomsEnvironnements(env),v.environnement)) throw new ErreurSh(400, 'Choisissez l’environnement : démonstration principale, Démo ABC, recette, pilote ou production.');
    if (!CODE_ETAB.test(v.code_etab)) throw new ErreurSh(400, 'Code d’établissement invalide : 2 à 12 lettres majuscules, chiffres ou tirets (ex. HOP-A).');
    if (!/^[A-Z]{2}$/.test(v.pays_code) || !Number.isInteger(v.utilisateurs_prevus) || v.utilisateurs_prevus < 0 ||
        !Number.isInteger(v.utilisateurs_autorises) || v.utilisateurs_autorises < 0 || v.utilisateurs_autorises < v.utilisateurs_prevus ||
        !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/.test(v.fuseau_horaire)) {
      throw new ErreurSh(400, 'Pays, fuseau horaire ou quotas d’utilisateurs invalides. Le nombre autorisé doit couvrir le nombre prévu.');
    }
    if (v.contact_courriel && !COURRIEL.test(v.contact_courriel)) throw new ErreurSh(400, 'Courriel du contact invalide.');
    if (v.sous_domaine && (!SOUS_DOMAINE.test(v.sous_domaine) || RESERVES.includes(v.sous_domaine))) throw new ErreurSh(400, 'Lien invalide : lettres minuscules, chiffres et tirets (ex. hopital-x).');
    for (const k of ['latitude', 'longitude']) {
      if (v[k] === '' || v[k] == null) { v[k] = null; continue; }
      const n = Number(String(v[k]).replace(',', '.'));
      if (!Number.isFinite(n) || Math.abs(n) > (k === 'latitude' ? 90 : 180)) throw new ErreurSh(400, 'Position invalide : latitude et longitude en degrés (ex. 45,4 et -71,89).');
      v[k] = n;
    }
    return v;
  }
  const unique = (e) => {
    if (e.code === '23505') throw new ErreurSh(409, String(e.constraint || '').includes('sous_domaine') ? 'Ce lien est déjà utilisé dans cet environnement.' : 'Ce code d’établissement existe déjà dans cet environnement.');
    throw e;
  };

  // Historique de lots : une reprise après une panne met à jour le résultat du même fichier,
  // elle n'ajoute pas une deuxième ligne qui ressemblerait à un second import.
  async function enregistrerImport(c, { hopitalId, type, empreinte: hash, lignes, resume, auteur, environnement }) {
    const cle = `${hopitalId}:${environnement}:${type}:${hash}`;
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [cle]);
    const existant = (await c.query(`SELECT id FROM imports WHERE hopital_id=$1 AND environnement=$2 AND type=$3 AND empreinte=$4
      ORDER BY quand DESC,id DESC LIMIT 1 FOR UPDATE`, [hopitalId, environnement, type, hash])).rows[0];
    const valeurs = [lignes, resume.creer, resume.maj, resume.inchange, auteur];
    if (existant) await c.query(`UPDATE imports SET lignes=$2,creations=$3,mises_a_jour=$4,inchangees=$5,auteur=$6,quand=now() WHERE id=$1`, [existant.id, ...valeurs]);
    else await c.query(`INSERT INTO imports (hopital_id,type,empreinte,lignes,creations,mises_a_jour,inchangees,auteur,environnement)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [hopitalId, type, hash, ...valeurs, environnement]);
  }

  api.post('/hopitaux', route(async (req) => {
    const v = champsHopital(req.body);
    v.type_local_id = await resoudreTypeLocal(pool, req.body, v);
    if (v.type_local_id) { const off = (await pool.query('SELECT modules_desactives FROM sh_types_locaux WHERE id = $1', [v.type_local_id])).rows[0].modules_desactives; req.body.modules = { ...Object.fromEntries(off.map((m) => [m, false])), ...(req.body.modules || {}) }; }
    const id = await transaction(pool, async (c) => {
      const h = (await c.query(`INSERT INTO hopitaux (nom, adresse, ville, contact_nom, contact_courriel, contact_telephone, environnement, code_etab, sous_domaine, latitude, longitude,
        raison_sociale,identifiant_legal,pays_code,region,fuseau_horaire,utilisateurs_prevus,utilisateurs_autorises,type_etablissement,type_local_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [v.nom, v.adresse, v.ville, v.contact_nom, v.contact_courriel, v.contact_telephone, v.environnement, v.code_etab, v.sous_domaine, v.latitude, v.longitude,
        v.raison_sociale,v.identifiant_legal,v.pays_code,v.region,v.fuseau_horaire,v.utilisateurs_prevus,v.utilisateurs_autorises,v.type_etablissement,v.type_local_id]).catch(unique)).rows[0].id;
      await creerEtapes(c, h);
      await licencesInitiales(c, h, v.type_etablissement, req.body.modules, req.u);
      await journal(c, req.u, 'Hôpital créé', `${v.code_etab} · ${v.nom}`, `environnement ${v.environnement}`, h);
      return h;
    });
    return hopital(id);
  }));

  /** Fiche établissement créée depuis l'organisation CRM (client signé ou prospect avancé) : liée, projets rattachés. */
  api.post('/crm/organisations/:id/hopital', route(async (req) => {
    const org = (await pool.query('SELECT * FROM sh_crm_organisations WHERE id = $1', [entier(req.params.id)])).rows[0];
    if (!org) throw new ErreurSh(404, 'Organisation introuvable.');
    if (org.hopital_id) throw new ErreurSh(409, 'Cette organisation a déjà sa fiche établissement.');
    const decideur = (await pool.query('SELECT * FROM sh_crm_contacts WHERE organisation_id = $1 ORDER BY decideur DESC, id LIMIT 1', [org.id])).rows[0];
    const v = champsHopital({ nom: org.nom, adresse: org.adresse, ville: org.ville, region: org.region, pays_code: org.pays_code,
      contact_nom: decideur?.nom, contact_courriel: decideur?.courriel, contact_telephone: decideur?.telephone, ...req.body });
    if(v.pays_code!==org.pays_code)throw new ErreurSh(409,'Le client et l’établissement doivent appartenir au même pays.');
    const id = await transaction(pool, async (c) => {
      const actuelle=(await c.query('SELECT hopital_id FROM sh_crm_organisations WHERE id=$1 FOR UPDATE',[org.id])).rows[0];
      if(!actuelle||actuelle.hopital_id)throw new ErreurSh(409,'Cette organisation a déjà sa fiche établissement.');
      const h = (await c.query(`INSERT INTO hopitaux (nom, adresse, ville, contact_nom, contact_courriel, contact_telephone, environnement, code_etab, sous_domaine, latitude, longitude,
        raison_sociale,identifiant_legal,pays_code,region,fuseau_horaire,utilisateurs_prevus,utilisateurs_autorises,organisation_id,type_etablissement)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [v.nom, v.adresse, v.ville, v.contact_nom, v.contact_courriel, v.contact_telephone, v.environnement, v.code_etab, v.sous_domaine, v.latitude, v.longitude,
        v.raison_sociale, v.identifiant_legal, v.pays_code, v.region, v.fuseau_horaire, v.utilisateurs_prevus, v.utilisateurs_autorises,org.id,v.type_etablissement]).catch(unique)).rows[0].id;
      await creerEtapes(c, h);
      await licencesInitiales(c, h, v.type_etablissement, req.body.modules, req.u);
      await c.query(`UPDATE sh_crm_organisations SET hopital_id = $2, modifie_le = now() WHERE id = $1`, [org.id, h]);
      await c.query('UPDATE sh_projets SET hopital_id = $2, modifie_le = now() WHERE organisation_id = $1 AND hopital_id IS NULL', [org.id, h]);
      await c.query('UPDATE sh_contrats SET hopital_id = $2 WHERE hopital_id IS NULL AND opportunite_id IN (SELECT id FROM sh_opportunites WHERE organisation_id = $1)', [org.id, h]);
      await c.query('UPDATE sh_factures SET hopital_id = $2 WHERE organisation_id = $1 AND hopital_id IS NULL', [org.id, h]);
      // Contrat déjà signé : l'élément « Contrat signé » de l'étape 1 est coché.
      if ((await c.query(`SELECT 1 FROM sh_contrats c JOIN sh_opportunites p ON p.id = c.opportunite_id WHERE p.organisation_id = $1 AND c.statut = 'signe'`, [org.id])).rowCount) await cocher(c, h, 'contrat_signe', req.u);
      if (v.raison_sociale && v.identifiant_legal && v.contact_nom) await terminerTacheAuto(c, h, 'donnees_administratives', req.u);
      await journal(c, req.u, 'Hôpital créé depuis le CRM', `${v.code_etab} · ${v.nom}`, `organisation ${org.id} · environnement ${v.environnement}`, h);
      return h;
    });
    return hopital(id);
  }));

  /** Fiche complète d'un hôpital (aussi utilisée par le rapport de go-live). */
  async function fiche(id) {
    const h = await hopital(id);
    const etapes = (await pool.query(`SELECT e.*, COALESCE(json_agg(v.* ORDER BY v.rang) FILTER (WHERE v.id IS NOT NULL), '[]') AS verifications
      FROM etapes e LEFT JOIN verifications v ON v.etape_id = e.id WHERE e.hopital_id = $1 GROUP BY e.id ORDER BY e.rang`, [h.id])).rows
      .map((e) => ({ ...e, date_prevue: jourIso(e.date_prevue), date_reelle: jourIso(e.date_reelle), nom: ETAPES[e.rang - 1].nom }));
    const imports = (await pool.query('SELECT * FROM imports WHERE hopital_id = $1 ORDER BY quand DESC LIMIT 50', [h.id])).rows;
    const activations = (await pool.query('SELECT * FROM activations WHERE hopital_id = $1 ORDER BY quand DESC LIMIT 50', [h.id])).rows;
    const sites = (await pool.query('SELECT * FROM sh_sites WHERE hopital_id=$1 ORDER BY id', [h.id])).rows;
    const contacts = (await pool.query('SELECT * FROM sh_contacts WHERE hopital_id=$1 ORDER BY id', [h.id])).rows;
    const modules = (await pool.query(`SELECT c.code,c.nom,c.nom_en,c.description,c.version,ARRAY(SELECT d FROM unnest(c.dependances) d WHERE d IN (SELECT x.code FROM sh_modules_catalogue x WHERE x.actif AND ${typeOk('x.', 2, 3)})) AS dependances,c.parametres AS parametres_defaut,c.categorie,c.statut,c.note,
      COALESCE(m.licence,'non_selectionne') AS licence,COALESCE(m.parametres,'{}'::jsonb) AS parametres
      FROM sh_modules_catalogue c LEFT JOIN sh_hopital_modules m ON m.module_code=c.code AND m.hopital_id=$1 WHERE c.actif AND ${typeOk('c.', 2, 3)} ORDER BY c.ordre, c.nom`, [h.id, h.type_etablissement || 'hopital', REGLES_CODE, permisCode(h.type_etablissement || 'hopital')])).rows;
    let comptes = { prevus: h.utilisateurs_prevus || 0, autorises: h.utilisateurs_autorises || 0, actifs: null, invites: null, par_role: null };
    try {
      const distComptes = await appeler(cible(h.environnement), 'GET', `/sh/etablissements/${h.code_etab}/comptes`);
      comptes = { ...comptes, actifs: distComptes.filter((u) => !u.invitation_en_attente).length, invites: distComptes.filter((u) => u.invitation_en_attente).length,
        par_role: Object.fromEntries([...new Set(distComptes.map((u) => u.role))].sort().map((role) => [role, { invites: distComptes.filter((u) => u.role === role && u.invitation_en_attente).length,
          actifs: distComptes.filter((u) => u.role === role && !u.invitation_en_attente).length }])) };
    } catch { /* un environnement hors ligne ne doit pas bloquer l'accès à la fiche */ }
    const manquants = etapes.filter((e) => e.rang < RANG_GOLIVE).flatMap((e) => e.verifications.filter((x) => !x.faite).map((x) => `${e.nom} : ${x.libelle}`));
    const roles = (await pool.query('SELECT * FROM formation_roles WHERE hopital_id = $1', [h.id])).rows;
    const elements = (await pool.query('SELECT * FROM formation_elements WHERE hopital_id = $1 ORDER BY rang', [h.id])).rows;
    for (const r of roles) r.seance_le = jourIso(r.seance_le);
    const formation = FORMATION.map((f) => ({ ...roles.find((r) => r.role === f.role), role: f.role, nom: f.nom, elements: elements.filter((e) => e.role === f.role) }));
    const productions = ciblesSh().filter((c) => estCodeProduction(c.code)).map((c) => ({ code: c.code, nom: c.nom }));
    const production = productions.length > 0;
    return { ...presenter(h, await etablissementsDistants([h.environnement])), etapes, imports, activations, formation, sites, contacts, modules, comptes,
      assistant_etapes: [
        { rang: 1, code: 'identite', nom: 'Identité', etapes: ['contrat','configuration'] },
        { rang: 2, code: 'structure', nom: 'Structure et capacités', etapes: ['import'] },
        { rang: 3, code: 'acces_modules', nom: 'Accès et modules', etapes: [] },
        { rang: 4, code: 'implantation', nom: 'Implantation et tests', etapes: ['tests'] },
        { rang: 5, code: 'formation', nom: 'Formation', etapes: ['formation'] },
        { rang: 6, code: 'activation', nom: 'Activation et suivi', etapes: ['golive','production'] },
      ], manquants,
      peut_activer: h.relie && !manquants.length,
      golive: { possible: ['recette','pilote'].includes(h.environnement) && h.relie && !manquants.length && production, production_reliee: production, productions } };
  }
  api.get('/hopitaux/:id', route((req) => fiche(entier(req.params.id))));
  // Garantie de continuité (20 nov. 2026) : export complet d'un client, réservé à l'administration ; archive chiffrée au repos,
  // lien à usage unique valable 1 h ; journal avec l'auteur, la taille et l'empreinte. Contient des renseignements personnels en production.
  api.post('/hopitaux/:id/export', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Établissement non relié à un environnement.');
    const a = await appeler(cible(h.environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/export?par=${encodeURIComponent(req.u.email)}`, null, { delaiMs: 120000 });
    const octets = Buffer.from(a.base64, 'base64');
    if (require('crypto').createHash('sha256').update(octets).digest('hex') !== a.sha256) throw new ErreurSh(502, 'Archive altérée pendant le transfert.');
    const { stockage_ref } = await require('./documents').ecrire(octets, env);
    const jeton = require('crypto').randomBytes(24).toString('base64url');
    const empreinte = require('crypto').createHash('sha256').update(jeton).digest('hex');
    await pool.query(`INSERT INTO sh_exports_clients (hopital_id, jeton_empreinte, nom_fichier, stockage_ref, taille, sha256, tables, lignes, expire_le, cree_par)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + interval '1 hour', $9)`, [h.id, empreinte, a.nom, stockage_ref, a.taille, a.sha256, a.tables, a.lignes, req.u.id]);
    await journal(pool, req.u, 'Export complet des données préparé', `${h.code_etab} · ${h.nom}`, `${a.tables} tables · ${a.lignes} lignes · ${a.taille} octets · sha256 ${a.sha256}`, h.id);
    return { lien: `/api/exports/${jeton}`, expire_dans_min: 60, nom: a.nom, taille: a.taille, sha256: a.sha256, tables: a.tables, lignes: a.lignes };
  }));
  api.get('/exports/:jeton', async (req, res, next) => {
    try {
      const empreinte = require('crypto').createHash('sha256').update(String(req.params.jeton)).digest('hex');
      const x = (await pool.query(`UPDATE sh_exports_clients SET telecharge_le = now() WHERE jeton_empreinte = $1 AND telecharge_le IS NULL AND expire_le > now() RETURNING *`, [empreinte])).rows[0];
      if (!x) throw new ErreurSh(410, 'Lien expiré ou déjà utilisé.');
      const octets = await require('./documents').lire({ stockage_ref: x.stockage_ref, empreinte: x.sha256 }, env);
      await journal(pool, req.u, 'Export complet des données téléchargé', x.nom_fichier, `${x.taille} octets · sha256 ${x.sha256}`, x.hopital_id);
      res.set('Content-Type', 'application/zip').set('Content-Disposition', `attachment; filename="${x.nom_fichier}"`).set('Cache-Control', 'no-store').send(octets);
    } catch (e) { next(e); }
  });
  api.get('/hopitaux/:id/structure', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!['recette','pilote'].includes(h.environnement) || h.golive_le || h.statut === 'actif') throw new ErreurSh(409, 'La structure est modifiable dans SH uniquement avant le Go Live en recette. Après activation, Arrimo est la référence opérationnelle.');
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord cet établissement à la recette.');
    return appeler(cible(h.environnement), 'GET', `/sh/etablissements/${h.code_etab}/structure/detaillee`);
  }));

  api.put('/hopitaux/:id', route(async (req) => {
    const avant = await hopital(entier(req.params.id));
    const v = champsHopital(req.body, avant);
    profilsPays.verifierChangementPays(avant,v);
    v.type_local_id = await resoudreTypeLocal(pool, req.body, v, avant);
    if (avant.relie && (v.environnement !== avant.environnement || v.code_etab !== avant.code_etab)) {
      throw new ErreurSh(409, 'L’hôpital est déjà relié à son établissement : l’environnement et le code ne peuvent plus changer.');
    }
    let statut = avant.statut;
    if (req.body.statut !== undefined && req.body.statut !== avant.statut) {
      if (!['prospect', 'implantation'].includes(req.body.statut) || !['prospect', 'implantation'].includes(avant.statut)) {
        throw new ErreurSh(409, 'Les statuts « actif » et « suspendu » suivent l’activation et la désactivation du module.');
      }
      statut = req.body.statut;
    }
    // Le lien propre est aussi réglé dans l'environnement, si l'établissement y existe
    if (avant.relie && v.sous_domaine !== avant.sous_domaine) {
      await appeler(cible(avant.environnement), 'PUT', `/sh/etablissements/${avant.code_etab}`, { sous_domaine: v.sous_domaine, par: req.u.email });
    }
    const changes = Object.keys(v).filter((k) => String(v[k] ?? '') !== String(avant[k] ?? '')).concat(statut !== avant.statut ? ['statut'] : []);
    await transaction(pool, async (c) => {
      await c.query(`UPDATE hopitaux SET nom = $2, adresse = $3, ville = $4, contact_nom = $5, contact_courriel = $6, contact_telephone = $7,
        environnement = $8, code_etab = $9, sous_domaine = $10, latitude = $11, longitude = $12, statut = $13,
        raison_sociale=$14,identifiant_legal=$15,pays_code=$16,region=$17,fuseau_horaire=$18,utilisateurs_prevus=$19,utilisateurs_autorises=$20,type_etablissement=$21,type_local_id=$22 WHERE id = $1`,
      [avant.id, v.nom, v.adresse, v.ville, v.contact_nom, v.contact_courriel, v.contact_telephone, v.environnement, v.code_etab, v.sous_domaine,
        v.latitude, v.longitude, statut, v.raison_sociale, v.identifiant_legal, v.pays_code, v.region, v.fuseau_horaire, v.utilisateurs_prevus, v.utilisateurs_autorises, v.type_etablissement, v.type_local_id]).catch(unique);
      // Changement de type avant la création dans l'environnement : les licences repartent des modules du nouveau type.
      if (v.type_etablissement !== (avant.type_etablissement || 'hopital')) {
        await c.query(`DELETE FROM sh_hopital_modules WHERE hopital_id = $1`, [avant.id]);
        await licencesInitiales(c, avant.id, v.type_etablissement, req.body.modules, req.u);
      }
      if (v.sous_domaine && avant.relie) await cocher(c, avant.id, 'lien_defini', req.u);
      if (v.raison_sociale && v.identifiant_legal && v.contact_nom) await terminerTacheAuto(c, avant.id, 'donnees_administratives', req.u);
      if (changes.length) await journal(c, req.u, 'Fiche modifiée', `${v.code_etab} · ${v.nom}`, changes.join(', '), avant.id);
    });
    return hopital(avant.id);
  }));

  api.put('/hopitaux/:id/dossier', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    const sites = Array.isArray(req.body.sites) ? req.body.sites : [];
    const contacts = Array.isArray(req.body.contacts) ? req.body.contacts : [];
    if (sites.length > 100 || contacts.length > 300) throw new ErreurSh(400, 'Le dossier dépasse les limites de sites ou contacts.');
    await transaction(pool, async (c) => {
      const sitesIds = new Set();
      for (const s of sites) {
        const code = String(s.code || '').trim().toUpperCase(); const nom = texte(s.nom, 120);
        if (!/^[A-Z0-9-]{2,20}$/.test(code) || !nom) throw new ErreurSh(400, 'Chaque site doit avoir un code unique et un nom.');
        let lat = s.latitude == null || s.latitude === '' ? null : Number(s.latitude);
        let lon = s.longitude == null || s.longitude === '' ? null : Number(s.longitude);
        if ((lat != null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) || (lon != null && (!Number.isFinite(lon) || Math.abs(lon) > 180))) throw new ErreurSh(400, 'Coordonnées de site invalides.');
        let idSite;
        if (s.id) {
          const r = await c.query(`UPDATE sh_sites SET code=$3,nom=$4,adresse=$5,ville=$6,region=$7,pays_code=$8,latitude=$9,longitude=$10,modifie_le=now()
            WHERE id=$1 AND hopital_id=$2 RETURNING id`, [entier(s.id), h.id, code, nom, texte(s.adresse), texte(s.ville,80), texte(s.region,100), String(s.pays_code || h.pays_code).toUpperCase(), lat, lon]);
          if (!r.rowCount) throw new ErreurSh(404, 'Site introuvable dans cet établissement.'); idSite = r.rows[0].id;
        } else idSite = (await c.query(`INSERT INTO sh_sites(hopital_id,code,nom,adresse,ville,region,pays_code,latitude,longitude)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(hopital_id,code) DO UPDATE SET nom=EXCLUDED.nom,adresse=EXCLUDED.adresse,
          ville=EXCLUDED.ville,region=EXCLUDED.region,pays_code=EXCLUDED.pays_code,latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,modifie_le=now() RETURNING id`,
        [h.id, code, nom, texte(s.adresse), texte(s.ville,80), texte(s.region,100), String(s.pays_code || h.pays_code).toUpperCase(), lat, lon])).rows[0].id;
        sitesIds.add(String(idSite));
      }
      for (const x of contacts) {
        const nom=texte(x.nom,120), courriel=texte(x.courriel,160); const siteId=x.site_id == null || x.site_id === '' ? null : String(entier(x.site_id));
        if (!nom || (courriel && !COURRIEL.test(courriel))) throw new ErreurSh(400, 'Nom ou courriel de contact invalide.');
        if (siteId && !sitesIds.has(siteId) && !(await c.query('SELECT 1 FROM sh_sites WHERE id=$1 AND hopital_id=$2',[siteId,h.id])).rowCount) throw new ErreurSh(400, 'Le site du contact ne correspond pas à cet établissement.');
        if (x.id) {
          const r=await c.query(`UPDATE sh_contacts SET site_id=$3,nom=$4,fonction=$5,courriel=$6,telephone=$7,categorie=$8,modifie_le=now() WHERE id=$1 AND hopital_id=$2`,
            [entier(x.id),h.id,siteId,nom,texte(x.fonction,120),courriel,texte(x.telephone,40),texte(x.categorie,40)||'general']);
          if (!r.rowCount) throw new ErreurSh(404,'Contact introuvable dans cet établissement.');
        } else {
          const categorie=texte(x.categorie,40)||'general';
          // Rejouer un dossier n'ajoute pas un second contact. Le verrou couvre deux enregistrements concurrents.
          const cleContact=`${h.id}:${(courriel||nom).toLowerCase()}:${categorie.toLowerCase()}`;
          await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[cleContact]);
          const deja=(await c.query(`SELECT id FROM sh_contacts WHERE hopital_id=$1 AND categorie=$2 AND
            (CASE WHEN $3::text IS NOT NULL THEN lower(courriel)=lower($3) ELSE lower(nom)=lower($4) END) ORDER BY id LIMIT 1 FOR UPDATE`,
          [h.id,categorie,courriel,nom])).rows[0];
          if(deja) await c.query(`UPDATE sh_contacts SET site_id=$2,nom=$3,fonction=$4,courriel=$5,telephone=$6,modifie_le=now() WHERE id=$1`,
            [deja.id,siteId,nom,texte(x.fonction,120),courriel,texte(x.telephone,40)]);
          else await c.query(`INSERT INTO sh_contacts(hopital_id,site_id,nom,fonction,courriel,telephone,categorie) VALUES($1,$2,$3,$4,$5,$6,$7)`,
            [h.id,siteId,nom,texte(x.fonction,120),courriel,texte(x.telephone,40),categorie]);
        }
      }
      await journal(c, req.u, 'Dossier établissement modifié', `${h.code_etab} · ${h.nom}`, `${nombre(sites.length, 'site')}, ${nombre(contacts.length, 'contact')}`, h.id);
    });
    return fiche(h.id);
  }));

  api.get('/hopitaux/:id/configuration-operationnelle', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    return appeler(cible(h.environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/configuration-operationnelle`);
  }));
  api.put('/hopitaux/:id/configuration-operationnelle', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    const b = require('../configuration-operationnelle').normaliser(req.body, h.type_etablissement || 'hopital');
    const resultat = await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/configuration-operationnelle`,
      { ...b, version: req.body.version, par: req.u.email });
    await journal(pool, req.u, 'Configuration opérationnelle publiée', h.code_etab, JSON.stringify(b), h.id);
    return resultat;
  }));
  /* Activation hiérarchique (27 nov. 2026) : modules et sous-modules du registre universel, par établissement. Seule l'administration SH
     modifie ce périmètre ; l'environnement l'applique à ses menus, routes, API, notifications et exports ; chaque changement est journalisé
     ici ET dans l'environnement. Rien n'est supprimé : données, historiques et événements Chrono restent. */
  api.get('/hopitaux/:id/sous-modules', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    const REG = require('../registre-modules'); const secours = TE.estSecours(h.type_etablissement);
    const famille = secours ? 'secours' : REG.familleDe(h.type_etablissement || 'hopital');
    if (!famille) return { famille: null, nav: [], desactives: [] };
    const conf = !h.relie ? { modules: {} } : secours ? await appeler(cible(h.environnement), 'GET', `/sh/organisations-secours/${encodeURIComponent(h.code_etab)}/configuration`)
      : await appeler(cible(h.environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/configuration-operationnelle`);
    return { famille, nav: REG.navDe(famille), seuils: conf.seuils || null, heure: conf.heure || null, desactives: Object.keys(conf.modules || {}).filter((k) => k.startsWith('sm:') && conf.modules[k] === false).map((k) => k.slice(3)),
      services_techniques: REG.SERVICES_TECHNIQUES, offres: REG.OFFRES };
  }));
  // Territoire (cahier n° 3) : région, groupe, activation de Chrono régional / provincial
  api.get('/hopitaux/:id/territoire', route(async (req) => { const h = await hopital(entier(req.params.id)); if (!h.relie) return null;
    return appeler(cible(h.environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/territoire`); }));
  api.put('/hopitaux/:id/territoire', route(async (req) => { const h = await hopital(entier(req.params.id)); if (!h.relie) throw new ErreurSh(409, 'Créez et reliez d’abord l’établissement dans son environnement.');
    const r = await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/territoire`, { ...req.body, par: req.u.email });
    await journal(pool, req.u, 'Territoire modifié', `${h.code_etab} · ${h.nom}`, (r.detail || []).join(' · ')); return r; }));
  // Arrimo Network (addendum du 4 déc. 2026) : réseaux de coordination, adhésions (plusieurs par établissement) et conventions de partage
  // (services autorisés, niveau d'information, période). Rien n'est partagé sans convention active ; tout est journalisé ici et dans l'environnement.
  api.get('/reseaux-coordination', route(async (req) => appeler(cible(String(req.query.environnement || '')), 'GET', '/sh/reseaux')));
  for (const [chemin, cibleChemin, libelle] of [['/reseaux-coordination', '/sh/reseaux', 'Réseau de coordination enregistré'],
    ['/reseaux-coordination/membres', '/sh/reseaux/membres', 'Adhésion à un réseau modifiée'], ['/reseaux-coordination/conventions', '/sh/conventions', 'Convention de partage enregistrée']]) {
    api.post(chemin, route(async (req) => {
      if (!['administration', 'implantation'].includes(req.u.role)) throw new ErreurSh(403, 'Réservé à l’administration et à l’implantation.');
      const { environnement, ...corps } = req.body || {};
      const r = await appeler(cible(String(environnement || '')), 'POST', cibleChemin, corps);
      await journal(pool, req.u, libelle, String(environnement), JSON.stringify(corps).slice(0, 400));
      return r;
    }));
  }
  // Grille d'escalade d'un établissement (2 déc. 2026) : lecture et modification depuis SH, journalisées des deux côtés
  api.get('/hopitaux/:id/escalades', route(async (req) => {
    const h = await hopital(entier(req.params.id)); if (!h.relie || TE.estSecours(h.type_etablissement)) return { grille: {} };
    return appeler(cible(h.environnement), 'GET', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/escalades`);
  }));
  api.put('/hopitaux/:id/escalades', route(async (req) => {
    const h = await hopital(entier(req.params.id)); if (!h.relie) throw new ErreurSh(409, 'Créez et reliez d’abord l’établissement dans son environnement.');
    const r = await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/escalades`, { type: req.body?.type, niveaux: req.body?.niveaux, par: req.u.email });
    await journal(pool, req.u, 'Grille d’escalade modifiée', `${h.code_etab} · ${h.nom}`, `${req.body?.type} : ${(req.body?.niveaux || []).map((n) => `${n.role} ${n.delai_min} min`).join(' → ')}`);
    return r;
  }));
  // Heure locale et seuils Chrono d'un établissement (30 nov. 2026) : fuseau saisi (vide = automatique selon la position exacte) ; journalisé
  api.put('/hopitaux/:id/heure-seuils', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Créez et reliez d’abord l’établissement dans son environnement.');
    if (TE.estSecours(h.type_etablissement)) throw new ErreurSh(400, 'Les organisations de secours ont leurs propres seuils.');
    const b = req.body || {}; const corps = { par: req.u.email };
    if (b.fuseau !== undefined) { if (b.fuseau !== '' && !require('../fuseau').valide(b.fuseau)) throw new ErreurSh(400, 'Fuseau horaire inconnu (exemple : America/Toronto).'); corps.fuseau = b.fuseau; }
    if (b.seuils_operations !== undefined) corps.seuils_operations = b.seuils_operations;
    if (Object.keys(corps).length === 1) throw new ErreurSh(400, 'Aucun changement.');
    const r = await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${encodeURIComponent(h.code_etab)}`, corps);
    await journal(pool, req.u, 'Heure locale et seuils modifiés', `${h.code_etab} · ${h.nom}`, `fuseau ${r.fuseau_saisi || 'automatique'} · seuils ${JSON.stringify(r.seuils_operations || {})}`);
    return { fuseau_saisi: r.fuseau_saisi, fuseau_auto: r.fuseau_auto, seuils_operations: r.seuils_operations };
  }));
  api.put('/hopitaux/:id/sous-modules', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Créez et reliez d’abord l’établissement dans son environnement.');
    const REG = require('../registre-modules'); const secours = TE.estSecours(h.type_etablissement);
    const valides = REG.clesSousModules(secours ? 'secours' : REG.familleDe(h.type_etablissement || 'hopital'));
    const sm = req.body?.sous_modules || {}; const seuils = req.body?.seuils;
    if (typeof sm !== 'object' || Array.isArray(sm) || Object.entries(sm).some(([k, v]) => !valides.includes(k) || typeof v !== 'boolean')) throw new ErreurSh(400, 'Sous-module inconnu ou valeur invalide.');
    if (seuils && !secours) throw new ErreurSh(400, 'Les seuils d’immobilisation concernent les organisations de secours.');
    if (!Object.keys(sm).length && !seuils) throw new ErreurSh(400, 'Aucun changement.');
    const r = secours ? await appeler(cible(h.environnement), 'PUT', `/sh/organisations-secours/${encodeURIComponent(h.code_etab)}/configuration`, { ...(Object.keys(sm).length ? { sous_modules: sm } : {}), ...(seuils ? { seuils } : {}), par: req.u.email })
      : await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${encodeURIComponent(h.code_etab)}`, { sous_modules: sm, par: req.u.email });
    await journal(pool, req.u, 'Sous-modules modifiés', `${h.code_etab} · ${h.nom}`, [...Object.entries(sm).map(([k, v]) => `${k} ${v ? 'activé' : 'désactivé'}`), ...(seuils ? [`seuils ${seuils.vigilance_min}/${seuils.escalade_min} min`] : [])].join(', '), h.id);
    return { modules: r.modules };
  }));
  api.post('/hopitaux/:id/specialites', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (typeof req.body.specialite !== 'string' || !/^[A-Z][A-Z0-9_-]{0,29}$/.test(req.body.specialite)) throw new ErreurSh(400, 'Spécialité invalide.');
    const resultat = await appeler(cible(h.environnement), 'POST', `/sh/etablissements/${encodeURIComponent(h.code_etab)}/specialites`,
      { specialite: req.body.specialite, par: req.u.email });
    await journal(pool, req.u, 'Spécialité activée dans Arrimo', h.code_etab, req.body.specialite, h.id);
    return resultat;
  }));
  api.put('/hopitaux/:id/modules', route(async (req) => {
    const h=await hopital(entier(req.params.id)); const modules=Array.isArray(req.body.modules)?req.body.modules:[];
    if (modules.length>30) throw new ErreurSh(400,'Trop de modules dans la requête.');
    if(req.u.role==='commercial'&&modules.some((m)=>!['non_selectionne','propose'].includes(m.licence))) throw new ErreurSh(403,'Le rôle commercial peut préparer une proposition, mais seul l’administrateur enregistre une licence souscrite ou suspendue.');
    const catalogue=(await pool.query(`SELECT code,nom,ARRAY(SELECT d FROM unnest(dependances) d WHERE d IN (SELECT x.code FROM sh_modules_catalogue x WHERE x.actif AND ${typeOk('x.', 1, 2)})) AS dependances,types,statut FROM sh_modules_catalogue WHERE actif AND ${typeOk('', 1, 2)}`,[h.type_etablissement||'hopital', REGLES_CODE, permisCode(h.type_etablissement||'hopital')])).rows;
    const map=new Map(catalogue.map((m)=>[m.code,m])); const choisis=new Set(modules.filter((m)=>m.licence==='souscrit').map((m)=>m.code));
    for (const m of modules) {
      const c=map.get(m.code); if(!c) throw new ErreurSh(400,'Module inconnu, inactif ou incompatible avec ce type d’établissement.');
      if(['a_venir','etude'].includes(c.statut)&&['souscrit','propose'].includes(m.licence)) throw new ErreurSh(409,`Le module « ${c.nom} » n’est pas encore disponible.`);
      if(c.statut==='inclus'&&m.licence!=='souscrit') throw new ErreurSh(409,`Le module « ${c.nom} » fait partie du socle commun : il reste inclus.`);
    }
    for (const code of choisis) {
      const m=map.get(code); if(!m) throw new ErreurSh(400,'Module inconnu ou inactif.');
      const manque=m.dependances.filter((d)=>!choisis.has(d)); if(manque.length) throw new ErreurSh(409,`Le module ${code} requiert : ${manque.join(', ')}.`);
    }
    const avant=new Map((await pool.query('SELECT module_code,licence FROM sh_hopital_modules WHERE hopital_id=$1',[h.id])).rows.map((r)=>[r.module_code,r.licence]));
    const changements=modules.filter((m)=>(avant.get(m.code)||'non_selectionne')!==m.licence).map((m)=>`${m.code} : ${avant.get(m.code)||'non_selectionne'} → ${m.licence}`);
    await transaction(pool,async(c)=>{
      for(const m of modules){
        if(!map.has(m.code)||!['non_selectionne','propose','souscrit','suspendu'].includes(m.licence)) throw new ErreurSh(400,'Module ou licence invalide.');
        if(m.parametres !== undefined && (!m.parametres||typeof m.parametres!=='object'||Array.isArray(m.parametres))) throw new ErreurSh(400,'Les paramètres du module doivent former un objet JSON.');
        await c.query(`INSERT INTO sh_hopital_modules(hopital_id,module_code,licence,parametres,modifie_par) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(hopital_id,module_code) DO UPDATE SET licence=EXCLUDED.licence,parametres=EXCLUDED.parametres,modifie_par=EXCLUDED.modifie_par,modifie_le=now()`,
          [h.id,m.code,m.licence,JSON.stringify(m.parametres||{}),req.u.email]);
      }
      if (choisis.size) await terminerTacheAuto(c, h.id, 'modules', req.u);
      await journal(c,req.u,'Catalogue de modules modifié',`${h.code_etab} · ${h.nom}`,`${nombre(choisis.size, 'licence souscrite', 'licences souscrites')}${changements.length?` · ${changements.join(' ; ')}`:''}`,h.id);
    });
    // Client déjà relié : modules (ou profils d'une organisation de secours) transmis un par un à son environnement
    let modules_transmis = null;
    if (h.relie) {
      try {
        const choix = await choixModulesEnvironnement(pool, h);
        if (TE.estSecours(h.type_etablissement)) await appeler(cible(h.environnement), 'PUT', `/sh/organisations-secours/${h.code_etab}`, { profils_choix: choix, par: req.u.email });
        else {
          // Seuls les modules optionnels (activés explicitement) suivent la licence ; les autres restent réglés par la
          // configuration opérationnelle (jamais écrasée ici)
          const connus = Object.fromEntries(Object.entries(choix).filter(([code]) => TE.MODULES.some((m) => m.code === code && m.drapeau && m.categorie === 'optionnel' && m.types.includes(h.type_etablissement || 'hopital'))));
          await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${h.code_etab}`, { modules_choix: connus, par: req.u.email });
        }
        modules_transmis = true;
      } catch (e) { modules_transmis = false; await journal(pool, req.u, 'Modules non transmis', `${h.code_etab} · ${h.nom}`, String(e.message || '').slice(0, 200), h.id); }
    }
    // Établissement déjà relié : la licence OG est transmise à son environnement (réglages locaux conservés).
    const og_licence = h.relie && !TE.estSecours(h.type_etablissement) ? await require('./og-licence').transmettre(pool, appeler, cible(h.environnement), h, req.u.email) : null;
    if (og_licence && !og_licence.ignoree) await journal(pool, req.u, og_licence.transmise ? 'Licence OG transmise' : 'Licence OG non transmise', `${h.code_etab} · ${h.nom}`, og_licence.transmise ? JSON.stringify(og_licence.licence) : og_licence.raison, h.id);
    return { ...(await fiche(h.id)), og_licence, modules_transmis };
  }));

  /** Coche un élément de la liste de vérification (automatique), et passe un prospect en implantation. */
  async function cocher(c, hopitalId, code, u, faite = true) {
    const r = (await c.query(`UPDATE verifications v SET faite = $3, par = CASE WHEN $3 THEN $4 ELSE NULL END, quand = CASE WHEN $3 THEN now() ELSE NULL END
      FROM etapes e WHERE e.id = v.etape_id AND e.hopital_id = $1 AND v.code = $2 AND v.faite <> $3 RETURNING v.etape_id`, [hopitalId, code, faite, u.email])).rows[0];
    if (r && faite) {
      await c.query(`UPDATE etapes SET date_reelle = (now() AT TIME ZONE $2)::date WHERE id = $1 AND date_reelle IS NULL
        AND NOT EXISTS (SELECT 1 FROM verifications WHERE etape_id = $1 AND NOT faite)`, [r.etape_id, FUSEAU]);
      await c.query(`UPDATE hopitaux SET statut = 'implantation' WHERE id = $1 AND statut = 'prospect'`, [hopitalId]);
    }
    return r;
  }

  /** Relie l'hôpital à son établissement dans l'environnement : le crée s'il n'existe pas (inactif), règle son lien propre. */
  api.get('/hopitaux/:id/profils-pays',route(async req=>{
    const h=await hopital(entier(req.params.id));
    return profilsPays.lireProfilsCibles(appeler,cible(h.environnement),h);
  }));
  /** Organisation de secours (CCS, entreprise ambulancière, Urgences-santé…) : un seul modèle ; profils = modules souscrits. */
  async function relierSecours(h, req) {
    const c = cible(h.environnement);
    const existante = (await appeler(c, 'GET', '/sh/organisations-secours')).find((o) => o.code === h.code_etab);
    const profil = await profilsPays.lireProfilCible(appeler, c, h, existante?.config_id ?? req.body.config_id);
    if (existante && TE.TYPES[h.type_etablissement].type_secours !== existante.type) throw new ErreurSh(409, 'Une organisation de même code existe dans cet environnement avec un autre type.');
    const profils_choix = await choixModulesEnvironnement(pool, h);
    if (!existante) await appeler(c, 'POST', '/sh/organisations-secours', { code: h.code_etab, nom: h.nom, type_etablissement: h.type_etablissement, config_id: profil.id, profils_choix, par: req.u.email });
    await transaction(pool, async (db) => {
      await db.query('UPDATE hopitaux SET relie = true WHERE id = $1', [h.id]);
      await cocher(db, h.id, 'etablissement_cree', req.u);
      await journal(db, req.u, existante ? 'Organisation de secours reliée' : 'Organisation de secours créée', `${h.code_etab} · ${h.nom}`, `environnement ${h.environnement}`, h.id);
    });
    return { cree: !existante, actif: !!existante?.actif };
  }
  api.post('/hopitaux/:id/relier', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (TE.estSecours(h.type_etablissement)) return relierSecours(h, req);
    const c = cible(h.environnement);
    const existants = await appeler(c, 'GET', '/sh/etablissements');
    const existant=existants.find(e=>e.code===h.code_etab);
    if(existant&&req.body.config_id!==undefined&&Number(req.body.config_id)!==Number(existant.config_id))throw new ErreurHttp(409,'profil_pays_incompatible');
    const profil=await profilsPays.lireProfilCible(appeler,c,h,existant?.config_id??req.body.config_id);
    if(existant)profilsPays.verifierEtablissementPays(existant,h);
    if(existant&&(existant.type_etablissement||'hopital')!==(h.type_etablissement||'hopital'))throw new ErreurSh(409,'Un établissement de même code existe dans cet environnement avec un autre type.');
    let cree = false; let actif = existant?.module_actif;
    if (!existant) {
      if (h.latitude == null || h.longitude == null) throw new ErreurSh(400, 'Indiquez la position de l’hôpital (latitude et longitude) avant de créer son établissement.');
      actif = (await appeler(c, 'POST', '/sh/etablissements', { code: h.code_etab, nom: h.nom,pays_code:h.pays_code,config_id:profil.id, ville: h.ville, adresse: h.adresse, latitude: h.latitude, longitude: h.longitude, par: req.u.email,
        type_etablissement: h.type_etablissement || 'hopital', ...(await libelleTypeLocal(pool, h)), modules: await choixModulesEnvironnement(pool, h) })).module_actif;
      cree = true;
    } else if (h.type_local_id || existant.type_libelle) await appeler(c, 'PUT', `/sh/etablissements/${h.code_etab}`, { ...(await libelleTypeLocal(pool, h)), par: req.u.email });
    if (h.sous_domaine) await appeler(c, 'PUT', `/sh/etablissements/${h.code_etab}`, { sous_domaine: h.sous_domaine, par: req.u.email });
    // Provisionnement d'OG : paramètres initiaux selon la licence souscrite dans SH.
    const og_licence = await require('./og-licence').transmettre(pool, appeler, c, h, req.u.email);
    await transaction(pool, async (db) => {
      await db.query('UPDATE hopitaux SET relie = true WHERE id = $1', [h.id]);
      await cocher(db, h.id, 'etablissement_cree', req.u);
      if (h.sous_domaine) await cocher(db, h.id, 'lien_defini', req.u);
      await journal(db, req.u, cree ? 'Établissement créé' : 'Établissement relié', `${h.code_etab} · ${h.nom}`, `environnement ${h.environnement}`, h.id);
      if (!og_licence.ignoree) await journal(db, req.u, og_licence.transmise ? 'Licence OG transmise' : 'Licence OG non transmise', `${h.code_etab} · ${h.nom}`, og_licence.transmise ? JSON.stringify(og_licence.licence) : og_licence.raison, h.id);
    });
    return { cree, actif: !!actif, og_licence };
  }));

  /* ---------------------------------------------------------------- projet d'implantation */
  api.put('/etapes/:id', route(async (req) => {
    const e = (await pool.query('SELECT e.*, h.nom AS hopital, h.code_etab FROM etapes e JOIN hopitaux h ON h.id = e.hopital_id WHERE e.id = $1', [entier(req.params.id)])).rows[0];
    if (!e) throw new ErreurSh(404, 'Étape introuvable.');
    const b = req.body;
    const v = {
      date_prevue: b.date_prevue !== undefined ? dateOuNull(b.date_prevue) : e.date_prevue,
      date_reelle: b.date_reelle !== undefined ? dateOuNull(b.date_reelle) : e.date_reelle,
      responsable: b.responsable !== undefined ? texte(b.responsable, 120) : e.responsable,
      notes: b.notes !== undefined ? texte(b.notes, 4000) : e.notes,
    };
    await pool.query('UPDATE etapes SET date_prevue = $2, date_reelle = $3, responsable = $4, notes = $5 WHERE id = $1', [e.id, v.date_prevue, v.date_reelle, v.responsable, v.notes]);
    await journal(pool, req.u, 'Étape modifiée', `${e.code_etab} · ${ETAPES[e.rang - 1].nom}`, Object.keys(b).filter((k) => k in v).join(', '), e.hopital_id);
  }));

  api.put('/verifications/:id', route(async (req) => {
    const x = (await pool.query(`SELECT v.*, e.hopital_id, e.rang AS etape_rang, h.code_etab FROM verifications v JOIN etapes e ON e.id = v.etape_id
      JOIN hopitaux h ON h.id = e.hopital_id WHERE v.id = $1`, [entier(req.params.id)])).rows[0];
    if (!x) throw new ErreurSh(404, 'Élément introuvable.');
    if (x.code === 'module_active') throw new ErreurSh(409, 'Cet élément suit l’activation du module : utilisez le bouton Activer.');
    if (ELEMENTS_AUTOMATIQUES.includes(x.code)) throw new ErreurSh(409, 'Cet élément se coche avec le parcours de formation, rôle par rôle.');
    const faite = !!req.body.faite;
    await transaction(pool, async (c) => {
      await cocher(c, x.hopital_id, x.code, req.u, faite);
      await journal(c, req.u, faite ? 'Élément coché' : 'Élément décoché', `${x.code_etab} · ${ETAPES[x.etape_rang - 1].nom}`, x.libelle, x.hopital_id);
    });
  }));

  /* ---------------------------------------------------------------- activation et désactivation du module */
  api.post('/hopitaux/:id/activation', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord l’hôpital à son établissement.');
    const manque = (await pool.query(`SELECT count(*)::int AS n FROM verifications v JOIN etapes e ON e.id = v.etape_id
      WHERE e.hopital_id = $1 AND e.rang < $2 AND NOT v.faite`, [h.id, RANG_GOLIVE])).rows[0].n;
    if (manque) throw new ErreurSh(409, `Activation impossible : ${manque} élément${manque > 1 ? 's' : ''} à cocher avant le go-live.`);
    await require('./projets').exigerTachesCritiquesTerminees(pool,h.id);
    if (TE.estSecours(h.type_etablissement)) {
      await appeler(cible(h.environnement), 'PUT', `/sh/organisations-secours/${h.code_etab}`, { actif: true, par: req.u.email });
      await transaction(pool, async (c) => {
        await c.query(`INSERT INTO activations (hopital_id, action, par) VALUES ($1, 'activation', $2)`, [h.id, req.u.email]);
        await c.query(`UPDATE hopitaux SET statut = 'actif' WHERE id = $1`, [h.id]);
        await cocher(c, h.id, 'module_active', req.u);
        await journal(c, req.u, 'Organisation de secours activée', `${h.code_etab} · ${h.nom}`, `environnement ${h.environnement}`, h.id);
      });
      return;
    }
    const environnementCible=cible(h.environnement);
    const distant=(await appeler(environnementCible,'GET','/sh/etablissements')).find(e=>e.code===h.code_etab);
    await profilsPays.lireProfilCible(appeler,environnementCible,h,distant?.config_id);
    profilsPays.verifierEtablissementPays(distant,h);
    await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${h.code_etab}`, { module_actif: true, par: req.u.email });
    await transaction(pool, async (c) => {
      await c.query(`INSERT INTO activations (hopital_id, action, par) VALUES ($1, 'activation', $2)`, [h.id, req.u.email]);
      await c.query(`UPDATE hopitaux SET statut = 'actif' WHERE id = $1`, [h.id]);
      await cocher(c, h.id, 'module_active', req.u);
      await journal(c, req.u, 'Module activé', `${h.code_etab} · ${h.nom}`, `environnement ${h.environnement}`, h.id);
    });
  }));
  api.post('/hopitaux/:id/desactivation', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    const motif = texte(req.body.motif, 300);
    if (!motif || motif.length < 3) throw new ErreurSh(400, 'Indiquez le motif de la désactivation.');
    if (!h.relie) throw new ErreurSh(409, 'L’hôpital n’est pas encore relié à son établissement.');
    if (TE.estSecours(h.type_etablissement)) await appeler(cible(h.environnement), 'PUT', `/sh/organisations-secours/${h.code_etab}`, { actif: false, motif, par: req.u.email });
    else await appeler(cible(h.environnement), 'PUT', `/sh/etablissements/${h.code_etab}`, { module_actif: false, motif, par: req.u.email });
    await transaction(pool, async (c) => {
      await c.query(`INSERT INTO activations (hopital_id, action, motif, par) VALUES ($1, 'desactivation', $2, $3)`, [h.id, motif, req.u.email]);
      await c.query(`UPDATE hopitaux SET statut = 'suspendu' WHERE id = $1`, [h.id]);
      await cocher(c, h.id, 'module_active', req.u, false);
      await journal(c, req.u, 'Module désactivé', `${h.code_etab} · ${h.nom}`, `motif : ${motif}`, h.id);
    });
  }));

  /* ---------------------------------------------------------------- connexions des logiciels externes (client par client) */
  // Activées ici, créées dans l'environnement du client : droits limités à ses données, secrets remis à son contact technique
  // par un lien unique (jamais affichés dans SH), désactivables à tout moment, journalisées des deux côtés.
  api.get('/hopitaux/:id/connexions', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) return { client: { code: h.code_etab, nom: h.nom }, connexions: [], relie: false };
    return { ...(await appeler(cible(h.environnement), 'GET', `/sh/connexions/${h.code_etab}`)), relie: true };
  }));
  api.post('/hopitaux/:id/connexions', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord le client à son environnement.');
    const b = req.body || {};
    const r = await appeler(cible(h.environnement), 'POST', `/sh/connexions/${h.code_etab}`, { genre: b.genre, nom: b.nom, url: b.url, evenements: b.evenements,
      courriel_technique: b.courriel_technique || h.contact_courriel, par: req.u.email });
    await journal(pool, req.u, 'Connexion activée', `${h.code_etab} · ${h.nom}`, `${b.genre} · remise à ${r.remise?.destinataire || '—'}`, h.id);
    return r;
  }));
  api.post('/hopitaux/:id/connexions/:genre/:cid/revoquer', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!['connecteur', 'connect', 'webhook'].includes(req.params.genre)) throw new ErreurSh(400, 'Type de connexion inconnu.');
    const r = await appeler(cible(h.environnement), 'POST', `/sh/connexions/${h.code_etab}/${req.params.genre}/${entier(req.params.cid)}/revoquer`, { par: req.u.email });
    await journal(pool, req.u, 'Connexion désactivée', `${h.code_etab} · ${h.nom}`, `${req.params.genre} · ${r.nom}`, h.id);
    return r;
  }));

  // Console des intégrations (audit du 5 déc. 2026) : vue d'ensemble par environnement, sans secret
  api.get('/integrations', route(async (req) => {
    const code = String(req.query.environnement || '');
    const c = ciblesSh().find((x) => x.code === code);
    if (!c) return { environnements: ciblesSh().map((x) => ({ code: x.code, nom: x.nom })) };
    return { environnement: { code: c.code, nom: c.nom }, environnements: ciblesSh().map((x) => ({ code: x.code, nom: x.nom })), ...(await appeler(cible(code), 'GET', '/sh/integrations')) };
  }));

  /* ---------------------------------------------------------------- import CSV (par l'API de l'environnement) */
  const typeImport = (t) => { if (!TYPES_IMPORT.includes(t)) throw new ErreurSh(400, 'Type de fichier inconnu.'); return t; };
  function contenuImport(body) {
    if (!body.contenu_xlsx) return { contenu: String(body.contenu || ''), mapping: null };
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.contenu_xlsx)) throw new ErreurSh(400, 'Classeur Excel encodé de façon invalide.');
    const bytes=Buffer.from(body.contenu_xlsx,'base64');
    try { const p=xlsx.versCsv(bytes,body.mapping||{}); return { contenu:p.contenu,mapping:body.mapping||{},analyse:p }; }
    catch(e) { throw new ErreurSh(400,e.message); }
  }
  async function verifierQuotaComptes(h, type, contenu) {
    const v = await appeler(cible(h.environnement), 'POST', '/sh/import/verifier', { code: h.code_etab, type, contenu });
    if (type === 'utilisateurs' && h.utilisateurs_autorises > 0) {
      const existants = await appeler(cible(h.environnement), 'GET', `/sh/etablissements/${h.code_etab}/comptes`);
      const demandes = Number(v.resume?.creer || 0);
      if (existants.length + demandes > h.utilisateurs_autorises) throw new ErreurSh(409,
        `Quota dépassé : ${nombre(existants.length, 'compte existant', 'comptes existants')}, ${nombre(demandes, 'nouveau', 'nouveaux')} à ajouter ; autorisation : ${h.utilisateurs_autorises}.`);
    }
    return v;
  }
  api.get('/hopitaux/:id/import/modeles/:type', async (req, res, next) => {
    try {
      const h = await hopital(entier(req.params.id));
      const type = typeImport(req.params.type);
      const csv = await appeler(cible(h.environnement), 'GET', `/sh/import/modeles/${type}`, null, { brut: true });
      if (String(req.query.format||'').toLowerCase()==='xlsx') {
        const wb=xlsx.xlsxDepuisLignes(lireCsv(csv));
        res.set({ 'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition':`attachment; filename="arrimo-${type}.xlsx"` }).send(wb);
      } else res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="arrimo-${type}.csv"` }).send(csv);
    } catch (e) { next(e); }
  });
  api.post('/hopitaux/:id/import/analyser', route(async (req) => {
    const h=await hopital(entier(req.params.id)); if(!h.relie) throw new ErreurSh(409,'Reliez d’abord l’hôpital à son établissement.');
    typeImport(req.body.type); const p=contenuImport(req.body); if(!p.analyse) throw new ErreurSh(400,'Cette route reçoit un classeur XLSX.');
    return { headers:p.analyse.headers, colonnes:p.analyse.colonnes, apercu:p.analyse.apercu };
  }));
  api.post('/hopitaux/:id/import/verifier', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord l’hôpital à son établissement.');
    return verifierQuotaComptes(h, typeImport(req.body.type), contenuImport(req.body).contenu);
  }));
  api.post('/hopitaux/:id/import/importer', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord l’hôpital à son établissement.');
    const type = typeImport(req.body.type);
    const contenu = contenuImport(req.body).contenu;
    const controle = await verifierQuotaComptes(h, type, contenu);
    if (controle.empreinte !== String(req.body.empreinte || '')) throw new ErreurSh(409, 'Le fichier a changé depuis sa prévisualisation. Vérifiez-le de nouveau.');
    const r = await appeler(cible(h.environnement), 'POST', '/sh/import/importer',
      { code: h.code_etab, type, contenu, empreinte: String(req.body.empreinte || ''), par: req.u.email,
        ...(type === 'utilisateurs' ? { invitations: true } : {}) });
    // Les mots de passe ne transitent plus par la console : les comptes reçoivent des invitations individuelles.
    await transaction(pool, async (c) => {
      await enregistrerImport(c, { hopitalId: h.id, type, empreinte: String(req.body.empreinte).slice(0, 64), lignes: r.lignes, resume: r.resume, auteur: req.u.email, environnement: h.environnement });
      await cocher(c, h.id, ELEMENT_IMPORT[type], req.u);
      if (type === 'utilisateurs') await terminerTacheAuto(c, h.id, 'utilisateurs', req.u);
      else if ((await c.query(`SELECT count(DISTINCT type)::int n FROM imports WHERE hopital_id = $1 AND type IN ('unites','chambres','lits')`, [h.id])).rows[0].n === 3) {
        await terminerTacheAuto(c, h.id, 'import_structure', req.u);
      }
      await journal(c, req.u, 'Import CSV', `${h.code_etab} · ${type}`,
        `créations : ${r.resume.creer} · mises à jour : ${r.resume.maj} · inchangées : ${r.resume.inchange} · empreinte ${String(req.body.empreinte).slice(0, 12)}`, h.id);
    });
    return type === 'utilisateurs' ? { lignes: r.lignes, resume: r.resume, invitations_envoyees: r.invitations_envoyees || 0 } : r;
  }));

  /* ---------------------------------------------------------------- C4 : parcours de formation */
  /** Un rôle entièrement coché coche l'élément de l'étape Formation qui lui correspond (et le décoche sinon). */
  async function majFormation(c, hopitalId, u) {
    for (const element of new Set(FORMATION.map((f) => f.element))) {
      const roles = FORMATION.filter((f) => f.element === element).map((f) => f.role);
      const reste = (await c.query('SELECT count(*)::int AS n FROM formation_elements WHERE hopital_id = $1 AND role = ANY($2::text[]) AND NOT faite', [hopitalId, roles])).rows[0].n;
      await cocher(c, hopitalId, element, u, reste === 0);
    }
    const ouverts = (await c.query('SELECT count(*)::int AS n FROM formation_elements WHERE hopital_id = $1 AND NOT faite', [hopitalId])).rows[0].n;
    const total = (await c.query('SELECT count(*)::int AS n FROM formation_elements WHERE hopital_id = $1', [hopitalId])).rows[0].n;
    if (total && !ouverts) await terminerTacheAuto(c, hopitalId, 'formation', u);
  }
  api.put('/formation/:id', route(async (req) => {
    const x = (await pool.query(`SELECT f.*, h.code_etab FROM formation_elements f JOIN hopitaux h ON h.id = f.hopital_id WHERE f.id = $1`, [entier(req.params.id)])).rows[0];
    if (!x) throw new ErreurSh(404, 'Élément introuvable.');
    const faite = !!req.body.faite;
    await transaction(pool, async (c) => {
      await c.query(`UPDATE formation_elements SET faite = $2, par = CASE WHEN $2 THEN $3 ELSE NULL END, quand = CASE WHEN $2 THEN now() ELSE NULL END WHERE id = $1`, [x.id, faite, req.u.email]);
      await majFormation(c, x.hopital_id, req.u);
      await journal(c, req.u, faite ? 'Formation cochée' : 'Formation décochée', `${x.code_etab} · ${FORMATION.find((f) => f.role === x.role).nom}`, x.libelle, x.hopital_id);
    });
  }));
  api.put('/hopitaux/:id/formation/:role', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    const f = FORMATION.find((x) => x.role === req.params.role);
    if (!f) throw new ErreurSh(400, 'Rôle inconnu.');
    const b = req.body;
    const personnes = b.personnes === '' || b.personnes == null ? null : Number(b.personnes);
    if (personnes != null && (!Number.isInteger(personnes) || personnes < 0 || personnes > 10000)) throw new ErreurSh(400, 'Nombre de personnes invalide.');
    await creerEtapes(pool, h.id);
    await pool.query('UPDATE formation_roles SET seance_le = $3, formateur = $4, personnes = $5 WHERE hopital_id = $1 AND role = $2',
      [h.id, f.role, dateOuNull(b.seance_le), texte(b.formateur, 120), personnes]);
    await journal(pool, req.u, 'Séance de formation modifiée', `${h.code_etab} · ${f.nom}`, null, h.id);
  }));
  /** Patients et mouvements fictifs pour la formation : recette seulement (refusé aussi par l'environnement lui-même). */
  api.post('/hopitaux/:id/formation/generer', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!['recette','pilote'].includes(h.environnement)) throw new ErreurSh(403, 'Les données de formation ne peuvent être générées qu’en recette.');
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord l’hôpital à son établissement.');
    const n = await appeler(cible(h.environnement), 'POST', '/sh/formation/generer', { code: h.code_etab, par: req.u.email });
    await journal(pool, req.u, 'Données de formation générées', `${h.code_etab} · ${h.nom}`,
      `admissions : ${n.admissions} · nettoyages : ${n.nettoyages} · civières : ${n.civieres} · demandes de lit : ${n.demandes}`, h.id);
    return n;
  }));

  /* ---------------------------------------------------------------- C4 : go-live (recette → production) */
  /** Production visée : celle choisie, ou la seule reliée. Rien n'est deviné s'il y en a plusieurs. */
  function productionVisee(demandee) {
    const productions = ciblesSh().filter((c) => estCodeProduction(c.code));
    if (demandee !== undefined && demandee !== null && demandee !== '') {
      const c = productions.find((x) => x.code === demandee);
      if (!c) throw new ErreurSh(400, 'Cette production n’est pas reliée à la console.');
      return { prod: c };
    }
    if (productions.length > 1) return { prod: null, a_choisir: true };
    return { prod: productions[0] || null };
  }
  /** Préflight sans écriture : toute la structure est vérifiée avant de commencer le transfert. */
  async function preflightGolive(h, acteur, configId, cibleDemandee) {
    const bloqueurs = [];
    const critiques=(await pool.query(`SELECT count(*)::int n FROM sh_taches t JOIN sh_projets p ON p.id=t.projet_id
      WHERE p.hopital_id=$1 AND p.statut NOT IN ('termine','annule') AND t.critique_golive AND t.statut<>'terminee'`,[h.id])).rows[0].n;
    if(critiques)bloqueurs.push(`taches_critiques_non_terminees:${critiques}`);
    if (!['recette','pilote'].includes(h.environnement)) bloqueurs.push('source_hors_recette');
    if (!h.relie) bloqueurs.push('etablissement_recette_non_relie');
    if (h.latitude == null || h.longitude == null) bloqueurs.push('coordonnees_manquantes');
    const { prod, a_choisir: aChoisir } = productionVisee(cibleDemandee);
    if (aChoisir) bloqueurs.push('production_a_choisir');
    else if (!prod) bloqueurs.push('production_non_configuree');
    const manque = Number((await pool.query(`SELECT count(*)::int AS n FROM verifications v JOIN etapes e ON e.id = v.etape_id
      WHERE e.hopital_id = $1 AND e.rang < $2 AND NOT v.faite`, [h.id, RANG_GOLIVE])).rows[0].n);
    if (manque) bloqueurs.push(`prerequis_non_valides:${manque}`);
    const collision = prod && (await pool.query(`SELECT 1 FROM hopitaux WHERE environnement = $4 AND id <> $1
      AND (code_etab = $2 OR (sous_domaine IS NOT NULL AND sous_domaine = $3))`, [h.id, h.code_etab, h.sous_domaine, prod.code])).rowCount;
    if (collision) bloqueurs.push('code_ou_domaine_deja_utilise');
    if (!prod || bloqueurs.length) return { possible: false, bloqueurs, fichiers: [] };
    try{
      const source=(await appeler(cible(h.environnement),'GET','/sh/etablissements')).find(e=>e.code===h.code_etab);
      await profilsPays.lireProfilCible(appeler,cible(h.environnement),h,source?.config_id);
      profilsPays.verifierEtablissementPays(source,h);
    }catch{return {possible:false,bloqueurs:['profil_pays_source_incompatible'],fichiers:[]};}

    let structure;
    try { structure = await appeler(cible(h.environnement), 'GET', `/sh/etablissements/${h.code_etab}/structure`); }
    catch { return { possible: false, bloqueurs: ['structure_recette_inaccessible'], fichiers: [] }; }
    try{await require('./promotion-configuration').lireConfiguration(appeler,cible(h.environnement),h.code_etab);}
    catch{return {possible:false,bloqueurs:['configuration_recette_incompatible'],fichiers:[]};}
    let etablissements;
    try { etablissements = await appeler(prod, 'GET', '/sh/etablissements'); }
    catch { return { possible: false, bloqueurs: ['production_inaccessible'], fichiers: [] }; }
    const memeCode = etablissements.find((e) => e.code === h.code_etab);
    if (memeCode && memeCode.nom !== h.nom) bloqueurs.push('etablissement_distant_existant_non_correspondant');
    if (memeCode?.module_actif) bloqueurs.push('etablissement_production_deja_actif');
    let capacites;
    try { capacites = await appeler(prod, 'GET', '/sh/capacites'); }
    catch { bloqueurs.push('fonctionnalites_securisees_absentes'); capacites = {}; }
    if(!capacites.configurationOperationnelle)bloqueurs.push('configuration_operationnelle_cible_absente');
    try{
      if(capacites.selectionPays!==true||!Array.isArray(capacites.profilsPays))throw new Error('compatibilite');
      profilsPays.choisirProfilProduction(capacites.profilsPays,h,memeCode,configId);
      if(memeCode)profilsPays.verifierEtablissementPays(memeCode,h,{verifierNom:true});
    }catch{bloqueurs.push('profil_pays_cible_incompatible');}
    const fichiers = [];
    for (const type of TYPES_IMPORT) {
      const contenu = structure[type] || '';
      if (contenu.trim().split('\n').length < 2) { fichiers.push({ type, lignes: 0, valide: true }); continue; }
      if (type === 'utilisateurs' && (!capacites.invitationsSecurisees || !capacites.courrielActif)) {
        bloqueurs.push('invitation_securisee_indisponible');
        fichiers.push({ type, valide: false, erreurs: 1 });
        continue;
      }
      // À la première activation, le tenant cible n'existe pas encore : le contrat `/verifier`
      // est tenant-scoped. La structure provient de l'export validé en recette. Si le tenant
      // existe déjà, vérifier également la compatibilité exacte côté cible avant toute écriture.
      const lignes = contenu.trim().split(/\r?\n/).length - 1;
      if (memeCode) {
        try {
          const v = await appeler(prod, 'POST', '/sh/import/verifier', { code: h.code_etab, type, contenu });
          fichiers.push({ type, lignes: v.lignes, valide: !v.nb_erreurs, erreurs: v.nb_erreurs || 0, empreinte: v.empreinte, verification_cible: true });
          if (v.nb_erreurs) bloqueurs.push(`import_invalide:${type}:${v.nb_erreurs}`);
        } catch { bloqueurs.push(`verification_import_indisponible:${type}`); }
      } else fichiers.push({ type, lignes, valide: true, verification_cible: false });
    }
    await journal(pool, acteur, 'Préflight Go Live', `${h.code_etab} · ${h.nom}`, bloqueurs.length ? `bloqueurs : ${bloqueurs.join(', ')}` : 'préflight sans écriture réussi', h.id);
    return { possible: bloqueurs.length === 0, bloqueurs, fichiers };
  }
  api.get('/hopitaux/:id/golive/profils-pays',route(async req=>{
    const h=await hopital(entier(req.params.id));
    if(!['recette','pilote'].includes(h.environnement))throw new ErreurSh(409,'Le go-live part d’un hôpital en recette ou en pilote.');
    const {prod,a_choisir:aChoisir}=productionVisee(req.query.cible);
    if(aChoisir)throw new ErreurSh(409,'Choisissez la production visée.');
    if(!prod)throw new ErreurSh(409,'La production n’est pas encore reliée à la console.');
    const profils=await profilsPays.lireProfilsCibles(appeler,prod,h);
    const existant=(await appeler(prod,'GET','/sh/etablissements')).find(e=>e.code===h.code_etab);
    return existant?[profilsPays.choisirProfilProduction(profils,h,existant)]:profils;
  }));
  api.post('/hopitaux/:id/golive/preflight', route(async (req) => preflightGolive(await hopital(entier(req.params.id)), req.u,req.body?.config_id,req.body?.cible)));

  /**
   * La structure validée en recette est importée après préflight sans écriture.
   * Aucune donnée de test ne passe : seuls les fichiers de structure (modèles d'import) sont lus en recette.
   * L'établissement de production est créé inactif ; l'activation suit, avec le bouton Activer.
   */
  api.post('/hopitaux/:id/golive', route(async (req) => {
    const h = await hopital(entier(req.params.id));
    if (!['recette','pilote'].includes(h.environnement)) throw new ErreurSh(409, 'Le go-live part d’un hôpital en recette ou en pilote.');
    if (!h.relie) throw new ErreurSh(409, 'Reliez d’abord l’hôpital à son établissement.');
    const manque = (await pool.query(`SELECT count(*)::int AS n FROM verifications v JOIN etapes e ON e.id = v.etape_id
      WHERE e.hopital_id = $1 AND e.rang < $2 AND NOT v.faite`, [h.id, RANG_GOLIVE])).rows[0].n;
    if (manque) throw new ErreurSh(409, `Go-live impossible : ${manque} élément${manque > 1 ? 's' : ''} à cocher avant le go-live.`);
    const { prod, a_choisir: aChoisir } = productionVisee(req.body?.cible);
    if (aChoisir) throw new ErreurSh(409, 'Choisissez la production visée.');
    if (!prod) throw new ErreurSh(409, 'La production n’est pas encore reliée à la console.');
    const controle = await preflightGolive(h, req.u,req.body?.config_id,prod.code);
    if (!controle.possible) throw new ErreurSh(409, `Go-live bloqué par le préflight : ${controle.bloqueurs.join(', ')}.`);
    if (h.latitude == null || h.longitude == null) throw new ErreurSh(400, 'Indiquez la position de l’hôpital avant le go-live.');
    if ((await pool.query(`SELECT 1 FROM hopitaux WHERE environnement = $4 AND id <> $1 AND (code_etab = $2 OR (sous_domaine IS NOT NULL AND sous_domaine = $3))`,
      [h.id, h.code_etab, h.sous_domaine, prod.code])).rows[0]) throw new ErreurSh(409, 'Un autre hôpital de production a déjà ce code ou ce lien.');
    const structure = await appeler(cible(h.environnement), 'GET', `/sh/etablissements/${h.code_etab}/structure`);
    const configuration = await require('./promotion-configuration').lireConfiguration(appeler,cible(h.environnement),h.code_etab);
    const cibleAvant=(await appeler(prod,'GET','/sh/etablissements')).find(e=>e.code===h.code_etab);
    const profilChoisi=profilsPays.choisirProfilProduction(await profilsPays.lireProfilsCibles(appeler,prod,h),h,cibleAvant,req.body?.config_id);
    const empreinteGolive = empreinte(JSON.stringify({ code: h.code_etab, structure,configuration,config_id:profilChoisi.id }));
    const operation = (await pool.query(`INSERT INTO sh_golive_operations (hopital_id,cible,empreinte,statut,phase,lance_par)
      VALUES ($1,$4,$2,'en_cours','preparation',$3)
      ON CONFLICT (hopital_id,cible,empreinte) DO UPDATE SET statut='en_cours',phase='reprise',code_erreur=NULL,modifie_le=now(),lance_par=EXCLUDED.lance_par
      WHERE sh_golive_operations.statut = 'interrompu'
      RETURNING id`, [h.id, empreinteGolive, req.u.email, prod.code]).catch(e=>{
        if(e.code==='23505')throw new ErreurSh(409,'Un Go Live est déjà en cours pour cet établissement.');
        throw e;
      })).rows[0];
    if (!operation) throw new ErreurSh(409, 'Un Go Live identique est déjà en cours. Réessayez après son achèvement ou son interruption.');
    req.goliveOperationId = operation.id;
    const sourceActuelle=await hopital(h.id);
    if(sourceActuelle.environnement!==h.environnement||sourceActuelle.code_etab!==h.code_etab)throw new ErreurSh(409,'La source du Go Live a changé : recommencez le préflight.');
    const etablissementCible=(await appeler(prod,'GET','/sh/etablissements')).find(e=>e.code===h.code_etab);
    if(etablissementCible?.module_actif)throw new ErreurSh(409,'Un établissement de production déjà actif ne peut pas être remplacé par le Go Live.');
    const profilCible=profilsPays.choisirProfilProduction(await profilsPays.lireProfilsCibles(appeler,prod,h),h,etablissementCible,profilChoisi.id);
    if(etablissementCible)profilsPays.verifierEtablissementPays(etablissementCible,h,{verifierNom:true});
    if (!etablissementCible) {
      await pool.query("UPDATE sh_golive_operations SET phase='creation_tenant',modifie_le=now() WHERE id=$1", [operation.id]);
      await appeler(prod, 'POST', '/sh/etablissements', { code: h.code_etab, nom: h.nom,pays_code:h.pays_code,config_id:profilCible.id, ville: h.ville, adresse: h.adresse, latitude: h.latitude, longitude: h.longitude, par: req.u.email });
    }
    if (h.sous_domaine) await appeler(prod, 'PUT', `/sh/etablissements/${h.code_etab}`, { sous_domaine: h.sous_domaine, par: req.u.email });
    await pool.query("UPDATE sh_golive_operations SET phase='configuration_operationnelle',modifie_le=now() WHERE id=$1",[operation.id]);
    const configurationPromue=await require('./promotion-configuration').promouvoirConfiguration(appeler,prod,h.code_etab,configuration,req.u.email);
    await pool.query("UPDATE sh_golive_operations SET resultats=jsonb_set(resultats,ARRAY['configuration_operationnelle'],$2::jsonb,true),modifie_le=now() WHERE id=$1",[operation.id,JSON.stringify(configurationPromue)]);
    const resultats = []; let invitationsEnvoyees = 0;
    for (const type of TYPES_IMPORT) {
      await pool.query('UPDATE sh_golive_operations SET phase=$2,modifie_le=now() WHERE id=$1', [operation.id, `import_${type}`]);
      const contenu = structure[type] || '';
      if (contenu.trim().split('\n').length < 2) { resultats.push({ type, lignes: 0, resume: { creer: 0, maj: 0, inchange: 0 } }); continue; }
      const v = await appeler(prod, 'POST', '/sh/import/verifier', { code: h.code_etab, type, contenu });
      if (v.nb_erreurs) {
        const e = v.erreurs[0];
        throw new ErreurSh(409, `Go-live arrêté au fichier « ${type} » : ${v.nb_erreurs} erreur${v.nb_erreurs > 1 ? 's' : ''} en production (ligne ${e.ligne}, ${e.colonne || ''} : ${e.code}). Ce qui précède est déjà importé ; corrigez puis relancez le go-live.`);
      }
      const r = await appeler(prod, 'POST', '/sh/import/importer', { code: h.code_etab, type, contenu, empreinte: v.empreinte,
        par: req.u.email, ...(type === 'utilisateurs' ? { invitations: true } : {}) });
      await transaction(pool, (c) => enregistrerImport(c, { hopitalId: h.id, type, empreinte: v.empreinte, lignes: r.lignes, resume: r.resume, auteur: req.u.email, environnement: prod.code }));
      resultats.push({ type, lignes: r.lignes, resume: r.resume });
      invitationsEnvoyees += Number(r.invitations_envoyees || 0);
      await pool.query(`UPDATE sh_golive_operations SET resultats=jsonb_set(resultats,ARRAY[$2],$3::jsonb,true),modifie_le=now() WHERE id=$1`,
        [operation.id, type, JSON.stringify({ lignes: r.lignes, resume: r.resume, invitations_envoyees: r.invitations_envoyees || 0 })]);
    }
    await transaction(pool, async (c) => {
      await c.query(`UPDATE hopitaux SET environnement = $3, statut='implantation', relie = true, golive_le = now(), golive_par = $2 WHERE id = $1`, [h.id, req.u.email, prod.code]).catch(unique);
      await cocher(c, h.id, 'production_importee', req.u);
      await terminerTacheAuto(c, h.id, 'golive', req.u);
      await cocher(c, h.id, 'module_active', req.u, false);   // en production, le module reste à activer
      await c.query("UPDATE sh_golive_operations SET statut='termine',phase='termine',code_erreur=NULL,modifie_le=now() WHERE id=$1", [operation.id]);
      await journal(c, req.u, 'Go-live', `${h.code_etab} · ${h.nom}`,
        `${h.environnement} → production · ${resultats.map((x) => `${x.type} : ${x.lignes}`).join(' · ')} · invitations envoyées : ${invitationsEnvoyees}`, h.id);
    });
    return { resultats, invitations_envoyees: invitationsEnvoyees,configuration:configurationPromue };
  }));

  /** Rapport de go-live en PDF. */
  api.get('/hopitaux/:id/rapport.pdf', async (req, res, next) => {
    try {
      const f = await fiche(entier(req.params.id));
      const c = ciblesSh().find((x) => x.code === f.environnement);
      let comptes = null;
      if (c && f.relie) comptes = await appeler(c, 'GET', `/sh/etablissements/${f.code_etab}/comptes`).catch(() => null);
      const pdf = await rapportGolive({ hopital: f, etapes: f.etapes, imports: f.imports, activations: f.activations, comptes, formation: f.formation, genere_par: req.u.email });
      await journal(pool, req.u, 'Rapport de go-live téléchargé', `${f.code_etab} · ${f.nom}`, null, f.id);
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="arrimo-rapport-golive-${f.code_etab}.pdf"` }).send(pdf);
    } catch (e) { next(e); }
  });

  /* ---------------------------------------------------------------- journal SH */
  api.get('/journal', route(async (req) => {
    const avant = req.query.avant ? entier(req.query.avant) : null;
    return (await pool.query(`SELECT j.id, j.date, j.action, j.cible, j.detail, u.nom AS utilisateur, h.nom AS hopital FROM sh_journal j
      LEFT JOIN sh_utilisateurs u ON u.id = j.utilisateur_id LEFT JOIN hopitaux h ON h.id = j.hopital_id
      WHERE ($1::bigint IS NULL OR j.id<$1) AND ($2::boolean OR j.action=ANY($3::text[]))
      ORDER BY j.id DESC LIMIT 100`, [avant,req.u.role==='administration',JOURNAL_OPERATIONNEL])).rows;
  }));

  /* ---------------------------------------------------------------- équipe SH */
  api.get('/equipe', route(async () => (await pool.query(
    'SELECT id, email, nom, fonction, role, actif, archive_le, suppression_demandee_le, suppression_motif, supprime_le, totp_actif, derniere_connexion, cree_le FROM sh_utilisateurs ORDER BY nom')).rows));
  api.get('/invitations', route(async () => (await pool.query(`SELECT id,email,nom,role,expire_le,cree_le,utilise_le,revoquee_le,utilisateur_id
    FROM sh_invitations WHERE utilise_le IS NULL AND revoquee_le IS NULL ORDER BY cree_le DESC LIMIT 500`)).rows));
  api.post('/invitations/:id/renvoyer',route(async req=>{
    const i=(await pool.query(`SELECT * FROM sh_invitations WHERE id=$1 AND utilisateur_id IS NULL
      AND utilise_le IS NULL AND revoquee_le IS NULL`,[entier(req.params.id)])).rows[0];
    if(!i)throw new ErreurSh(404,'Invitation non renouvelable.');
    const r=await invitations.creer(pool,{email:i.email,nom:i.nom,role:i.role,creePar:req.u.id,remplaceId:i.id},env);
    await journal(pool,req.u,'Invitation SH renvoyée',i.email,'ancien lien révoqué');
    return {ok:true,expire_le:r.expire_le};
  }));
  api.post('/equipe', route(async (req) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const nom = texte(req.body.nom, 120);
    if (!COURRIEL.test(email)) throw new ErreurSh(400, 'Adresse courriel invalide.');
    if (!nom) throw new ErreurSh(400, 'Le nom est requis.');
    const role = String(req.body.role || 'support');
    if (!ROLES_SH.includes(role)) throw new ErreurSh(400, 'Rôle SH invalide.');
    const r = await invitations.creer(pool, { email, nom, role, creePar: req.u.id }, env);
    await journal(pool, req.u, 'Invitation SH créée', email, `rôle ${role}`);
    return { email: r.email, role, expire_le: r.expire_le, invitation_envoyee: true };
  }));
  const autreMembre = async (req) => {
    const m = (await pool.query('SELECT id, email, nom, role FROM sh_utilisateurs WHERE id = $1', [entier(req.params.id)])).rows[0];
    if (!m) throw new ErreurSh(404, 'Compte introuvable.');
    if (m.id === req.u.id) throw new ErreurSh(409, 'Utilisez Mon compte pour votre propre compte.');
    return m;
  };
  api.put('/equipe/:id', route(async (req) => {
    const m = await autreMembre(req);
    if(typeof req.body.actif!=='boolean') throw new ErreurSh(400,'Le statut actif doit être un booléen.');
    const actif = req.body.actif;
    await transaction(pool,async c=>{
      const u=(await c.query('SELECT archive_le FROM sh_utilisateurs WHERE id=$1 FOR UPDATE',[m.id])).rows[0];
      if(actif&&u.archive_le) throw new ErreurSh(409,'Restaurez le compte archivé avant de le réactiver.');
      await c.query('UPDATE sh_utilisateurs SET actif = $2 WHERE id = $1', [m.id, actif]);
      if (!actif) {
        await acces.revoquer(c,m.id);
        await c.query('UPDATE sh_recuperations SET revoque_le=now() WHERE utilisateur_id=$1 AND utilise_le IS NULL',[m.id]);
        await c.query('UPDATE sh_invitations SET revoquee_le=now() WHERE utilisateur_id=$1 AND utilise_le IS NULL',[m.id]);
      }
      await journal(c, req.u, actif ? 'Compte SH réactivé' : 'Compte SH désactivé', m.email, null);
    });
  }));
  api.put('/equipe/:id/role', route(async (req) => {
    const m = await autreMembre(req);
    const role = String(req.body.role || '');
    if (!ROLES_SH.includes(role)) throw new ErreurSh(400, 'Rôle SH invalide.');
    await transaction(pool,async c=>{
      await c.query('SELECT id FROM sh_utilisateurs WHERE id=$1 FOR UPDATE',[m.id]);
      await c.query('UPDATE sh_utilisateurs SET role=$2,role_personnalise_id=NULL WHERE id=$1', [m.id, role]);
      await acces.revoquer(c,m.id);
      await c.query('UPDATE sh_invitations SET revoquee_le=now() WHERE utilisateur_id=$1 AND utilise_le IS NULL',[m.id]);
      await journal(c, req.u, 'Rôle SH modifié', m.email, `${m.role} → ${role} ; sessions révoquées`);
    });
    return { ok: true, role };
  }));
  api.post('/equipe/:id/inviter', route(async (req) => {
    const m = await autreMembre(req);
    const role = (await pool.query('SELECT role FROM sh_utilisateurs WHERE id=$1', [m.id])).rows[0].role;
    const r = await invitations.creer(pool, { email: m.email, nom: m.nom, role, utilisateurId: m.id, creePar: req.u.id }, env);
    await journal(pool, req.u, 'Invitation de récupération SH envoyée', m.email, 'sessions révoquées; MFA à réactiver');
    return { email: r.email, role, expire_le: r.expire_le, invitation_envoyee: true };
  }));

  app.use('/api', api);
  app.use('/api', (req, res) => res.status(404).json({ erreur: traduireSH('Adresse inconnue.',req.langue) }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if(err.code==='P0A01')return res.status(409).json({erreur:traduireSH('Projet archivé : restaurez-le avant modification.',req.langue)});
    if(err.code==='42501')return res.status(403).json({erreur:traduireSH('Accès hors du périmètre autorisé.',req.langue)});
    // Erreurs métier des modules (statut HTTP explicite) : message rendu tel quel, comme les erreurs de la console.
    const metier = Number.isInteger(err.statut) && err.statut >= 400 && err.statut < 600;
    if (err instanceof ErreurSh || err instanceof ErreurCible || err instanceof ErreurHttp || metier) return res.status(err.statut).json({ erreur: traduireSH(err.message,req.langue), ...(err.code && (err instanceof ErreurHttp||!metier) ? { code: err.code, ...(err.vars&&Object.keys(err.vars).length?{vars:err.vars}:{}) } : {}) });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ erreur: traduireSH('Requête mal formée.',req.langue) });
    if (err.type === 'entity.too.large') return res.status(413).json({ erreur: traduireSH('Fichier trop gros (1 Mo au plus).',req.langue) });
    console.error(err);
    return res.status(500).json({ erreur: traduireSH('Erreur interne. Réessayez.',req.langue) });
  });
  return app;
}

module.exports = { creerAppSh, ErreurSh };
