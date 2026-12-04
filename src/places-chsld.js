'use strict';
/**
 * Places d'un CHSLD (refonte CHSLD / LTC, 2 déc. 2026, §4 et §12.4) : synthèse interne et réseau, liste d'attente dans l'ORDRE OFFICIEL
 * (date de la demande, jamais réordonnée par OG), compatibilités avec les places libres, places susceptibles de se libérer (départs
 * prévisionnels), et notification « place libérée » au responsable du placement. La proposition reste humaine et suit les règles
 * officielles d'attribution (au Québec, mécanisme d'accès ; en Ontario, Ontario Health atHome). Aucune donnée clinique.
 */
const { ErreurHttp, transaction } = require('./db');
const ch = require('./chsld');
const { journaliser } = require('./regles');

const GESTION = ['coordonnateur', 'admin_etab', 'gestionnaire', 'equipe_soins'];
const EN_ATTENTE = ['recue', 'documents_manquants', 'en_verification'];
const CONFIRMATIONS = ['envisage', 'probable', 'confirme'];

async function synthese(pool, u, etabId) {
  await ch.etabChsld(pool, u, etabId, { roles: GESTION });
  const L = u.langue === 'en' ? 'en' : 'fr'; const T = (fr, en) => (L === 'en' ? en : fr);
  const lits = (await pool.query(`SELECT l.id, l.code, l.etat, l.type_id, l.entretien_statut, l.disponibilite_confirmee_le,
      EXISTS (SELECT 1 FROM residents r WHERE r.lit_id = l.id AND r.statut IN ('hospitalise', 'retour_a_reintegrer', 'absent')) AS conservee
    FROM lits l WHERE l.etablissement_id = $1 AND l.actif`, [etabId])).rows;
  const prep = (l) => l.etat === 'nettoyage' || ['a_nettoyer', 'en_cours'].includes(l.entretien_statut);
  const libres = lits.filter((l) => l.etat === 'libre' && !prep(l));
  const prevus = (await pool.query(`SELECT r.id, r.prenom, r.nom, r.reference, l.code AS lit, r.depart_prevu FROM residents r LEFT JOIN lits l ON l.id = r.lit_id
    WHERE r.etablissement_id = $1 AND r.depart_prevu IS NOT NULL AND r.statut NOT IN ('sorti', 'transfere')`, [etabId])).rows
    .filter((r) => r.depart_prevu?.le).sort((a, b) => String(a.depart_prevu.le).localeCompare(String(b.depart_prevu.le)));
  const reseau = (await pool.query(`SELECT count(*) FILTER (WHERE l.etat = 'libre')::int AS libres,
      count(*) FILTER (WHERE l.etat = 'libre' AND ${require('./confirmation-validite').confirmeeSql('l')})::int AS confirmees, count(DISTINCT x.id)::int AS etablissements
    FROM etablissements x JOIN lits l ON l.etablissement_id = x.id AND l.actif
    WHERE x.type_etablissement = 'chsld' AND x.actif AND x.module_actif AND x.id <> $1 AND x.partage <> 'aucun'`, [etabId])).rows[0];
  // Liste d'attente : ordre officiel (date de la demande) ; compatibilité = type de place demandé disponible ici (sinon toute place)
  const demandes = (await pool.query(`SELECT dh.id, dh.numero, dh.statut, dh.cree_le, dh.type_id, t.nom AS type_place, dh.prenom, dh.nom, dh.reference_externe,
      COALESCE(eo.nom, dh.provenance) AS origine, ux.nom AS responsable
    FROM demandes_hebergement dh LEFT JOIN etablissements eo ON eo.id = dh.hopital_id LEFT JOIN types_unite t ON t.id = dh.type_id LEFT JOIN utilisateurs ux ON ux.id = dh.cree_par
    WHERE dh.etablissement_id = $1 AND dh.statut = ANY($2) ORDER BY dh.cree_le`, [etabId, EN_ATTENTE])).rows;
  const BLOCAGE = { documents_manquants: T('Documents manquants', 'Missing documents'), recue: T('Dossier à vérifier', 'File to review'), en_verification: T('Vérification en cours', 'Review in progress') };
  const maintenant = Date.now();
  const validite = await require('./confirmation-validite').validiteMin(pool, etabId);   // même durée que la carte du lit
  const liste = demandes.map((d, i) => ({ rang: i + 1, id: d.id, numero: d.numero, statut: d.statut, nom: d.prenom ? `${d.prenom} ${d.nom}` : null, reference: d.reference_externe,
    origine: d.origine, type_place: d.type_place, cree_le: d.cree_le, attente_jours: Math.floor((maintenant - new Date(d.cree_le).getTime()) / 86400000),
    blocage: BLOCAGE[d.statut] || null, responsable: d.responsable || null,
    places_compatibles: libres.filter((l) => !d.type_id || l.type_id === d.type_id).length }));
  return {
    maintenant: new Date(maintenant).toISOString(),
    internes: { total: lits.length, libres: libres.length, confirmees: libres.filter((l) => l.disponibilite_confirmee_le && maintenant - new Date(l.disponibilite_confirmee_le).getTime() <= validite * 60000).length,
      reservees: lits.filter((l) => l.etat === 'reserve').length, preparation: lits.filter(prep).length, indisponibles: lits.filter((l) => l.etat === 'indispo').length,
      occupees: lits.filter((l) => l.etat === 'occupe').length, conservees: lits.filter((l) => l.conservee).length,
      susceptibles: prevus.filter((r) => ['probable', 'confirme'].includes(r.depart_prevu.confirmation)).length },
    reseau, demandes: liste,
    departs_prevus: prevus.map((r) => ({ resident_id: r.id, nom: `${r.prenom} ${r.nom}`, reference: r.reference, lit: r.lit, ...r.depart_prevu })),
    note: T('Une place déclarée n’est pas une place confirmée ; un départ prévisionnel n’est jamais une place libérée. OG ne modifie jamais l’ordre officiel de la liste d’attente.',
      'A declared bed is not a confirmed bed; a planned departure is never a released bed. OG never changes the official order of the waiting list.') };
}

