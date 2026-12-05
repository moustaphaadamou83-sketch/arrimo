/**
 * API réservée à la console SH (siège), avec la clé de service de cet environnement (en-tête X-SH-Key = SH_API_KEY du .env).
 * La console ne reçoit que la structure, les comptes et des compteurs : jamais de référence patient.
 * Chaque action est inscrite au journal d'administration de l'environnement, avec le courriel du membre SH (« par »).
 *   GET  /api/sh/etablissements                  établissements et compteurs (unités, chambres, lits, civières, comptes)
 *   POST /api/sh/etablissements                  nouvel établissement (inactif)
 *   PUT  /api/sh/etablissements/{code}           module_actif (avec motif pour une désactivation), partage, sous_domaine
 *   GET  /api/sh/import/modeles/{type}           modèle CSV
 *   POST /api/sh/import/verifier | importer      import CSV (mêmes règles que l'administration)
 */
const crypto = require('crypto');
const { ErreurHttp, transaction } = require('./db');
const { journalAdmin, creerEtablissement } = require('./admin');
const imp = require('./import');
const formation = require('./formation');
const env = require('./environnement');
const motdepasse = require('./motdepasse');
const courriel = require('./courriel');

// Noms réservés : ne peuvent pas servir de lien d'hôpital
const RESERVES = ['www', 'sh', 'pilote', 'recette', 'api', 'demo', 'admin', 'mail'];
const SOUS_DOMAINE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;

function exigerCle(req) {
  const cle = process.env.SH_API_KEY;
  const fournie = String(req.get('x-sh-key') || '');
  if (!cle) throw new ErreurHttp(503, 'sh_non_configure');
  const ok = fournie.length === cle.length && crypto.timingSafeEqual(Buffer.from(fournie), Buffer.from(cle));
  if (!ok) throw new ErreurHttp(401, 'cle_sh_invalide');
}
/** Auteur de l'action côté SH (courriel), repris dans le journal de l'environnement. */
const parSh = (b) => `console SH · ${String((b && b.par) || 'inconnu').slice(0, 120)}`;
const systeme = { id: null };

