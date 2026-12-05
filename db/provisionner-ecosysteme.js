'use strict';
/**
 * Écosystème de démonstration « continuité des soins » (demande du 5 déc. 2026) — données FICTIVES, environnement de démonstration seulement.
 * Source unique partagée par la console SH (création des fiches, modules, structure et comptes par les API de SH) et par l'environnement
 * (src/demo-ecosysteme.js : comptes des organisations partenaires, réseau, conventions, groupe et données du quotidien).
 * Rien n'est supprimé ni reconstruit : les établissements existants sont repris (fiche en implantation) ou complétés (comptes ajoutés).
 */

// Profils du registre (src/registre-modules.js, famille hébergement) : chaque compte ne voit que les modules de son métier.
const C = {
  direction: (nom = 'Direction') => [nom, 'direction', 'admin_etab', 'direction_coordination'],
  coordination: (nom = 'Coordination des soins') => [nom, 'coordination', 'coordonnateur', 'coordination_unite'],
  infirmiere: (nom = 'Infirmière') => [nom, 'infirmiere', 'equipe_soins', 'infirmier'],
  prepose: (nom = 'Préposé aux bénéficiaires') => [nom, 'prepose', 'equipe_soins', 'prepose'],
  entretien: (nom = 'Entretien') => [nom, 'entretien', 'entretien', 'entretien'],
};

// Milieux de vie (modèle CHSLD, type local choisi dans le catalogue SH). `reprise` : fiche SH déjà créée (implantation), complétée sans rien supprimer.
const MILIEUX = [
  { code: 'RPA-JAR', nom: 'Résidence Les Jardins (RPA avec soins, fictive)', ville: 'Val-des-Pins', latitude: 45.398, longitude: -71.921, prefixe: 'JAR', courriel: 'jardins',
    domaine: 'rpa.example.invalid', type_local: 'rpa', profil: 'rpa_soins', residents: 22,
    unites: [['Pavillon des Jardins', 'HLD', 16, 2], ['Unité de soins Les Jardins', 'HLD', 8, 0]],
    comptes: [C.direction(), C.coordination(), C.infirmiere('Infirmière de l’unité de soins'), C.prepose('Préposée aux bénéficiaires'), C.entretien()] },
  { code: 'RI-RUIS', nom: 'RI du Ruisseau (fictive)', ville: 'Val-des-Pins', latitude: 45.35, longitude: -71.95, prefixe: 'RUI', courriel: 'ruisseau', reprise: true,
    domaine: 'ri.example.invalid', type_local: 'ri', profil: 'ri_rtf', residents: 10,
    unites: [['Résidence du Ruisseau', 'HLD', 10, 1]],
    comptes: [C.direction('Responsable de la ressource'), C.coordination('Coordination de l’accompagnement'), C.infirmiere('Infirmière de liaison'), C.prepose('Intervenante d’accompagnement'), C.entretien()] },
  { code: 'RTF-LEM', nom: 'RTF Famille Lemay (fictive)', ville: 'Mont-Clair', latitude: 45.301, longitude: -72.118, prefixe: 'LEM', courriel: 'lemay',
    domaine: 'rtf.example.invalid', type_local: 'rtf', profil: 'ri_rtf', residents: 5,
    // Tâches demandées pour la RTF (5 déc. 2026) : réactivées pour cette fiche seulement ; le type local « rtf » du catalogue SH reste inchangé
    modules: { taches: true },
    unites: [['Maison Lemay', 'HLD', 5, 0]],
    comptes: [C.direction('Responsable de la famille d’accueil'), C.coordination('Coordination (répondante de la ressource)'), C.prepose('Accompagnatrice')] },
];
// RPA existante (Résidence des Tilleuls, sans unité de soins) : comptes ajoutés seulement (structure et résidents conservés).
const COMPLEMENTS = [
  { code: 'RPA-TIL', nom: 'Résidence des Tilleuls (fictive)', courriel: 'tilleuls', domaine: 'rpa.example.invalid',
    comptes: [C.prepose('Préposé aux résidents'), C.entretien()] },
];

