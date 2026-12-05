'use strict';
/**
 * Types d'établissement et modules par type : source unique côté Arrimo (environnements) et côté SH (catalogue).
 * - Un type n'est « operationnel » qu'une fois ses parcours développés et testés : Hôpital et CHSLD pour cette phase.
 *   Maison des aînés, RPA et Ressource intermédiaire sont prévus dans l'architecture, mais refusés à la création.
 * - Un module n'est proposé à l'activation que s'il est réellement implémenté (statut « disponible »).
 *   Les modules communs sont inclus pour tous les types et ne se désactivent pas.
 * - `drapeau` : clé du module dans etablissements.modules (absent = activé, false = désactivé), lue par l'interface et l'API.
 */
const TYPES = {
  hopital: { nom: 'Hôpital', nom_en: 'Hospital', statut: 'operationnel' },
  chsld: { nom: 'CHSLD', nom_en: 'Long-term care centre (CHSLD)', statut: 'operationnel' },
  maison_aines: { nom: 'Maison des aînés', nom_en: 'Seniors’ home (maison des aînés)', statut: 'a_venir' },
  rpa: { nom: 'Résidence privée pour aînés (RPA)', nom_en: 'Private seniors’ residence (RPA)', statut: 'a_venir' },
  ressource_intermediaire: { nom: 'Ressource intermédiaire', nom_en: 'Intermediate resource', statut: 'a_venir' },
  // Organisations de secours (12 nov. 2026) : un seul modèle, à part des établissements (ni lits ni résidents) ; profils activés depuis SH
  ccs: { nom: 'Centre de communication santé (CCS)', nom_en: 'Health communication centre (CCS)', statut: 'operationnel', famille: 'secours', type_secours: 'ccs' },
  entreprise_ambulanciere: { nom: 'Entreprise ambulancière', nom_en: 'Ambulance company', statut: 'operationnel', famille: 'secours', type_secours: 'ambulancier' },
  urgences_sante: { nom: 'Urgences-santé', nom_en: 'Urgences-santé', statut: 'operationnel', famille: 'secours', type_secours: 'urgences_sante' },
  premiers_repondants: { nom: 'Pompiers / premiers répondants', nom_en: 'Firefighters / first responders', statut: 'a_venir', famille: 'secours', type_secours: 'premiers_repondants' },
  prestataire_soins: { nom: 'Prestataire de soins à domicile (CLSC, entreprise)', nom_en: 'Home care provider (CLSC, company)', statut: 'operationnel', famille: 'secours', type_secours: 'prestataire' },
  // Mécanisme d'accès à l'hébergement (5 déc. 2026) : autorité d'évaluation, d'orientation et d'attribution des places publiques et conventionnées
  mecanisme_acces: { nom: 'Mécanisme d’accès à l’hébergement (MAH)', nom_en: 'Long-term care access mechanism (MAH)', statut: 'operationnel', famille: 'secours', type_secours: 'mah' },
  entreprise_transport_adapte: { nom: 'Transport adapté', nom_en: 'Adapted transport', statut: 'a_venir', famille: 'secours', type_secours: 'transport_adapte' },
};
// Types d'établissement opérationnels (lits, résidents) : jamais une organisation de secours
const TYPES_OPERATIONNELS = Object.keys(TYPES).filter((t) => TYPES[t].statut === 'operationnel' && TYPES[t].famille !== 'secours');
const TYPES_SECOURS = Object.keys(TYPES).filter((t) => TYPES[t].famille === 'secours');
const estSecours = (type) => TYPES[type]?.famille === 'secours';