function brancherSh(api, pool, route) {
  const sh = (fn) => route(async (req, res) => { exigerCle(req); return fn(req, res); });
  const etabParCode = async (code) => {
    const e = (await pool.query('SELECT id, code, nom, partage, module_actif, sous_domaine FROM etablissements WHERE code = $1', [String(code || '').trim().toUpperCase()])).rows[0];
    if (!e) throw new ErreurHttp(404, 'etab_introuvable');
    return e;
  };

  api.get('/sh/capacites', sh(async () => ({ api: 1, invitationsSecurisees: true, courrielActif: courriel.actif(), configurationOperationnelle: true,
    selectionPays:true,profilsPays:require('./profils-pays').profilsAvecPays((await pool.query("SELECT id,code,nom,pays_code FROM config_pays WHERE code NOT LIKE '%-CHSLD' ORDER BY id")).rows), typesEtablissement:true })));

  // Licence OG décidée dans SH (module OG souscrit et ses fonctions) ; les réglages de l'établissement sont conservés.
  api.get('/sh/etablissements/:code/og-licence', sh(async (req) => require('./og-configuration').lire(pool, (await etabParCode(req.params.code)).id)));
  api.put('/sh/etablissements/:code/og-licence', sh(async (req) => {
    const e = await etabParCode(req.params.code);
    const r = await require('./og-configuration').definirLicence(pool, e.id, req.body.licence);
    await journalAdmin(pool, systeme, 'Licence OG transmise par SH', e.nom, `${JSON.stringify(r.licence)} · ${parSh(req.body)}`, e.id);
    return r;
  }));
  api.get('/sh/etablissements/:code/configuration-operationnelle', sh(async (req) => {
    const e = await etabParCode(req.params.code);
    const etat = (await pool.query('SELECT modules, vocation, config_id, type_etablissement FROM etablissements WHERE id=$1', [e.id])).rows[0];
    const catalogue = (await pool.query('SELECT code, nom, groupe_age FROM specialites_catalogue ORDER BY ordre')).rows;
    const specialites = (await pool.query('SELECT code, nom, groupe_age FROM types_unite WHERE config_id=$1 ORDER BY ordre', [etat.config_id])).rows;
    const referentiel = (await pool.query('SELECT revision, categories, approuve_le FROM admission_referentiels WHERE etablissement_id=$1', [e.id])).rows[0] || null;
    return { modules: etat.modules, vocation: etat.vocation, version: require('./configuration-operationnelle').empreinte(etat), catalogue, specialites, referentiel_priorites: referentiel,
      type_etablissement: etat.type_etablissement, modules_modifiables: require('./configuration-operationnelle').modulesDuType(etat.type_etablissement),
      // Heure locale (fuseau saisi, déduit de la position, résolu) et seuils Chrono par type d'opération
      heure: { ...(await pool.query(`SELECT e.fuseau_saisi, e.fuseau_auto, e.fuseau_auto_le, ${require('./fuseau').SQL} AS fuseau, e.seuils_operations FROM etablissements e WHERE e.id = $1`, [e.id])).rows[0] } };
  }));
  api.put('/sh/etablissements/:code/configuration-operationnelle', sh(async (req) => {
    const configuration = require('./configuration-operationnelle');
    const e = await etabParCode(req.params.code);
    return transaction(pool, async (c) => {
      const avant = (await c.query('SELECT modules, vocation, type_etablissement FROM etablissements WHERE id=$1 FOR UPDATE', [e.id])).rows[0];
      const b = configuration.normaliser(req.body, avant.type_etablissement);
      if (typeof req.body.version !== 'string' || req.body.version !== configuration.empreinte(avant)) throw new ErreurHttp(409, 'configuration_operationnelle_conflit');
      const modules = configuration.fusionner(avant.modules, b.modules, avant.type_etablissement);
      const r = (await c.query('UPDATE etablissements SET modules=$2::jsonb, vocation=$3 WHERE id=$1 RETURNING modules,vocation', [e.id, modules, b.vocation])).rows[0];
      await journalAdmin(c, systeme, 'Configuration opérationnelle SH modifiée', e.nom, `${JSON.stringify({ avant, apres: r })} · ${parSh(req.body)}`, e.id);
      return { ...r, version: configuration.empreinte(r) };
    });
  }));

  // Démonstration CHSLD : scénarios fictifs après la création des deux CHSLD par la console (environnement fictif seulement)
  api.post('/sh/demo-chsld/peupler', sh((req) => require('./demo-chsld').peuplerDemo(pool, `http://127.0.0.1:${req.socket.localPort}`)));
  api.post('/sh/demo-chsld/comptes', sh(() => require('./demo-chsld').simplifierComptesDemo(pool)));
  // Continuité des soins et Arrimo Network (4 déc. 2026) : réseau, CLSC fictif, conventions et scénarios sur les milieux de vie de démonstration
  api.post('/sh/demo-ecosysteme/peupler', sh((req) => require('./demo-ecosysteme').peupler(pool, `http://127.0.0.1:${req.socket.localPort}`)));
  api.post('/sh/demo-trajectoires/peupler', sh((req) => require('./demo-trajectoires').peupler(pool, `http://127.0.0.1:${req.socket.localPort}`)));
  api.post('/sh/demo-continuite/peupler', sh((req) => require('./demo-continuite').peupler(pool, `http://127.0.0.1:${req.socket.localPort}`)));
  /**
   * Profil de pays diffusé par SH (créé dans l'écran « Pays ») : créé s'il est absent, sinon mis à jour.
   * Le format de référence ne change jamais une fois qu'un établissement utilise ce profil (les références existantes
   * deviendraient invalides) ; les types d'unités de départ sont repris du profil d'origine du serveur.
   */
  api.put('/sh/profils-pays', sh(async (req) => {
    const b = req.body || {};
    const code = String(b.code || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9-]{1,11}$/.test(code) || /-CHSLD$/.test(code)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'code' });
    const pays = String(b.pays_code || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(pays)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'pays_code' });
    const prefixe = String(b.reference_prefixe || ''); const chiffres = Number(b.reference_chiffres);
    if (!/^[A-Z]{1,4}$/.test(prefixe) || !Number.isInteger(chiffres) || chiffres < 5 || chiffres > 8) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'reference' });
    const regex = `^${prefixe}-[0-9]{${chiffres}}$`; const exemple = `${prefixe}-${'0'.repeat(chiffres)}`;
    let fuseauOk = false; try { new Intl.DateTimeFormat('fr', { timeZone: String(b.fuseau) }); fuseauOk = true; } catch { /* refusé */ }
    if (!fuseauOk) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'fuseau' });
    const langues = Array.isArray(b.langues) ? b.langues.filter((l) => ['fr', 'en'].includes(l)) : [];
    if (!langues.length) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'langues' });
    const entier = (v, min, max, nom) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw new ErreurHttp(400, 'parametre_invalide', { nom }); return n; };
    const rayon = entier(b.rayon_km, 5, 2000, 'rayon_km'); const net = entier(b.nettoyage_cible_min, 10, 240, 'nettoyage_cible_min'); const version = entier(b.version, 1, 100000, 'version');
    const transport = String(b.transport_libelle || '').trim().slice(0, 60) || 'Ambulance';
    const nom = String(b.nom || '').trim().slice(0, 80); if (nom.length < 2) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'nom' });
    return transaction(pool, async (c) => {
      const avant = (await c.query('SELECT * FROM config_pays WHERE code = $1 FOR UPDATE', [code])).rows[0];
      // Numéro d'urgence local (facultatif) : jamais imposé ; transmis seulement s'il est fourni
      if (b.numero_urgence !== undefined) {
        const n = String(b.numero_urgence ?? '').trim();
        if (!/^[0-9]{2,4}$/.test(n)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'numero_urgence' });
        if (avant) await c.query('UPDATE config_pays SET numero_urgence = $2 WHERE id = $1', [avant.id, n]);
      }
      if (avant) {
        if (avant.pays_code && avant.pays_code !== pays) throw new ErreurHttp(409, 'profil_pays_changement_interdit');
        const utilise = (await c.query('SELECT 1 FROM etablissements WHERE config_id = $1 OR profil_config_id = $1 LIMIT 1', [avant.id])).rowCount;
        if (utilise && avant.reference_regex !== regex) throw new ErreurHttp(409, 'reference_format_verrouille');
        await c.query(`UPDATE config_pays SET nom = $2, pays_code = $3, fuseau = $4, langues = $5, reference_regex = $6, reference_exemple = $7, rayon_km = $8,
          nettoyage_cible_min = $9, transport_libelle = $10, version_sh = $11 WHERE id = $1`, [avant.id, nom, pays, b.fuseau, langues, regex, exemple, rayon, net, transport, version]);
        await journalAdmin(c, systeme, 'Profil de pays mis à jour', code, `version ${version} · ${parSh(b)}`);
        return { code, cree: false, version };
      }
      const base = (await c.query("SELECT id FROM config_pays WHERE code NOT LIKE '%-CHSLD' ORDER BY id LIMIT 1")).rows[0];
      const id = (await c.query(`INSERT INTO config_pays (code, nom, pays_code, fuseau, langues, reference_regex, reference_exemple, rayon_km, nettoyage_cible_min, transport_libelle, version_sh)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [code, nom, pays, b.fuseau, langues, regex, exemple, rayon, net, transport, version])).rows[0].id;
      if (base) await c.query('INSERT INTO types_unite (config_id, code, nom, ordre, nom_en) SELECT $1, code, nom, ordre, nom_en FROM types_unite WHERE config_id = $2 ON CONFLICT DO NOTHING', [id, base.id]);
      await journalAdmin(c, systeme, 'Profil de pays créé', code, `${nom} · ${pays} · version ${version} · ${parSh(b)}`);
      return { code, cree: true, version };
    });
  }));
  api.post('/sh/demo-rpa/peupler', sh((req) => require('./demo-chsld').peuplerDemoRpa(pool, `http://127.0.0.1:${req.socket.localPort}`)));
  api.get('/sh/etablissements', sh(async () => {
    const rows=(await pool.query(
    `SELECT e.id, e.code, e.nom, e.ville, e.adresse, e.partage, e.module_actif, e.sous_domaine,COALESCE(e.profil_config_id,e.config_id) config_id,profil.code configuration_code,
            e.type_etablissement, e.type_libelle, e.type_local_code, e.modules,
            (SELECT count(*)::int FROM unites u WHERE u.etablissement_id = e.id) AS unites,
            (SELECT count(*)::int FROM chambres ch JOIN unites u ON u.id = ch.unite_id WHERE u.etablissement_id = e.id) AS chambres,
            (SELECT count(*)::int FROM lits l WHERE l.etablissement_id = e.id) AS lits,
            (SELECT count(*)::int FROM civieres c WHERE c.etablissement_id = e.id) AS civieres,
            (SELECT count(*)::int FROM utilisateur_etablissements ue JOIN utilisateurs us ON us.id = ue.utilisateur_id AND us.actif
              WHERE ue.etablissement_id = e.id) AS comptes
       FROM etablissements e JOIN config_pays profil ON profil.id=COALESCE(e.profil_config_id,e.config_id) WHERE e.actif ORDER BY e.nom`)).rows;
    const profils=require('./profils-pays').profilsAvecPays(rows.map(e=>({id:e.config_id,code:e.configuration_code})));
    const paysParProfil=new Map(profils.map(p=>[p.id,p.pays_code]));
    return rows.map(e=>({...e,pays_code:paysParProfil.get(e.config_id)}));
  }));

  api.post('/sh/etablissements', sh((req) => {
    if(req.body.pays_code===undefined)throw new ErreurHttp(400,'profil_pays_requis');
    return creerEtablissement(pool, req.body, async (c, e) => {
    await journalAdmin(c, systeme, 'Établissement créé', `${e.code} · ${e.nom}`, parSh(req.body), e.id);
    // Recette : l'établissement sert aux tests et à la formation, il est donc ouvert dès sa création.
    // En production, il reste inactif jusqu'à l'activation par la console (étapes avant le go-live cochées).
    if (env.environnement() === 'recette') {
      await c.query('UPDATE etablissements SET module_actif = true WHERE id = $1', [e.id]);
      e.module_actif = true;
      await journalAdmin(c, systeme, 'Établissement modifié', e.nom, `module activé pour les tests et la formation (recette) · ${parSh(req.body)}`, e.id);
    }
  });}));

  /* ---------- C4 : formation (recette seulement), structure validée pour le go-live, comptes pour le rapport ---------- */
  api.post('/sh/formation/generer', sh(async (req) => {
    formation.exigerRecette();
    const e = await etabParCode(req.body.code);
    const n = await formation.generer(pool, e.id);
    await journalAdmin(pool, systeme, 'Données de formation générées', e.nom,
      `admissions : ${n.admissions} · congés prévus : ${n.conges} · nettoyages : ${n.nettoyages} · civières : ${n.civieres} · demandes de lit : ${n.demandes} · ${parSh(req.body)}`, e.id);
    return n;
  }));
  api.get('/sh/etablissements/:code/structure', sh(async (req) => formation.exporterStructure(pool, (await etabParCode(req.params.code)).id)));
  api.get('/sh/etablissements/:code/structure/detaillee', sh(async (req) => {
    const e = await etabParCode(req.params.code); const q = (sql) => pool.query(sql, [e.id]).then(r => r.rows);
    const [departements,services,unites,etages,chambres,lits,civieres] = await Promise.all([
      q('SELECT nom AS departement,code,attributs AS attributs_json,actif FROM departements WHERE etablissement_id=$1 ORDER BY nom'),
      q('SELECT s.nom AS service,s.code,d.nom AS departement,s.attributs AS attributs_json,s.actif FROM services s LEFT JOIN departements d ON d.id=s.departement_id WHERE s.etablissement_id=$1 ORDER BY s.nom'),
      q(`SELECT u.nom AS unite,t.code AS type_unite,s.nom AS service,d.nom AS departement,u.attributs AS attributs_json,u.actif FROM unites u JOIN types_unite t ON t.id=u.type_id LEFT JOIN services s ON s.id=u.service_id LEFT JOIN departements d ON d.id=u.departement_id WHERE u.etablissement_id=$1 ORDER BY u.nom`),
      q(`SELECT u.nom AS unite,g.nom AS etage,g.aile,g.attributs AS attributs_json,g.actif FROM etages g JOIN unites u ON u.id=g.unite_id WHERE u.etablissement_id=$1 ORDER BY u.nom,g.nom`),
      q(`SELECT u.nom AS unite,ch.numero AS chambre,g.nom AS etage,ch.type_chambre,ch.capacite_declaree AS capacite,CASE WHEN ch.accessible THEN 'oui' ELSE 'non' END AS accessible,ch.attributs AS attributs_json,ch.restrictions AS restrictions_json,ch.statut_operationnel,ch.actif FROM chambres ch JOIN unites u ON u.id=ch.unite_id LEFT JOIN etages g ON g.id=ch.etage_id WHERE u.etablissement_id=$1 ORDER BY u.nom,ch.numero`),
      q(`SELECT u.nom AS unite,ch.numero AS chambre,l.code AS lit,l.isolement,l.pression_negative,l.ventilation,l.telemetrie,l.categorie,l.attributs AS attributs_json,l.actif FROM lits l JOIN chambres ch ON ch.id=l.chambre_id JOIN unites u ON u.id=ch.unite_id WHERE l.etablissement_id=$1 ORDER BY u.nom,ch.numero,l.code`),
      q(`SELECT c.code AS civiere,c.categorie,u.nom AS unite,c.attributs AS attributs_json,c.actif FROM civieres c LEFT JOIN unites u ON u.id=c.unite_id WHERE c.etablissement_id=$1 ORDER BY c.code`),
    ]);
    return { departements,services,unites,etages,chambres,lits,civieres };
  }));
  api.get('/sh/etablissements/:code/comptes', sh(async (req) => formation.comptes(pool, (await etabParCode(req.params.code)).id)));
  // Avis de formation (planifiée, modifiée, annulée) dans les notifications de l'établissement : titre, date, durée et lieu seulement.
  api.post('/sh/etablissements/:code/avis-formation', sh(async (req) => {
    const e = await etabParCode(req.params.code); const b = req.body || {};
    const evenement = ['invitation', 'modification', 'annulation'].includes(b.evenement) ? b.evenement : null;
    const titre = String(b.titre || '').trim().slice(0, 160); const quand = String(b.quand || '').trim().slice(0, 80);
    if (!evenement || !titre || !quand) throw new ErreurHttp(400, 'avis_invalide');
    const lieu = String(b.lieu || '').trim().slice(0, 200); const motif = String(b.motif || '').trim().slice(0, 300);
    const vars = { titre, quand, duree: Math.max(15, Math.min(600, Number(b.duree) || 90)), lieu: lieu ? ` · ${lieu}` : '', motif: motif ? ` ${motif}` : '' };
    await require('./services').notifier(pool, e.id, null, `formation_${evenement}`, vars);
    await journalAdmin(pool, systeme, 'Avis de formation transmis par SH', e.nom, `${evenement} · ${titre} · ${parSh(b)}`, e.id);
    return { ok: true };
  }));

  // Grille d'escalade (refonte CHSLD, 2 déc. 2026, §14) : mêmes règles que l'administration de l'établissement, réglées depuis SH ; journalisée
  const gestionSh = (id) => ({ id: null, role: 'gestionnaire', gestionnaire: true, etabs: [id] });
  api.get('/sh/etablissements/:code/escalades', sh(async (req) => { const e = await etabParCode(req.params.code); return require('./suivi-alertes').lireGrille(pool, gestionSh(e.id), { etablissement_id: e.id }); }));
  api.put('/sh/etablissements/:code/escalades', sh(async (req) => {
    const e = await etabParCode(req.params.code);
    const r = await require('./suivi-alertes').enregistrerGrille(pool, gestionSh(e.id), { ...req.body, etablissement_id: e.id });
    await journalAdmin(pool, systeme, 'Grille d’escalade modifiée', e.nom || req.params.code, `${req.body?.type} · ${parSh(req.body || {})}`, e.id);
    return r;
  }));
  api.put('/sh/etablissements/:code', sh(async (req) => {
    const b = req.body || {};
    const e = await etabParCode(req.params.code);
    const sets = []; const vals = [e.id]; const detail = []; let modulesCourants = null;
    if (b.module_actif !== undefined) {
      const actif = !!b.module_actif;
      const motif = String(b.motif || '').trim();
      // Désactivation demandée par la console : motif obligatoire
      if (!actif && b.par && motif.length < 3) throw new ErreurHttp(400, 'motif_desactivation');
      vals.push(actif); sets.push(`module_actif = $${vals.length}`);
      detail.push(`module ${actif ? 'activé' : 'désactivé'}${motif ? ` · motif : ${motif.slice(0, 300)}` : ''}`);
    }
    if (b.partage !== undefined) {
      if (!['complet', 'agrege', 'aucun'].includes(b.partage)) throw new ErreurHttp(400, 'partage_invalide');
      vals.push(b.partage); sets.push(`partage = $${vals.length}`); detail.push(`partage ${b.partage}`);
    }
    if (b.sous_domaine !== undefined) {
      const sd = b.sous_domaine == null || b.sous_domaine === '' ? null : String(b.sous_domaine).trim().toLowerCase();
      if (sd && (!SOUS_DOMAINE.test(sd) || RESERVES.includes(sd))) throw new ErreurHttp(400, 'sous_domaine_invalide');
      if (sd && (await pool.query('SELECT 1 FROM etablissements WHERE sous_domaine = $1 AND id <> $2', [sd, e.id])).rows[0]) throw new ErreurHttp(409, 'sous_domaine_pris');
      vals.push(sd); sets.push(`sous_domaine = $${vals.length}`); detail.push(`lien ${sd || 'retiré'}`);
    }
    // Configuration modulaire préparée par SH : modules désactivés (false) et vocation de l'établissement
    if (b.modules !== undefined) {
      // Fusion (27 nov. 2026) : seuls les drapeaux opérationnels transmis changent ; les licences optionnelles et les sous-modules restent
      const m = { ...((await pool.query('SELECT modules FROM etablissements WHERE id = $1', [e.id])).rows[0].modules || {}) };
      for (const k of require('./configuration-operationnelle').MODULES) { if (b.modules && b.modules[k] === false) m[k] = false; else if (b.modules && b.modules[k] === true) Reflect.deleteProperty(m, k); }
      modulesCourants = m;
      detail.push(`modules désactivés : ${require('./configuration-operationnelle').MODULES.filter((k) => m[k] === false).join(', ') || 'aucun'}`);
    }
    // Modules choisis un par un dans SH (licence souscrite ou non) : drapeaux de l'établissement recalculés pour ces modules seulement
    // Offre commerciale (registre universel, §4) : traduite en choix de modules compatibles avec le type, puis appliquée comme modules_choix
    if (b.offre !== undefined) {
      const REG = require('./registre-modules'); const TE = require('./types-etablissement');
      const offre = REG.OFFRES.find((o) => o.id === b.offre); if (!offre) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'offre' });
      const typeO = (await pool.query('SELECT type_etablissement FROM etablissements WHERE id = $1', [e.id])).rows[0].type_etablissement || 'hopital';
      const dispo = TE.MODULES.filter((x) => x.types.includes(typeO) && x.statut === 'disponible' && x.drapeau);
      b.modules_choix = Object.fromEntries(dispo.map((x) => [x.code, offre.modules === '*' || offre.modules.includes(x.code) || x.categorie !== 'optionnel']));
      detail.push(`offre ${offre.id}`);
    }
    if (b.modules_choix !== undefined) {
      const TE = require('./types-etablissement');
      const type = (await pool.query('SELECT type_etablissement, modules FROM etablissements WHERE id = $1', [e.id])).rows[0];
      TE.drapeauxDepuisChoix(type.type_etablissement || 'hopital', b.modules_choix);   // validation (type, statut, dépendances)
      const m = { ...(modulesCourants || type.modules || {}) };
      for (const [code, actif] of Object.entries(b.modules_choix)) {
        const mod = TE.MODULES.find((x) => x.code === code);
        if (!mod || !mod.drapeau || mod.statut !== 'disponible') continue;
        if (mod.categorie === 'optionnel') { if (actif) m[mod.drapeau] = true; else Reflect.deleteProperty(m, mod.drapeau); } else if (actif) Reflect.deleteProperty(m, mod.drapeau); else m[mod.drapeau] = false;
      }
      modulesCourants = m; detail.push(`modules : ${Object.entries(b.modules_choix).map(([k, v]) => `${k} ${v ? 'activé' : 'désactivé'}`).join(', ')}`);
    }
    // Sous-modules (activation hiérarchique pilotée par SH) : `sm:<module>` ou `sm:<module>.<sous>` à false ; true = retour à l'état par
    // défaut (clé retirée). Rien n'est supprimé : données, historiques et événements Chrono restent et réapparaissent à la réactivation.
    if (b.sous_modules !== undefined) {
      const REG = require('./registre-modules');
      if (!b.sous_modules || typeof b.sous_modules !== 'object' || Array.isArray(b.sous_modules)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'sous_modules' });
      const ligne = (await pool.query('SELECT type_etablissement, modules FROM etablissements WHERE id = $1', [e.id])).rows[0];
      const valides = REG.clesSousModules(REG.familleDe(ligne.type_etablissement));
      const m = { ...(modulesCourants || ligne.modules || {}) };
      for (const [cle, actif] of Object.entries(b.sous_modules)) {
        if (!valides.includes(cle) || typeof actif !== 'boolean') throw new ErreurHttp(400, 'module_invalide', { module: cle });
        if (actif) Reflect.deleteProperty(m, `sm:${cle}`); else m[`sm:${cle}`] = false;
      }
      modulesCourants = m;
      detail.push(`sous-modules : ${Object.entries(b.sous_modules).map(([k, v]) => `${k} ${v ? 'activé' : 'désactivé'}`).join(', ')}`);
    }
    if (modulesCourants) { vals.push(modulesCourants); sets.push(`modules = $${vals.length}::jsonb`); }
    if (b.type_libelle !== undefined || b.type_libelle_en !== undefined) {
      const TE = require('./types-etablissement');
      vals.push(TE.libelleType(b.type_libelle)); sets.push(`type_libelle = $${vals.length}`);
      vals.push(TE.libelleType(b.type_libelle_en)); sets.push(`type_libelle_en = $${vals.length}`);
      detail.push(`type local : ${b.type_libelle || 'aucun'}`);
    }
    if (b.type_local_code !== undefined) {
      vals.push(require('./types-etablissement').codeTypeLocal(b.type_local_code)); sets.push(`type_local_code = $${vals.length}`);
    }
    // Région (moteur commun, lot 0) : code de la table regions, vide = aucune
    if (b.region_code !== undefined) {
      const r = b.region_code ? (await pool.query('SELECT id FROM regions WHERE code = $1', [String(b.region_code)])).rows[0] : { id: null };
      if (!r) throw new ErreurHttp(400, 'region_inconnue');
      vals.push(r.id); sets.push(`region_id = $${vals.length}`); detail.push(`région ${b.region_code || 'retirée'}`);
    }
    if (b.langue !== undefined) {
      if (!['fr', 'en'].includes(b.langue)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'langue' });
      vals.push(b.langue); sets.push(`langue = $${vals.length}`); detail.push(`langue ${b.langue}`);
    }
    if (b.vocation !== undefined) {
      if (!['general', 'pediatrique', 'specialise'].includes(b.vocation)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'vocation' });
      vals.push(b.vocation); sets.push(`vocation = $${vals.length}`); detail.push(`vocation ${b.vocation}`);
    }
    // Heure locale : fuseau saisi depuis SH (vide = automatique selon la position exacte, puis le pays)
    if (b.fuseau !== undefined) {
      vals.push(require('./fuseau').normaliser(b.fuseau)); sets.push(`fuseau_saisi = $${vals.length}`); detail.push(`fuseau ${b.fuseau || 'automatique'}`);
    }
    // Seuils Chrono par type d'opération (minutes, 1 à 1440) ; {} = valeurs du profil de pays
    if (b.seuils_operations !== undefined) {
      vals.push(require('./postes').seuilsValides(b.seuils_operations)); sets.push(`seuils_operations = $${vals.length}::jsonb`);
      detail.push(`seuils ${Object.entries(b.seuils_operations || {}).map(([k, v]) => `${k} ${v} min`).join(', ') || 'du pays'}`);
    }
    if (!sets.length) throw new ErreurHttp(400, 'rien_a_modifier');
    const r = (await pool.query(`UPDATE etablissements SET ${sets.join(', ')} WHERE id = $1 RETURNING id, code, nom, partage, module_actif, sous_domaine, modules, vocation, fuseau_saisi, fuseau_auto, seuils_operations`, vals)).rows[0];
    await journalAdmin(pool, systeme, 'Établissement modifié', r.nom, `${detail.join(' · ')} · ${parSh(b)}`, r.id);
    return r;
  }));

  // Catalogue des spécialités et activation pour la configuration de l'établissement (types d'unité, groupe d'âge)
  /* ---------- Organisations de secours (CCS, entreprise ambulancière, Urgences-santé…) : un seul modèle, profils activés depuis SH ---------- */
  const TYPE_SECOURS = (t) => require('./types-etablissement').TYPES[t]?.type_secours;
  const orgParCode = async (code) => {
    const o = (await pool.query('SELECT * FROM organisations_secours WHERE code = $1', [String(code || '').trim().toUpperCase()])).rows[0];
    if (!o) throw new ErreurHttp(404, 'organisation_introuvable');
    return o;
  };
  const PROFILS = (b) => [...new Set(Object.entries(b.profils_choix || {}).filter(([, v]) => v === true).map(([k]) => ({ profil_ccs: 'ccs', profil_ambulance: 'ambulance', profil_visites: 'visites', profil_mah: 'mah' }[k])).filter(Boolean))];
  // Garantie de continuité (20 nov. 2026) : archive complète de l'établissement (sans aucun secret), journalisée
  api.get('/sh/etablissements/:code/export', sh(async (req) => {
    const e = await etabParCode(req.params.code);
    const a = await require('./export-client').archive(pool, e.id);
    await journalAdmin(pool, systeme, 'Export complet des données', e.nom, `${a.tables} tables · ${a.lignes} lignes · ${a.taille} octets · sha256 ${a.sha256} · ${parSh(req.query)}`, e.id);
    return { nom: a.nom, taille: a.taille, sha256: a.sha256, tables: a.tables, lignes: a.lignes, base64: a.octets.toString('base64') };
  }));
  // Régions et directions régionales (moteur commun, lot 0) : créées depuis SH, journalisées
  api.get('/sh/regions', sh(async (req) => require('./directions').regions(pool, req.query.pays)));
  // Configuration territoriale (cahier n° 3, 2 déc. 2026) : activation de Chrono régional / provincial par région, groupes d'établissements,
  // rattachement d'un établissement. Jamais d'accès nominatif automatique : le rattachement donne des vues AGRÉGÉES.
  api.get('/sh/etablissements/:code/territoire', sh(async (req) => {
    const e = await etabParCode(req.params.code);
    const t = (await pool.query(`SELECT r.code AS region_code, r.nom AS region_nom, r.chrono_regional, r.chrono_provincial, g.code AS groupe_code, g.nom AS groupe_nom
      FROM etablissements x LEFT JOIN regions r ON r.id = x.region_id LEFT JOIN groupes_ressources g ON g.id = x.groupe_id WHERE x.id = $1`, [e.id])).rows[0];
    const regions = (await pool.query('SELECT code, nom, nom_en, chrono_regional, chrono_provincial FROM regions ORDER BY code')).rows;
    const groupes = (await pool.query('SELECT g.code, g.nom, r.code AS region_code FROM groupes_ressources g LEFT JOIN regions r ON r.id = g.region_id ORDER BY g.nom')).rows;
    return { ...t, regions, groupes };
  }));
  api.put('/sh/etablissements/:code/territoire', sh(async (req) => {
    const e = await etabParCode(req.params.code); const b = req.body || {}; const detail = [];
    if (b.region_code !== undefined) {
      const r = b.region_code ? (await pool.query('SELECT id FROM regions WHERE code = $1', [String(b.region_code)])).rows[0] : { id: null };
      if (!r) throw new ErreurHttp(400, 'region_inconnue');
      await pool.query('UPDATE etablissements SET region_id = $2 WHERE id = $1', [e.id, r.id]); detail.push(`région ${b.region_code || 'retirée'}`);
    }
    if (b.groupe_code !== undefined) {
      let gid = null;
      if (b.groupe_code) {
        const code = String(b.groupe_code).trim().toUpperCase(); if (!/^[A-Z0-9-]{2,20}$/.test(code)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'groupe_code' });
        const nom = String(b.groupe_nom || code).trim().slice(0, 120);
        gid = (await pool.query(`INSERT INTO groupes_ressources (code, nom, region_id) VALUES ($1, $2, (SELECT region_id FROM etablissements WHERE id = $3))
          ON CONFLICT (code) DO UPDATE SET nom = CASE WHEN $4 THEN EXCLUDED.nom ELSE groupes_ressources.nom END RETURNING id`, [code, nom, e.id, !!b.groupe_nom])).rows[0].id;
      }
      await pool.query('UPDATE etablissements SET groupe_id = $2 WHERE id = $1', [e.id, gid]); detail.push(`groupe ${b.groupe_code || 'retiré'}`);
    }
    for (const k of ['chrono_regional', 'chrono_provincial']) if (typeof b[k] === 'boolean') {
      const r = (await pool.query(`UPDATE regions SET ${k} = $2 WHERE id = (SELECT region_id FROM etablissements WHERE id = $1) RETURNING code`, [e.id, b[k]])).rows[0];
      if (!r) throw new ErreurHttp(409, 'region_requise'); detail.push(`${k} ${b[k] ? 'activé' : 'désactivé'} (${r.code})`);
    }
    if (!detail.length) throw new ErreurHttp(400, 'rien_a_modifier');
    await journalAdmin(pool, systeme, 'Territoire modifié', e.nom || req.params.code, `${detail.join(' · ')} · ${parSh(b)}`, e.id);
    return { ok: true, detail };
  }));
  api.post('/sh/directions-regionales', sh(async (req) => {
    const d = await require('./directions').creer(pool, req.body || {});
    await journalAdmin(pool, systeme, 'Direction régionale enregistrée', d.nom, `${d.code} · ${parSh(req.body || {})}`);
    return d;
  }));
  api.get('/sh/organisations-secours', sh(async () => (await pool.query(`SELECT o.code, o.nom, o.type, o.profils, o.actif, o.config_id, c.code AS configuration_code,
      (SELECT count(*)::int FROM unites_secours un WHERE un.organisation_id = o.id) AS unites,
      (SELECT count(*)::int FROM utilisateur_organisations uo WHERE uo.organisation_id = o.id) AS comptes
    FROM organisations_secours o JOIN config_pays c ON c.id = o.config_id ORDER BY o.nom`)).rows));
  // Comptes d'une organisation de secours (nom, courriel, rôle ; jamais de mot de passe), pour inscrire les participants d'une formation.
  api.get('/sh/organisations-secours/:code/comptes', sh(async (req) => {
    const o = (await pool.query('SELECT id FROM organisations_secours WHERE code = $1', [String(req.params.code || '').trim().toUpperCase()])).rows[0];
    if (!o) throw new ErreurHttp(404, 'organisation_introuvable');
    return (await pool.query(`SELECT u.nom, u.email AS courriel, u.role FROM utilisateurs u JOIN utilisateur_organisations uo ON uo.utilisateur_id = u.id
      WHERE uo.organisation_id = $1 AND u.actif ORDER BY u.nom`, [o.id])).rows;
  }));
  api.post('/sh/organisations-secours', sh(async (req) => {
    const b = req.body || {}; const type = TYPE_SECOURS(b.type_etablissement);
    const code = String(b.code || '').trim().toUpperCase(); const nom = String(b.nom || '').trim().slice(0, 120);
    if (!type || !/^[A-Z0-9-]{2,20}$/.test(code) || !nom) throw new ErreurHttp(400, 'organisation_invalide');
    const cfg = (await pool.query("SELECT id FROM config_pays WHERE id = $1 AND code NOT LIKE '%-CHSLD'", [Number(b.config_id)])).rows[0];
    if (!cfg) throw new ErreurHttp(404, 'config_introuvable');
    return transaction(pool, async (c) => {
      if ((await c.query('SELECT 1 FROM organisations_secours WHERE code = $1', [code])).rowCount) throw new ErreurHttp(409, 'organisation_existe');
      // Créée inactive (sauf en recette, pour les tests et la formation) : l'activation suit l'implantation, comme un établissement
      const o = (await c.query('INSERT INTO organisations_secours (code, nom, type, profils, config_id, actif) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
        [code, nom, type, PROFILS(b), cfg.id, env.environnement() === 'recette'])).rows[0];
      await journalAdmin(c, systeme, 'Organisation de secours créée', `${code} · ${nom}`, `${type} · ${o.profils.join('+') || 'aucun profil'} · ${parSh(b)}`);
      return o;
    });
  }));
  // Interfaces de secours (28 nov. 2026) : modules et sous-modules par organisation, et seuils d'immobilisation (indicatifs) depuis SH
  api.get('/sh/organisations-secours/:code/configuration', sh(async (req) => {
    const o = await orgParCode(req.params.code);
    return { modules: o.modules || {}, seuils: (await pool.query('SELECT vigilance_min, escalade_min, modifie_le FROM seuils_flotte WHERE organisation_id = $1', [o.id])).rows[0] || { ...require('./flotte-ccs').SEUILS_DEFAUT, defaut: true } };
  }));
  api.put('/sh/organisations-secours/:code/configuration', sh(async (req) => {
    const o = await orgParCode(req.params.code); const b = req.body || {}; const REG = require('./registre-modules'); const detail = [];
    return transaction(pool, async (c) => {
      if (b.sous_modules !== undefined) {
        const valides = REG.clesSousModules('secours'); const m = { ...(o.modules || {}) };
        if (!b.sous_modules || typeof b.sous_modules !== 'object' || Array.isArray(b.sous_modules)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'sous_modules' });
        for (const [k, v] of Object.entries(b.sous_modules)) { if (!valides.includes(k) || typeof v !== 'boolean') throw new ErreurHttp(400, 'module_invalide', { module: k }); if (v) Reflect.deleteProperty(m, `sm:${k}`); else m[`sm:${k}`] = false; }
        await c.query('UPDATE organisations_secours SET modules = $2::jsonb WHERE id = $1', [o.id, m]);
        detail.push(`sous-modules : ${Object.entries(b.sous_modules).map(([k, v]) => `${k} ${v ? 'activé' : 'désactivé'}`).join(', ')}`);
      }
      if (b.seuils !== undefined) { const s0 = await require('./flotte-ccs').definirSeuils(c, o.id, b.seuils, parSh(b)); detail.push(`seuils ${s0.vigilance_min}/${s0.escalade_min} min`); }
      if (!detail.length) throw new ErreurHttp(400, 'rien_a_modifier');
      await journalAdmin(c, systeme, 'Organisation de secours configurée', o.nom, `${detail.join(' · ')} · ${parSh(b)}`, null);
      return { modules: (await c.query('SELECT modules FROM organisations_secours WHERE id = $1', [o.id])).rows[0].modules || {} };
    });
  }));
  api.put('/sh/organisations-secours/:code', sh(async (req) => {
    const b = req.body || {}; const o = await orgParCode(req.params.code);
    const sets = []; const vals = [o.id]; const detail = [];
    if (b.profils_choix !== undefined) { vals.push(PROFILS(b)); sets.push(`profils = $${vals.length}`); detail.push(`profils : ${PROFILS(b).join('+') || 'aucun'}`); }
    // Module Formation (22 nov. 2026) : la licence SH « formation » d'une organisation de secours suit le même envoi que ses profils
    if (b.profils_choix && typeof b.profils_choix.formation === 'boolean') { vals.push(b.profils_choix.formation); sets.push(`formation = $${vals.length}`); detail.push(`formation : ${b.profils_choix.formation ? 'activée' : 'désactivée'}`); }
    if (b.actif !== undefined) {
      if (!b.actif && String(b.motif || '').trim().length < 3) throw new ErreurHttp(400, 'motif_desactivation');
      vals.push(!!b.actif); sets.push(`actif = $${vals.length}`); detail.push(b.actif ? 'activée' : `désactivée · motif : ${String(b.motif).slice(0, 300)}`);
    }
    if (!sets.length) return o;
    const n = (await pool.query(`UPDATE organisations_secours SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, vals)).rows[0];
    await journalAdmin(pool, systeme, 'Organisation de secours modifiée', n.code, `${detail.join(' · ')} · ${parSh(b)}`);
    return n;
  }));
  /* ---------- Connexions des logiciels externes, client par client : créées depuis SH, secrets remis au contact technique, jamais affichés ---------- */
  const connexions = require('./connexions');
  api.get('/sh/connexions/:code', sh((req) => connexions.lister(pool, req.params.code)));
  api.get('/sh/integrations', sh(() => connexions.consoleIntegrations(pool)));
  api.post('/sh/connexions/:code', sh((req) => connexions.creer(pool, req.params.code, req.body || {}, parSh(req.body))));
  api.post('/sh/connexions/:code/:genre/:id/revoquer', sh((req) => connexions.revoquer(pool, req.params.code, req.params.genre, Number(req.params.id), parSh(req.body))));

  // Arrimo Network (addendum du 4 déc. 2026) : réseaux de coordination (adhésions multiples), conventions de partage — SH seulement
  const RC = require('./reseau-coordination');
  api.get('/sh/reseaux', sh(() => RC.shReseaux(pool)));
  api.post('/sh/reseaux', sh((req) => RC.shEnregistrerReseau(pool, req.body || {})));
  api.post('/sh/reseaux/membres', sh((req) => RC.shMembre(pool, req.body || {})));
  api.post('/sh/conventions', sh((req) => RC.shConvention(pool, req.body || {})));
  api.get('/sh/specialites', sh(async () => (await pool.query('SELECT * FROM specialites_catalogue ORDER BY ordre')).rows));
  api.post('/sh/etablissements/:code/specialites', sh(async (req) => {
    const e = await etabParCode(req.params.code);
    const sp = (await pool.query('SELECT * FROM specialites_catalogue WHERE code = $1', [String(req.body?.specialite || '')])).rows[0];
    if (!sp) throw new ErreurHttp(400, 'specialite_inconnue');
    const cfg = (await pool.query('SELECT config_id FROM etablissements WHERE id = $1', [e.id])).rows[0].config_id;
    const r = (await pool.query(`INSERT INTO types_unite (config_id, code, nom, nom_en, ordre, groupe_age, specialite) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (config_id, code) DO UPDATE SET groupe_age = EXCLUDED.groupe_age, specialite = EXCLUDED.specialite RETURNING id, code, nom, groupe_age`,
    [cfg, sp.code, sp.nom, sp.nom_en, sp.ordre, sp.groupe_age, sp.famille])).rows[0];
    await journalAdmin(pool, systeme, 'Spécialité activée', sp.nom, parSh(req.body || {}), e.id);
    return r;
  }));
  api.get('/sh/import/modeles/:type', async (req, res, next) => {
    try {
      exigerCle(req);
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="arrimo-${req.params.type}.csv"` }).send(imp.modele(req.params.type));
    } catch (e) { next(e); }
  });
  api.post('/sh/import/verifier', sh(async (req) => {
    const e = await etabParCode(req.body.code);
    const v = await imp.verifier(pool, e.id, String(req.body.type || ''), String(req.body.contenu || ''));
    return { lignes: v.lignes, erreurs: v.erreurs.slice(0, 500), nb_erreurs: v.erreurs.length, actions: v.actions.slice(0, 500), resume: v.resume, empreinte: v.empreinte };
  }));
  api.post('/sh/import/importer', sh(async (req) => {
    const e = await etabParCode(req.body.code);
    // Journal de l'environnement : l'auteur est le membre SH
    const journal = (c, u, action, cible, detail, etab) => journalAdmin(c, systeme, action, cible, `${detail} · ${parSh(req.body)}`, etab);
    const type = String(req.body.type || '');
    if (req.body.invitations === true && type !== 'utilisateurs') throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type' });
    // Environnement fictif sans courriel : comptes fictifs (domaine .example.invalid) importés sans invitation ;
    // leur accès est ouvert ensuite par la démonstration (mot de passe de démonstration). Ailleurs, le courriel reste exigé.
    const sansEnvoi = req.body.invitations === true && !courriel.actif() && ['demo', 'recette'].includes(env.environnement())
      && comptesFictifsSeulement(String(req.body.contenu || ''));
    if (req.body.invitations === true && !courriel.actif() && !sansEnvoi) throw new ErreurHttp(503, 'courriel_non_configure');
    const r = await imp.importer(pool, systeme, e.id, type, String(req.body.contenu || ''), String(req.body.empreinte || ''), journal,
      { invitations: req.body.invitations === true });
    if (sansEnvoi) return { lignes: r.lignes, resume: r.resume, invitations_envoyees: 0, comptes_fictifs_sans_invitation: (r.comptes || []).length };
    if (req.body.invitations === true) {
      for (const compte of r.comptes || []) await motdepasse.inviter(pool, compte.courriel, compte.nom, req.body.par);
      return { lignes: r.lignes, resume: r.resume, invitations_envoyees: (r.comptes || []).length };
    }
    return r;
  }));
}

/** Vrai si chaque courriel du fichier de comptes appartient au domaine fictif réservé .example.invalid. */
function comptesFictifsSeulement(contenu) {
  const lignes = contenu.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const entete = (lignes.shift() || '').toLowerCase().split(';').map((x) => x.trim());
  const col = entete.indexOf('courriel');
  if (col < 0 || !lignes.length) return false;
  return lignes.every((l) => /^[^@\s;]+@([a-z0-9-]+\.)*example\.invalid$/i.test((l.split(';')[col] || '').trim()));
}

/** Lien propre d'un hôpital : <sous_domaine>.<hôte de l'environnement> mène à son établissement. */
async function etablissementDuLien(pool, hoteDemande, hoteEnv) {
  const h = String(hoteDemande || '').toLowerCase();
  if (!hoteEnv || !h.endsWith(`.${hoteEnv}`)) return null;
  const sd = h.slice(0, -(hoteEnv.length + 1));
  if (!SOUS_DOMAINE.test(sd)) return null;
  return (await pool.query('SELECT id, nom FROM etablissements WHERE sous_domaine = $1 AND actif', [sd])).rows[0] || null;
}

module.exports = { brancherSh, etablissementDuLien, SOUS_DOMAINE, RESERVES };
