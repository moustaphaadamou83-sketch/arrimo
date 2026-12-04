'use strict';
/**
 * OG copilote — outil « territoire » (cahier « élargissement ultime du copilote OG », 3 déc. 2026).
 * Comprend les questions sur les cinq périmètres Chrono (établissement, groupe, réseau, région, province), en français et en anglais,
 * avec synonymes (CHSLD/LTC, NSA/ALC, urgences/ED…), et répond UNIQUEMENT à partir du moteur Chrono (mêmes permissions, mêmes calculs).
 * Questions successives : le dernier périmètre et la dernière liste sont mémorisés (par utilisateur et par établissement, 15 min).
 * OG n'invente rien : périmètre non autorisé ou données absentes = il le dit. Il ne décide rien : il oriente vers l'écran et la personne habilitée.
 */
const cr = require('./chrono-regional');

const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();
const MEMOIRE = new Map();   // `${u.id}:${etab}` → { t, cible, liste, sujet }
const memoire = (u, e) => { const m = MEMOIRE.get(`${u.id}:${e}`); return m && Date.now() - m.t < 15 * 60000 ? m : null; };
const memoriser = (u, e, x) => { MEMOIRE.set(`${u.id}:${e}`, { ...x, t: Date.now() }); if (MEMOIRE.size > 2000) MEMOIRE.delete(MEMOIRE.keys().next().value); };

const PERIMETRES = [['province', /(provinc|provincial|toute la province|province-wide)/], ['region', /(region|regional|territoire|territory|dans la region|in (the|our|my) region)/],
  ['reseau', /(reseau|partenaire|partner|network)/], ['groupe', /(groupe|group\b|notre groupe|our group)/], ['etablissement', /(mon etablissement|notre etablissement|ici\b|chez nous|my facility|our facility|in my hospital|dans mon hopital)/]];
const SUJETS = [
  ['tendance', /(evolu|tendance|trend|depuis hier|par rapport a hier|compared to yesterday|cette semaine|semaine (derniere|precedente)|last week|this week|ce mois|last month|since yesterday)/],
  ['transports', /(ambulances? (disponibles?|en mission)|vehicules?|vehicles?|missions?|transports? (non affectes?|en attente|planifies?)|unassigned|ccs\b|transporteurs?)/],
  ['urgences', /(urgences?|emergenc|\bed\b|civieres?|stretchers?|offload|ambulances? (a la porte|attendues?|annoncees?))/],
  ['resume', /(resume|synthese|bulletin|que se passe|what is happening|what s happening|summary|situation (actuelle|generale)|overview)/],
  ['comparer', /(compar|versus|\bvs\b|par rapport)/],
  ['pression', /(pression|sature|saturation|deborde|surcharg|under pressure|overcrowd|busiest|risque de saturation)/],
  ['nsa', /(\bnsa\b|\balc\b|niveau de soins alternatif|alternate level)/],
  ['demandes', /(demandes? (en attente|d hebergement)|pending requests?|requests? (waiting|pending)|placement requests?)/],
  ['previsions', /(prevision|prevoir|dans \d+ ?h|dans \d+ heures|7 jours|forecast|next \d+ ?h|in \d+ hours|next week)/],
  ['connectes', /(connecte|connected|quels etablissements|which facilities|annuaire|directory|liste des etablissements)/],
  ['places', /(places?|lits?|beds?|capacit|disponib|availab|libres?|vacant)/],
];
const km = (q) => { const m = q.match(/(moins de|under|within|less than|<)\s*(\d{1,3})\s*(km|kilo)/); return m ? Number(m[2]) : null; };

/** Périmètre demandé, résolu parmi les niveaux AUTORISÉS de l'utilisateur pour cet établissement */
async function cible(pool, u, etabId, qn, mem) {
  const voulu = (PERIMETRES.find(([, re]) => re.test(qn)) || [])[0] || mem?.cible?.niveau || 'etablissement';
  if (voulu === 'etablissement') return { niveau: 'etablissement', id: etabId };
  const e = (await pool.query('SELECT e.groupe_id, e.region_id, r.code FROM etablissements e LEFT JOIN regions r ON r.id = e.region_id WHERE e.id = $1', [etabId])).rows[0] || {};
  const niveaux = (await cr.perimetres(pool, u)).niveaux;
  const prov = e.code ? e.code.split('-').slice(0, 2).join('-') : null;
  const n = niveaux.find((x) => x.niveau === voulu && (voulu === 'groupe' ? Number(x.id) === Number(e.groupe_id) : voulu === 'reseau' ? Number(x.id) === Number(etabId)
    : voulu === 'region' ? Number(x.id) === Number(e.region_id) : x.code === prov));
  return n ? { niveau: n.niveau, id: n.id, code: n.code } : { refuse: voulu };
}

