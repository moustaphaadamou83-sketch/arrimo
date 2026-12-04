'use strict';
/**
 * Textes enregistrés en anglais (4 déc. 2026, demande de Moustafa : « aucun texte français quand on passe en anglais »).
 * Le serveur enregistre certains textes en français (détails du journal, étapes de coordination, mouvements, motifs, postes
 * de la démo, zones, types). Ils sont traduits À LA SORTIE quand la langue demandée est l'anglais, pour les seules clés
 * listées ci-dessous et seulement s'ils correspondent exactement à un texte connu ou à un modèle ({x} = valeur gardée telle
 * quelle : noms, numéros, dates). Les textes saisis par les personnes (messages, notes) ne correspondent à aucun modèle et
 * restent tels quels. Base inchangée.
 */
const ven = require('./vigilance-en');
const { TYPES_LOCAUX } = require('./types-etablissement');

// Correspondances exactes (toutes clés traduites)
const EXACT = new Map([
  // Postes et zones (comptes de démonstration et titres courants au Québec)
  ['Directrice des opérations', 'Director of operations'], ['Directeur des opérations', 'Director of operations'],
  ['Coordonnatrice des lits', 'Bed coordinator'], ['Coordonnateur des lits', 'Bed coordinator'],
  ['Agent d’accueil et d’admission', 'Admitting clerk'], ['Agente d’accueil et d’admission', 'Admitting clerk'],
  ['Infirmière au triage', 'Triage nurse'], ['Infirmier au triage', 'Triage nurse'],
  ['Infirmière', 'Nurse'], ['Infirmier', 'Nurse'], ['Infirmière auxiliaire', 'Licensed practical nurse'], ['Infirmier auxiliaire', 'Licensed practical nurse'],
  ['Infirmière-chef', 'Head nurse'], ['Infirmier-chef', 'Head nurse'], ['Assistante infirmière-chef', 'Assistant head nurse'], ['Assistant infirmier-chef', 'Assistant head nurse'],
  ['Agente d’entretien', 'Housekeeping attendant'], ['Agent d’entretien', 'Housekeeping attendant'],
  ['Préposé à l’entretien ménager', 'Housekeeping attendant'], ['Préposée à l’entretien ménager', 'Housekeeping attendant'],
  ['Préposé aux bénéficiaires', 'Personal support worker'], ['Préposée aux bénéficiaires', 'Personal support worker'],
  ['Directrice et coordonnatrice de l’hébergement', 'Director and residential care coordinator'], ['Directeur et coordonnateur de l’hébergement', 'Director and residential care coordinator'],
  ['Coordonnatrice de l’hébergement', 'Residential care coordinator'], ['Coordonnateur de l’hébergement', 'Residential care coordinator'],
  ['Gestionnaire de l’unité', 'Unit manager'], ['Chef d’unité', 'Unit manager'], ['Travailleuse sociale', 'Social worker'], ['Travailleur social', 'Social worker'],
  ['Médecin', 'Physician'], ['Médecin de garde', 'On-call physician'], ['Ambulancier paramédical', 'Paramedic'], ['Ambulancière paramédicale', 'Paramedic'], ['Répartiteur', 'Dispatcher'], ['Répartitrice', 'Dispatcher'],
  ['Tout l’hôpital', 'Whole hospital'], ['Tout l\'hôpital', 'Whole hospital'], ['Tout l’établissement', 'Whole facility'],
  // Unités et services courants
  ['Médecine', 'Medicine'], ['Chirurgie', 'Surgery'], ['Maternité', 'Maternity'], ['Pédiatrie', 'Paediatrics'], ['Urgence', 'Emergency'], ['Soins intensifs', 'Intensive care'],
  ['Gériatrie', 'Geriatrics'], ['Psychiatrie', 'Psychiatry'], ['Cardiologie', 'Cardiology'], ['Oncologie', 'Oncology'], ['Néonatalogie', 'Neonatology'], ['Admissions', 'Admissions'],
  ['Hébergement', 'Long-term care'], ['Hébergement de longue durée', 'Long-term care'], ['Unité prothétique', 'Secure unit'], ['Soins palliatifs', 'Palliative care'],
  // Types de chambre
  ['individuelle', 'single'], ['double', 'double'], ['semi-privée', 'semi-private'], ['privée', 'private'], ['Individuelle', 'Single'], ['Double', 'Double'],
  // Détails fréquents
  ['Historique de démonstration', 'Demo history'], ['Données de démonstration', 'Demo data'], ['Simulation de démonstration', 'Demo simulation'],
  ['Données de démonstration (pédiatrie fictive)', 'Demo data (fictitious paediatrics)'], ['Admission (démonstration)', 'Admission (demo)'], ['Démo DSN', 'DSN demo'],
  ['Nettoyage confirmé', 'Cleaning confirmed'], ['Départ du patient', 'Patient departure'], ['Remis en service', 'Back in service'], ['Réservation annulée', 'Reservation cancelled'],
  ['Civière nettoyée', 'Stretcher cleaned'], ['Patient parti de la civière', 'Patient left the stretcher'], ['Civière remise en service', 'Stretcher back in service'],
  ['Patient déplacé vers une autre civière', 'Patient moved to another stretcher'], ['Import CSV', 'CSV import'], ['Admission depuis urgence', 'Admission from the ER'],
  ['Lit en cours de modification par un autre utilisateur', 'Bed being changed by another user'], ['Civière en cours de modification par un autre utilisateur', 'Stretcher being changed by another user'],
  ['Retour préparé par l’hôpital', 'Return prepared by the hospital'], ['Place réservée', 'Place reserved'], ['Proposition acceptée', 'Offer accepted'], ['Vérification administrative', 'Administrative check'],
  ['Arrivée confirmée par l’hôpital', 'Arrival confirmed by the hospital'], ['Réception confirmée par l’hôpital', 'Receipt confirmed by the hospital'], ['Départ vers l’hôpital annulé', 'Departure to hospital cancelled'],
  ['Retour confirmé ; résident présent', 'Return confirmed; resident present'], ['Départ confirmé ; hospitalisation en cours ; place conservée', 'Departure confirmed; hospital stay in progress; place held'],
  ['Arrivée confirmée au CHSLD ; réintégration à confirmer', 'Arrival confirmed at the facility; reintegration to confirm'],
  ['Transfert vers l’urgence demandé par l’équipe', 'Transfer to the ER requested by the team'], ['Clôture (ménage de démonstration)', 'Closure (demo clean-up)'],
  ['Visite confirmée', 'Visit confirmed'], ['Visite refusée', 'Visit declined'], ['Autre horaire de visite proposé', 'Another visit time proposed'], ['Arrivée du visiteur', 'Visitor arrived'], ['Départ du visiteur', 'Visitor left'], ['Visite annulée', 'Visit cancelled'],
  ['EXEMPLE DE DÉMONSTRATION — à remplacer par le protocole de l’établissement', 'DEMO EXAMPLE — replace with the facility’s protocol'],
  ['Le médecin de garde a-t-il été joint ?', 'Has the on-call physician been reached?'], ['La famille est-elle informée ?', 'Has the family been informed?'],
]);
// Types d'établissement (noms courts)
for (const t of Object.values(TYPES_LOCAUX)) if (t.court !== t.court_en) EXACT.set(t.court, t.court_en);

