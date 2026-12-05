'use strict';
/**
 * Écosystème de démonstration (demande du 5 déc. 2026) — partie environnement, déclenchée par la console SH après la création des fiches
 * (POST /api/sh/demo-ecosysteme/peupler, clé de service). Démonstration ou recette seulement ; données FICTIVES (domaines .example.invalid).
 *  1. Comptes : mot de passe de démonstration pour les comptes fictifs importés par SH ; comptes des intervenants des partenaires.
 *  2. CLSC en double (CLSC-DEMO, créé par la démo continuité du 4 déc.) rattaché au CLSC existant DEMO-CLSC puis désactivé (rien supprimé).
 *  3. Modules optionnels ajoutés (jamais retirés) aux établissements existants reliés ; région et groupe fictif (Chrono Groupe).
 *  4. Réseau régional fictif (établissements de la région + CCS, ambulances, partenaires) et conventions de partage explicites.
 *  5. Quotidien saisi par l'API avec les comptes du personnel (mêmes règles que l'interface) : résidents, visites, interventions internes
 *     et externes (acceptées, réalisées, non réalisées), disponibilités, tâches, incidents, transport, hospitalisation, transfert, messages.
 * Rejouable : un milieu qui a déjà des résidents n'est pas repeuplé ; conventions et adhésions sans doublon.
 */
const { ErreurHttp } = require('./db');
const { hacherAsync } = require('./auth');
const { environnement } = require('./environnement');
const ECO = require('../db/provisionner-ecosysteme');
const { courrielDe } = require('../db/provisionner-chsld');
const RC = require('./reseau-coordination');

const PRENOMS = ['Germaine', 'Lionel', 'Huguette', 'Réal', 'Colette', 'Benoît', 'Ghislaine', 'Normand', 'Micheline', 'Clément', 'Pauline', 'Denis', 'Francine', 'Jacques', 'Lise',
  'André', 'Monique', 'Gilles', 'Suzanne', 'Yvon', 'Louise', 'Robert'];
const NOMS = ['Arsenault', 'Bérard', 'Caron', 'Dufresne', 'Lapointe', 'Lavallée', 'Poirier', 'Champagne', 'Desjardins', 'Gingras', 'Hébert', 'Langlois', 'Marchand', 'Nadeau',
  'Ouellette', 'Proulx', 'Rioux', 'Savard', 'Thibault', 'Vachon', 'Bernier', 'Charron'];