// categorie : commun (inclus), hopital, chsld, optionnel. statut : inclus, disponible, a_venir, etude.
const MODULES = [
  // Communs : le socle, pour tous les types
  { code: 'comptes', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Comptes et permissions', nom_en: 'Accounts and permissions' },
  { code: 'notifications', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Notifications', nom_en: 'Notifications' },
  { code: 'og', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'OG, assistant', nom_en: 'OG assistant', note: 'Fonctions selon la licence OG' },
  { code: 'og_voix', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'og_voix', nom: 'OG Voix (supervision vocale)', nom_en: 'OG Voice (voice supervision)', note: 'Bulletins et annonces vocales ; voix du serveur ou du navigateur, aucun service externe ajouté' },
  { code: 'documents', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Documents', nom_en: 'Documents' },
  { code: 'support', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Assistance clientèle', nom_en: 'Client support' },
  { code: 'journal', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Journal', nom_en: 'Activity log' },
  { code: 'parametres', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Paramètres', nom_en: 'Settings' },
  { code: 'rapports', categorie: 'commun', types: ['hopital', 'chsld'], statut: 'inclus', nom: 'Indicateurs et rapports', nom_en: 'Indicators and reports' },
  // Hôpital
  { code: 'lits', categorie: 'hopital', types: ['hopital'], statut: 'inclus', nom: 'Lits et capacités', nom_en: 'Beds and capacity' },
  { code: 'admissions_hopital', categorie: 'hopital', types: ['hopital'], statut: 'inclus', nom: 'Admissions hospitalières', nom_en: 'Hospital admissions' },
  { code: 'transferts', categorie: 'hopital', types: ['hopital'], statut: 'inclus', nom: 'Transferts interhospitaliers', nom_en: 'Inter-hospital transfers' },
  { code: 'urgence', categorie: 'hopital', types: ['hopital'], statut: 'disponible', drapeau: 'urgence', nom: 'Urgence et civières', nom_en: 'Emergency and stretchers' },
  { code: 'nsa', categorie: 'hopital', types: ['hopital'], statut: 'disponible', drapeau: 'nsa', nom: 'Niveaux de soins alternatifs (NSA)', nom_en: 'Alternate level of care (ALC)' },
  { code: 'nettoyage', categorie: 'hopital', types: ['hopital'], statut: 'disponible', drapeau: 'nettoyage', nom: 'Nettoyage', nom_en: 'Cleaning' },
  { code: 'national', categorie: 'hopital', types: ['hopital'], statut: 'disponible', drapeau: 'national', nom: 'Tableau national', nom_en: 'National dashboard' },
  // Un seul module commun à tous les hôpitaux : arrivées depuis les CHSLD, accueil, hospitalisations et retours (moteur de coordination commun)
  { code: 'liaison_chsld', categorie: 'hopital', types: ['hopital'], statut: 'disponible', drapeau: 'liaison_chsld', nom: 'Hôpital et hébergement', nom_en: 'Hospital and residence',
    note: 'Arrivées depuis les CHSLD, accueil, hospitalisations et retours', dependances: ['admissions_hopital', 'transferts'] },
  // Préhospitalier (12 nov. 2026) : préalertes des ambulances, activé explicitement par hôpital depuis SH
  { code: 'liaison_secours', categorie: 'optionnel', types: ['hopital'], statut: 'disponible', drapeau: 'liaison_secours', nom: 'Secours 911 (préalertes et arrivées ambulancières)', nom_en: '911 emergency (pre-alerts and ambulance arrivals)',
    note: 'Préalertes des ambulances : arrivées prévues, accusés, préparation, confirmation du véhicule' },
  // Liaison Établissements (cahier 3) : demandes de transport ambulancier d'un établissement ou d'un hôpital, activées explicitement
  { code: 'transport_ambulancier', categorie: 'optionnel', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'transport_ambulancier', nom: 'Secours 911 (prise en charge ambulancière de l’établissement)', nom_en: '911 emergency (facility ambulance requests)',
    note: 'Demandes de transport vers une entreprise ambulancière, suivi des étapes ; référence du résident seulement' },
  // Organisations de secours : profils activés un par un (CCS, Ambulance) ; Urgences-santé = les deux
  { code: 'profil_ccs', categorie: 'secours', types: TYPES_SECOURS, statut: 'disponible', drapeau: 'ccs', nom: 'Profil CCS (répartition, vue régionale)', nom_en: 'CCS profile (dispatch, regional view)' },
  { code: 'profil_visites', categorie: 'secours', types: TYPES_SECOURS, statut: 'disponible', drapeau: 'visites', nom: 'Profil Visites (intervenants à domicile)', nom_en: 'Visits profile (home care workers)' },
  { code: 'profil_mah', categorie: 'secours', types: ['mecanisme_acces'], statut: 'disponible', drapeau: 'mah', nom: 'Profil MAH (évaluation, orientation, attribution des places)', nom_en: 'MAH profile (assessment, referral, placement)',
    note: 'Seul acteur autorisé à orienter et attribuer une place en CHSLD public ou conventionné, RI ou RTF ; intégration externe par connecteur', note_en: 'Only actor allowed to refer and assign a public or contracted LTC, RI or RTF place; external integration by connector' },
  { code: 'profil_ambulance', categorie: 'secours', types: TYPES_SECOURS, statut: 'disponible', drapeau: 'ambulance', nom: 'Profil Ambulance (unités, préalertes, transports)', nom_en: 'Ambulance profile (units, pre-alerts, transports)' },
  // CHSLD
  { code: 'residents', categorie: 'chsld', types: ['chsld'], statut: 'inclus', nom: 'Résidents et accueil', nom_en: 'Residents and admission', note: 'Dossier, contacts, autorisations, mouvements' },
  { code: 'chambres', categorie: 'chsld', types: ['chsld'], statut: 'inclus', nom: 'Chambres et lits', nom_en: 'Rooms and beds' },
  { code: 'demandes_hebergement', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'demandes_hebergement', nom: 'Demandes d’hébergement', nom_en: 'Placement requests', dependances: ['residents'] },
  { code: 'entretien_chsld', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'nettoyage', nom: 'Entretien et nettoyage', nom_en: 'Housekeeping and cleaning' },
  { code: 'taches', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'taches', nom: 'Personnel et tâches', nom_en: 'Staff and tasks' },
  { code: 'proches', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'proches', nom: 'Proches et communication', nom_en: 'Families and communication', dependances: ['residents'] },
  { code: 'hospitalisations', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'hospitalisations', nom: 'Hospitalisations et retours', nom_en: 'Hospital stays and returns', dependances: ['residents'] },
  { code: 'reseau_chsld', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'reseau_chsld', nom: 'Réseau inter-CHSLD', nom_en: 'Inter-CHSLD network', dependances: ['residents'] },
  // Optionnels, non implémentés : affichés, jamais activables
  // Optionnels : désactivés par défaut, activés seulement sur choix explicite (licence) ; démonstration et recette seulement
  { code: 'portail_proches', categorie: 'optionnel', types: ['chsld'], statut: 'disponible', drapeau: 'portail_proches', nom: 'Portail des proches (pilote)', nom_en: 'Family portal (pilot)', note: 'Invitation individuelle, révocable ; démonstration et recette', dependances: ['proches'] },
  { code: 'messagerie_securisee', categorie: 'optionnel', types: ['chsld'], statut: 'disponible', drapeau: 'portail_proches', nom: 'Messagerie sécurisée', nom_en: 'Secure messaging', note: 'Dans le portail des proches', dependances: ['portail_proches'] },
  { code: 'appels_video', categorie: 'optionnel', types: ['chsld'], statut: 'etude', nom: 'Appels audio et vidéo', nom_en: 'Audio and video calls', note: 'Étude seulement' },
  // Chantier « moteur commun + modules » (cahier v2, 19 nov. 2026) : affichés « Bientôt » jusqu'à leur livraison, jamais activables avant
  // Chrono universel (27 nov. 2026) : TOUS les types (hôpital, hébergement, secours) ; activé depuis SH, un seul moteur
  { code: 'chrono', categorie: 'optionnel', types: Object.keys(TYPES), statut: 'disponible', drapeau: 'chrono', nom: 'Chrono (temps opérationnels)', nom_en: 'Chrono (operational times)',
    // Activable seul (26 nov. 2026) : alimenté par Liaison Secours si elle est active, sinon par les logiciels externes autorisés (connecteur)
    note: 'Heures H11 à H15, chrono à la porte, rapport mensuel ; seul ou avec Secours 911', note_en: 'H11 to H15 times, door clock, monthly report; standalone or with 911 emergency' },
  { code: 'urgences_direct', categorie: 'optionnel', types: ['hopital', ...TYPES_SECOURS], statut: 'disponible', drapeau: 'urgences_direct', nom: 'Urgences en direct', nom_en: 'Live emergency status',
    note: 'État des urgences, fermetures planifiées, page publique sur consentement', note_en: 'Emergency status, planned closures, public page with consent' },
  { code: 'transferts_suivi', categorie: 'optionnel', types: ['hopital', ...TYPES_SECOURS], statut: 'disponible', drapeau: 'transferts_suivi', nom: 'Transferts (centrale et rapatriements)', nom_en: 'Transfers (hub and repatriation)',
    note: 'Fiche de transfert unique, centrale régionale, rapatriements proposés', note_en: 'Single transfer record, regional hub, proposed repatriations' },
  { code: 'transport_planifie', categorie: 'optionnel', types: ['hopital', 'chsld', ...TYPES_SECOURS], statut: 'disponible', drapeau: 'transport_planifie', nom: 'Transport non urgent', nom_en: 'Non-urgent transport',
    note: 'Réservation, plage confirmée, lit à libérer', note_en: 'Booking, confirmed time slot, bed to free' },
  { code: 'bourse_places', categorie: 'optionnel', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'bourse_places', nom: 'Bourse des places', nom_en: 'Placement exchange',
    note: 'Places libres et à venir, classement expliqué, lien invité', note_en: 'Free and upcoming places, explained ranking, guest link' },
  { code: 'donnees_regionales', categorie: 'optionnel', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'donnees_regionales', nom: 'Données et listes d’attente', nom_en: 'Data and waiting lists',
    note: 'Tableaux régionaux, petits nombres masqués, CSV', note_en: 'Regional dashboards, small counts masked, CSV' },
  { code: 'mode_crise', categorie: 'optionnel', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'mode_crise', nom: 'Mode crise (évacuation)', nom_en: 'Crisis mode (evacuation)',
    note: 'Places de la région, lieu proposé par résident, suivi', note_en: 'Regional places, proposed site per resident, tracking' },
  // DSN (27 nov. 2026, décision de Moustafa) : hôpitaux seulement ; jamais CHSLD, RPA ni autre type (le CHSLD reçoit le paquet de transition sans DSN)
  { code: 'dsn', categorie: 'optionnel', types: ['hopital'], statut: 'disponible', drapeau: 'dsn', nom: 'Dossier santé numérique (DSN)', nom_en: 'Electronic health record (EHR)',
    note: 'Dossier clinique : démonstration et recette seulement, patients synthétiques', note_en: 'Clinical record: demo and testing only, synthetic patients' },
  { code: 'formation', categorie: 'optionnel', types: ['hopital', 'chsld', ...Object.keys(TYPES).filter((t) => TYPES[t].famille === 'secours')], statut: 'disponible', drapeau: 'formation', nom: 'Formation', nom_en: 'Training',
    note: 'Parcours par rôle, capsules courtes, exercices et attestations', note_en: 'Role-based paths, short lessons, exercises and certificates' },
  { code: 'visites_confirmees', categorie: 'optionnel', types: ['chsld'], statut: 'disponible', drapeau: 'visites_confirmees', nom: 'Visites confirmées', nom_en: 'Confirmed visits',
    note: 'Visites prévues du CLSC ou du prestataire, arrivée et départ', note_en: 'Planned CLSC or provider visits, arrival and departure' },
  // Continuité des soins (cahier ultime du 4 déc. 2026) : milieux de vie (CHSLD, RPA, RI, RTF, MDA… = types locaux du moteur d'hébergement).
  // Actifs par défaut pour l'hébergement, désactivables un par un depuis SH (les données et historiques restent en base).
  { code: 'parcours_hospitaliers', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'parcours_hospitaliers', nom: 'Parcours hospitaliers et retours (autonome)', nom_en: 'Hospital pathways and returns (standalone)',
    note: 'Fonctionne même si l’hôpital n’utilise pas Arrimo : informations sourcées, fiche de liaison, tableau de préparation du retour', dependances: ['residents'],
    evenements: { sortants: ['TransferRequested', 'ResidentDeparted', 'HospitalArrivalConfirmed', 'HospitalAdmissionConfirmed', 'DischargeAnnounced', 'ReturnPreparationStarted', 'ResidentReturned', 'ServicesResumed', 'PathwayClosed'] } },
  { code: 'interventions', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'interventions', nom: 'Soins et interventions', nom_en: 'Care and interventions',
    note: 'Interventions internes et externes, récurrentes, confirmations, motifs de non-réalisation, actes réservés', dependances: ['residents'],
    evenements: { sortants: ['InterventionRequested', 'InterventionCompleted', 'InterventionNotDone'] } },
  { code: 'coordination_externe', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'coordination_externe', nom: 'Coordination externe (partenaires)', nom_en: 'External coordination (partners)',
    note: 'Demandes aux CLSC, agences, médecins, pharmacies, laboratoires, transporteurs ; disponibilités déclarées ou confirmées', dependances: ['interventions'] },
  { code: 'incidents', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'incidents', nom: 'Incidents et suivi', nom_en: 'Incidents and follow-up',
    note: 'Signalement rapide, responsable, actions, clôture ; ne remplace pas les registres réglementaires', evenements: { sortants: ['IncidentReported', 'IncidentClosed'] } },
  { code: 'passerelle', categorie: 'chsld', types: ['chsld'], statut: 'disponible', drapeau: 'passerelle', nom: 'Arrimo Passerelle (partenaires non connectés)', nom_en: 'Arrimo Gateway (non-connected partners)',
    note: 'Accès nominatif, temporaire, révocable et journalisé pour une demande précise', dependances: ['parcours_hospitaliers'] },
  { code: 'reseau_coordination', categorie: 'optionnel', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'reseau_coordination', nom: 'Arrimo Network (messagerie et réseaux)', nom_en: 'Arrimo Network (messaging and networks)',
    note: 'Messagerie interétablissements sous convention, annuaire régional, réconciliation des identités' },
  // Trajectoires interétablissements (5 déc. 2026) : changements de milieu de vie et admissions, circuit MAH ou admission directe
  { code: 'trajectoires', categorie: 'optionnel', types: ['hopital', 'chsld'], statut: 'disponible', drapeau: 'trajectoires', nom: 'Trajectoires interétablissements (admissions, changements de milieu, MAH)', nom_en: 'Inter-facility pathways (admissions, moves, MAH)',
    note: 'RPA, RI, RTF, CHSLD, hôpital : demande, évaluation, orientation, attente, place, préparation, transport, réception, admission ; une RPA n’attribue jamais une place publique',
    note_en: 'RPA, RI, RTF, LTC, hospital: request, assessment, referral, waiting, place, preparation, transport, reception, admission',
    evenements: { sortants: ['TrajectoryRequested', 'TrajectoryStepRecorded', 'TrajectoryPlaceConfirmed', 'TrajectoryDeparted', 'TrajectoryReceived', 'TrajectoryCompleted', 'TrajectoryRefused', 'TrajectoryCancelled', 'TrajectoryDelayed'] } },
  { code: 'eviter_transferts', categorie: 'optionnel', types: ['chsld'], statut: 'disponible', drapeau: 'eviter_transferts', nom: 'Secours 911 · préparation de l’intervention', nom_en: '911 emergency · call-out preparation',
    note: 'Liste de l’établissement et alternatives, dans Urgences → Secours 911 ; jamais une condition à l’appel au 911', note_en: 'Facility checklist and alternatives, in Emergency → 911 emergency; never a condition for calling 911' },
];
const MODULE = new Map(MODULES.map((m) => [m.code, m]));
/** Drapeaux opérationnels modifiables (etablissements.modules) pour un type. */
const drapeaux = (type) => [...new Set(MODULES.filter((m) => m.types.includes(type) && m.statut === 'disponible' && m.drapeau).map((m) => m.drapeau))];

function catalogue(type) {
  return MODULES.filter((m) => !type || m.types.includes(type));
}
function exigerTypeOperationnel(type) {
  if (estSecours(type)) throw new ErreurHttp(409, 'type_etablissement_non_disponible');
  const { ErreurHttp } = require('./db');
  if (!Object.hasOwn(TYPES, type)) throw new ErreurHttp(400, 'type_etablissement_invalide');
  if (TYPES[type].statut !== 'operationnel') throw new ErreurHttp(409, 'type_etablissement_non_disponible');
}
/**
 * Choix de modules (codes → booléen) en drapeaux etablissements.modules : seuls les modules disponibles du type sont acceptés ;
 * un module à venir, à l'étude ou d'un autre type est refusé ; les dépendances doivent être satisfaites.
 */
function drapeauxDepuisChoix(type, choix = {}) {
  const { ErreurHttp } = require('./db');
  const resultat = {};
  for (const [code, actif] of Object.entries(choix || {})) {
    const m = MODULE.get(code);
    if (!m || !m.types.includes(type) || typeof actif !== 'boolean') throw new ErreurHttp(400, 'module_invalide', { module: code });
    if (['a_venir', 'etude'].includes(m.statut) && actif) throw new ErreurHttp(409, 'module_non_disponible', { module: code });
    if (m.statut === 'inclus' && !actif) throw new ErreurHttp(409, 'module_inclus', { module: code });
    if (m.statut === 'disponible' && m.drapeau && m.categorie === 'optionnel') { if (actif) resultat[m.drapeau] = true; }
    else if (m.statut === 'disponible' && m.drapeau && !actif) resultat[m.drapeau] = false;
    for (const d of (actif ? m.dependances || [] : [])) if (choix[d] === false) throw new ErreurHttp(409, 'module_dependance', { module: code, dependance: d });
  }
  return resultat;
}
/** Le module est-il actif pour cet établissement ? (inclus : toujours ; disponible : sauf drapeau à false) */
function moduleActif(etab, code) {
  const m = MODULE.get(code);
  if (!m || !m.types.includes(etab.type_etablissement || 'hopital')) return false;
  if (m.statut === 'inclus') return true;
  if (m.statut !== 'disponible') return false;
  // Optionnel : actif seulement s'il a été choisi ; sinon : actif sauf désactivation explicite
  return m.categorie === 'optionnel' ? (etab.modules || {})[m.drapeau] === true : (etab.modules || {})[m.drapeau] !== false;
}

/* Configuration propre aux CHSLD, dérivée du profil pays : unités d'hébergement et références de résidents R-00000. */
const UNITES_CHSLD = [['HLD', 'Hébergement de longue durée', 'Long-term care'], ['PROT', 'Unité prothétique', 'Secure memory care unit'],
  ['TEMP', 'Hébergement temporaire', 'Respite and temporary care']];
async function configChsld(c, profilId) {
  const base = (await c.query('SELECT * FROM config_pays WHERE id = $1', [profilId])).rows[0];
  const code = `${base.code}-CHSLD`;
  const existe = (await c.query('SELECT id FROM config_pays WHERE code = $1', [code])).rows[0];
  if (existe) return existe.id;
  const id = (await c.query(`INSERT INTO config_pays (code, nom, rayon_km, horizon_h, nettoyage_cible_min, reservation_max_min, marge_conge_min, hors_service_max_h,
      confirmation_lit_validite_min, reference_regex, reference_exemple, transport_libelle, fuseau)
    SELECT $2, nom || ' · CHSLD', rayon_km, 24, nettoyage_cible_min, 7 * 24 * 60, marge_conge_min, hors_service_max_h, 24 * 60, '^R-[0-9]{5}$', 'R-00000', transport_libelle, fuseau
      FROM config_pays WHERE id = $1 RETURNING id`, [profilId, code])).rows[0].id;
  for (const [i, [cu, nom, nomEn]] of UNITES_CHSLD.entries()) {
    await c.query('INSERT INTO types_unite (config_id, code, nom, ordre, nom_en) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING', [id, cu, nom, i + 1, nomEn]);
  }
  return id;
}
/** Nom local d'un type (affichage seulement) : vide ou absent = aucun nom local. */
function libelleType(valeur) {
  const { ErreurHttp } = require('./db');
  if (valeur === undefined || valeur === null || valeur === '') return null;
  const s = String(valeur).trim();
  if (s.length < 2 || s.length > 80 || /[\u0000-\u001f\u007f]/.test(s)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type_libelle' });
  return s;
}
/**
 * Types locaux sur le modèle CHSLD (choisis dans SH) : même moteur et mêmes écrans, nom court propre.
 * Aucune fonction clinique n'est activée par défaut (clinique_fictive reste false, démonstration seulement).
 */
const TYPES_LOCAUX = {
  chsld_prive: { court: 'CHSLD', court_en: 'CHSLD' },
  rpa: { court: 'RPA', court_en: 'RPA' },
  ri: { court: 'RI', court_en: 'RI' },
  rtf: { court: 'RTF', court_en: 'RTF' },
  maison_aines: { court: 'maison des aînés', court_en: 'seniors’ home' },
  maison_retraite: { court: 'résidence', court_en: 'residence' },
  // Moteur commun, lot 0 (19 nov. 2026) : destinations élargies, même moteur d'hébergement
  soins_palliatifs: { court: 'maison de soins palliatifs', court_en: 'palliative care home' },
  hospitalisation_domicile: { court: 'HAD', court_en: 'hospital at home' },
  sante_mentale: { court: 'ressource en santé mentale', court_en: 'mental health resource' },
};
/** Code de type local reçu de SH ou de l'administration : vide = aucun. */
function codeTypeLocal(valeur) {
  const { ErreurHttp } = require('./db');
  if (valeur === undefined || valeur === null || valeur === '') return null;
  const s = String(valeur).trim();
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(s)) throw new ErreurHttp(400, 'parametre_invalide', { nom: 'type_local_code' });
  return s;
}
/** Nom court du type d'un établissement d'hébergement (« CHSLD », « RPA », « RI »…), dans la langue demandée. */
function nomCourt(etab, langue = 'fr') {
  const t = etab && TYPES_LOCAUX[etab.type_local_code];
  if (!t) return 'CHSLD';
  return langue === 'en' ? t.court_en : t.court;
}
/** Remplace « CHSLD » par le nom court de l'établissement dans un texte (aucun changement pour un CHSLD). */
function nommer(texte, etab, langue = 'fr') {
  const n = nomCourt(etab, langue);
  if (n === 'CHSLD' || typeof texte !== 'string') return texte;
  if (langue === 'en') return texte.replace(/\bCHSLD\b/g, n);
  // Tous ces types sont féminins en français (résidence, ressource, maison) : « au CHSLD » devient « à la RPA »
  return texte.replace(/\b(au|du|le|Le|un|Un|ce|Ce|Au|Du) CHSLD\b/g, (m, d) => `${({ au: 'à la', Au: 'À la', du: 'de la', Du: 'De la', le: 'la', Le: 'La', un: 'une', Un: 'Une', ce: 'cette', Ce: 'Cette' })[d]} ${n}`).replace(/\bCHSLD\b/g, n);
}
/** Drapeaux des modules optionnels (désactivés par défaut). */
const drapeauxOptionnels = (type) => [...new Set(MODULES.filter((m) => m.types.includes(type) && m.categorie === 'optionnel' && m.statut === 'disponible' && m.drapeau).map((m) => m.drapeau))];
module.exports = { TYPES_SECOURS, estSecours, TYPES_LOCAUX, codeTypeLocal, nomCourt, nommer, libelleType, drapeauxOptionnels, TYPES, TYPES_OPERATIONNELS, MODULES, catalogue, drapeaux, exigerTypeOperationnel, drapeauxDepuisChoix, moduleActif, configChsld, UNITES_CHSLD };