async function repondre(pool, u, etabId, question, L = 'fr') {
  const qn = norm(question); const en = L === 'en'; const T = (fr, an) => (en ? an : fr);
  const mem = memoire(u, etabId);
  let sujet = (SUJETS.find(([, re]) => re.test(qn)) || [])[0];
  // Questions de suite (« depuis combien de temps sont-elles… », « lesquelles… ») : même périmètre que la question précédente
  const pronom = /(\belles\b|\bils\b|lesquel|\bces\b|those|them|these)/.test(qn);
  if (mem && !PERIMETRES.some(([, re]) => re.test(qn)) && /(depuis (combien|quand)|how long)/.test(qn) && (pronom || mem.sujet === 'places')) sujet = 'depuis';
  const suite = mem && (sujet === 'depuis' || (!sujet && (km(qn) || /(depuis (combien|quand)|how long|lesquel|which ones|et (le|la|les) |and (the|in))/.test(qn))) || (pronom && sujet && mem.cible));
  const portee = PERIMETRES.some(([, re]) => re.test(qn));
  if (!sujet && suite) sujet = km(qn) ? 'places' : /(depuis|how long)/.test(qn) ? 'depuis' : mem.sujet;
  // Ne prend la main que pour ses sujets : les autres questions restent aux outils existants d'OG
  if (!sujet || (!portee && !suite && !['resume', 'comparer', 'connectes', 'previsions', 'tendance'].includes(sujet) && !(sujet === 'pression' && /(etablissement|hopita|facilit|hospital)/.test(qn)))) return null;
  const heure = () => new Date().toLocaleTimeString(en ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: process.env.ARRIMO_FUSEAU || 'America/Toronto' });

  if (sujet === 'taches' || sujet === 'resume') {
    const b = await require('./og-voix').bulletin(pool, { ...u, langue: L }, { etablissement_id: etabId, perimetre: sujet === 'resume' && portee ? await (async () => { const c = await cible(pool, u, etabId, qn, mem); return c.refuse || c.niveau === 'etablissement' ? 'etablissement' : `${c.niveau}:${c.id ?? c.code}`; })() : 'etablissement' });
    let reponse = b.texte;
    if (sujet === 'taches') {
      const l = (await pool.query(`SELECT t.titre, t.statut, COALESCE(t.assigne_le, t.cree_le) AS depuis, t.echeance FROM taches_etab t
        WHERE t.etablissement_id = $1 AND t.statut IN ('a_faire', 'en_cours') AND (t.assigne_a = $2 OR (t.assigne_a IS NULL AND t.assigne_role = $3)) ORDER BY depuis LIMIT 8`, [etabId, u.id, u.role])).rows;
      reponse = l.length ? `${T('Vos tâches ouvertes', 'Your open tasks')} (${heure()}) :\n${l.map((x) => `• ${x.titre} — ${x.statut === 'en_cours' ? T('en cours', 'in progress') : T('à faire', 'to do')}, ${T('depuis', 'for')} ${Math.round((Date.now() - new Date(x.depuis).getTime()) / 60000)} min${x.echeance && new Date(x.echeance) < new Date() ? T(' (en retard)', ' (late)') : ''}`).join('\n')}\n${T('Ouvrez Mes tâches pour commencer ou terminer une tâche.', 'Open My tasks to start or finish a task.')}`
        : T('Vous n’avez aucune tâche ouverte pour le moment.', 'You have no open task right now.');
    }
    memoriser(u, etabId, { sujet, cible: mem?.cible });
    return { mode: 'local', moteur: 'og-territoire', intentions: [sujet], reponse, sources: [{ module: 'chrono', lu_a: new Date().toISOString() }] };
  }
  const c = await cible(pool, u, etabId, qn, mem);
  if (c.refuse) return { mode: 'local', moteur: 'og-territoire', intentions: [sujet], sources: [], reponse: T(`Le périmètre « ${c.refuse} » n’est pas activé pour votre établissement ou pas autorisé pour votre rôle. Je ne peux pas l’analyser.`, `The “${c.refuse}” scope is not enabled for your facility or not authorised for your role. I cannot analyse it.`) };
  const v = await cr.vue(pool, { ...u, langue: L }, c);
  const nomP = c.niveau === 'etablissement' ? T('votre établissement', 'your facility') : `${T({ groupe: 'le groupe', reseau: 'le réseau de partenaires', region: 'la région', province: 'la province' }[c.niveau], { groupe: 'the group', reseau: 'the partner network', region: 'the region', province: 'the province' }[c.niveau])}${v.niveau?.nom && c.niveau !== 'reseau' ? ` ${en && v.niveau.nom_en ? v.niveau.nom_en : v.niveau.nom}` : ''}`;
  const pied = T(`\nPérimètre : ${nomP} · données lues à ${heure()} · couverture ${v.couverture.connectes}/${v.couverture.total} établissements connectés. OG propose, une personne habilitée décide.`,
    `\nScope: ${nomP} · data read at ${heure()} · coverage ${v.couverture.connectes}/${v.couverture.total} connected facilities. OG proposes; an authorised person decides.`);
  const ty = (x) => (x.type === 'hopital' ? T('hôpital', 'hospital') : T('hébergement (CHSLD/RPA)', 'residential care (LTC)'));
  const dist = (x) => (x.distance_km != null ? ` · ${x.distance_km} km${T(' (≈ ', ' (≈ ')}${x.minutes_estimees} min${T(', estimation)', ', estimate)')}` : '');
  const t = v.totaux; let lignes; let reponse;
  switch (sujet === 'depuis' ? 'depuis' : sujet) {
    case 'connectes':
      lignes = v.etablissements;
      reponse = `${T(`${t.etablissements} établissements dans ${nomP}, dont ${t.connectes} connectés (${t.hopitaux} hôpitaux, ${t.chsld + t.autres} hébergements) et ${t.transporteurs} services de secours ou de transport :`, `${t.etablissements} facilities in ${nomP}, ${t.connectes} connected (${t.hopitaux} hospitals, ${t.chsld + t.autres} residential) and ${t.transporteurs} emergency or transport services:`)}\n${lignes.slice(0, 15).map((x) => `• ${x.nom} — ${ty(x)}${x.connecte ? '' : T(' (non connecté)', ' (not connected)')}${x.fraicheur.ancienne ? T(' · données anciennes', ' · stale data') : ''}${dist(x)}`).join('\n')}${lignes.length > 15 ? T(`\n… et ${lignes.length - 15} autres (onglet Établissements de Chrono).`, `\n… and ${lignes.length - 15} more (Chrono Facilities tab).`) : ''}`;
      break;
    case 'places': case 'depuis': {
      const max = km(qn) ?? null;
      lignes = v.etablissements.filter((x) => x.lits?.libres > 0 && (max == null || (x.distance_km != null && x.distance_km <= max))).sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
      if (sujet === 'depuis' || /(depuis|how long)/.test(qn)) {
        const d = (await pool.query(`SELECT etablissement_id, min(etat_depuis) AS depuis, max(disponibilite_confirmee_le) AS confirme, count(*) FILTER (WHERE ${require('./confirmation-validite').confirmeeSql('lits')})::int AS confirmees FROM lits WHERE actif AND etat = 'libre' AND etablissement_id = ANY($1) GROUP BY 1`, [lignes.map((x) => x.id)])).rows;
        const m = new Map(d.map((x) => [x.etablissement_id, x]));
        reponse = lignes.length ? `${T('Depuis quand ces places sont libres (la plus ancienne par établissement) :', 'How long these places have been free (oldest per facility):')}\n${lignes.slice(0, 12).map((x) => { const r = m.get(x.id); const h = r?.depuis ? Math.round((Date.now() - new Date(r.depuis).getTime()) / 3600000) : null;
          return `• ${x.nom} — ${x.lits.libres} ${T('libres', 'free')}${h != null ? T(`, depuis ${h} h`, `, for ${h} h`) : ''}${r?.confirmees ? T(` · ${r.confirmees} confirmée(s)`, ` · ${r.confirmees} confirmed`) : T(' · confirmation à vérifier', ' · confirmation to check')}`; }).join('\n')}` : T('Aucune place libre déclarée dans ce périmètre.', 'No declared free place in this scope.');
      } else reponse = lignes.length ? `${T(`${lignes.reduce((s, x) => s + x.lits.libres, 0)} lits ou places libres déclarés dans ${nomP}${max != null ? ` à moins de ${max} km` : ''} :`, `${lignes.reduce((s, x) => s + x.lits.libres, 0)} declared free beds or places in ${nomP}${max != null ? ` within ${max} km` : ''}:`)}\n${lignes.slice(0, 12).map((x) => `• ${x.nom} — ${x.lits.libres} ${T('libres', 'free')} (${ty(x)})${x.lits.confirmees ? '' : T(' · non confirmées depuis 24 h, à vérifier', ' · not confirmed in 24 h, to check')}${dist(x)}`).join('\n')}\n${T('Disponibilité déclarée, pas une réservation : la demande suit la procédure officielle (Chrono › Capacités › Rechercher une capacité compatible).', 'Declared availability, not a reservation: the request follows the official procedure (Chrono › Capacity › Find a compatible capacity).')}`
        : T(`Aucune place libre déclarée${max != null ? ` à moins de ${max} km` : ''} dans ce périmètre.`, `No declared free place${max != null ? ` within ${max} km` : ''} in this scope.`);
      break;
    }
    case 'pression':
      lignes = v.etablissements.filter((x) => ['rouge', 'orange'].includes(x.pression)).sort((a, b) => (b.urgences?.taux ?? 0) - (a.urgences?.taux ?? 0));
      reponse = lignes.length ? `${T('Établissements sous pression (urgences ou capacité) :', 'Facilities under pressure (ED or capacity):')}\n${lignes.slice(0, 12).map((x) => `• ${x.nom} — ${x.pression === 'rouge' ? T('critique', 'critical') : T('élevée', 'high')}${x.urgences ? T(`, urgence à ${x.urgences.taux} % (${x.urgences.libres} civières libres, ${x.urgences.ambulances_attendues} ambulances annoncées)`, `, ED at ${x.urgences.taux}% (${x.urgences.libres} free stretchers, ${x.urgences.ambulances_attendues} ambulances announced)`) : ''}`).join('\n')}${v.previsions?.risque?.length ? '' : ''}`
        : T('Aucun établissement en pression élevée ou critique dans ce périmètre.', 'No facility under high or critical pressure in this scope.');
      break;
    case 'nsa': {
      const j = Number((qn.match(/(\d{1,3}) ?(jours|days|j\b)/) || [])[1]) || null;
      lignes = v.etablissements.filter((x) => x.nsa && typeof x.nsa.patients === 'number' && x.nsa.patients > 0);
      reponse = `${T(`Patients NSA dans ${nomP} : ${typeof t.nsa === 'number' ? t.nsa : '< 5'} au total.`, `ALC patients in ${nomP}: ${typeof t.nsa === 'number' ? t.nsa : '< 5'} in total.`)}${lignes.length ? `\n${lignes.slice(0, 12).map((x) => `• ${x.nom} — ${x.nsa.patients} NSA${typeof x.nsa.prolonges === 'number' && x.nsa.prolonges ? T(`, dont ${x.nsa.prolonges} depuis plus de 30 jours`, `, ${x.nsa.prolonges} over 30 days`) : ''}${x.nsa.mediane_j != null ? T(` · médiane ${x.nsa.mediane_j} j`, ` · median ${x.nsa.mediane_j} d`) : ''}`).join('\n')}` : ''}${j ? T(`\nLe détail par patient (plus de ${j} jours) est dans Chrono › NSA, pour vos établissements seulement.`, `\nThe per-patient detail (over ${j} days) is in Chrono › ALC, for your facilities only.`) : ''}\n${T('Les petits effectifs d’un autre établissement sont masqués (< 5).', 'Small counts from another facility are masked (< 5).')}`;
      break;
    }
    case 'urgences':
      lignes = v.etablissements.filter((x) => x.urgences).sort((a, b) => b.urgences.taux - a.urgences.taux);
      reponse = lignes.length ? `${T(`Urgences dans ${nomP} : ${t.civieres_occupees} civières occupées, ${t.civieres_libres} libres, ${t.ambulances_attendues} ambulances annoncées.`, `Emergency departments in ${nomP}: ${t.civieres_occupees} occupied stretchers, ${t.civieres_libres} free, ${t.ambulances_attendues} ambulances announced.`)}\n${lignes.slice(0, 12).map((x) => `• ${x.nom} — ${x.urgences.taux} % (${x.urgences.occupees}/${x.urgences.civieres} ${T('civières', 'stretchers')}, ${x.urgences.libres} ${T('libres', 'free')})${x.urgences.ambulances_attendues ? T(`, ${x.urgences.ambulances_attendues} ambulances annoncées`, `, ${x.urgences.ambulances_attendues} ambulances announced`) : ''}${x.urgences.statut_declare ? ` · ${x.urgences.statut_declare}` : ''}${dist(x)}`).join('\n')}\n${T('La destination d’une ambulance relève des règles de destination et de la décision clinique.', 'Ambulance destination follows destination rules and clinical decision.')}`
        : T('Aucune urgence connectée dans ce périmètre.', 'No connected emergency department in this scope.');
      break;
    case 'transports': {
      const orgs = v.organisations || [];
      reponse = `${T(`Transports dans ${nomP} : ${t.transports_attente} en attente, ${t.transports_actifs} en cours.`, `Transport in ${nomP}: ${t.transports_attente} waiting, ${t.transports_actifs} under way.`)}${orgs.length ? `\n${orgs.map((o) => `• ${o.nom} — ${o.vehicules} ${T('véhicules', 'vehicles')} : ${o.disponibles} ${T('disponibles', 'available')}, ${o.en_mission} ${T('en mission', 'on a mission')}, ${o.immobilises} ${T('immobilisés', 'held up')}`).join('\n')}` : ''}${(v.transports || []).filter((d) => d.non_affecte || d.statut === 'demandee').length ? T(`\nNon affectés : ${(v.transports || []).filter((d) => d.statut === 'demandee' && !d.unite).map((d) => d.numero).slice(0, 8).join(', ') || 'aucun'}.`, `\nUnassigned: ${(v.transports || []).filter((d) => d.statut === 'demandee' && !d.unite).map((d) => d.numero).slice(0, 8).join(', ') || 'none'}.`) : ''}\n${T('L’affectation relève du CCS ou du transporteur habilité ; OG ne remplace pas la répartition des secours.', 'Assignment belongs to dispatch or the authorised carrier; OG does not replace emergency dispatch.')}`;
      break;
    }
    case 'tendance': {
      const reg = c.niveau === 'region' ? c : await cible(pool, u, etabId, 'region', null);
      if (reg.refuse) { reponse = T('L’évolution se mesure sur les instantanés quotidiens de la région, qui n’est pas activée ou pas autorisée pour vous.', 'Trends are measured on the region’s daily snapshots, which is not enabled or not authorised for you.'); break; }
      const jours = /(mois|month)/.test(qn) ? 30 : /(hier|yesterday)/.test(qn) ? 2 : 7;
      const r = await cr.rapport(pool, { ...u, langue: L }, { niveau: 'region', id: reg.id, jours });
      const lib = { nsa: T('NSA', 'ALC'), civieres_occupees: T('civières occupées', 'occupied stretchers'), lits_hopital_libres: T('lits hospitaliers libres', 'free hospital beds'), places_chsld_libres: T('places d’hébergement libres', 'free residential places'), transports_attente: T('transports en attente', 'transports waiting'), escalade: T('escalades', 'escalations') };
      const lignesT = Object.entries(lib).map(([k, l]) => { const x = r.tendance[k]; return x && x.mesures >= 2 ? `• ${l} : ${x.premier} → ${x.dernier} (${T('moyenne', 'average')} ${x.moyenne}, ${x.mesures} ${T('jours mesurés', 'days measured')})` : null; }).filter(Boolean);
      reponse = lignesT.length ? `${T(`Évolution sur ${jours} jours (instantanés quotidiens mesurés, région) :`, `Trend over ${jours} days (measured daily snapshots, region):`)}\n${lignesT.join('\n')}\n${T('Ce sont des faits mesurés ; une cause n’est pas déduite de ces chiffres.', 'These are measured facts; no cause is inferred from them.')}`
        : T('Pas assez d’instantanés quotidiens mesurés pour cette période : je ne peux pas décrire une évolution sans données.', 'Not enough measured daily snapshots for this period: I cannot describe a trend without data.');
      break;
    }
    case 'demandes':
      lignes = v.etablissements.filter((x) => x.hebergement?.demandes_attente || x.transports.en_attente);
      reponse = lignes.length ? `${T('Demandes en attente :', 'Pending requests:')}\n${lignes.slice(0, 12).map((x) => `• ${x.nom} — ${x.hebergement?.demandes_attente || 0} ${T('demandes d’hébergement', 'placement requests')}, ${x.transports.en_attente} ${T('transports', 'transports')}`).join('\n')}` : T('Aucune demande en attente dans ce périmètre.', 'No pending request in this scope.');
      break;
    case 'previsions':
      reponse = `${T('Prévisions de capacité (estimation à partir des sorties prévues, des admissions acceptées et des ambulances annoncées) :', 'Capacity forecast (estimate from planned discharges, accepted admissions and announced ambulances):')}\n${v.previsions.horizons.map((p) => `• ${p.heures === 168 ? T('7 jours', '7 days') : `${p.heures} h`} — ${p.lits_hopital_libres} ${T('lits hospitaliers', 'hospital beds')} (${p.sorties_hopital} ${T('sorties prévues', 'planned discharges')}), ${p.places_libres} ${T('places d’hébergement', 'residential places')}`).join('\n')}${v.previsions.risque.length ? T(`\nPression critique actuelle : ${v.previsions.risque.join(', ')}.`, `\nCurrent critical pressure: ${v.previsions.risque.join(', ')}.`) : ''}\n${T('Une prévision n’est pas une certitude.', 'A forecast is not a certainty.')}`;
      break;
    case 'comparer': {
      const niveaux = PERIMETRES.filter(([, re]) => re.test(qn)).map(([k]) => k);
      const cibles = niveaux.length >= 2 ? niveaux.slice(0, 2) : [c.niveau, c.niveau === 'region' ? 'groupe' : 'region'];
      const res = [];
      for (const k of cibles) { const cc = await cible(pool, u, etabId, k === 'reseau' ? 'reseau' : k, null); if (cc.refuse) { res.push([k, null]); continue; } res.push([k, (await cr.vue(pool, { ...u, langue: L }, cc)).totaux]); }
      reponse = `${T('Comparaison', 'Comparison')} :\n${res.map(([k, x]) => (x ? `• ${T({ etablissement: 'Établissement', groupe: 'Groupe', reseau: 'Réseau', region: 'Région', province: 'Province' }[k], { etablissement: 'Facility', groupe: 'Group', reseau: 'Network', region: 'Region', province: 'Province' }[k])} — ${x.etablissements} ${T('établissements', 'facilities')}, ${x.lits_hopital_libres} ${T('lits hospitaliers libres', 'free hospital beds')}, ${x.places_chsld_libres} ${T('places d’hébergement libres', 'free residential places')}, ${x.civieres_occupees} ${T('civières occupées', 'occupied stretchers')}, ${typeof x.nsa === 'number' ? x.nsa : '< 5'} NSA`
        : `• ${k} — ${T('non autorisé', 'not authorised')}`)).join('\n')}`;
      break;
    }
    default: return null;
  }
  memoriser(u, etabId, { sujet: sujet === 'depuis' ? 'places' : sujet, cible: c, liste: (lignes || []).map((x) => x.id) });
  return { mode: 'local', moteur: 'og-territoire', intentions: [sujet], reponse: reponse + pied, sources: [{ module: 'chrono', lu_a: v.maintenant }],
    liens: [{ libelle: T('Ouvrir dans Chrono', 'Open in Chrono'), url: `/?vue=chrono&autonome=1&ctx=${etabId}${c.niveau === 'etablissement' ? '' : `&perimetre=${encodeURIComponent(`${c.niveau}:${c.id ?? c.code}`)}`}` }] };
}
module.exports = { repondre };