async function peupler(pool, base) {
  if (!['demo', 'recette'].includes(environnement()) && process.env.ARRIMO_PATIENTS_FICTIFS !== '1') throw new ErreurHttp(403, 'residents_reserve_demo');
  const mdp = process.env.DEMO_MOT_DE_PASSE;
  if (!mdp) throw new ErreurHttp(409, 'demo_mot_de_passe_absent');
  const bilan = { comptes: [], etablissements: [], scenarios: [], avertissements: [] };
  const etab = async (code) => (await pool.query('SELECT id, code, nom, region_id, groupe_id, modules, module_actif FROM etablissements WHERE code = $1', [code])).rows[0];
  const org = async (code) => (await pool.query('SELECT id, code, nom, actif, profils FROM organisations_secours WHERE code = $1', [code])).rows[0];
  const hash = await hacherAsync(mdp);

  // 1. Comptes des milieux (créés par l'import SH : mot de passe temporaire remplacé par celui de la démonstration, comptes partagés sans 2FA)
  const courriels = [...ECO.MILIEUX, ...ECO.COMPLEMENTS].flatMap((m) => m.comptes.map(([nom, cle, role, profil]) => ({ etab: m.code, nom, courriel: courrielDe(m, cle), role, profil })));
  await pool.query(`UPDATE utilisateurs SET mot_de_passe_hash = $2, mdp_temporaire = false, invitation_en_attente = false
    WHERE email = ANY($1) AND email LIKE '%.example.invalid' AND (mdp_temporaire OR invitation_en_attente)`, [courriels.map((c) => c.courriel), hash]);
  const presents = new Set((await pool.query('SELECT email FROM utilisateurs WHERE email = ANY($1) AND actif', [courriels.map((c) => c.courriel)])).rows.map((r) => r.email));
  for (const c of courriels) if (presents.has(c.courriel)) bilan.comptes.push(c); else bilan.avertissements.push(`${c.courriel} absent (import SH non fait)`);

  // 2. CLSC en double : tout est rattaché au CLSC existant, l'organisation en double est désactivée (historique conservé)
  const clsc = await org('DEMO-CLSC'); const doublon = await org('CLSC-DEMO');
  if (clsc && doublon && doublon.actif) {
    await pool.query(`INSERT INTO utilisateur_organisations (utilisateur_id, organisation_id) SELECT utilisateur_id, $2 FROM utilisateur_organisations WHERE organisation_id = $1 ON CONFLICT DO NOTHING`, [doublon.id, clsc.id]);
    await pool.query('DELETE FROM utilisateur_organisations WHERE organisation_id = $1', [doublon.id]);
    await pool.query('UPDATE interventions SET partenaire_organisation_id = $2 WHERE partenaire_organisation_id = $1', [doublon.id, clsc.id]);
    await pool.query('UPDATE conventions_partage SET partenaire_organisation_id = $2 WHERE partenaire_organisation_id = $1', [doublon.id, clsc.id]);
    await pool.query('UPDATE partenaires_disponibilites SET partenaire_organisation_id = $2 WHERE partenaire_organisation_id = $1', [doublon.id, clsc.id]);
    await pool.query('UPDATE messages_inter SET de_organisation_id = $2 WHERE de_organisation_id = $1', [doublon.id, clsc.id]);
    await pool.query('UPDATE messages_inter SET a_organisation_id = $2 WHERE a_organisation_id = $1', [doublon.id, clsc.id]);
    await pool.query(`UPDATE reseau_membres SET statut = 'suspendu' WHERE organisation_id = $1`, [doublon.id]);
    await pool.query('UPDATE organisations_secours SET actif = false WHERE id = $1', [doublon.id]);
    bilan.avertissements.push('CLSC-DEMO (doublon du 4 déc.) rattaché à DEMO-CLSC puis désactivé');
  }

  // 3. Comptes des intervenants des partenaires (rôle « intervenant » : écran Intervenant limité à leur organisation)
  for (const p of ECO.PRESTATAIRES) {
    const o = await org(p.code);
    if (!o || !o.actif) { bilan.avertissements.push(`${p.code} absent ou inactif (fiche SH à activer)`); continue; }
    for (const [nom, cle] of p.comptes) {
      const courriel = ECO.courrielPrestataire(p, cle);
      let u = (await pool.query('SELECT id FROM utilisateurs WHERE email = $1', [courriel])).rows[0];
      if (!u) u = (await pool.query(`INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $2, $3, 'intervenant') RETURNING id`, [courriel, `${nom} · ${o.nom}`, hash])).rows[0];
      await pool.query('INSERT INTO utilisateur_organisations (utilisateur_id, organisation_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.id, o.id]);
      bilan.comptes.push({ etab: p.code, nom, courriel, role: 'intervenant', profil: null });
    }
  }

  // 4. Modules ajoutés aux établissements existants (une clé déjà réglée, même à false par SH, est respectée), région et groupe
  for (const [code, mods] of Object.entries(ECO.AJOUTS_EXISTANTS)) {
    const e = await etab(code); if (!e) continue;
    const ajout = Object.fromEntries(mods.filter((m) => !Object.hasOwn(e.modules || {}, m)).map((m) => [m, true]));
    if (Object.keys(ajout).length) await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || $2::jsonb WHERE id = $1`, [e.id, JSON.stringify(ajout)]);
  }
  const reference = await etab('CHSLD-ERA');
  for (const m of ECO.MILIEUX) {
    const e = await etab(m.code);
    if (!e) { bilan.avertissements.push(`${m.code} absent de l’environnement`); continue; }
    if (!e.region_id && reference?.region_id) await pool.query('UPDATE etablissements SET region_id = $2 WHERE id = $1', [e.id, reference.region_id]);
  }
  const g = (await pool.query(`INSERT INTO groupes_ressources (code, nom, region_id) VALUES ($1, $2, $3) ON CONFLICT (code) DO UPDATE SET nom = EXCLUDED.nom RETURNING id`,
    [ECO.GROUPE.code, ECO.GROUPE.nom, reference?.region_id || null])).rows[0];
  await pool.query('UPDATE etablissements SET groupe_id = $2 WHERE code = ANY($1) AND groupe_id IS DISTINCT FROM $2', [ECO.GROUPE.membres, g.id]);

  // 5. Réseau régional : établissements actifs de la région, CCS, ambulances et partenaires ; conventions explicites
  await RC.shEnregistrerReseau(pool, ECO.RESEAU);
  const membres = (await pool.query('SELECT code FROM etablissements WHERE actif AND region_id = $1 ORDER BY code', [reference?.region_id || 0])).rows.map((r) => r.code);
  for (const code of membres) await RC.shMembre(pool, { reseau_code: ECO.RESEAU.code, etablissement_code: code });
  const orgsMembres = (await pool.query(`SELECT code FROM organisations_secours WHERE actif AND code = ANY($1)`, [['DEMO-CCS', 'DEMO-AMB', ...ECO.PRESTATAIRES.map((p) => p.code)]])).rows.map((r) => r.code);
  for (const code of orgsMembres) await RC.shMembre(pool, { reseau_code: ECO.RESEAU.code, organisation_code: code });
  const milieux = [];
  for (const code of ECO.MILIEUX_RESEAU) { const e = await etab(code); if (e?.module_actif) milieux.push(code); }
  let conventions = 0;
  const assurer = async (b) => { await RC.shConventionAssuree(pool, { reseau_code: ECO.RESEAU.code, ...b }); conventions += 1; };
  for (const [i, m] of milieux.entries()) {
    for (const h of ECO.HOPITAUX_PARTENAIRES) await assurer({ etablissement_code: m, partenaire_etablissement_code: h, services: ['parcours', 'transferts', 'messagerie', 'evenements'], niveau: 'liaison_minimale' });
    for (const p of ECO.PRESTATAIRES) if (orgsMembres.includes(p.code) && p.type !== 'mecanisme_acces') await assurer({ etablissement_code: m, partenaire_organisation_code: p.code, services: ['interventions', 'messagerie'] });
    for (const n of milieux.slice(i + 1)) await assurer({ etablissement_code: m, partenaire_etablissement_code: n, services: ['parcours', 'transferts', 'messagerie', 'evenements'], niveau: 'liaison_minimale' });
  }
  bilan.reseau = { code: ECO.RESEAU.code, etablissements: membres.length, organisations: orgsMembres, conventions_assurees: conventions };
  bilan.groupe = { code: ECO.GROUPE.code, membres: ECO.GROUPE.membres };

  // 6. Quotidien, saisi par l'API avec les comptes du personnel
  const appel = async (jeton, methode, chemin, corps) => {
    const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    const d = await r.json().catch(() => null);
    if (!r.ok) { const e = new ErreurHttp(r.status === 401 ? 409 : r.status, d?.code || 'demo_ecosysteme_echec', d?.vars || {}); e.chemin = `${methode} ${chemin.split('?')[0]}`; throw e; }
    return d;
  };
  const sessions = new Map();
  const jeton = async (courriel) => {
    if (!sessions.has(courriel)) sessions.set(courriel, (await appel(null, 'POST', '/connexion', { email: courriel, mot_de_passe: mdp })).token);
    return sessions.get(courriel);
  };
  // Une étape facultative qui échoue est signalée sans arrêter la démonstration
  let fait = {};
  const compter = (cle) => { fait[cle] = (fait[cle] || 0) + 1; };
  const essayer = async (libelle, fn, cle) => { try { const r = await fn(); if (cle && r != null) compter(cle); return r; } catch (e) { bilan.avertissements.push(`${libelle} : ${e.code || e.message}${e.chemin ? ` (${e.chemin})` : ''}`); return null; } };
  const dans = (h) => new Date(Date.now() + h * 3600000).toISOString();
  const orgId = async (code) => (await org(code))?.id;
  const [clscId, sadId, agiId, ambId] = [await orgId('DEMO-CLSC'), await orgId('DEMO-SAD'), await orgId('DEMO-AGI'), await orgId('DEMO-AMB')];
  const hx = await etab('HX'); const hy = await etab('HY');

  for (const [k, m] of ECO.MILIEUX.entries()) {
    const e = await etab(m.code); if (!e?.module_actif) continue;
    const em = (cle) => courrielDe(m, cle); const a = m.comptes.map(([, cle]) => cle);
    const coord = await jeton(em('coordination'));
    const ent = a.includes('entretien') ? await jeton(em('entretien')) : coord;
    const soins = a.includes('infirmiere') ? await jeton(em('infirmiere')) : coord;
    const prep = await jeton(em('prepose'));
    if ((await pool.query('SELECT 1 FROM residents WHERE etablissement_id = $1 LIMIT 1', [e.id])).rowCount) { bilan.etablissements.push({ code: m.code, deja: true }); continue; }
    // Résidents (usagers) : admission sur une place libre préparée par l'entretien, contacts fictifs
    const ids = [];
    for (let i = 0; i < m.residents; i += 1) {
      const r = await essayer(`${m.code} admission ${i + 1}`, async () => {
        const libre = (await appel(coord, 'GET', `/chsld/places?etablissement_id=${e.id}`)).find((p) => p.etat === 'libre');
        if (!libre) return null;
        const pre = PRENOMS[(i * 5 + k * 3) % PRENOMS.length]; const nom = NOMS[(i * 7 + k * 5) % NOMS.length];
        const res = await appel(coord, 'POST', '/chsld/residents', { etablissement_id: e.id, prenom: pre, nom, date_naissance: `19${30 + ((i + k) % 16)}-${String((i % 12) + 1).padStart(2, '0')}-${String(((i * 3) % 27) + 1).padStart(2, '0')}`,
          langue: i % 6 === 5 ? 'en' : 'fr', contacts: [{ prenom: PRENOMS[(i + 11) % PRENOMS.length], nom, relation: ['fille', 'fils', 'conjoint', 'soeur', 'frere'][i % 5], telephone: `555-2${k}${String(i).padStart(2, '0')}`,
            principal: true, autorisations: i % 2 ? ['administratif', 'mouvements'] : ['administratif'] }] });
        const r2 = await appel(coord, 'POST', `/chsld/residents/${res.id}/reserver-place`, { lit_id: libre.id, version: libre.version, version_resident: res.version });
        for (const t of (await appel(coord, 'GET', `/chsld/taches?etablissement_id=${e.id}`)).filter((x) => x.lit_id === libre.id && ['preparation_chambre', 'entretien'].includes(x.type) && x.statut !== 'faite')) {
          await appel(ent, 'POST', `/chsld/taches/${t.id}/statut`, { statut: 'faite', version: t.version });
        }
        await appel(coord, 'POST', `/chsld/residents/${res.id}/arrivee`, { version: r2.version });
        return res;
      });
      if (r) ids.push(r);
    }
    fait = {}; const sc = { code: m.code, residents: ids.length, realise: fait };
    const R = (i) => ids[i % Math.max(ids.length, 1)];
    if (!ids.length) { bilan.etablissements.push(sc); continue; }
    // Visites des partenaires (horaire du jour, série hebdomadaire, visite en retard) et arrivée confirmée par l'intervenante du CLSC
    const visite = async (presta, i, type, debutH, dureeH, extra = {}) => essayer(`${m.code} visite`, () => appel(coord, 'POST', '/visites', { etablissement_id: e.id, resident_id: R(i).id, prestataire_id: presta,
      type_visite: type, debut_prevu: dans(debutH), fin_prevue: dans(debutH + dureeH), ...extra }), 'visites_planifiees');
    const vClsc = clscId && await visite(clscId, 0, 'soins_infirmiers', -0.5, 1.5);
    if (sadId) await visite(sadId, 1, 'aide_hygiene', 2, 1, { recurrence: 'hebdomadaire', occurrences: 4 });
    if (agiId) await visite(agiId, 2, 'soins_infirmiers', -3, 1);
    if (vClsc?.[0]) await essayer(`${m.code} arrivée CLSC`, async () => appel(await jeton('infirmiere.clsc@clsc.example.invalid'), 'POST', `/visites/${vClsc[0].id}/pointer`, { etape: 'arrivee' }), 'arrivee_intervenant_confirmee');
    // Interventions : demandes aux partenaires (acceptée, réalisée à confirmer, non réalisée, en attente) et interventions internes du jour
    const demande = (presta, i, corps) => essayer(`${m.code} demande`, () => appel(coord, 'POST', '/continuite/interventions', { etablissement_id: e.id, resident_id: R(i).id, partenaire_organisation_id: presta, ...corps }), 'demandes_partenaires');
    const partenaire = async (courriel, i0, action, extra = {}) => essayer(`${m.code} ${action}`, async () => {
      const j = await jeton(courriel); const d = await appel(j, 'GET', `/continuite/interventions/${i0.id}`);
      return appel(j, 'POST', `/continuite/interventions/${i0.id}/action`, { action, version: (d.intervention || d).version, ...extra });
    }, `partenaire_${action}`);
    if (sadId) {
      const d1 = await demande(sadId, 3, { titre: 'Aide au bain hebdomadaire', type_service: 'aide_domicile', portee: 'externe', prevue_le: dans(4) });
      if (d1) await partenaire('coordination.sad@sad.example.invalid', d1, 'accepter');
      const d2 = await demande(sadId, 4, { titre: 'Aide à l’entretien ménager du logement', type_service: 'aide_domicile', portee: 'externe', prevue_le: dans(-2) });
      if (d2 && await partenaire('coordination.sad@sad.example.invalid', d2, 'accepter')) await partenaire('prepose.sad@sad.example.invalid', d2, 'non_realiser', { motif: 'intervenant_absent', commentaire: 'Préposée malade, visite à reprogrammer' });
    }
    if (agiId) {
      const d3 = await demande(agiId, 5, { titre: 'Soins de plaie (mission d’agence)', type_service: 'soins_infirmiers', portee: 'externe', acte_reserve: true, prevue_le: dans(-1) });
      if (d3 && await partenaire('coordination.agence@agence.example.invalid', d3, 'accepter')) await partenaire('infirmiere.agence@agence.example.invalid', d3, 'realiser');
      await essayer(`${m.code} disponibilités agence`, () => appel(coord, 'POST', '/continuite/disponibilites', { etablissement_id: e.id, partenaire_organisation_id: agiId, type_service: 'soins_infirmiers', du: dans(20), au: dans(28), source: 'appel' }), 'disponibilites');
    }
    if (clscId) await demande(clscId, 6, { modele: 'visite_infirmiere_clsc', prevue_le: dans(26) });
    await essayer(`${m.code} interne`, () => appel(coord, 'POST', '/continuite/interventions', { etablissement_id: e.id, resident_id: R(7).id, modele: 'aide_hygiene', assigne_role: 'equipe_soins', prevue_le: dans(1) }), 'interventions_internes');
    // Soin réservé interne (milieux avec infirmière) : réalisable par l'infirmière seulement, jamais par le préposé
    if (a.includes('infirmiere')) await essayer(`${m.code} soin réservé`, () => appel(soins, 'POST', '/continuite/interventions', { etablissement_id: e.id, resident_id: R(12).id, titre: 'Soins de plaie au talon',
      type_service: 'soins_infirmiers', portee: 'interne', acte_reserve: true, assigne_role: 'equipe_soins', prevue_le: dans(3) }), 'soins_reserves');
    await essayer(`${m.code} interne`, () => appel(coord, 'POST', '/continuite/interventions', { etablissement_id: e.id, resident_id: R(8).id, modele: 'accompagnement_rdv', assigne_role: 'equipe_soins', prevue_le: dans(5) }), 'interventions_internes');
    // Tâches et transmissions, incident
    await essayer(`${m.code} tâche`, () => appel(soins, 'POST', '/chsld/taches', { etablissement_id: e.id, type: 'transmission', titre: `Transmission de jour : ${R(1).prenom} ${R(1).nom} a peu mangé ce midi, à surveiller au souper`, assigne_role: 'equipe_soins' }), 'taches');
    await essayer(`${m.code} tâche`, () => appel(coord, 'POST', '/chsld/taches', { etablissement_id: e.id, type: 'relance', titre: 'Relancer le CLSC pour l’évaluation de l’autonomie', assigne_role: 'coordonnateur', echeance: dans(-3) }), 'taches');
    await essayer(`${m.code} incident`, () => appel(prep, 'POST', '/continuite/incidents', { etablissement_id: e.id, resident_id: R(2).id, type: ['chute', 'absence_inhabituelle', 'retard_important'][k % 3],
      description: ['Chute sans blessure apparente dans le corridor (fictif).', 'Résident non présent au dîner, retrouvé au jardin (fictif).', 'Transport adapté arrivé avec 50 min de retard (fictif).'][k % 3] }), 'incidents');
    // Transport planifié vers l'hôpital (rendez-vous), hospitalisation coordonnée avec un hôpital Arrimo, transfert interétablissements
    if (ambId && hx) await essayer(`${m.code} transport`, () => appel(coord, 'POST', '/transports-planifies', { etablissement_id: e.id, organisation_id: ambId, motif_transport: 'transfert_stable', type_vehicule: 'transport_adapte',
      plage_debut: dans(20), plage_fin: dans(22), destination_id: hx.id, reference: R(9).reference, infos: { accessibilite: [] } }), 'transports');
    if (hy) await essayer(`${m.code} hospitalisation`, async () => {
      const f = (await appel(coord, 'GET', `/chsld/residents/${R(10).id}`)).resident;
      const co = await appel(coord, 'POST', `/chsld/residents/${f.id}/hospitalisation`, { hopital_id: hy.id, identite_verifiee: true, motif_admin: 'Transfert vers l’urgence demandé par l’équipe', version: f.version });
      return appel(coord, 'POST', `/coordinations/${co.id}/action`, { etablissement_id: e.id, action: 'confirmer_depart', version: co.version });
    }, 'hospitalisation_hopital_b');
    // Messages sécurisés des partenaires (références seulement)
    const msg = async (courriel, sujet, corps) => essayer(`${m.code} message`, async () => appel(await jeton(courriel), 'POST', '/reseau/messages', { a_etablissement_id: e.id, sujet, corps }), 'messages_partenaires');
    await msg('coordination.sad@sad.example.invalid', 'Visite non réalisée', `La visite d’aide à domicile pour ${R(4).reference} n’a pas eu lieu : nous proposons demain 10 h (démonstration fictive).`);
    await msg('coordination.agence@agence.example.invalid', 'Mission réalisée', `Soins réalisés pour ${R(5).reference}, merci de confirmer dans Arrimo (démonstration fictive).`);
    bilan.etablissements.push(sc);
  }
  for (const j of sessions.values()) await appel(j, 'POST', '/deconnexion').catch(() => {});
  return bilan;
}
module.exports = { peupler };
