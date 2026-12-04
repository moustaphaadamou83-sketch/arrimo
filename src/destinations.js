'use strict';
/**
 * Recherche des destinations pour « Demander un transfert » (refonte CHSLD / LTC, 2 déc. 2026, §6). Proximité d'abord.
 * Hôpitaux reliés par la Liaison CHSLD et CHSLD du réseau, avec : distance (vol d'oiseau), temps estimé (distance × facteur de route
 * du profil de pays, à 60 km/h — une ESTIMATION, jamais un itinéraire), services, lits libres DÉCLARÉS et CONFIRMÉS (dernière
 * confirmation), état déclaré de l'urgence. Une capacité déclarée n'est jamais une garantie d'admission. OG peut recommander une
 * destination (règle expliquée) ; le professionnel décide. Aucune donnée clinique ; aucun appel externe.
 */
const { ErreurHttp } = require('./db');
const { exigerEtablissement } = require('./auth');

const VALIDITE_DEFAUT_MIN = 60;   // la durée réglée de chaque établissement prime (src/confirmation-validite.js)
function distanceKm(a, b) {
  if ([a.latitude, a.longitude, b.latitude, b.longitude].some((x) => x == null)) return null;
  const r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.latitude - a.latitude); const dLon = r(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

async function rechercher(pool, u, etabId, q = {}) {
  exigerEtablissement(u, etabId);
  if (u.role === 'entretien') throw new ErreurHttp(403, 'role_insuffisant');
  const L = u.langue === 'en' ? 'en' : 'fr';
  const type = q.type === 'chsld' ? 'chsld' : 'hopital';
  const ici = (await pool.query(`SELECT e.id, e.latitude, e.longitude, e.region_id, COALESCE(c.facteur_route, 1.3) AS facteur FROM etablissements e JOIN config_pays c ON c.id = e.config_id WHERE e.id = $1`, [etabId])).rows[0];
  if (!ici) throw new ErreurHttp(404, 'etab_introuvable');
  const serviceId = Number(q.service_id) || null;
  let rows;
  if (type === 'hopital') {
    const liaison = new Set((await require('./chsld').listeHopitauxLiaison(pool, u, etabId)).map((h) => h.id));
    rows = (await pool.query(`SELECT e.id, e.nom, e.ville, e.latitude, e.longitude, e.urgence_statut_declare AS urgence, e.urgence_statut_le,
        count(l.*) FILTER (WHERE l.etat = 'libre' AND l.actif)::int AS libres,
        count(l.*) FILTER (WHERE l.etat = 'libre' AND l.actif AND ${require('./confirmation-validite').confirmeeSql('l', '$2::int')})::int AS confirmees,
        count(l.*) FILTER (WHERE l.etat = 'libre' AND l.actif AND ($3::int IS NULL OR l.type_id = $3))::int AS libres_service,
        max(l.disponibilite_confirmee_le) AS confirme_le,
        COALESCE(json_agg(DISTINCT jsonb_build_object('id', t.id, 'nom', CASE WHEN $4 = 'en' THEN COALESCE(t.nom_en, t.nom) ELSE t.nom END)) FILTER (WHERE t.id IS NOT NULL AND l.actif), '[]') AS services
      FROM etablissements e LEFT JOIN lits l ON l.etablissement_id = e.id LEFT JOIN types_unite t ON t.id = l.type_id
      WHERE e.id = ANY($1::int[]) GROUP BY e.id`, [[...liaison], VALIDITE_DEFAUT_MIN, serviceId, L])).rows;
  } else {
    rows = (await pool.query(`SELECT e.id, e.nom, e.ville, e.latitude, e.longitude, NULL AS urgence, NULL AS urgence_statut_le,
        count(l.*) FILTER (WHERE l.etat = 'libre' AND l.actif)::int AS libres,
        count(l.*) FILTER (WHERE l.etat = 'libre' AND l.actif AND ${require('./confirmation-validite').confirmeeSql('l', '$2::int')})::int AS confirmees,
        count(l.*) FILTER (WHERE l.etat = 'reserve' AND l.actif)::int AS reservees,
        max(l.disponibilite_confirmee_le) AS confirme_le, '[]'::json AS services
      FROM etablissements e JOIN lits l ON l.etablissement_id = e.id   -- même périmètre que le réseau CHSLD (src/chsld.js reseau) : CHSLD actifs avec des places
      WHERE e.type_etablissement = 'chsld' AND e.actif AND e.module_actif AND e.id <> $1 AND e.partage <> 'aucun' AND ${require('./province').filtreSql('e', 3)} GROUP BY e.id`, [etabId, VALIDITE_DEFAUT_MIN, await require('./province').provinceDe(pool, etabId)])).rows;
  }
  const liste = rows.map((x) => {
    const km = distanceKm(ici, x);
    return { id: x.id, nom: x.nom, ville: x.ville, distance_km: km, minutes_estimees: km == null ? null : Math.max(5, Math.round((km * Number(ici.facteur) / 60) * 60)),
      services: x.services || [], libres_declares: x.libres, libres_confirmes: x.confirmees, libres_service: x.libres_service ?? null, reservees: x.reservees ?? null,
      confirme_le: x.confirme_le, urgence: x.urgence || null, urgence_le: x.urgence_statut_le || null,
      capacite: x.confirmees > 0 ? 'confirmee' : x.libres > 0 ? 'declaree' : 'aucune' };
  }).sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9));
  // Recommandation OG (règle explicable) : la plus proche dont l'urgence n'est pas déclarée fermée, avec une capacité confirmée si possible
  const ouvertes = liste.filter((x) => !['saturation', 'delestage'].includes(x.urgence));   // urgence déclarée saturée ou en délestage : jamais recommandée
  const reco = (serviceId ? ouvertes.find((x) => x.libres_service > 0 && x.capacite === 'confirmee') : null) || ouvertes.find((x) => x.capacite === 'confirmee') || ouvertes[0] || null;
  const T = (fr, en) => (L === 'en' ? en : fr);
  return { type, maintenant: new Date().toISOString(), destinations: liste,
    recommandation: reco ? { id: reco.id, raison: reco.capacite === 'confirmee'
      ? T(`La plus proche (${reco.distance_km} km) avec des places confirmées (confirmation encore valide).`, `Nearest (${reco.distance_km} km) with confirmed beds (confirmation still valid).`)
      : T(`La plus proche (${reco.distance_km ?? '—'} km) ; capacité non confirmée : à vérifier avec l’établissement.`, `Nearest (${reco.distance_km ?? '—'} km); capacity not confirmed: check with the facility.`) } : null,
    avertissement: T('Une capacité déclarée n’est jamais une garantie d’admission. En cas d’urgence vitale, appelez le 911 sans attendre Arrimo.',
      'A declared capacity is never a guarantee of admission. In a life-threatening emergency, call 911 without waiting for Arrimo.') };
}
module.exports = { rechercher, distanceKm };