// Modèles ({x} gardé tel quel)
const MODELES = [
  ['Aile {x}', 'Wing {x}'], ['Étage {x}', 'Floor {x}'],
  ['Valide {n} min · {e}', 'Valid {n} min · {e}'], ['Arrivée de {r}', 'Arrival of {r}'], ['Place réservée pour {r}', 'Place reserved for {r}'], ['Place proposée ({n})', 'Place offered ({n})'],
  ['{r} · {n} contact(s)', '{r} · {n} contact(s)'], ['Motif : {m}', 'Reason: {m}'], ['Référence {r}', 'Reference {r}'], ['Patient admis au lit {l}', 'Patient admitted to bed {l}'],
  ['Assigné à la demande d’admission n° {n} (urgence)', 'Assigned to admission request no. {n} (ER)'], ['Assigné à la demande d’admission n° {n} (externe)', 'Assigned to admission request no. {n} (external)'],
  ['Assigné à la demande d’admission n° {n} ({p})', 'Assigned to admission request no. {n} ({p})'],
  ['Admission depuis urgence (demande n° {n})', 'Admission from the ER (request no. {n})'], ['Admission depuis externe (demande n° {n})', 'Admission from outside (request no. {n})'],
  ['Admission depuis {p} (demande n° {n})', 'Admission from {p} (request no. {n})'],
  ['Réservation annulée : demande d’admission n° {n} remise en attente', 'Reservation cancelled: admission request no. {n} back in the queue'],
  ['Patient reçu ({n})', 'Patient received ({n})'], ['Départ en transfert ({n})', 'Left on transfer ({n})'], ['Patient déplacé depuis {c}', 'Patient moved from {c}'],
  ['Transition interdite : {a} → {b}', 'Transition not allowed: {a} → {b}'], ['Réservé pour un transfert depuis {e}', 'Reserved for a transfer from {e}'],
  ['Départ vers {e} ({n})', 'Departure to {e} ({n})'], ['Orientation : {o}', 'Orientation: {o}'], ['Ambulance ({n})', 'Ambulance ({n})'],
  ['Retour reçu ({n})', 'Return received ({n})'], ['Réintégration confirmée ({n})', 'Reintegration confirmed ({n})'], ['Réintégré dans {l}', 'Reintegrated in {l}'],
  ['Départ préparé vers {d} ; identité vérifiée', 'Departure prepared to {d}; identity verified'], ['Départ préparé ({n})', 'Departure prepared ({n})'],
  ['Arrivée confirmée · {n}', 'Arrival confirmed · {n}'], ['Demande transmise ({n}) ; départ à confirmer', 'Request sent ({n}); departure to confirm'],
  ['Demande transmise ({n}) ; en attente de la confirmation des responsables', 'Request sent ({n}); awaiting confirmation by those responsible'],
  ['Retour proposé par l’hôpital pour le {d}', 'Return proposed by the hospital for {d}'], ['Retour accepté pour le {d}', 'Return accepted for {d}'],
  ['Place {l} proposée ; résident {r}', 'Place {l} offered; resident {r}'], ['Arrivée signalée par le transport {t} : admission à confirmer par la ressource', 'Arrival reported by transport {t}: admission to be confirmed by the facility'],
  ['Place confirmée par {e} avec l’usager ou la famille ; départ prévu {d} ({m})', 'Place confirmed by {e} with the patient or family; planned departure {d} ({m})'],
  ['Reçue de {e} (patient NSA)', 'Received from {e} (ALC patient)'], ['Reçue ({x})', 'Received ({x})'], ['Départ confirmé par {e}', 'Departure confirmed by {e}'],
  ['Document {d} : reçu', 'Document {d}: received'], ['Document {d} : manquant', 'Document {d}: missing'], ['Départ de l’hôpital : pris en charge par le transport {t}', 'Left the hospital: picked up by transport {t}'],
  ['Transférée à {e}', 'Transferred to {e}'], ['Transférée par {e} ({n})', 'Transferred by {e} ({n})'], ['Refusée · {m}', 'Declined · {m}'],
  ['Chrono {x} : {y}', 'Chrono {x}: {y}'], ['Retour vers le CHSLD ({n})', 'Return to the LTC home ({n})'],
  ['{a} chambres, {b} résidents fictifs, {c} compte', '{a} rooms, {b} fictitious residents, {c} account'],
];
const echapper = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMPILES = MODELES.map(([fr, en]) => {
  const noms = [...fr.matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
  return { re: new RegExp(`^${fr.split(/\{\w+\}/).map(echapper).join('([\\s\\S]+?)')}$`), noms, en };
});
function traduireTexte(s) {
  if (typeof s !== 'string' || !s || s.length > 300) return s;
  const x = EXACT.get(s); if (x) return x;
  for (const m of COMPILES) {
    const r = m.re.exec(s);
    // Les valeurs gardées passent aussi par les correspondances exactes (ex. « Motif : Transfert… », « Orientation : … »)
    if (r) return m.en.replace(/\{(\w+)\}/g, (_, k) => { const v = r[m.noms.indexOf(k) + 1]; return EXACT.get(v) || v; });
  }
  return ven.traduireTexte(s);
}
// Clés traduites dans les réponses de l'API (jamais les codes, noms propres ni textes libres d'autres clés)
const CLES = new Set(['actions', 'avertissement', 'avertissements', 'consigne', 'rappel_registre', 'note', 'rappel', 'detail', 'details_texte', 'fonction', 'zone', 'etage', 'type_chambre', 'motif_admin', 'type', 'type_unite', 'unite', 'service', 'protocole_titre', 'question', 'titre_protocole']);
const TYPES = new Map(Object.values(TYPES_LOCAUX).filter((t) => t.court !== t.court_en).map((t) => [t.court, t.court_en]));
/** Copie traduite (l'objet reçu n'est jamais modifié : il peut venir d'un cache partagé avec le français). */
function traduireReponse(obj, langue) {
  if (langue !== 'en' || !obj || typeof obj !== 'object') return obj;
  let change = false;
  const visiter = (v, cle) => {
    if (Array.isArray(v)) return v.map((x) => visiter(x, cle));
    if (v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = visiter(v[k], k); return o; }
    if (typeof v === 'string' && CLES.has(cle)) { const t = cle === 'type' ? (TYPES.get(v) || v) : traduireTexte(v); if (t !== v) change = true; return t; }
    return v;
  };
  const r = visiter(obj);
  return change ? r : obj;
}
module.exports = { traduireTexte, traduireReponse, EXACT, MODELES };
