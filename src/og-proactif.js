'use strict';
/**
 * OG proactif (cahier « Standardisation universelle d'OG », 28 nov. 2026) : ce qu'OG signale sans attendre une question, sur
 * l'Accueil de chaque profil. Une seule source : les services existants (Entretien, Mes tâches, Lits) ; mêmes droits que l'écran.
 * Chaque point est typé : « fait » (donnée enregistrée), « prevision » (donnée planifiée, jamais présentée comme certaine)
 * ou « inconnu » (donnée manquante, jamais inventée). OG propose ; une personne décide. Aucune référence patient pour l'entretien.
 */
const { exigerEtablissement } = require('./auth');
const T = (L, fr, en) => (L === 'en' ? en : fr);
const RESPONSABLES = ['coordonnateur', 'admin_etab', 'gestionnaire'];

async function proactif(pool, u, etabId) {
  exigerEtablissement(u, etabId);
  const L = u.langue === 'en' ? 'en' : 'fr';
  const points = [];
  const ajouter = (type, niveau, texte, aller = null) => points.push({ type, niveau, texte, aller });
  const entretien = u.role === 'entretien'; const resp = RESPONSABLES.includes(u.role);
  // Seuil configurable par établissement et par type d'opération (SH), sinon celui du profil de pays
  const cible = await require('./postes').seuil(pool, etabId, 'nettoyage');
  // Ressources libérées (Entretien) : attentes longues, vérifications, libérations sans heure
  if (entretien || resp) {
    const r = await require('./entretien').ressources(pool, u, etabId, { jour: false });
    const longues = r.en_cours.filter((x) => x.phase === 'attente' && x.attente_min != null && x.attente_min >= cible).sort((a, b) => b.attente_min - a.attente_min);
    if (longues.length) ajouter('fait', 'orange', T(L, `${longues.length} ressource${longues.length > 1 ? 's' : ''} libérée${longues.length > 1 ? 's' : ''} attend${longues.length > 1 ? 'ent' : ''} le nettoyage depuis plus de ${cible} min (la plus ancienne : ${longues[0].code}, ${longues[0].attente_min} min).`,
      `${longues.length} released resource${longues.length > 1 ? 's' : ''} waiting for cleaning for more than ${cible} min (oldest: ${longues[0].code}, ${longues[0].attente_min} min).`), 'nettoyage');
    const verif = r.en_cours.filter((x) => x.phase === 'verification');
    if (verif.length) ajouter('fait', 'orange', T(L, `${verif.length} nettoyage${verif.length > 1 ? 's' : ''} terminé${verif.length > 1 ? 's' : ''} attend${verif.length > 1 ? 'ent' : ''} la vérification : ${verif.map((x) => x.code).join(', ')} (pas encore disponible${verif.length > 1 ? 's' : ''}).`,
      `${verif.length} finished cleaning${verif.length > 1 ? 's' : ''} awaiting check: ${verif.map((x) => x.code).join(', ')} (not available yet).`), 'nettoyage');
    const sansHeure = r.en_cours.filter((x) => !x.liberation_le);
    if (sansHeure.length) ajouter('inconnu', 'gris', T(L, `Heure de libération inconnue pour ${sansHeure.map((x) => x.code).join(', ')} : aucune durée n’est estimée.`, `Release time unknown for ${sansHeure.map((x) => x.code).join(', ')}: no duration is estimated.`));
    if (!r.en_cours.length) ajouter('fait', 'vert', T(L, 'Aucune ressource n’attend de nettoyage.', 'No resource is waiting for cleaning.'));
    // Ordre d'exécution proposé (entretien) : d'abord les lits dont une arrivée est attendue dans la même unité, puis l'attente la plus longue.
    // Fondé uniquement sur les données (états, heures de libération) ; l'agent décide.
    if (entretien) {
      const a = r.en_cours.filter((x) => x.phase === 'attente');
      if (a.length) {
        const reserves = (await pool.query(`SELECT DISTINCT un.nom FROM lits x JOIN unites un ON un.id = x.unite_id WHERE x.etablissement_id = $1 AND x.actif AND x.etat = 'reserve'`, [etabId])).rows.map((q) => q.nom);
        const ordre = [...a].sort((p, q) => (reserves.includes(q.unite) - reserves.includes(p.unite)) || ((q.attente_min || 0) - (p.attente_min || 0))).slice(0, 3);
        const prem = ordre[0];
        const pourquoi = reserves.includes(prem.unite) ? T(L, 'une arrivée est attendue dans cette unité', 'an arrival is expected in this unit')
          : prem.attente_min != null ? T(L, `elle attend depuis ${prem.attente_min} min`, `it has been waiting for ${prem.attente_min} min`) : T(L, 'elle attend le plus longtemps', 'it has waited longest');
        const prenom = String(u.nom || '').split(/\s+/)[0];
        ajouter('fait', reserves.includes(prem.unite) ? 'orange' : 'bleu', T(L, `Bonjour ${prenom}, vous avez ${a.length} ressource${a.length > 1 ? 's' : ''} à nettoyer. ${prem.code} est prioritaire : ${pourquoi}. Ordre proposé : ${ordre.map((x) => x.code).join(' → ')}.`,
          `Hello ${prenom}, you have ${a.length} resource${a.length > 1 ? 's' : ''} to clean. ${prem.code} comes first: ${pourquoi}. Suggested order: ${ordre.map((x) => x.code).join(' → ')}.`), 'nettoyage');
      }
    }
  }
  // Mes tâches (moteur unique) : retards et accumulation
  const m = await require('./taches').miennes(pool, u, { etablissement_id: etabId }).catch(() => null);
  if (m) {
    const t = m.taches.filter((x) => x.source === 'tache');
    const retard = t.filter((x) => x.en_retard);
    if (retard.length) ajouter('fait', 'rouge', T(L, `${retard.length} tâche${retard.length > 1 ? 's' : ''} en retard.`, `${retard.length} overdue task${retard.length > 1 ? 's' : ''}.`), 'mes-taches');
    if (resp && m.non_attribuees) ajouter('fait', 'orange', T(L, `${m.non_attribuees} tâche${m.non_attribuees > 1 ? 's' : ''} sans personne attribuée : à attribuer ou à laisser dans la file du rôle.`, `${m.non_attribuees} unassigned task${m.non_attribuees > 1 ? 's' : ''}: assign them or leave them in the role queue.`), 'mes-taches');
    if (t.length >= 8) ajouter('fait', 'orange', T(L, `Accumulation : ${t.length} tâches ouvertes.`, `Backlog: ${t.length} open tasks.`), 'mes-taches');
  }
  // Prévision : départs planifiés aujourd'hui (lits à libérer bientôt) — prévision, jamais une libération
  const conges = (await pool.query(`SELECT count(*)::int n FROM lits WHERE etablissement_id = $1 AND etat = 'occupe' AND conge_statut IN ('prevu', 'confirme', 'attente_transport')`, [etabId])).rows[0].n;
  if (conges) ajouter('prevision', 'bleu', T(L, `${conges} lit${conges > 1 ? 's' : ''} devrai${conges > 1 ? 'ent' : 't'} se libérer (départ planifié) : nettoyage à prévoir. Prévision seulement : un lit n’est libéré qu’au départ réel.`,
    `${conges} bed${conges > 1 ? 's' : ''} should be released (planned discharge): plan cleaning. Forecast only: a bed is released only at actual departure.`), entretien ? null : 'conges');
  // Hébergement (refonte CHSLD, 2 déc. 2026) : anticipation fondée sur les mouvements et l'agenda réels ; prévision, jamais certitude
  const typeEtab = (await pool.query('SELECT type_etablissement FROM etablissements WHERE id = $1', [etabId])).rows[0]?.type_etablissement;
  if (!entretien && typeEtab && typeEtab !== 'hopital') {
    const mv = await require('./mouvements').liste(pool, u, etabId).catch(() => null);
    const vis = (await pool.query(`SELECT v.statut, v.souhaitee_le, v.cree_le, r.statut AS resident_statut FROM demandes_visite v JOIN residents r ON r.id = v.resident_id
      WHERE v.etablissement_id = $1 AND v.statut IN ('demandee', 'acceptee', 'alternative_proposee') AND v.souhaitee_le > now() - interval '1 day'`, [etabId]).catch(() => ({ rows: [] }))).rows;
    // Synthèse quotidienne de la direction et causes de retard (§17) : chiffres réels du jour, regroupés ; aucune interprétation clinique
    if (mv && ['admin_etab', 'coordonnateur', 'gestionnaire'].includes(u.role)) {
      const ps = await require('./places-chsld').synthese(pool, u, etabId).catch(() => null);
      const auj = new Date().toISOString().slice(0, 10);
      const visitesAuj = vis.filter((v) => v.statut === 'acceptee' && String(new Date(v.souhaitee_le).toISOString()).slice(0, 10) === auj).length;
      const esc = (await pool.query(`SELECT count(*)::int n FROM suivis_alertes WHERE etablissement_id = $1 AND statut IN ('ouverte', 'accusee', 'en_action') AND escalade_niveau > 0`, [etabId]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n;
      const ouverts = mv.dossiers.filter((x) => x.etat !== 'termine');
      if (ps) ajouter('fait', 'bleu', T(L, `Synthèse du jour — places libres : ${ps.internes.libres} (réseau : ${ps.reseau.libres}) · demandes en attente : ${ps.demandes.length} · résidents hospitalisés : ${ouverts.filter((x) => x.type === 'chsld_hopital' && x.etat === 'en_cours').length} · retours attendus : ${ouverts.filter((x) => x.type === 'retour_hospitalisation').length} · visites aujourd’hui : ${visitesAuj} · dossiers à traiter : ${mv.compteurs.a_traiter} · escalades ouvertes : ${esc}.`,
        `Today’s summary — free beds: ${ps.internes.libres} (network: ${ps.reseau.libres}) · requests waiting: ${ps.demandes.length} · residents in hospital: ${ouverts.filter((x) => x.type === 'chsld_hopital' && x.etat === 'en_cours').length} · expected returns: ${ouverts.filter((x) => x.type === 'retour_hospitalisation').length} · visits today: ${visitesAuj} · files to handle: ${mv.compteurs.a_traiter} · open escalations: ${esc}.`), 'mouvements');
      // Causes de retard : dossiers ouverts depuis plus de 24 h, regroupés par établissement qui doit agir et par prochaine action
      const lents = ouverts.filter((x) => Date.now() - new Date(x.maj_le).getTime() > 24 * 3600000 && x.agit && !x.prevision);
      if (lents.length) {
        const g = {}; for (const x of lents) { const k = `${x.agit} — ${x.prochaine_action}`; g[k] = (g[k] || 0) + 1; }
        const top = Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${n})`).join(' ; ');
        ajouter('fait', 'orange', T(L, `Causes de retard (dossiers ouverts depuis plus de 24 h) : ${top}.`, `Causes of delay (files open for more than 24 h): ${top}.`), 'mouvements');
      }
      if (ps && ps.internes.libres && ps.demandes.some((d) => d.places_compatibles)) ajouter('fait', 'orange', T(L, `Places libres et demandes compatibles en attente : la plus ancienne (${ps.demandes.find((d) => d.places_compatibles).numero}) attend depuis ${ps.demandes.find((d) => d.places_compatibles).attente_jours} j. Proposition selon les règles officielles d’attribution.`,
        `Free beds and compatible requests waiting: the oldest (${ps.demandes.find((d) => d.places_compatibles).numero}) has waited ${ps.demandes.find((d) => d.places_compatibles).attente_jours} days. Offer according to the official placement rules.`), 'bourse');
    }
    if (mv) {
      const vieux = mv.dossiers.filter((x) => x.etat === 'a_traiter' && x.a_moi && Date.now() - new Date(x.maj_le).getTime() > 24 * 3600000);
      if (vieux.length) ajouter('fait', 'orange', T(L, `Dossiers à traiter par votre établissement depuis plus de 24 h : ${vieux.length} (le plus ancien : ${vieux[0].numero}, « ${vieux[0].prochaine_action} »).`,
        `Files waiting for your facility for more than 24 h: ${vieux.length} (oldest: ${vieux[0].numero}, “${vieux[0].prochaine_action}”).`), 'mouvements');
      const horizons = [2, 6, 12, 24, 168].map((hh) => [hh, mv.dossiers.filter((x) => x.etat !== 'termine' && x.prevu_le && new Date(x.prevu_le) > new Date() && new Date(x.prevu_le) - Date.now() <= hh * 3600000).length
        + vis.filter((v) => v.statut === 'acceptee' && new Date(v.souhaitee_le) > new Date() && new Date(v.souhaitee_le) - Date.now() <= hh * 3600000).length]);
      if (horizons.some(([, n]) => n)) ajouter('prevision', 'bleu', T(L, `Événements prévus (arrivées, retours, visites) — 2 h : ${horizons[0][1]} · 6 h : ${horizons[1][1]} · 12 h : ${horizons[2][1]} · 24 h : ${horizons[3][1]} · 7 jours : ${horizons[4][1]}. Prévision : seuls les événements confirmés comptent.`,
        `Planned events (arrivals, returns, visits) — 2 h: ${horizons[0][1]} · 6 h: ${horizons[1][1]} · 12 h: ${horizons[2][1]} · 24 h: ${horizons[3][1]} · 7 days: ${horizons[4][1]}. Forecast: only confirmed events count.`), 'mouvements');
    }
    const enAttente = vis.filter((v) => v.statut === 'demandee' && Date.now() - new Date(v.cree_le).getTime() > 24 * 3600000).length;
    if (enAttente) ajouter('fait', 'orange', T(L, `Demandes de visite sans réponse depuis plus de 24 h : ${enAttente}.`, `Visit requests unanswered for more than 24 h: ${enAttente}.`), 'agenda');
    const conflits = vis.filter((v) => ['acceptee', 'alternative_proposee'].includes(v.statut) && new Date(v.souhaitee_le) > new Date() && v.resident_statut !== 'present').length;
    if (conflits) ajouter('fait', 'orange', T(L, `Visites prévues alors que le résident n’est pas présent (hospitalisé, absent ou en transfert) : ${conflits}. À reprogrammer avec la famille ?`,
      `Visits scheduled while the resident is away (hospital, leave or transfer): ${conflits}. Reschedule with the family?`), 'agenda');
  }
  const ordre = { rouge: 0, orange: 1, bleu: 2, gris: 3, vert: 4 };
  return { genere_le: new Date().toISOString(), points: points.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]).slice(0, 8) };
}
module.exports = { proactif };