// Organisations partenaires (type SH « prestataire de soins » : profil Visites ; comptes d'intervenants de l'organisation).
const PRESTATAIRES = [
  { code: 'DEMO-CLSC', nom: 'CLSC de démonstration', ville: 'Val-des-Pins', latitude: 45.39, longitude: -71.9, existant: true, domaine: 'clsc.example.invalid',
    comptes: [['Coordonnatrice du soutien à domicile (CLSC)', 'coordination.clsc'], ['Infirmière du CLSC', 'infirmiere.clsc'], ['Auxiliaire aux services de santé et sociaux (CLSC)', 'auxiliaire.clsc']] },
  { code: 'DEMO-SAD', nom: 'Soutien à domicile Les Mains Tendues (fictive)', ville: 'Mont-Clair', latitude: 45.29, longitude: -72.13, domaine: 'sad.example.invalid',
    comptes: [['Coordonnatrice des visites (soutien à domicile)', 'coordination.sad'], ['Préposée d’aide à domicile', 'prepose.sad']] },
  { code: 'DEMO-AGI', nom: 'Agence de soins infirmiers Boréal (fictive)', ville: 'Val-des-Pins', latitude: 45.41, longitude: -71.88, domaine: 'agence.example.invalid',
    comptes: [['Coordonnatrice des missions (agence)', 'coordination.agence'], ['Infirmière d’agence', 'infirmiere.agence']] },
  // Mécanisme d'accès à l'hébergement (5 déc. 2026) : type SH « mecanisme_acces », profil MAH ; seul acteur qui attribue une place publique
  { code: 'DEMO-MAH', nom: 'Mécanisme d’accès à l’hébergement de démonstration (fictif)', ville: 'Val-des-Pins', latitude: 45.4, longitude: -71.91, domaine: 'mah.example.invalid',
    type: 'mecanisme_acces', licence: 'mah', comptes: [['Agente d’orientation (MAH)', 'orientation.mah'], ['Évaluatrice (MAH)', 'evaluation.mah']] },
];
const courrielPrestataire = (p, cle) => `${cle}@${p.domaine}`;

// Licences souscrites dans SH (codes réels du catalogue ; dépendances ajoutées automatiquement par la console SH).
// Équivalences : Usagers → residents ; Admissions et chambres → residents (sous-module Admissions) + chambres ; Retour hospitalier / Transferts et retours →
// hospitalisations + parcours_hospitaliers (le transfert entre CHSLD et les demandes d'hébergement restent coupés par les types locaux RPA/RI/RTF) ; Tâches et transmissions → taches ; Rendez-vous → visites_confirmees
// (l'Agenda est inclus) ; Demandes de services → interventions + coordination_externe ; Transport → transport_planifie + transport_ambulancier ;
// Network → reseau_coordination ; OG, Sillage et Vigilance sont des services inclus (aucune licence).
const LICENCES = {
  rpa_soins: ['residents', 'chambres', 'taches', 'entretien_chsld', 'hospitalisations', 'interventions', 'coordination_externe', 'incidents',
    'parcours_hospitaliers', 'passerelle', 'reseau_coordination', 'chrono', 'transport_planifie', 'transport_ambulancier', 'visites_confirmees'],
  ri_rtf: ['residents', 'chambres', 'taches', 'hospitalisations', 'interventions', 'coordination_externe', 'incidents', 'parcours_hospitaliers', 'passerelle',
    'reseau_coordination', 'chrono', 'visites_confirmees', 'transport_planifie'],
  // Prestataire : profil Visites (demandes, missions, confirmations, rapport) et Chrono ; Network = adhésion au réseau régional (configurée dans SH)
  prestataire: ['profil_visites', 'chrono'],
  mah: ['profil_mah'],
};
LICENCES.rpa_soins.push('trajectoires'); LICENCES.ri_rtf.push('trajectoires');
// Trajectoires interétablissements (5 déc. 2026) : module souscrit dans SH pour ces fiches (milieux de vie et hôpitaux partenaires)
const TRAJECTOIRES_SH = ['RPA-JAR', 'RI-RUIS', 'RTF-LEM', 'RPA-TIL', 'CHSLD-ERA', 'CHSLD-STL', 'HX', 'HY'];
// Modules optionnels ajoutés (jamais retirés) aux établissements existants reliés au réseau
const AJOUTS_EXISTANTS = { 'RPA-TIL': ['reseau_coordination', 'visites_confirmees', 'transport_planifie', 'chrono'], HX: ['reseau_coordination'], HY: ['reseau_coordination'] };

const RESEAU = { code: 'RES-REG-DEMO', nom: 'Réseau régional de démonstration (fictif)', type: 'regional' };
const GROUPE = { code: 'GRP-DEMO-C', nom: 'Groupe Continuité de démonstration C (fictif)', membres: ['RPA-JAR', 'RI-RUIS', 'RTF-LEM'] };
const HOPITAUX_PARTENAIRES = ['HX', 'HY'];
const MILIEUX_RESEAU = ['CHSLD-ERA', 'CHSLD-STL', 'RPA-TIL', ...MILIEUX.map((m) => m.code)];

module.exports = { TRAJECTOIRES_SH, MILIEUX, COMPLEMENTS, PRESTATAIRES, LICENCES, AJOUTS_EXISTANTS, RESEAU, GROUPE, HOPITAUX_PARTENAIRES, MILIEUX_RESEAU, courrielPrestataire };