/** Départ prévisionnel d'un résident (personnel autorisé) : prévision seulement ; null = retiré. Journalisé sans donnée clinique. */
async function departPrevu(pool, u, residentId, b) {
  const r = (await pool.query('SELECT id, etablissement_id FROM residents WHERE id = $1', [residentId])).rows[0];
  if (!r) throw new ErreurHttp(404, 'objet_introuvable');
  await ch.etabChsld(pool, u, r.etablissement_id, { roles: ['coordonnateur', 'admin_etab', 'gestionnaire'] });
  let v = null;
  if (b && b.le) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.le) || Number.isNaN(Date.parse(b.le))) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'le' });
    if (!CONFIRMATIONS.includes(b.confirmation)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'confirmation' });
    const txt = (x, max) => (x == null || x === '' ? null : String(x).trim().slice(0, max));
    v = { le: b.le, destination: txt(b.destination, 120), motif: txt(b.motif, 120), confirmation: b.confirmation, conditions: txt(b.conditions, 300),
      responsable_id: Number(b.responsable_id) || u.id || null, maj_le: new Date().toISOString(), maj_par: u.id || null };
  }
  await transaction(pool, async (c) => {
    await c.query('UPDATE residents SET depart_prevu = $2, version = version + 1, modifie_le = now() WHERE id = $1', [r.id, v ? JSON.stringify(v) : null]);
    await journaliser(c, { etablissementId: r.etablissement_id, utilisateurId: u.id, action: v ? 'Départ prévisionnel' : 'Départ prévisionnel retiré', detail: v ? `résident ${r.id} · ${v.le} · ${v.confirmation}` : `résident ${r.id}` });
  });
  return { resident_id: r.id, depart_prevu: v };
}

/** Toutes les 5 min : une place de CHSLD libérée récemment avec des demandes compatibles en attente → notification (une seule fois). */
async function notifierPlacesLiberees(pool) {
  const l = (await pool.query(`SELECT DISTINCT ON (j.lit_id) j.lit_id, j.date::text AS date, l.code, l.type_id, l.etablissement_id
    FROM journal j JOIN lits l ON l.id = j.lit_id JOIN etablissements e ON e.id = l.etablissement_id
    WHERE e.type_etablissement <> 'hopital' AND NOT j.refuse AND j.nouvel_etat = 'libre' AND j.date > now() - interval '15 minutes' AND l.etat = 'libre'
      AND NOT EXISTS (SELECT 1 FROM places_liberees_notifiees n WHERE n.lit_id = j.lit_id AND n.libere_le = j.date)
    ORDER BY j.lit_id, j.date DESC`)).rows;
  let n = 0;
  for (const x of l) {
    const c = (await pool.query(`SELECT count(*)::int n FROM demandes_hebergement WHERE etablissement_id = $1 AND statut = ANY($2) AND (type_id IS NULL OR type_id = $3)`, [x.etablissement_id, EN_ATTENTE, x.type_id])).rows[0].n;
    await pool.query('INSERT INTO places_liberees_notifiees (lit_id, libere_le) VALUES ($1, $2::timestamptz) ON CONFLICT DO NOTHING', [x.lit_id, x.date]);   // date exacte (microsecondes) : une seule notification
    if (c) { await require('./services').notifier(pool, x.etablissement_id, null, 'place_liberee', { lit: x.code, n: c }); n += 1; }
  }
  return n;
}

function brancher(api, pool, route, entier) {
  api.get('/chsld/places-synthese', route((req) => synthese(pool, req.utilisateur, entier(req.query.etablissement_id, 'etablissement_id'))));
  api.put('/chsld/residents/:id/depart-prevu', route((req) => departPrevu(pool, req.utilisateur, entier(req.params.id, 'id'), req.body)));
}
module.exports = { synthese, departPrevu, notifierPlacesLiberees, brancher, CONFIRMATIONS };
