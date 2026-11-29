/* Arrimo Secours : écran embarqué des ambulances (paramédics, superviseurs) et écran des CCS (répartiteurs).
   L'ambulance informe ; l'hôpital se prépare ; les professionnels décident. Aucune identité, aucun texte libre :
   priorité et catégorie en listes fermées. Coupure réseau : la préalerte est gardée sur l'appareil et renvoyée
   avec la même clé d'envoi (jamais de doublon). La position est facultative et partagée seulement sur demande. */
(() => {
  const TXT = {
    fr: {
      titre_amb: 'Arrimo Ambulance', titre_ccs: 'Arrimo CCS', sortir: 'Se déconnecter', en_ligne: 'En ligne', hors_ligne: 'Hors ligne', attente: 'Envoi en attente : {n}',
      unite: 'Unité', aucune_unite: 'Aucune unité active pour votre organisation.', nouvelle: 'Nouvelle préalerte', destination: 'Hôpital destinataire (décidé par l’équipe et les protocoles)',
      priorite: 'Priorité', categorie: 'Catégorie d’intervention', delai: 'Arrivée prévue dans (minutes)', envoyer: 'Transmettre la préalerte', choisir: 'Choisissez l’hôpital, la priorité et la catégorie.',
      en_cours: 'Préalerte en cours', vers: 'Vers {dest}', arrivee_prevue: 'Arrivée prévue', dans: 'dans {n} min', depassee: 'heure dépassée', non_transmise: 'heure non transmise',
      retard: 'Signaler un retard', plus5: '+5 min', plus10: '+10 min', changer_prio: 'Changer la priorité', changer_dest: 'Changer de destination', arrivee: 'Signaler l’arrivée',
      arrivee_signalee: 'Arrivée signalée : l’hôpital confirme le véhicule.', annuler: 'Annuler la préalerte', confirmer_annuler: 'Annuler cette préalerte ? L’hôpital sera informé.',
      confirmer_dest: 'Transmettre la préalerte à {dest} ? L’ancienne est conservée et l’hôpital précédent est informé.',
      e_envoyee: 'Transmise', e_recue: 'Reçue par l’hôpital', e_consultee: 'Consultée', e_prise_en_compte: 'Prise en compte', e_preparation: 'Préparation', e_preparation_terminee: 'Prête', e_arrivee: 'Arrivée confirmée',
      s_envoyee: 'transmise, réception non confirmée', s_recue: 'reçue par l’écran de l’hôpital', s_consultee: 'consultée', s_prise_en_compte: 'prise en compte', s_preparation: 'préparation en cours',
      s_preparation_terminee: 'préparation terminée', s_arrivee: 'arrivée confirmée', s_cloturee: 'remise confirmée, clôturée', s_annulee: 'annulée', s_remplacee: 'remplacée (destination modifiée)',
      urgences: 'Urgences de la région', declare: 'Déclaré : {statut}, il y a {age} min', ancien: 'donnée ancienne',
      st: { ouvert: 'ouverte', capacite_limitee: 'capacité limitée', saturation: 'saturation', delestage: 'délestage', fermee_temporairement: 'fermée temporairement' }, ecartee: 'Écartée : fermée temporairement{reouv}', ecartee_service: 'Écartée pour cette catégorie : service fermé', reouv: ' (réouverture {heure})', vol_oiseau: '{km} km à vol d’oiseau', civieres: '{n} civières libres', civiere1: '{n} civière libre', sans_donnee: 'aucune donnée d’urgence',
      position: 'Partager la position de l’unité', position_aide: 'Facultatif : améliore l’heure d’arrivée vue par l’hôpital. Conservée 24 h au plus.', position_on: 'Position partagée',
      position_refus: 'Position non disponible sur cet appareil.', sans_position_court: 'position inconnue', historique: 'Dernières 24 heures', aucune: 'Aucune préalerte.', organisation: 'Préalertes de l’organisation',
      ccs_en_cours: 'Ambulances annoncées dans la région', carte: 'Carte régionale', alertes: 'Alertes de saturation', aucune_alerte: 'Aucune saturation déclarée ou mesurée.',
      alerte_niveau: 'urgence saturée (civières)', alerte_declare: 'déclaration « {statut} » il y a {age} min', ccs_aide: 'Consultation seulement : votre système de répartition reste la référence.',
      gardee: 'Réseau indisponible : préalerte gardée sur l’appareil, elle sera transmise automatiquement.', transmise: 'Préalerte transmise.', fait: 'Enregistré.',
      og_titre: 'OG, votre assistant Arrimo', og_aide: 'OG suit les préalertes et l’état des urgences ; il ne décide ni de la destination ni de la priorité.', og_question: 'Posez une question à OG',
      og_envoyer: 'Demander', og_q_reception: 'L’hôpital a-t-il confirmé la réception ?', og_q_manque: 'Que manque-t-il à ma préalerte ?', og_q_urgences: 'État des urgences de la région',
      og_q_en_cours: 'Préalertes en cours', og_q_ccs_route: 'Quelles ambulances sont en route ?', og_q_ccs_attente: 'Quelles préalertes ne sont pas encore prises en compte ?',
      transports: 'Demandes de transport des établissements', tr_aide: 'Référence du résident et informations de transport seulement ; le départ et l’arrivée restent confirmés par les établissements.',
      tr_de: 'De {origine}', tr_vers: 'vers {dest}', tr_heure: 'souhaité à {heure}', tr_accepter: 'Accepter avec l’unité {unite}', tr_refuser: 'Refuser', tr_en_route: 'En route vers le départ',
      tr_pris_en_charge: 'Résident pris en charge', tr_partir_destination: 'Confirmer le départ vers la destination', tr_confirmer_partir_destination: 'Confirmer le départ réel ?', tr_arrivee: 'Arrivé à destination', tr_confirmer_refus: 'Refuser cette demande ? L’établissement choisira une autre entreprise.', tr_aucune: 'Aucune demande de transport.',
      og_q_transports: 'Demandes des établissements', tr_prealerte: 'Transmettre la préalerte à {dest}', depuis_transport: 'Préalerte du transport {numero} (résident {ref})',
      trs: { demandee: 'à accepter', acceptee: 'acceptée', en_route: 'en route', pris_en_charge: 'résident pris en charge', arrivee: 'arrivée', refusee: 'refusée', annulee: 'annulée par l’établissement' },
      acc: { fauteuil: 'fauteuil roulant', deambulateur: 'déambulateur', leve_personne: 'lève-personne', lit_electrique: 'lit électrique', malentendant: 'malentendant', malvoyant: 'malvoyant' },
      accompagnateur: 'accompagnateur', langue: 'langue : {l}',
      vehicule: 'État du véhicule', vehicule_aide: 'Un geste suffit ; le CCS le voit. Il passe seul à « Transport du patient » à l’envoi d’une préalerte et à « À l’hôpital » à l’arrivée confirmée.',
      vehicules: 'Véhicules de la région', vehicules_aide: 'Arrimo transmet, le CCS décide : proposez une mission à une unité disponible, l’équipage accepte ou refuse. Votre système de répartition reste la référence.',
      aucun_vehicule: 'Aucun véhicule.', non_declare: 'état non déclaré', maj: 'mis à jour à {heure}', maj_auto: 'automatique', sans_position: 'position non partagée',
      ev: { disponible: 'Disponible', en_route: 'En route', sur_place: 'Sur place', transport_hopital: 'Transport du patient', a_l_hopital: 'À destination', en_preparation: 'En préparation', desinfection: 'Désinfection', hors_service: 'Hors service' },
      fl_cat: { disponibles: 'Disponibles', en_intervention: 'En intervention', en_transport: 'En transport', a_l_hopital: 'À l’hôpital', en_preparation: 'En préparation', indisponibles: 'Indisponibles', sans_etat: 'Sans état déclaré' }, fl_resume: 'Flotte',
      carte_amb: 'Urgences proches et trajet', classees: 'Urgences classées', classees_aide: 'Depuis {depart} · position {heure}. Tri : disponibilité, puis temps de route.',
      c_urgence: 'Urgence', c_temps: 'Temps de route', c_dist: 'Distance', c_taux_civieres: 'Occupation des civières', c_attente_chrono: 'Ambulances à la porte', c_civ: 'Civières libres', c_statut: 'Statut', c_services: 'Services ouverts',
      og_meilleur: 'OG : meilleur choix', og_phrase: 'OG propose {nom} : {temps}, {civ} civières libres{services}. Information seulement : la destination reste décidée par l’équipage et les protocoles.',
      vol: 'à vol d’oiseau', inconnu: 'inconnu', rang: ['Ouverte', 'Capacité limitée', 'Saturée', 'Inconnue'], sv_court: { urgence_generale: 'Gén.', cardiologie: 'Cardio', neurologie: 'AVC', traumatologie: 'Trauma' },
      capacites_sans_position: 'Capacités régionales affichées. Partagez une position ou sélectionnez un lieu de départ pour calculer les trajets.', sans_position: 'Position inconnue : touchez « Actualiser la position ».', actualiser: 'Actualiser la position', position_prise: 'Position transmise à {heure}.', voir_carte: 'Voir sur la carte',
      position_regle: 'Position prise par le téléphone à chaque changement d’état, à l’envoi de la préalerte, sur « Actualiser », environ chaque minute pendant le transport et toutes les 2 minutes en « Disponible » (jamais hors service) ; conservée 24 h.',
      cf: { en_attente: 'En attente de l’hôpital', acceptee: 'Accepté, on vous attend', sans_reponse: 'Sans réponse : acceptée, poursuite', avertie: 'Priorité immédiate : hôpital averti', reorientee: 'Réorienté' },
      motif: { delestage: 'délestage', scanner_indisponible: 'scanner indisponible', service_ferme: 'service fermé', autre: 'autre' },
      res: { reservee: 'civière {c} réservée', sans_civiere: 'aucune civière libre', installee: 'patient installé sur {c}', liberee: 'réservation libérée' },
      og_autre: 'OG propose {nom} : {temps}, {civ} civières libres. Décision de l’équipage et des protocoles.', transmettre_a: 'Transmettre la préalerte à {nom}',
      unite_occupee: 'préalerte {numero} en cours vers {dest}', fermer: 'Fermer', demander_civ: 'Demander une civière', demande_titre: 'Demande de réservation de civière · {nom}', demande_aide: 'Patient qui arrive : profil minimal, aucun nom. L’hôpital confirme en un clic ; sans réponse en {n} s, la demande est acceptée.',
      unite_transport: 'Unité qui transporte', profil: 'Profil (fictif, démonstration seulement)', tranche: 'Tranche d’âge', sexe: 'Sexe', signes: 'Signes principaux (4 au plus)',
      sexes: { F: 'Femme', M: 'Homme', X: 'Autre' }, envoyer_demande: 'Envoyer la demande', demande_envoyee: 'Demande envoyée à l’hôpital.',
      sg: { douleur_thoracique: 'Douleur thoracique', difficulte_respiratoire: 'Difficulté respiratoire', deficit_neurologique: 'Déficit neurologique', alteration_conscience: 'Altération de la conscience', chute: 'Chute', traumatisme: 'Traumatisme', saignement: 'Saignement', fievre: 'Fièvre', douleur_abdominale: 'Douleur abdominale', autre: 'Autre' },
      classees_aide_lieu: 'Depuis {depart}. Tri : disponibilité, puis temps de route.',
      tp_motif: 'Transport non urgent : {m}', tp_m: { retour_domicile: 'retour à domicile', transfert_stable: 'transfert stable', depart_nsa: 'départ NSA', retour_chsld: 'retour en résidence' },
      tp_plage: 'plage demandée {d}-{f}', tp_plage_conf: 'plage confirmée {d}-{f}', tp_v: { ambulance: 'ambulance', transport_adapte: 'transport adapté', autre: 'autre véhicule' },
      o_chrono: 'Chrono', ch_titre: 'Chrono · temps à l’urgence', ch_seuil_actif: 'Passages au seuil Chrono', ch_filtre_vehicule: 'Véhicule', ch_filtre_organisation: 'Entreprise', ch_filtre_etablissement: 'Établissement', ch_filtre_periode: 'Passages terminés depuis', ch_periode: '{n} heures', ch_filtrer: 'Filtrer', ch_intro: 'Mêmes heures que l’urgence : arrivée (H11), triage (H12, H13), civière libérée (H14), départ (H15). Chiffres indicatifs ; aucune prime ni pénalité.',
      qp: 'quote-part : reçues {r} + attendues {a} / {v} par {p} min ({f}) · marge non renseignée', cv_titre: 'Couverture ambulancière — {region}', cv_etat: 'Disponibles : {d} · engagées : {g} · à l’hôpital : {i} · indisponibles : {h} · sans état : {x} · unités : {n} · à la porte (Chrono) : {p}', cv_sans_seuil: 'Aucun seuil de simulation configuré : aucune rupture n’est calculée.', cv_seuil: 'Seuil de simulation : unités disponibles inférieures ou égales à {s}.', cv_rupture: 'Rupture de couverture (simulation) depuis {min} min : disponibles au minimum {d}, immobilisées jusqu’à {i}.', cv_cause: 'Cause', cv_mesure: 'Mesure décidée', cv_historique: 'Ruptures closes sur 30 jours : {n}.',
      cv_causes: { inconnue: 'Inconnue', immobilisations_hospitalieres: 'Immobilisations hospitalières', interventions_multiples: 'Interventions multiples', vehicules_hors_service: 'Véhicules hors service', autre_documentee: 'Autre cause documentée' },
      cv_mesures: { aucune: 'Aucune', renfort_demande: 'Renfort demandé', redistribution_decidee: 'Redistribution décidée', contingence_autorite: 'Contingence activée par l’autorité', autre_documentee: 'Autre mesure documentée' },
      qp_aucune: 'quote-part : non renseignée', qp_saisir: 'Saisir la quote-part fixée par l’autorité', qp_valeur: 'Ambulances', qp_periode: 'Période (min)', qp_autorite: 'Autorité', qp_fiabilite: 'Fiabilité', qp_enregistrer: 'Enregistrer', qp_regle: 'Chaque saisie est conservée dans l’historique. Aucune marge n’est calculée ; la quote-part ne décide d’aucune destination.', qp_fiab: { confirmee_autorite: 'confirmée par l’autorité', declaree: 'déclarée', a_verifier: 'à vérifier' }, flux_annoncees: 'annoncées : {n}', flux_porte: 'à la porte : {n}', flux_mediane: 'porte : médiane {n} min sur 24 h (mesures : {m})', flux_mediane_aucune: 'porte : aucune mesure sur 24 h', ch_porte: 'À la porte', ch_route: 'En route', ch_termines: 'Passages terminés', ch_planifies: 'Durées des transports planifiés', ch_planifies_note: 'Transports actifs et récents. Tiret : événement nécessaire manquant ou incohérent.', ch_delais: { reponse: 'Réponse', mobilisation: 'Mobilisation', vers_prise_en_charge: 'Vers le départ', attente_prise_en_charge: 'Attente au départ', trajet_patient: 'Trajet patient', attente_remise: 'Attente de remise', remise_en_condition: 'Remise en condition', engagement: 'Engagement' }, ch_aucun: 'Aucun passage.', ch_min: '{n} min à la porte', ch_niveaux: { vert: 'Sous le seuil', orange: 'Surveillance', rouge: 'Seuil atteint', critique: 'Critique : cible totale dépassée' }, ch_depart: 'Départ de l’hôpital',
      ch_H11: 'Arrivée', ch_H12: 'Début triage', ch_H13: 'Fin triage', ch_H14: 'Civière libérée', ch_H15: 'Départ', ch_corrigee: 'corrigée', ch_total: 'total {n} min', ch_inactif: 'Aucun hôpital de votre secteur n’utilise encore le Chrono.',
      o_regional: 'Vue régionale', o_appels: 'Appels simulés', appels_demo_info: 'Appels fictifs pour la démonstration.', appels_demo_malaise: 'Malaise simulé', appels_demo_chute: 'Chute simulée', appels_demo_attente: 'À affecter', appels_demo_affecter: 'Affecter le véhicule', appels_demo_aucun: 'Aucun appel simulé.', o_flotte: 'Flotte', o_prealertes: 'Préalertes', o_demandes: 'Demandes des établissements', o_historique: 'Historique', o_og: 'OG', o_mission: 'Mission', cg_titre: 'Chrono', cg_aucune: 'Aucune mission en cours pour ce véhicule.', cg_avant_arrivee: 'avant l’arrivée', cg_sur_place: 'sur place', cg_sans_eta: 'depuis l’envoi (arrivée estimée indisponible)', cg_depuis_etape: 'depuis : {e}', cg_en_attente: 'en attente', cg_transport: 'Transport', cg_ambulance: 'Ambulance', cg_vers: 'Vers', cg_categorie: 'Catégorie', cg_distance: 'Distance restante', cg_depasse: 'après l’arrivée estimée (retard)', cg_preparation: 'Préparation', cg_t5: 'Objectif de préparation T−5', cg_t5_passe: 'objectif T−5 dépassé', cg_detail: 'Détail des passages à l’urgence (H11 à H15)', cg_envoyee: 'Préalerte envoyée', cg_recue: 'Reçue par l’hôpital', cg_arrivee: 'Arrivée', cg_remise: 'Patient remis', cg_acceptee: 'Mission acceptée', cg_en_route: 'En route', cg_sur_place_dep: 'Sur place (départ)', cg_prise: 'Prise en charge', cg_liberee: 'Ambulance libérée', o_missions: 'Missions', o_capacites: 'Capacités', flotte_details: 'Flotte ambulancière ({n} véhicules)', k_coordonner: 'Missions à coordonner', k_en_cours: 'Missions en cours', k_retards_intervention: 'Retards à traiter', barre_bas: 'OG et apparence', autres_missions: 'Autres missions de l’unité', autres_dest: 'Autres hôpitaux ({n})', gps_actif: 'GPS actif : l’arrivée estimée sera calculée automatiquement.', gps_indispo: 'GPS indisponible : indiquez une estimation manuelle.', estim_manuelle: 'Estimation manuelle de secours (minutes)', estim_manuelle_note: 'À utiliser seulement si le GPS ne transmet plus.', recherche_hist: 'Rechercher un numéro de mission ou de transport', hist_resultats: '{n} résultat(s)', hist_derniers: '{n} plus récentes sur {total} ; tapez un numéro pour chercher', o_urgences: 'Urgences classées', o_transports: 'Transports',
      k_affecter: 'Missions à affecter', k_attente: 'Interventions en attente', k_pression: 'Établissements sous pression', k_destination: 'Ambulances à destination',
      ma_titre: 'Mission active', ma_aucune: 'Aucune mission active pour ce véhicule.', ma_suivante: 'Prochaine action', ma_origine: 'Origine', ma_dest: 'Destination', ma_depart: 'Départ', ma_eta: 'Arrivée estimée', ma_ecoule: 'Temps écoulé', ma_pa: 'Préalerte', ma_detail: 'Détails et autres actions', ma_non_envoyee: 'non envoyée', ma_min: '{n} min',
      ma_a: { accepter: 'Accepter la mission', en_route: 'Partir vers la prise en charge', sur_place: 'Confirmer l’arrivée sur place', pris_en_charge: 'Confirmer la prise en charge', partir_destination: 'Partir vers la destination', arrivee: 'Signaler l’arrivée', remis: 'Confirmer la remise', terminer: 'Terminer la mission' },
      ma_armer: 'Confirmer : {a}', vehicule_manuel: 'Changer l’état manuellement', fl_tous: 'Tous', fl_engages: 'Engagés', fl_org: 'Organisation', fl_maj: 'Actualisé', fl_engagement: 'Engagement', fl_chercher: 'Filtrer la flotte', mi_choisir_motif: 'Motif du refus',
      gravites: { moderee: 'modérée', elevee: 'élevée', critique: 'critique' }, fv_mission: 'Mission active', fv_aucune: 'Aucune mission active.', cr_plus: 'Détails',
      k_dispo: 'Véhicules disponibles', k_retards: 'Prises en charge en retard', k_incidents: 'Incidents en cours', k_frais: 'Données actualisées à {h} (mise à jour en direct).', rm_titre: 'Mes missions', rm_organisation: 'Missions de l’organisation', rm_toutes: 'Toutes', rm_tableau: 'Vue tableau des transferts', flotte_fiche: 'Fiche du véhicule', flotte_etats: 'Historique des états', flotte_position: 'Dernière position partagée', fermer_fiche: 'Fermer', rm_programmees: 'Programmées', rm_refusees: 'Refusées', rm_annulees: 'Annulées', rm_remise: 'À remettre ou à clôturer', rm_motif: 'Motif du refus', rm_choisir_motif: 'Choisir le motif', rm_vehicule: 'Véhicule de la mission', rm_affecter: 'Affecter le véhicule', rm_replanifier: 'Modifier les horaires', rm_debut: 'Début de plage', rm_fin: 'Fin de plage', rm_accepter: 'Accepter', rm_aucune_unite: 'Aucun véhicule', rm_hors_territoire: 'Hors territoire', rm_autre: 'Autre motif', rm_a_accepter: 'À accepter', rm_acceptees: 'Acceptées', rm_en_cours: 'En cours', rm_terminees: 'Terminées aujourd’hui', rm_retards: 'En retard', rm_incidents: 'Incidents',
      tr_sur_place: 'Sur place au départ', tr_remis: 'Patient remis à la destination', tr_terminer: 'Mission terminée', tr_incident: 'Signaler un incident', tr_incident_motif: 'Motif de l’incident', tr_confirmer_sur_place: 'Confirmer : sur place', tr_confirmer_remis: 'Confirmer : patient remis', tr_confirmer_terminer: 'Confirmer : mission terminée', tr_fait_sur_place: 'sur place', tr_fait_pris: 'pris en charge', tr_fait_arrivee: 'arrivé', tr_fait_remis: 'remis', tr_fait_terminee: 'terminé', tr_incident_le: 'Incident signalé à {h}',
      pa_eta: 'Arrivée estimée', pa_eta_inconnue: 'ETA indisponible', pa_envoyer: 'Préalerte d’arrivée à {dest}', pa_maj: 'Mettre à jour la préalerte', pa_envoyee: 'Préalerte d’arrivée envoyée : la destination prépare l’accueil.', pa_etat: 'Préalerte envoyée à {h} · arrivée estimée : {eta}', pa_recue: 'reçue par la destination', pa_attente: 'accusé de réception attendu', tr_confirmer_pris_en_charge: 'Confirmer : résident à bord', tr_confirmer_arrivee: 'Confirmer l’arrivée à {dest}',
      cr_titre: 'Évacuation {numero} · {lieu}', cr_sim: 'SIMULATION', cr_detail: '{motif} · gravité {gravite} · {n} résidents ({a} à placer)', cr_point: 'Point de rassemblement : {p}', cr_accuser: 'Accuser réception', cr_accepter: 'Accepter la mission', cr_refuser: 'Refuser', cr_affecter: 'Affecter ce véhicule', cr_eta: 'Arrivée estimée (min)', cr_unite: 'Véhicule', cr_st_envoyee: 'Alerte envoyée', cr_st_recue: 'Alerte reçue', cr_st_acceptee: 'Mission acceptée', cr_st_vehicule_affecte: 'Véhicule affecté', cr_st_refusee: 'Refusée', cr_st_escaladee: 'Sans réponse : escaladée', cr_note: 'L’affectation reste une décision du répartiteur compétent ; en danger immédiat, les appels d’urgence officiels restent prioritaires.',
      profil_ccs: 'Profil CCS', profil_amb: 'Profil Ambulance', role_repartiteur: 'Répartiteur', role_paramedic: 'Paramédic', role_superviseur_secours: 'Superviseur', fictif: 'Données fictives',
      theme_clair: 'Clair', theme_sombre: 'Sombre', theme_automatique: 'Auto', theme_aide: 'Apparence : clair, sombre ou automatique (selon l’appareil)',
      ccs_consult: 'Aide à la coordination.', ccs_consult_suite: 'Votre système de répartition reste la référence. Arrimo propose une mission ; l’équipage accepte ou refuse et le répartiteur décide.', depuis_attente: 'Depuis (en attendant la position de l’unité)', k_urgences: 'urgences de la région', k_sat: 'aucune urgence saturée', k_sat_noms: 'en saturation ({noms})', k_civ: 'civières libres au total',
      k_mission: 'ambulances en mission', k_pa: 'préalertes en cours', og_sat: 'Saturation : {noms}.', og_aucune_sat: 'Aucune urgence saturée.', og_libre: '{nom} garde le plus de civières libres ({n}) ; préalertes en route vers elle : {vers}.',
      og_pa: 'Préalertes en cours dans la région : {n}.', demandes_etab: 'Demandes des établissements', c_origine: 'Origine', c_type: 'Type', c_transport: 'Transport',
      mi_titre: 'Proposer une mission', mi_aide: 'Choisissez une unité disponible ; l’équipage reçoit une alerte et accepte ou refuse. Lieu : adresse ou repère, jamais un nom.',
      mi_lieu: 'Lieu de l’intervention', mi_lieu_ex: 'ex. 120, rue des Érables, Val-des-Pins', mi_proposer: 'Transmettre la mission', mi_aucune_dispo: 'Aucune unité disponible pour le moment.',
      mi_num: 'Mission', mi_annuler: 'Annuler', mi_envoyee: 'Mission {numero} transmise à {unite}.', mi_recue: 'Mission proposée par le CCS · {numero}', mi_par_ccs: 'Proposée par le CCS',
      mi_accepter: 'Accepter', mi_refuser: 'Refuser', mi_sur_place: 'Sur place', mi_terminer: 'Terminer sans transport',
      mi_suite: 'Patient à transporter : « Transmettre la préalerte » ci-dessous ; la mission se termine d’elle-même.', mi_confirmer_refus: 'Refuser cette mission ? Le CCS en est averti.',
      mi_confirmer_annuler: 'Annuler cette mission ? L’équipage en est averti.', mi_ok_accepter: 'Mission acceptée : état « En route ».', mi_ok_refuser: 'Mission refusée.', mi_ok_sur_place: 'Sur place.',
      mi_ok_terminer: 'Mission terminée : état « Disponible ».', mi_ok_annuler: 'Mission annulée.',
      mi: { proposee: 'proposée, réponse attendue', acceptee: 'acceptée, en route', refusee: 'refusée', sur_place: 'sur place', terminee: 'terminée', annulee: 'annulée par le CCS', en_route: 'en route', pris_en_charge: 'patient à bord', demandee: 'à accepter', arrivee: 'arrivée' },
      mi_motif: { deja_en_mission: 'déjà en mission', hors_secteur: 'hors secteur', equipage_indisponible: 'équipage indisponible', autre: 'autre' },
      depuis: 'Depuis', choisir_dest: 'Choisir', pres_de: 'près de {lieu}', il_y_a: 'il y a {n} min', arrive_dans: 'arrive dans {n} min ({km} km)', flotte: 'Ambulances', c_mission: 'Mission en cours', c_unite: 'Unité', c_plaque: 'Plaque', c_etat: 'État', c_lieu: 'Lieu actuel',
      tr_cat: 'type d’urgence : {cat}', tr_pref: 'hôpital souhaité : {h} (information, la destination reste votre décision)',
      prio: { immediate: 'Immédiate', urgente: 'Urgente', non_urgente: 'Non urgente' },
      cat: { medicale: 'Médicale', traumatologie: 'Traumatologie', cardiaque: 'Cardiaque', neurologique: 'Neurologique', respiratoire: 'Respiratoire', pediatrique: 'Pédiatrique',
        obstetrique: 'Obstétrique', sante_mentale: 'Santé mentale', autre: 'Autre' },
    },
    en: {
      titre_amb: 'Arrimo Ambulance', titre_ccs: 'Arrimo CCS', sortir: 'Sign out', en_ligne: 'Online', hors_ligne: 'Offline', attente: 'Pending send: {n}',
      unite: 'Unit', aucune_unite: 'No active unit for your organization.', nouvelle: 'New pre-alert', destination: 'Receiving hospital (decided by the crew and protocols)',
      priorite: 'Priority', categorie: 'Call category', delai: 'Expected arrival in (minutes)', envoyer: 'Send the pre-alert', choisir: 'Choose the hospital, the priority and the category.',
      en_cours: 'Pre-alert in progress', vers: 'To {dest}', arrivee_prevue: 'Expected arrival', dans: 'in {n} min', depassee: 'time passed', non_transmise: 'time not provided',
      retard: 'Report a delay', plus5: '+5 min', plus10: '+10 min', changer_prio: 'Change priority', changer_dest: 'Change destination', arrivee: 'Report arrival',
      arrivee_signalee: 'Arrival reported: the hospital confirms the vehicle.', annuler: 'Cancel the pre-alert', confirmer_annuler: 'Cancel this pre-alert? The hospital will be informed.',
      confirmer_dest: 'Send the pre-alert to {dest}? The previous one is kept and the previous hospital is informed.',
      e_envoyee: 'Sent', e_recue: 'Received by hospital', e_consultee: 'Viewed', e_prise_en_compte: 'Acknowledged', e_preparation: 'Preparing', e_preparation_terminee: 'Ready', e_arrivee: 'Arrival confirmed',
      s_envoyee: 'sent, receipt not confirmed', s_recue: 'received by the hospital screen', s_consultee: 'viewed', s_prise_en_compte: 'acknowledged', s_preparation: 'preparation in progress',
      s_preparation_terminee: 'preparation complete', s_arrivee: 'arrival confirmed', s_cloturee: 'handover confirmed, closed', s_annulee: 'cancelled', s_remplacee: 'replaced (destination changed)',
      urgences: 'Emergency departments in the region', declare: 'Declared: {statut}, {age} min ago', ancien: 'stale data',
      st: { ouvert: 'open', capacite_limitee: 'limited capacity', saturation: 'saturation', delestage: 'diversion', fermee_temporairement: 'temporarily closed' }, ecartee: 'Excluded: temporarily closed{reouv}', ecartee_service: 'Excluded for this category: service closed', reouv: ' (reopening {heure})', vol_oiseau: '{km} km as the crow flies', civieres: '{n} free stretchers', civiere1: '{n} free stretcher', sans_donnee: 'no emergency data',
      position: 'Share the unit’s position', position_aide: 'Optional: improves the arrival time seen by the hospital. Kept 24 h at most.', position_on: 'Position shared',
      position_refus: 'Position unavailable on this device.', sans_position_court: 'position unknown', historique: 'Last 24 hours', aucune: 'No pre-alert.', organisation: 'Organization pre-alerts',
      ccs_en_cours: 'Ambulances announced in the region', carte: 'Regional map', alertes: 'Saturation alerts', aucune_alerte: 'No saturation declared or measured.',
      alerte_niveau: 'emergency saturated (stretchers)', alerte_declare: '“{statut}” declared {age} min ago', ccs_aide: 'View only: your dispatch system remains the reference.',
      gardee: 'Network unavailable: pre-alert kept on the device; it will be sent automatically.', transmise: 'Pre-alert sent.', fait: 'Saved.',
      og_titre: 'OG, your Arrimo assistant', og_aide: 'OG tracks pre-alerts and emergency status; it decides neither the destination nor the priority.', og_question: 'Ask OG a question',
      og_envoyer: 'Ask', og_q_reception: 'Has the hospital confirmed receipt?', og_q_manque: 'What is missing from my pre-alert?', og_q_urgences: 'Regional emergency status',
      og_q_en_cours: 'Pre-alerts in progress', og_q_ccs_route: 'Which ambulances are on the way?', og_q_ccs_attente: 'Which pre-alerts are not yet acknowledged?',
      transports: 'Transport requests from facilities', tr_aide: 'Resident reference and transport information only; departure and arrival remain confirmed by the facilities.',
      tr_de: 'From {origine}', tr_vers: 'to {dest}', tr_heure: 'requested at {heure}', tr_accepter: 'Accept with unit {unite}', tr_refuser: 'Decline', tr_en_route: 'On the way to pickup', tr_partir_destination: 'Confirm departure to destination', tr_confirmer_partir_destination: 'Confirm actual departure?',
      tr_pris_en_charge: 'Resident picked up', tr_arrivee: 'Arrived at destination', tr_confirmer_refus: 'Decline this request? The facility will choose another company.', tr_aucune: 'No transport request.',
      og_q_transports: 'Requests from facilities', tr_prealerte: 'Send the pre-alert to {dest}', depuis_transport: 'Pre-alert for transport {numero} (resident {ref})',
      trs: { demandee: 'to accept', acceptee: 'accepted', en_route: 'on the way', pris_en_charge: 'resident picked up', arrivee: 'arrived', refusee: 'declined', annulee: 'cancelled by the facility' },
      acc: { fauteuil: 'wheelchair', deambulateur: 'walker', leve_personne: 'patient lift', lit_electrique: 'electric bed', malentendant: 'hard of hearing', malvoyant: 'visually impaired' },
      accompagnateur: 'escort', langue: 'language: {l}',
      vehicule: 'Vehicle status', vehicule_aide: 'One tap is enough; the CCS sees it. It switches automatically to “Patient transport” when a pre-alert is sent and to “At hospital” when arrival is confirmed.',
      vehicules: 'Vehicles in the region', vehicules_aide: 'Arrimo relays, the CCS decides: offer a mission to an available unit; the crew accepts or declines. Your dispatch system remains the reference.',
      aucun_vehicule: 'No vehicle.', non_declare: 'status not declared', maj: 'updated at {heure}', maj_auto: 'automatic', sans_position: 'position not shared',
      ev: { disponible: 'Available', en_route: 'En route', sur_place: 'On scene', transport_hopital: 'Patient transport', a_l_hopital: 'At destination', en_preparation: 'Being prepared', desinfection: 'Disinfection', hors_service: 'Out of service' },
      fl_cat: { disponibles: 'Available', en_intervention: 'On a call', en_transport: 'In transport', a_l_hopital: 'At the hospital', en_preparation: 'Being prepared', indisponibles: 'Unavailable', sans_etat: 'No declared status' }, fl_resume: 'Fleet',
      carte_amb: 'Nearby emergencies and route', classees: 'Ranked emergencies', classees_aide: 'From {depart} · position {heure}. Sorted by availability, then driving time.',
      c_urgence: 'Emergency', c_temps: 'Driving time', c_dist: 'Distance', c_taux_civieres: 'Stretcher occupancy', c_attente_chrono: 'Ambulances at the door', c_civ: 'Free stretchers', c_statut: 'Status', c_services: 'Open services',
      og_meilleur: 'OG: best choice', og_phrase: 'OG suggests {nom}: {temps}, {civ} free stretchers{services}. Information only: the destination remains decided by the crew and protocols.',
      vol: 'as the crow flies', inconnu: 'unknown', rang: ['Open', 'Limited capacity', 'Saturated', 'Unknown'], sv_court: { urgence_generale: 'Gen.', cardiologie: 'Cardio', neurologie: 'Stroke', traumatologie: 'Trauma' },
      capacites_sans_position: 'Regional capacity is shown. Share a location or choose a starting point to calculate travel.', sans_position: 'Position unknown: tap “Refresh position”.', actualiser: 'Refresh position', position_prise: 'Position sent at {heure}.', voir_carte: 'Show on map',
      position_regle: 'Position taken by the phone at each status change, when the pre-alert is sent, on “Refresh”, about every minute during transport and every 2 minutes when “Available” (never out of service); kept 24 h.',
      cf: { en_attente: 'Waiting for the hospital', acceptee: 'Accepted, we are expecting you', sans_reponse: 'No answer: accepted, continuing', avertie: 'Immediate priority: hospital notified', reorientee: 'Redirected' },
      motif: { delestage: 'diversion', scanner_indisponible: 'CT scanner unavailable', service_ferme: 'department closed', autre: 'other' },
      res: { reservee: 'stretcher {c} reserved', sans_civiere: 'no free stretcher', installee: 'patient placed on {c}', liberee: 'reservation released' },
      og_autre: 'OG suggests {nom}: {temps}, {civ} free stretchers. The crew and protocols decide.', transmettre_a: 'Send the pre-alert to {nom}',
      unite_occupee: 'pre-alert {numero} in progress to {dest}', fermer: 'Close', demander_civ: 'Request a stretcher', demande_titre: 'Stretcher reservation request · {nom}', demande_aide: 'Incoming patient: minimal profile, no name. The hospital confirms in one click; without an answer within {n} s, the request is accepted.',
      unite_transport: 'Transporting unit', profil: 'Profile (fictitious, demonstration only)', tranche: 'Age group', sexe: 'Sex', signes: 'Main signs (4 at most)',
      sexes: { F: 'Female', M: 'Male', X: 'Other' }, envoyer_demande: 'Send the request', demande_envoyee: 'Request sent to the hospital.',
      sg: { douleur_thoracique: 'Chest pain', difficulte_respiratoire: 'Breathing difficulty', deficit_neurologique: 'Neurological deficit', alteration_conscience: 'Altered consciousness', chute: 'Fall', traumatisme: 'Trauma', saignement: 'Bleeding', fievre: 'Fever', douleur_abdominale: 'Abdominal pain', autre: 'Other' },
      classees_aide_lieu: 'From {depart}. Sorted by availability, then driving time.',
      tp_motif: 'Non-urgent transport: {m}', tp_m: { retour_domicile: 'return home', transfert_stable: 'stable transfer', depart_nsa: 'ALC departure', retour_chsld: 'return to residence' },
      tp_plage: 'requested slot {d}-{f}', tp_plage_conf: 'confirmed slot {d}-{f}', tp_v: { ambulance: 'ambulance', transport_adapte: 'adapted transport', autre: 'other vehicle' },
      o_chrono: 'Chrono', ch_titre: 'Chrono · emergency department times', ch_seuil_actif: 'Visits at the Chrono threshold', ch_filtre_vehicule: 'Vehicle', ch_filtre_organisation: 'Company', ch_filtre_etablissement: 'Facility', ch_filtre_periode: 'Visits completed within', ch_periode: '{n} hours', ch_filtrer: 'Filter', ch_intro: 'Same times as the emergency department: arrival (H11), triage (H12, H13), stretcher released (H14), departure (H15). Indicative figures; no bonus or penalty.',
      qp: 'quota: received {r} + expected {a} / {v} per {p} min ({f}) · margin not provided', cv_titre: 'Ambulance coverage — {region}', cv_etat: 'Available: {d} · committed: {g} · at hospital: {i} · unavailable: {h} · without status: {x} · units: {n} · at the door (Chrono): {p}', cv_sans_seuil: 'No simulation threshold configured: no coverage gap is calculated.', cv_seuil: 'Simulation threshold: available units at or below {s}.', cv_rupture: 'Coverage gap (simulation) for {min} min: minimum {d} available, up to {i} held at hospital.', cv_cause: 'Cause', cv_mesure: 'Measure decided', cv_historique: 'Closed gaps over 30 days: {n}.',
      cv_causes: { inconnue: 'Unknown', immobilisations_hospitalieres: 'Hospital offload delays', interventions_multiples: 'Multiple calls', vehicules_hors_service: 'Vehicles out of service', autre_documentee: 'Other documented cause' },
      cv_mesures: { aucune: 'None', renfort_demande: 'Reinforcement requested', redistribution_decidee: 'Redistribution decided', contingence_autorite: 'Contingency activated by the authority', autre_documentee: 'Other documented measure' },
      qp_aucune: 'quota: not provided', qp_saisir: 'Enter the quota set by the authority', qp_valeur: 'Ambulances', qp_periode: 'Period (min)', qp_autorite: 'Authority', qp_fiabilite: 'Reliability', qp_enregistrer: 'Save', qp_regle: 'Every entry is kept in the history. No margin is calculated; the quota decides no destination.', qp_fiab: { confirmee_autorite: 'confirmed by the authority', declaree: 'declared', a_verifier: 'to be verified' }, flux_annoncees: 'announced: {n}', flux_porte: 'at the door: {n}', flux_mediane: 'door: median {n} min over 24 h (measurements: {m})', flux_mediane_aucune: 'door: no measurement over 24 h', ch_porte: 'At the door', ch_route: 'On the way', ch_termines: 'Completed visits', ch_planifies: 'Scheduled transport times', ch_planifies_note: 'Active and recent transports. A dash indicates a missing or inconsistent event.', ch_delais: { reponse: 'Response', mobilisation: 'Mobilization', vers_prise_en_charge: 'To pickup location', attente_prise_en_charge: 'Wait at pickup', trajet_patient: 'Patient travel', attente_remise: 'Handover wait', remise_en_condition: 'Reset time', engagement: 'Time committed' }, ch_aucun: 'No visit.', ch_min: '{n} min at the door', ch_niveaux: { vert: 'Below threshold', orange: 'Monitor', rouge: 'Threshold reached', critique: 'Critical: total target exceeded' }, ch_depart: 'Leaving the hospital',
      ch_H11: 'Arrival', ch_H12: 'Triage start', ch_H13: 'Triage end', ch_H14: 'Stretcher released', ch_H15: 'Departure', ch_corrigee: 'corrected', ch_total: 'total {n} min', ch_inactif: 'No hospital in your area uses Chrono yet.',
      o_regional: 'Regional view', o_appels: 'Simulated calls', appels_demo_info: 'Fictional calls for the demonstration.', appels_demo_malaise: 'Simulated illness', appels_demo_chute: 'Simulated fall', appels_demo_attente: 'Awaiting assignment', appels_demo_affecter: 'Assign vehicle', appels_demo_aucun: 'No simulated calls.', o_flotte: 'Fleet', o_prealertes: 'Pre-alerts', o_demandes: 'Requests from facilities', o_historique: 'History', o_og: 'OG', o_mission: 'Mission', cg_titre: 'Chrono', cg_aucune: 'No mission in progress for this vehicle.', cg_avant_arrivee: 'before arrival', cg_sur_place: 'on site', cg_sans_eta: 'since sending (estimated arrival unavailable)', cg_depuis_etape: 'since: {e}', cg_en_attente: 'waiting', cg_transport: 'Transport', cg_ambulance: 'Ambulance', cg_vers: 'To', cg_categorie: 'Category', cg_distance: 'Distance remaining', cg_depasse: 'past the estimated arrival (delay)', cg_preparation: 'Preparation', cg_t5: 'T−5 preparation target', cg_t5_passe: 'T−5 target passed', cg_detail: 'Emergency department visits detail (H11 to H15)', cg_envoyee: 'Pre-alert sent', cg_recue: 'Received by the hospital', cg_arrivee: 'Arrival', cg_remise: 'Patient handed over', cg_acceptee: 'Mission accepted', cg_en_route: 'On the way', cg_sur_place_dep: 'On site (pick-up)', cg_prise: 'Patient picked up', cg_liberee: 'Ambulance released', o_missions: 'Missions', o_capacites: 'Capacity', flotte_details: 'Ambulance fleet ({n} vehicles)', k_coordonner: 'Missions to coordinate', k_en_cours: 'Missions in progress', k_retards_intervention: 'Delays to handle', barre_bas: 'OG and appearance', autres_missions: 'Other missions of the unit', autres_dest: 'Other hospitals ({n})', gps_actif: 'GPS active: the estimated arrival will be calculated automatically.', gps_indispo: 'GPS unavailable: enter a manual estimate.', estim_manuelle: 'Manual backup estimate (minutes)', estim_manuelle_note: 'Use only if the GPS no longer transmits.', recherche_hist: 'Search a mission or transport number', hist_resultats: '{n} result(s)', hist_derniers: '{n} most recent of {total}; type a number to search', o_urgences: 'Ranked emergencies', o_transports: 'Transports',
      k_affecter: 'Missions to assign', k_attente: 'Waiting interventions', k_pression: 'Facilities under pressure', k_destination: 'Ambulances at destination',
      ma_titre: 'Active mission', ma_aucune: 'No active mission for this vehicle.', ma_suivante: 'Next action', ma_origine: 'Origin', ma_dest: 'Destination', ma_depart: 'Departure', ma_eta: 'Estimated arrival', ma_ecoule: 'Elapsed time', ma_pa: 'Pre-alert', ma_detail: 'Details and other actions', ma_non_envoyee: 'not sent', ma_min: '{n} min',
      ma_a: { accepter: 'Accept the mission', en_route: 'Leave for pick-up', sur_place: 'Confirm arrival on site', pris_en_charge: 'Confirm pick-up', partir_destination: 'Leave for destination', arrivee: 'Report arrival', remis: 'Confirm handover', terminer: 'Close the mission' },
      ma_armer: 'Confirm: {a}', vehicule_manuel: 'Change the status manually', fl_tous: 'All', fl_engages: 'Engaged', fl_org: 'Organization', fl_maj: 'Updated', fl_engagement: 'Engaged for', fl_chercher: 'Filter the fleet', mi_choisir_motif: 'Reason for declining',
      gravites: { moderee: 'moderate', elevee: 'high', critique: 'critical' }, fv_mission: 'Active mission', fv_aucune: 'No active mission.', cr_plus: 'Details',
      k_dispo: 'Vehicles available', k_retards: 'Late pick-ups', k_incidents: 'Ongoing incidents', k_frais: 'Data updated at {h} (live updates).', rm_titre: 'My missions', rm_organisation: 'Organization missions', rm_toutes: 'All', rm_tableau: 'Transfer table', flotte_fiche: 'Vehicle record', flotte_etats: 'Vehicle status history', flotte_position: 'Last shared position', fermer_fiche: 'Close', rm_programmees: 'Scheduled', rm_refusees: 'Declined', rm_annulees: 'Cancelled', rm_remise: 'Handover or closeout', rm_motif: 'Reason for declining', rm_choisir_motif: 'Choose a reason', rm_vehicule: 'Mission vehicle', rm_affecter: 'Assign vehicle', rm_replanifier: 'Change schedule', rm_debut: 'Window start', rm_fin: 'Window end', rm_accepter: 'Accept', rm_aucune_unite: 'No vehicle', rm_hors_territoire: 'Outside service area', rm_autre: 'Other reason', rm_a_accepter: 'To accept', rm_acceptees: 'Accepted', rm_en_cours: 'In progress', rm_terminees: 'Done today', rm_retards: 'Late', rm_incidents: 'Incidents',
      tr_sur_place: 'On site at pick-up', tr_remis: 'Patient handed over', tr_terminer: 'Mission complete', tr_incident: 'Report an incident', tr_incident_motif: 'Incident reason', tr_confirmer_sur_place: 'Confirm: on site', tr_confirmer_remis: 'Confirm: patient handed over', tr_confirmer_terminer: 'Confirm: mission complete', tr_fait_sur_place: 'on site', tr_fait_pris: 'picked up', tr_fait_arrivee: 'arrived', tr_fait_remis: 'handed over', tr_fait_terminee: 'complete', tr_incident_le: 'Incident reported at {h}',
      pa_eta: 'Estimated arrival', pa_eta_inconnue: 'ETA unavailable', pa_envoyer: 'Arrival pre-alert to {dest}', pa_maj: 'Update the pre-alert', pa_envoyee: 'Arrival pre-alert sent: the destination prepares the reception.', pa_etat: 'Pre-alert sent at {h} · estimated arrival: {eta}', pa_recue: 'received by the destination', pa_attente: 'acknowledgement pending', tr_confirmer_pris_en_charge: 'Confirm: resident on board', tr_confirmer_arrivee: 'Confirm arrival at {dest}',
      cr_titre: 'Evacuation {numero} · {lieu}', cr_sim: 'SIMULATION', cr_detail: '{motif} · severity {gravite} · {n} residents ({a} to place)', cr_point: 'Assembly point: {p}', cr_accuser: 'Acknowledge', cr_accepter: 'Accept the mission', cr_refuser: 'Decline', cr_affecter: 'Assign this vehicle', cr_eta: 'Estimated arrival (min)', cr_unite: 'Vehicle', cr_st_envoyee: 'Alert sent', cr_st_recue: 'Alert received', cr_st_acceptee: 'Mission accepted', cr_st_vehicule_affecte: 'Vehicle assigned', cr_st_refusee: 'Declined', cr_st_escaladee: 'No answer: escalated', cr_note: 'Assignment remains the competent dispatcher’s decision; in immediate danger, official emergency calls come first.',
      profil_ccs: 'CCS profile', profil_amb: 'Ambulance profile', role_repartiteur: 'Dispatcher', role_paramedic: 'Paramedic', role_superviseur_secours: 'Supervisor', fictif: 'Fictitious data',
      theme_clair: 'Light', theme_sombre: 'Dark', theme_automatique: 'Auto', theme_aide: 'Appearance: light, dark or automatic (from the device)',
      ccs_consult: 'Coordination support.', ccs_consult_suite: 'Your dispatch system remains the reference. Arrimo proposes a mission; the crew accepts or declines and the dispatcher decides.', depuis_attente: 'From (until the unit position is sent)', k_urgences: 'emergencies in the region', k_sat: 'no saturated emergency', k_sat_noms: 'saturated ({noms})', k_civ: 'free stretchers in total',
      k_mission: 'ambulances on a mission', k_pa: 'pre-alerts in progress', og_sat: 'Saturation: {noms}.', og_aucune_sat: 'No saturated emergency.', og_libre: '{nom} keeps the most free stretchers ({n}); pre-alerts on the way to it: {vers}.',
      og_pa: 'Pre-alerts in progress in the region: {n}.', demandes_etab: 'Requests from facilities', c_origine: 'Origin', c_type: 'Type', c_transport: 'Transport',
      mi_titre: 'Offer a mission', mi_aide: 'Choose an available unit; the crew gets an alert and accepts or declines. Location: address or landmark, never a name.',
      mi_lieu: 'Incident location', mi_lieu_ex: 'e.g. 120 rue des Érables, Val-des-Pins', mi_proposer: 'Send the mission', mi_aucune_dispo: 'No unit available at the moment.',
      mi_num: 'Mission', mi_annuler: 'Cancel', mi_envoyee: 'Mission {numero} sent to {unite}.', mi_recue: 'Mission offered by the CCS · {numero}', mi_par_ccs: 'Offered by the CCS',
      mi_accepter: 'Accept', mi_refuser: 'Decline', mi_sur_place: 'On scene', mi_terminer: 'End without transport',
      mi_suite: 'Patient to transport: “Send the pre-alert” below; the mission ends by itself.', mi_confirmer_refus: 'Decline this mission? The CCS is notified.',
      mi_confirmer_annuler: 'Cancel this mission? The crew is notified.', mi_ok_accepter: 'Mission accepted: status “En route”.', mi_ok_refuser: 'Mission declined.', mi_ok_sur_place: 'On scene.',
      mi_ok_terminer: 'Mission ended: status “Available”.', mi_ok_annuler: 'Mission cancelled.',
      mi: { proposee: 'offered, awaiting reply', acceptee: 'accepted, en route', refusee: 'declined', sur_place: 'on scene', terminee: 'ended', annulee: 'cancelled by the CCS', en_route: 'en route', pris_en_charge: 'patient on board', demandee: 'to accept', arrivee: 'arrived' },
      mi_motif: { deja_en_mission: 'already on a mission', hors_secteur: 'out of area', equipage_indisponible: 'crew unavailable', autre: 'other' },
      depuis: 'From', choisir_dest: 'Choose', pres_de: 'near {lieu}', il_y_a: '{n} min ago', arrive_dans: 'arrives in {n} min ({km} km)', flotte: 'Ambulances', c_mission: 'Current mission', c_unite: 'Unit', c_plaque: 'Plate', c_etat: 'Status', c_lieu: 'Current location',
      tr_cat: 'emergency type: {cat}', tr_pref: 'preferred hospital: {h} (information only, the destination remains your decision)',
      prio: { immediate: 'Immediate', urgente: 'Urgent', non_urgente: 'Non-urgent' },
      cat: { medicale: 'Medical', traumatologie: 'Trauma', cardiaque: 'Cardiac', neurologique: 'Neurological', respiratoire: 'Respiratory', pediatrique: 'Pediatric',
        obstetrique: 'Obstetric', sante_mentale: 'Mental health', autre: 'Other' },
    },
  };
  const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const ecrire = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* stockage indisponible */ } };
  let L = lire('arrimo-langue') === 'en' ? 'en' : 'fr';
  const t = (k, v = {}) => {
    let s = k.split('.').reduce((o, x) => (o == null ? o : o[x]), TXT[L]) ?? window.ArrimoCentre?.TX?.[L]?.[k] ?? k;
    s = String(s).replace(/\{(\w+)\}/g, (m, x) => (v[x] ?? m));
    return s;
  };
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s) => document.querySelector(s);
  const ROLES_AMB = ['paramedic', 'superviseur_secours'];
  const OUVERTES = ['envoyee', 'recue', 'consultee', 'prise_en_compte', 'preparation', 'preparation_terminee', 'arrivee'];
  const ETAPES = ['envoyee', 'recue', 'consultee', 'prise_en_compte', 'preparation', 'preparation_terminee', 'arrivee'];
  const etat = { token: lire('arrimo-token'), moi: null, unites: [], vehicules: [], prealertes: [], transports: [], destinations: [], formulaire: { priorite: null, categorie: null, destination: null, delai: null },
    onglet: lire('arrimo-secours-onglet'), listes: null, demande: null, alternatives: {}, classees: null, depart: lire('arrimo-ccs-depart') || null,
    enLigne: navigator.onLine, message: null, erreur: null, position: null, partage: lire('arrimo-secours-position') === '1', dernierEnvoiPos: 0, choixDest: false, og: null };
  const lireFile = () => { try { return JSON.parse(lire('arrimo-secours-file') || '[]'); } catch { return []; } };
  const ecrireFile = (f) => ecrire('arrimo-secours-file', f.length ? JSON.stringify(f) : null);

  async function api(methode, chemin, corps) {
    const r = await fetch(`/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', 'X-Langue': L, Authorization: `Bearer ${etat.token}` },
      body: corps ? JSON.stringify(corps) : undefined });
    let data = null; try { data = await r.json(); } catch { /* réponse vide */ }
    if (r.status === 401) { ecrire('arrimo-token', null); location.replace('/'); throw new Error('session'); }
    if (!r.ok) { const e = new Error((data && data.erreur) || `Erreur ${r.status}`); e.code = data && data.code; e.statut = r.status; throw e; }
    return data;
  }
  const estReseau = (e) => e instanceof TypeError || !navigator.onLine;
  const cle = () => `pa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  /* File d'envoi : seulement la création (clé d'envoi) et les actions sans risque de répétition. */
  async function viderFile() {
    let f = lireFile(); if (!f.length) return;
    for (const x of [...f]) {
      try { await api('POST', x.chemin, x.corps); f = f.filter((y) => y.id !== x.id); }
      catch (e) {
        if (estReseau(e)) break;
        // Refus du serveur (déjà fait, préalerte close…) : l'envoi est retiré et l'erreur affichée
        f = f.filter((y) => y.id !== x.id); if (e.statut !== 409) etat.erreur = e.message;
      }
    }
    ecrireFile(f); await charger();
  }
  async function envoyer(chemin, corps, { garder = false } = {}) {
    try { return await api('POST', chemin, corps); }
    catch (e) {
      if (garder && estReseau(e)) { ecrireFile([...lireFile(), { id: cle(), chemin, corps }]); etat.message = t('gardee'); etat.enLigne = false; rendre(); return null; }
      throw e;
    }
  }

  async function charger() {
    try {
      const [p, d] = await Promise.all([api('GET', '/secours/prealertes'), api('GET', `/secours/destinations${etat.position ? `?latitude=${etat.position.latitude}&longitude=${etat.position.longitude}` : ''}`)]);
      etat.prealertes = p.prealertes; etat.destinations = d; etat.enLigne = true;
      etat.transports = await api('GET', '/secours/transports').catch(() => []);
      etat.vehicules = await api('GET', '/secours/vehicules').catch(() => []);
      const avant = new Set((etat.missions || []).map((m) => m.id));
      etat.missions = await api('GET', '/secours/missions').catch(() => []);
      etat.interventionsDemo = etat.moi.utilisateur.role === 'repartiteur'
        ? await api('GET', '/secours/interventions-demo').catch(() => null) : null;
      etat.chrono = await api('GET', '/secours/chrono').catch(() => null);
      window.ArrimoSon?.chrono?.('secours', etat.chrono?.a_la_porte);
      etat.chronoFiltre = etat.filtresChrono && etat.onglet === 'chrono'
        ? await api('GET', `/secours/chrono?${new URLSearchParams(etat.filtresChrono)}`).catch(() => null) : null;
      etat.alertesCrise = await api('GET', '/secours/crise/alertes').catch(() => []);
      etat.couverture = etat.moi.utilisateur.role === 'repartiteur' ? await api('GET', '/secours/couverture').catch(() => null) : null;   // COR-003 : alertes d'évacuation
      // Nouvelle mission proposée à l'équipage : alerte sonore (une fois)
      if (ROLES_AMB.includes(etat.moi.utilisateur.role) && etat.missionsVues && etat.missions.some((m) => m.statut === 'proposee' && !avant.has(m.id))) bipMission();
      etat.missionsVues = true;
      // Son (module commun) : nouvelles missions, nouvelles demandes de transport, nouvelles alertes d'évacuation, préalertes en cours
      if (window.ArrimoSon) {
        window.ArrimoSon.compter('missions', (etat.missions || []).filter((m) => m.statut === 'proposee').length, 'alerte');
        window.ArrimoSon.compter('transports', (etat.transports || []).filter((x) => ['demandee', 'a_valider'].includes(x.statut)).length, 'notification');
        window.ArrimoSon.compter('crise', (etat.alertesCrise || []).length, 'alerte');
        window.ArrimoSon.compter('prealertes', (etat.prealertes || []).filter((x) => !['cloturee', 'annulee'].includes(x.statut)).length, 'prealerte');
      }
      if (!etat.hebergements) etat.hebergements = await api('GET', '/secours/hebergements').catch(() => []);
      await chargerClassees();
      if (ROLES_AMB.includes(etat.moi.utilisateur.role)) etat.unites = await api('GET', '/secours/unites');
      await window.ArrimoCentre?.charger(api, etat, rendre, uniteCourante);
      etat.actualiseLe = new Date();
    } catch (e) { if (estReseau(e)) etat.enLigne = false; else etat.erreur = e.message; }
    rendreSiChange();
  }
  /* Point 2 (14 nov. 2026) : l'écran ne se redessine que si les données affichées ont changé, et jamais pendant un appui
     (moins d'une seconde) : un geste n'est plus perdu quand un signal en direct arrive. */
  let derniereSignature = null; let dernierAppui = 0; let renduDiffere = null;
  document.addEventListener('pointerdown', () => { dernierAppui = Date.now(); }, true);
  function rendreSiChange() {
    // L'heure de lecture change à chaque interrogation et ne doit pas effacer les sélections en cours.
    const chrono = etat.chrono ? { ...etat.chrono, actualise_le: undefined } : null;
    const sig = JSON.stringify([etat.alertesCrise, etat.interventionsDemo, chrono, etat.chronoFiltre && { ...etat.chronoFiltre, actualise_le: undefined }, etat.prealertes, etat.vehicules, etat.transports, etat.destinations, etat.classees, etat.unites, etat.erreur, etat.message, etat.enLigne, L, etat.onglet, etat.alternatives]);
    if (sig === derniereSignature || (document.activeElement?.matches('[data-tr-horaire]') || document.activeElement?.closest('#secours-chrono-filtres, [data-chrono-retard], [data-quote-part], [data-couverture]'))) { enTete(); return; }
    const attente = 1000 - (Date.now() - dernierAppui);
    if (attente > 0) { clearTimeout(renduDiffere); renduDiffere = setTimeout(rendreSiChange, attente); return; }
    derniereSignature = sig; rendre();
  }
  /* Urgences classées : depuis la position de l'unité (ambulance) ou un départ choisi par le CCS (ambulance ou établissement) */
  async function chargerClassees() {
    const amb = ROLES_AMB.includes(etat.moi.utilisateur.role);
    let q = null;
    if (amb) {
      const u = uniteCourante(); if (u) q = `unite_id=${u.id}`;
      // Sans position encore transmise : classement depuis un établissement choisi (en attendant « Actualiser la position »)
      if (q) {
        const r = await api('GET', `/secours/urgences-classees?${q}`).catch(() => null);
        if (r && !r.sans_position) { etat.classees = r; return; }
        const d = lire('arrimo-amb-depart') || (etat.hebergements?.[0] ? `e:${etat.hebergements[0].id}` : null);
        etat.departAmb = d;
        const depuis = d ? await api('GET', `/secours/urgences-classees?etablissement_id=${d.slice(2)}`).catch(() => null) : null;
        etat.classees = depuis ? { ...depuis, depuis_etab: true } : r;
        return;
      }
    }
    else {
      const d = etat.depart || (etat.vehicules.find((v) => v.position) ? `u:${etat.vehicules.find((v) => v.position).id}` : etat.hebergements?.[0] ? `e:${etat.hebergements[0].id}` : null);
      etat.depart = d; if (d) q = d.startsWith('u:') ? `unite_id=${d.slice(2)}` : `etablissement_id=${d.slice(2)}`;
    }
    etat.classees = await api('GET', `/secours/urgences-classees?${q || 'capacites_seules=1'}`).catch(() => null);
  }
  const uniteCourante = () => etat.unites.find((u) => String(u.id) === String(lire('arrimo-secours-unite'))) || etat.unites[0];
  const minutes = (d) => (d ? Math.round((new Date(d).getTime() - Date.now()) / 60000) : null);
  // Heure du fuseau de la région de l'organisation (comme les écrans de l'hôpital), jamais celle de l'appareil
  const heure = (d) => new Date(d).toLocaleTimeString(L === 'en' ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: etat.moi?.organisations?.[0]?.fuseau || undefined });
  function eta(p) {
    const m = minutes(p.heure_prevue);
    if (m == null) return t('non_transmise');
    return `${heure(p.heure_prevue)} · ${m > 0 ? t('dans', { n: m }) : t('depassee')}`;
  }

  // CCS (directive V4.1, 26 nov. 2026) : quatre espaces — Missions, Capacités, Chrono, Historique — et OG en bas
  const ONGLETS = { ccs: ['missions', 'capacites', 'chrono', 'historique', 'og'], amb: ['mission', 'chrono', 'historique', 'og'], sup: ['mission', 'transports', 'chrono', 'historique', 'og'] };
  // Rôle Embarqué (paramédic, directive du 26 nov. 2026) : trois onglets, OG et le mode en bas ; le superviseur (organisation) garde ses transports
  const EN_BAS = ['og'];
  const cleOnglets = (amb) => (!amb ? 'ccs' : etat.moi?.utilisateur.role === 'superviseur_secours' ? 'sup' : 'amb');
  // Cahiers Ambulance/CCS (27 nov. 2026) : onglets du profil (CCS, gestionnaire, embarqué) filtrés par les modules activés dans SH
  const listeOnglets = (amb) => window.ArrimoCentre?.onglets(etat.moi) || ONGLETS[cleOnglets(amb)];
  const ongletCourant = (amb) => { const l = listeOnglets(amb); return l.includes(etat.onglet) ? etat.onglet : l[0]; };
  function enTete() {
    const amb = ROLES_AMB.includes(etat.moi.utilisateur.role);
    // Numéro d'urgence du profil de pays de l'organisation (911 au Québec, jamais imposé ailleurs)
    const num = etat.moi.organisations?.[0]?.numero_urgence; $('#titre').textContent = num ? `Arrimo · ${L === 'en' ? `${num} emergency` : `Secours ${num}`}` : 'Arrimo · Secours';
    $('#sous-titre').textContent = `${amb ? t('profil_amb') : t('profil_ccs')} · ${(etat.moi.organisations || []).map((o) => o.nom).join(', ')}`;
    $('#contexte').textContent = `${t('role_' + etat.moi.utilisateur.role)} · ${heure(Date.now())}${etat.moi.demo ? ` · ${t('fictif')}` : ''}`;
    const MODES = ['clair', 'sombre', 'automatique']; const m = window.ArrimoApparence?.mode() || 'automatique';
    $('#theme').textContent = t('theme_' + (MODES.includes(m) ? m : 'automatique')); $('#theme').title = t('theme_aide');
    const ouv = etat.prealertes.filter((p) => OUVERTES.includes(p.statut)).length;
    const dem = etat.transports.filter((d) => ['demandee', 'acceptee', 'en_route', 'pris_en_charge'].includes(d.statut)).length;
    const cpt = { prealertes: ouv, demandes: dem, transports: dem, missions: amb ? 0 : aCoordonner().length };
    const cur = ongletCourant(amb);
    $('#onglets-s').innerHTML = listeOnglets(amb).filter((o) => !EN_BAS.includes(o)).map((o) => `<button type="button" role="tab" data-onglet="${o}" aria-selected="${o === cur}">${t('o_' + o)}${cpt[o] ? `<span class="pastille-n">${cpt[o]}</span>` : ''}</button>`).join('');
    // Planche 2 (proposition visuelle validée) : modules colorés, sous-onglets indentés au filet de couleur ; parité complète avec les onglets du haut
    const EN = L === 'en';
    const COUL = { accueil: 'accueil', missions: 'transferts', mission: 'transferts', flotte: 'capacites', equipes: 'capacites', bourse: 'reseau', chrono: 'chrono', alertes: 'urgences', pilotage: 'pilotage', historique: 'administration', administration: 'administration', transports: 'transferts', urgences: 'urgences', capacites: 'reseau' };
    const GROUPES = listeOnglets(amb).filter((o) => !EN_BAS.includes(o)).map((o) => [COUL[o] || 'accueil', t('o_' + o), [o]]);
    const permis = listeOnglets(amb);
    let nav = document.getElementById('sec-nav');
    if (!nav) { nav = document.createElement('nav'); nav.id = 'sec-nav'; nav.className = 'sec-nav'; document.body.prepend(nav); }
    nav.setAttribute('aria-label', EN ? 'Main navigation' : 'Navigation principale');
    const org = (etat.moi.organisations || []).map((o) => o.nom).join(', ');
    nav.innerHTML = `<div class="nav-marque"><img src="logo.svg" alt="" width="30" height="30"><div><strong>Arrimo</strong><small>${esc(amb ? t('profil_amb') : t('profil_ccs'))}</small></div></div>${GROUPES.map(([mod, nom, sous]) => {
      const vis = sous.filter((o) => permis.includes(o)); if (!vis.length) return '';
      const n = vis.reduce((x, o) => x + (cpt[o] || 0), 0); const ouvert = vis.includes(cur) || true;
      if (vis.length === 1) return `<button type="button" class="esp ${vis.includes(cur) ? 'ouvert' : ''}" data-onglet="${vis[0]}" aria-current="${vis[0] === cur}" style="--m-sec:var(--m-${mod})"><i aria-hidden="true"></i><span>${esc(nom)}</span><b>${n || ''}</b></button>`;
      return `<div class="esp ${vis.includes(cur) ? 'ouvert' : ''}" style="--m-sec:var(--m-${mod})"><i aria-hidden="true"></i><span>${esc(nom)}</span><b>${n || ''}</b></div>
        ${ouvert ? `<div class="sous" style="--m-sec:var(--m-${mod})">${vis.map((o) => `<button type="button" data-onglet="${o}" aria-current="${o === cur}">${t('o_' + o)}${cpt[o] ? ` · ${cpt[o]}` : ''}</button>`).join('')}</div>` : ''}`; }).join('')}
      ${org ? `<p class="note" style="margin:auto 10px 0;font-size:12px">${esc(org)}</p>` : ''}`;
    document.body.classList.toggle('sec-lateral', document.documentElement.dataset.design === 'v2' && window.matchMedia('(min-width: 1100px)').matches);
    let bas = document.getElementById('barre-bas-amb');
    if (!bas) { bas = document.createElement('nav'); bas.id = 'barre-bas-amb'; bas.className = 'barre-bas-amb'; document.body.append(bas); }
    if (bas) { bas.hidden = false; document.body.classList.toggle('avec-barre-bas', true);
      bas.setAttribute('aria-label', t('barre_bas'));
      bas.innerHTML = `<button type="button" data-onglet="og" aria-current="${cur === 'og'}"><svg class="ic" aria-hidden="true" focusable="false"><use href="icones.svg#i-message-square"/></svg><span>OG</span></button>`
        + `<button type="button" data-mode-bas><svg class="ic" aria-hidden="true" focusable="false"><use href="icones.svg#i-sun-moon"/></svg><span>${esc($('#theme').textContent)}</span></button>`; }
    document.title = `Arrimo · ${amb ? t('titre_amb') : t('titre_ccs')}`;
    const n = lireFile().length; const r = $('#reseau');
    r.className = `reseau-s ${n ? 'attente' : etat.enLigne ? 'en-ligne' : 'hors-ligne'}`;
    r.textContent = n ? t('attente', { n }) : etat.enLigne ? t('en_ligne') : t('hors_ligne');
    $('#sortir').textContent = t('sortir');
    document.querySelectorAll('[data-langue]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.langue === L)));
    const sel = $('#unite'); sel.hidden = !amb || etat.unites.length < 2; sel.setAttribute('aria-label', t('unite'));
    const u = uniteCourante();
    sel.innerHTML = etat.unites.map((x) => `<option value="${x.id}"${u && x.id === u.id ? ' selected' : ''}>${esc(x.numero)}${x.plaque ? ` · ${esc(x.plaque)}` : ''}</option>`).join('');
  }
  const choix = (nom, valeurs, libelle, courant) => `<div class="grille choix" data-choix="${nom}">${valeurs.map((v) => `<button type="button" data-v="${esc(v)}" aria-pressed="${courant === v}">${esc(libelle(v))}</button>`).join('')}</div>`;
  function urgences() {
    const d = etat.destinations;
    return `<section class="carte-s"><h2>${t('urgences')}</h2>${d.length ? d.map((h) => `<div class="ligne-s"><div><span class="pt-niveau ${esc(h.urgence?.niveau || 'inconnu')}" aria-hidden="true"></span><strong>${esc(h.nom)}</strong> <span class="note">${esc(h.ville || '')}</span>${h.statut_declare ? `<br><span class="note"${h.statut_declare.perime ? '' : ' style="color:var(--texte)"'}>${esc(t('declare', { statut: t('st.' + h.statut_declare.statut), age: h.statut_declare.age_min }))}${h.statut_declare.perime ? ` · ${t('ancien')}` : ''}</span>` : ''}</div>
      <div class="note">${esc([h.distance_km != null ? t('vol_oiseau', { km: h.distance_km }) : null, h.urgence ? t(h.urgence.civieres_libres > 1 ? 'civieres' : 'civiere1', { n: h.urgence.civieres_libres }) : t('sans_donnee')].filter(Boolean).join(' · '))}</div>${fluxAmbulances(h)}</div>`).join('') : `<p class="note">${t('aucune')}</p>`}</section>`;
  }
  /** Lot 3 du chantier coordination : ambulances annoncées, à la porte, délai porte observé (médiane 24 h, Chrono). Mesuré, jamais estimé. */
  function fluxAmbulances(h) {
    const a = h.ambulances; if (!a) return '';
    const morceaux = [t('flux_annoncees', { n: a.annoncees }), t('flux_porte', { n: a.a_la_porte }),
      a.porte_mediane_24h_min != null ? t('flux_mediane', { n: a.porte_mediane_24h_min, m: a.porte_mesures_24h }) : t('flux_mediane_aucune'),
      h.quote_part ? t('qp', { r: h.quote_part.recues, a: h.quote_part.attendues, v: h.quote_part.valeur, p: h.quote_part.periode_min, f: t(`qp_fiab.${h.quote_part.fiabilite}`) }) : t('qp_aucune')];
    const saisie = etat.moi?.utilisateur?.role === 'repartiteur' ? `<details class="qp-saisie"><summary>${t('qp_saisir')}</summary>
      <form data-quote-part="${Number(h.id)}" class="ligne"><label>${t('qp_valeur')} <input name="valeur" type="number" min="0" max="500" required></label>
        <label>${t('qp_periode')} <input name="periode_min" type="number" min="15" max="10080" required></label>
        <label>${t('qp_autorite')} <input name="autorite" minlength="2" maxlength="120" required></label>
        <label>${t('qp_fiabilite')} <select name="fiabilite">${['a_verifier', 'declaree', 'confirmee_autorite'].map((k) => `<option value="${k}">${t('qp_fiab.' + k)}</option>`).join('')}</select></label>
        <button class="btn" type="submit">${t('qp_enregistrer')}</button></form><p class="note">${t('qp_regle')}</p></details>` : '';
    return `<div class="note">${esc(morceaux.join(' · '))}</div>${saisie}`;
  }
  const COUL_CF = { en_attente: '#F59E0B', acceptee: '#16A34A', sans_reponse: '#16A34A', avertie: '#2563EB', reorientee: '#DC2626' };
  const restant = (c) => Math.max(0, Math.round((new Date(c.echeance).getTime() - Date.now()) / 1000));
  function reponseHopital(p) {
    const c = p.confirmation; if (!c || !OUVERTES.includes(p.statut)) return '';
    const r = p.reservation;
    const alt = c.statut === 'reorientee' ? etat.alternatives[p.id] : null;
    if (c.statut === 'reorientee' && etat.alternatives[p.id] === undefined) { etat.alternatives[p.id] = null; api('GET', `/secours/prealertes/${p.id}/alternative`).then((x) => { etat.alternatives[p.id] = x; rendre(); }).catch(() => {}); }
    return `<div class="reponse-h" style="margin:8px 0;padding:8px 12px;border-radius:10px;border:2px solid ${COUL_CF[c.statut]}">
      <strong style="color:${c.statut === 'en_attente' ? '#92400E' : COUL_CF[c.statut]}">${t('cf.' + c.statut)}</strong>${c.statut === 'en_attente' ? ` · <span class="num" data-echeance="${esc(c.echeance)}">${restant(c)} s</span>` : ''}${c.motif ? ` · ${t('motif.' + c.motif)}` : ''}
      ${r ? ` · <span>${esc(t('res.' + r.statut, { c: r.civiere || '' }))}</span>` : ''}
      ${alt?.og ? `<div class="og-phrase" style="margin:8px 0 0">${esc(t('og_autre', { nom: ArrimoCarte.court(alt.og.nom), temps: alt.og.temps_min != null ? `${alt.og.temps_min} min` : `${alt.og.distance_km} km`, civ: alt.og.civieres_libres ?? '—' }))}
        ${(p.actions || []).includes('changer_destination') ? `<p style="margin:6px 0 0"><button class="btn pri" type="button" data-autre-dest="${alt.og.id}" data-pa="${p.id}">${esc(t('transmettre_a', { nom: ArrimoCarte.court(alt.og.nom) }))}</button></p>` : ''}</div>` : ''}</div>`;
  }
  /* CCS : demande de réservation de civière depuis le tableau « Urgences classées » (unité, priorité, catégorie, délai, profil minimal) */
  function formulaireDemande() {
    const d = etat.demande; if (!d) return '';
    const h = etat.classees?.urgences?.find((x) => x.id === d.destination); if (!h) return '';
    const L2 = etat.listes || {};
    const signes = d.signes || [];
    return `<section class="carte-s" id="demande-ccs" style="border:2px solid #159895"><h2>${esc(t('demande_titre', { nom: ArrimoCarte.court(h.nom) }))}</h2>
      <p class="note">${esc(t('demande_aide', { n: L2.delai_s ?? 60 }))}</p>
      <label>${t('unite_transport')}</label><div class="grille choix" data-choix="d-unite">${etat.vehicules.map((x) => {
        // Point 5 : une unité qui a déjà une préalerte ouverte est grisée (une seule préalerte ouverte par unité)
        const pa = etat.prealertes.find((p) => p.unite_id === x.id && OUVERTES.includes(p.statut));
        return `<button type="button" data-v="${x.id}" aria-pressed="${String(d.unite) === String(x.id)}"${pa ? ' disabled style="opacity:.55;cursor:not-allowed"' : ''}>${esc(x.numero)} · ${esc(pa ? t('unite_occupee', { numero: pa.numero, dest: ArrimoCarte.court(pa.destination) }) : x.etat ? t('ev.' + x.etat) : t('non_declare'))}</button>`;
      }).join('')}</div>
      <label>${t('priorite')}</label>${choix('d-priorite', ['immediate', 'urgente', 'non_urgente'], (v) => t('prio.' + v), d.priorite)}
      <label>${t('categorie')}</label>${choix('d-categorie', Object.keys(TXT.fr.cat), (v) => t('cat.' + v), d.categorie)}
      <label>${t('delai')}</label>${choix('d-delai', ['5', '10', '15', '20', '30'], (v) => v, String(d.delai))}
      ${L2.profil ? `<fieldset style="border:1px dashed var(--bordure);border-radius:10px;padding:8px 12px;margin-top:12px"><legend class="note">${t('profil')}</legend>
        <label>${t('tranche')}</label>${choix('d-tranche', L2.tranches, (v) => v, d.tranche)}
        <label>${t('sexe')}</label>${choix('d-sexe', L2.sexes, (v) => t('sexes.' + v), d.sexe)}
        <label>${t('signes')}</label><div class="grille choix" data-choix="d-signes">${L2.signes.map((v) => `<button type="button" data-v="${v}" aria-pressed="${signes.includes(v)}">${t('sg.' + v)}</button>`).join('')}</div></fieldset>` : ''}
      <p style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn pri" type="button" data-act="envoyer-demande">${t('envoyer_demande')}</button><button class="btn" type="button" data-act="fermer-demande">${t('fermer')}</button></p></section>`;
  }
  function carteEnCours(p) {
    const fait = (e) => p[{ envoyee: 'cree_le', recue: 'recue_le', consultee: 'consultee_le', prise_en_compte: 'prise_en_compte_le', preparation: 'preparation_le', preparation_terminee: 'preparation_terminee_le', arrivee: 'arrivee_confirmee_le' }[e]];
    const a = p.actions || [];
    return `<section class="carte-s prio-${esc(p.priorite)}"><h2>${t('en_cours')} · ${esc(p.numero)} ${(window.ArrimoSillage?.bouton('prealerte', p.id) || '')}</h2>
      <div class="gros">${esc(t('vers', { dest: p.destination }))}</div>${reponseHopital(p)}
      <p>${t('prio.' + p.priorite)} · ${t('cat.' + p.categorie)} · <strong>${t('s_' + p.statut)}</strong></p>
      <p>${t('arrivee_prevue')} : <strong>${esc(eta(p))}</strong></p>
      <ol class="etapes">${ETAPES.map((e) => `<li class="${fait(e) ? 'fait' : ''}">${t('e_' + e)}${fait(e) ? `<br><span>${heure(fait(e))}</span>` : ''}</li>`).join('')}</ol>
      ${p.arrivee_signalee_le && p.statut !== 'arrivee' ? `<p class="bandeau">${t('arrivee_signalee')}</p>` : ''}
      <div class="grille">
        ${a.includes('mettre_a_jour') ? `<button class="btn" data-act="retard" data-n="5">${t('retard')} ${t('plus5')}</button><button class="btn" data-act="retard" data-n="10">${t('retard')} ${t('plus10')}</button>` : ''}
        ${a.includes('signaler_arrivee') ? `<button class="btn pri" data-act="arrivee">${t('arrivee')}</button>` : ''}
      </div>
      ${a.includes('mettre_a_jour') ? `<label>${t('changer_prio')}</label>${choix('prio-maj', ['immediate', 'urgente', 'non_urgente'], (v) => t('prio.' + v), p.priorite)}` : ''}
      ${a.includes('changer_destination') ? `<label>${t('changer_dest')}</label>${choix('dest-maj', etat.destinations.filter((d) => d.id !== p.destination_id).map((d) => String(d.id)), (v) => etat.destinations.find((d) => String(d.id) === v)?.nom, null)}` : ''}
      ${a.includes('annuler') ? `<p><button class="btn discret" data-act="annuler">${t('annuler')}</button></p>` : ''}
    </section>`;
  }
  /** Destinations : les 4 plus proches d'abord (proximité d'abord), les autres repliées ; la décision reste à l'équipage. */
  function choixDestinations(f) {
    const ids = etat.destinations.map((d) => String(d.id));
    const lib = (v) => { const d = etat.destinations.find((x) => String(x.id) === v); return `${d.nom}${d.distance_km != null ? ` (${d.distance_km} km)` : ''}`; };
    const premiers = ids.slice(0, 4); const autres = ids.slice(4);
    const choisiAutre = autres.includes(String(f.destination));
    return `${choix('destination', premiers, lib, f.destination)}${autres.length ? `<details${choisiAutre ? ' open' : ''}><summary class="btn discret">${esc(t('autres_dest', { n: autres.length }))}</summary>${choix('destination', autres, lib, f.destination)}</details>` : ''}`;
  }
  /** Position GPS récente de l'unité (moins de 2 min) : l'arrivée est calculée par le serveur ; sinon estimation manuelle de secours. */
  function gpsRecent(u) {
    const v = etat.vehicules.find((x) => x.id === u.id); const le = v?.position?.le || v?.position?.enregistree_le;
    return le && Date.now() - new Date(le).getTime() < 120000;
  }
  function estimationSecours(u, f) {
    const grille = `<div class="grille choix" data-choix="delai">${[5, 10, 15, 20, 30].map((n) => `<button type="button" data-v="${n}" aria-pressed="${f.delai === n}">${n}</button>`).join('')}</div>`;
    if (gpsRecent(u)) return `<p class="note gps-etat ok">${esc(t('gps_actif'))}</p><details${f.delai ? ' open' : ''}><summary class="btn discret">${esc(t('estim_manuelle'))}</summary><p class="note">${esc(t('estim_manuelle_note'))}</p>${grille}</details>`;
    return `<p class="note gps-etat ko" role="status">${esc(t('gps_indispo'))}</p><label>${esc(t('estim_manuelle'))}</label>${grille}`;
  }
  /** Historique de l'équipage : recherche par numéro (préalerte, transport) ; rien n'est affiché en long sans recherche. */
  function historiqueAmb(u, recentes) {
    return historiqueRecherche(recentes, etat.transports.filter((d) => d.unite_id === u.id));
  }
  /** Historique commun (équipage et CCS) : préalertes closes et transports clos, recherche par numéro, 5 plus récents sans recherche. */
  function historiqueRecherche(recentes, transports) {
    const q = String(etat.rechercheHist || '').trim().toLocaleLowerCase();
    const clos = transports.filter((d) => d.terminee_le || ['refusee', 'annulee'].includes(d.statut));
    const tout = [...recentes.map((p) => ({ cle: p.numero, html: ligneListe(p), le: p.modifie_le || p.cree_le })),
      ...clos.map((d) => ({ cle: `${d.numero} ${d.resident_ref || ''}`, html: `<div class="ligne-s"><div><strong>${esc(d.numero)}</strong> <span class="note">${esc(d.origine || '')} → ${esc(d.destination || '')}</span></div><div>${window.ArrimoSillage?.bouton('demande_transport', d.id) || ''}</div></div>`, le: d.terminee_le || d.modifie_le }))]
      .sort((a, b) => new Date(b.le || 0) - new Date(a.le || 0));
    const vus = q ? tout.filter((x) => x.cle.toLocaleLowerCase().includes(q)) : tout.slice(0, 5);
    return `<section class="carte-s"><h2>${t('historique')}</h2>
      <label for="recherche-hist" class="visuellement-cache">${esc(t('recherche_hist'))}</label>
      <input id="recherche-hist" type="search" inputmode="search" autocomplete="off" placeholder="${esc(t('recherche_hist'))}" value="${esc(etat.rechercheHist || '')}" style="width:100%;min-height:48px;font-size:17px">
      ${tout.length ? `<p class="note">${esc(q ? t('hist_resultats', { n: vus.length }) : t('hist_derniers', { n: vus.length, total: tout.length }))}</p>` : ''}
      ${vus.map((x) => x.html).join('') || `<p class="note">${t('aucune')}</p>`}</section>`;
  }
  function formulaire(u) {
    const f = etat.formulaire;
    const tr = f.transport ? etat.transports.find((x) => x.id === f.transport) : null;
    return `<section class="carte-s"><h2>${t('nouvelle')} · ${esc(u.numero)}</h2>${tr ? `<p class="bandeau">${esc(t('depuis_transport', { numero: tr.numero, ref: tr.resident_ref }))}</p>` : ''}
      <label>${t('destination')}</label>${choixDestinations(f)}
      <label>${t('priorite')}</label>${choix('priorite', ['immediate', 'urgente', 'non_urgente'], (v) => t('prio.' + v), f.priorite)}
      <label>${t('categorie')}</label>${choix('categorie', Object.keys(TXT.fr.cat), (v) => t('cat.' + v), f.categorie)}
      ${estimationSecours(u, f)}
      <p><button class="btn pri" data-act="envoyer" style="width:100%">${t('envoyer')}</button></p>
    </section>`;
  }
  /* État du véhicule : couleurs de statut seulement, toujours accompagnées du libellé */
  const ETATS_V = ['disponible', 'en_route', 'sur_place', 'transport_hopital', 'a_l_hopital', 'en_preparation', 'desinfection', 'hors_service'];
  const COUL_V = { disponible: '#16A34A', en_route: '#2563EB', sur_place: '#F59E0B', transport_hopital: '#DC2626', a_l_hopital: '#0E5E6F', en_preparation: '#94A3B8', desinfection: '#94A3B8', hors_service: '#94A3B8' };
  // Contraste AA (cahier ultime, section 3) : texte foncé sur vert, orange et gris ; blanc sur rouge, bleu et pétrole
  const texteSur = (bg) => (['#16A34A', '#F59E0B', '#94A3B8'].includes(bg) ? '#0B1220' : '#fff');
  const pastilleV = (e) => (document.documentElement.dataset.design === 'v2' ? `<span class="sec-etat" data-etat="${esc(e || 'inconnu')}">${esc(e ? t('ev.' + e) : t('non_declare'))}</span>`
    : `<span class="reseau-s" style="background:${COUL_V[e] || '#94A3B8'};color:${texteSur(COUL_V[e] || '#94A3B8')}">${esc(e ? t('ev.' + e) : t('non_declare'))}</span>`);
  /** Mission active du véhicule (cahier Secours, 8 et 9) : une seule action principale, celle de l'étape ; le reste est dans Transports. */
  function missionActive(u) {
    const rang = { arrivee: 0, pris_en_charge: 1, en_route: 2, acceptee: 3, demandee: 4 };
    return etat.transports.filter((d) => (d.unite_id === u.id || (d.statut === 'demandee' && d.unite_id == null && !d.ccs_requis)) && rang[d.statut] != null && !d.terminee_le
      && (d.statut !== 'arrivee' || (d.actions || []).some((a) => a === 'remis' || a === 'terminer'))).sort((a, b) => rang[a.statut] - rang[b.statut]
      || new Date(a.plage_confirmee_debut || a.plage_debut || a.heure_souhaitee || 0) - new Date(b.plage_confirmee_debut || b.plage_debut || b.heure_souhaitee || 0))[0];
  }
  function carteMissionActive(u) {
    const d = missionActive(u); if (!d) return `<section class="carte-s" id="mission-active"><h2>${t('ma_titre')} · ${esc(u.numero)}</h2><p class="note">${t('ma_aucune')}</p></section>`;
    const a = ['accepter', 'en_route', 'sur_place', 'partir_destination', 'pris_en_charge', 'arrivee', 'remis', 'terminer'].find((x) => (d.actions || []).includes(x));
    const depart = d.depart_reel?.heure || d.depart_reel || d.pris_en_charge_le || d.en_route_le;
    const debut = d.en_route_le || d.acceptee_le; const ecoule = debut ? Math.max(0, Math.round((Date.now() - new Date(debut).getTime()) / 60000)) : null;
    const eta = d.prealerte_eta_min != null && d.prealerte_le ? new Date(new Date(d.prealerte_le).getTime() + d.prealerte_eta_min * 60000) : null;
    const pa = d.prealerte_le ? `${heure(d.prealerte_le)} · ${t(d.prealerte_recue_le ? 'pa_recue' : 'pa_attente')}` : t('ma_non_envoyee');
    const ligne = (k, v) => `<div><dt>${t(k)}</dt><dd>${esc(v || '—')}</dd></div>`;
    return `<section class="carte-s mission-active" id="mission-active"><h2>${t('ma_titre')} · ${esc(d.numero)} <span class="puce">${esc(t('trs.' + d.statut))}</span></h2>
      <dl class="ma-dl">${ligne('ma_origine', d.origine)}${ligne('ma_dest', d.destination)}${ligne('ma_depart', depart ? heure(depart) : null)}${ligne('ma_eta', eta ? heure(eta) : null)}${ligne('ma_ecoule', ecoule != null && ecoule < 1440 ? t('ma_min', { n: ecoule }) : null)}${ligne('ma_pa', pa)}</dl>
      ${a ? `<button type="button" class="btn pri ma-action" data-ma="${a}" data-id="${d.id}" data-version="${d.version}" data-unite="${u.id}">${esc(t('ma_a.' + a))}</button>` : ''}
      <div class="actions"><button type="button" class="btn" data-onglet="transports">${t('ma_detail')}</button>${window.ArrimoSillage?.bouton('demande_transport', d.id) || ''}</div></section>`;
  }
  function carteVehicule(u) {
    const v = etat.vehicules.find((x) => x.id === u.id) || {};
    return `<section class="carte-s" aria-label="${t('vehicule')}"><h2>${t('vehicule')} · ${esc(u.numero)} ${pastilleV(v.etat)}</h2>
      <div class="grille choix etats-v" data-etat-v="${u.id}">${ETATS_V.map((e) => `<button type="button" data-v="${e}" aria-pressed="${v.etat === e}">${esc(t('ev.' + e))}</button>`).join('')}</div>
      <p class="note">${v.modifie_le ? `${esc(t('maj', { heure: heure(v.modifie_le) }))}${v.source && v.source !== 'equipage' ? ` (${t('maj_auto')})` : ''}${v.destination ? ` · ${esc(t('vers', { dest: v.destination }))}` : ''} · ` : ''}${t('vehicule_aide')}</p></section>`;
  }
  function listeVehicules() {
    const l = etat.vehicules;
    return `<section class="carte-s"><h2>${t('vehicules')}</h2><p class="note">${t('vehicules_aide')}</p>${l.length ? l.map((v) => `<div class="ligne-s" data-vehicule="${esc(v.numero)}"><div><strong>${esc(v.numero)}</strong>${v.plaque ? ` · ${esc(v.plaque)}` : ''} <span class="note">${esc(v.organisation)}</span><br>${pastilleV(v.etat)}${v.destination ? ` <span>${esc(t('vers', { dest: v.destination }))}</span>` : ''}</div>
      <div class="note">${v.modifie_le ? esc(t('maj', { heure: heure(v.modifie_le) })) : ''}${v.position ? '' : `${v.modifie_le ? ' · ' : ''}${t('sans_position')}`}</div></div>`).join('') : `<p class="note">${t('aucun_vehicule')}</p>`}</section>`;
  }
  const COUL_RANG = ['#16A34A', '#F59E0B', '#DC2626', '#94A3B8', '#DC2626'];
  function tableauClasse(r, { choisir = false, demander = false } = {}) {
    if (!r) return `<p class="note">${t('aucune')}</p>`;
    const notePosition = r.sans_position ? `<p class="bandeau">${esc(t('capacites_sans_position'))}</p>` : '';
    const og = r.og;
    const lignes = r.urgences.map((h) => {
      // Urgences en direct : urgence écartée (fermée ou service fermé), raison écrite en toutes lettres
      const st = h.ecartee ? (h.ecartee.raison === 'service_ferme' ? t('ecartee_service') : t('ecartee', { reouv: h.ecartee.reouverture ? t('reouv', { heure: heure(h.ecartee.reouverture) }) : '' }))
        : h.statut_declare && !h.statut_declare.perime ? t('st.' + h.statut_declare.statut) : TXT[L].rang[h.rang];
      const meilleur = og && og.id === h.id;
      return `<tr class="${meilleur ? 'meilleur' : ''}" data-dest-classee="${h.id}"><td data-l="${t('c_urgence')}"><strong>${esc(ArrimoCarte.court(h.nom))}</strong>${meilleur ? ` <span class="badge-og">${t('og_meilleur')}</span>` : ''}</td>
        <td data-l="${t('c_temps')}" class="num">${h.temps_min != null ? `<strong>${h.temps_min} min</strong>` : '—'}</td>
        <td data-l="${t('c_dist')}" class="num">${h.distance_km != null ? `${h.distance_km} km${h.source_distance === 'vol_oiseau' ? ` <span class="note">(${t('vol')})</span>` : ''}` : '—'}</td>
        <td data-l="${t('c_civ')}" class="num">${h.urgence ? `<strong>${h.urgence.civieres_libres}</strong>` : '—'}</td>
        <td data-l="${t('c_taux_civieres')}" class="num">${h.urgence?.taux == null ? '—' : `${esc(h.urgence.taux)} %`}</td>
        ${demander ? `<td data-l="${t('c_attente_chrono')}" class="num">${h.chrono && etat.chrono
          ? etat.chrono.a_la_porte.filter((p) => p.etablissement_id === h.id && p.a_la_porte_min != null).length : '—'}</td>` : ''}
        <td data-l="${t('c_statut')}"><span class="pastille-r" style="background:${COUL_RANG[h.rang]};color:${texteSur(COUL_RANG[h.rang])}">${esc(st)}</span></td>
        <td data-l="${t('c_services')}">${h.services_ouverts?.length ? h.services_ouverts.map((c) => `<span class="puce">${t('sv_court.' + c)}</span>`).join(' ') : '—'}</td>
        ${choisir ? `<td><button class="btn" type="button" data-choisir-dest="${h.id}">${t('choisir_dest')}</button></td>` : ''}${demander ? `<td><button class="btn${meilleur ? ' pri' : ''}" type="button" data-demander="${h.id}">${t('demander_civ')}</button></td>` : ''}</tr>`;
    }).join('');
    const phrase = og ? `<p class="og-phrase"><img src="og-robot.svg" alt="" width="22" height="22"> ${esc(t('og_phrase', { nom: ArrimoCarte.court(og.nom), temps: og.temps_min != null ? `${og.temps_min} min` : `${og.distance_km} km`, civ: og.civieres_libres ?? '—',
      services: og.services_ouverts?.length ? ` · ${og.services_ouverts.map((c) => t('sv_court.' + c)).join(', ')}` : '' }))}</p>` : '';
    return `${notePosition}${phrase}<table class="classe"><thead><tr><th>${t('c_urgence')}</th><th>${t('c_temps')}</th><th>${t('c_dist')}</th><th>${t('c_civ')}</th><th>${t('c_taux_civieres')}</th>${demander ? `<th>${t('c_attente_chrono')}</th>` : ''}<th>${t('c_statut')}</th><th>${t('c_services')}</th>${choisir || demander ? '<th></th>' : ''}</tr></thead><tbody>${lignes}</tbody></table>`;
  }
  const minAgo = (d) => Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  /** Lieu actuel d'une ambulance : établissement connu le plus proche de sa dernière position. */
  function lieuActuel(v) {
    if (!v.position) return t('sans_position_court');
    const lieux = [...etat.destinations, ...(etat.hebergements || [])].filter((x) => x.latitude != null);
    const d = (x) => Math.hypot(x.latitude - v.position.latitude, (x.longitude - v.position.longitude) * Math.cos(v.position.latitude * Math.PI / 180));
    const pres = lieux.sort((a, b) => d(a) - d(b))[0];
    return `${pres ? t('pres_de', { lieu: ArrimoCarte.court(pres.nom) }) : ''} · ${t('il_y_a', { n: minAgo(v.position.le) })}`;
  }
  /* CCS (maquette du 13 nov. 2026) : chiffres clés et résumé de la région par OG, d'après les données affichées */
  /** Demandes à coordonner : missions proposées, appels simulés à affecter (démo), demandes des établissements sans réponse. */
  function aCoordonner() {
    return [...(etat.missions || []).filter((m) => m.statut === 'proposee'),
      ...(etat.interventionsDemo || []).filter((x) => !x.mission || ['refusee', 'annulee'].includes(x.statut)),
      ...(etat.transports || []).filter((x) => x.statut === 'demandee')];
  }
  /** Retards nécessitant une intervention : créneau dépassé de 15 min sans départ, incident ouvert, seuil Chrono atteint. */
  function retardsCcs() {
    const now = Date.now(); const tr = etat.transports || [];
    const retards = tr.filter((x) => ['demandee', 'acceptee'].includes(x.statut) && (x.plage_confirmee_debut || x.plage_debut) && new Date(x.plage_confirmee_debut || x.plage_debut).getTime() < now - 15 * 60000).length;
    const incidents = tr.filter((x) => x.incident_le && !x.terminee_le).length;
    return retards + incidents + (etat.chrono?.attente?.seuil_atteint || 0);
  }
  /** Quatre indicateurs essentiels (cahier V5, 5.5) ; chacun ouvre l'espace concerné. Les détails restent dans Performance. */
  function chiffresCcs() {
    const tuile = (n, l, onglet, mod, alerte = false) => `<button type="button" class="tuile-c ds-kpi${alerte ? ' alerte' : ''}" style="--k-couleur:var(--m-${mod})" data-onglet="${onglet}">
      <span class="gros ds-kpi-val num">${esc(n)}</span><span class="note ds-kpi-lib">${esc(l)}</span></button>`;
    const a = aCoordonner().length;
    const enCours = etat.vehicules.filter((v) => ['en_route', 'sur_place', 'transport_hopital', 'a_l_hopital'].includes(v.etat)).length;
    const dispo = etat.vehicules.filter((v) => v.etat === 'disponible' && !v.mission).length;
    const r = retardsCcs();
    return `<div class="tuiles-c tuiles-4">${tuile(a, t('k_coordonner'), 'missions', 'accueil', a > 0)}${tuile(enCours, t('k_en_cours'), 'missions', 'transferts')}
      ${tuile(etat.vehicules.length ? `${dispo} / ${etat.vehicules.length}` : '—', t('k_dispo'), 'missions', 'transferts')}${tuile(r, t('k_retards_intervention'), 'chrono', 'urgences', r > 0)}</div>
      <p class="note">${etat.actualiseLe ? esc(t('k_frais', { h: heure(etat.actualiseLe) })) : ''}</p>`;
  }
  /** Couverture de la région (lot 6, scénario E) : unités par état ; rupture seulement selon un seuil de simulation ; décision tracée. */
  function couvertureCcs() {
    const c = etat.couverture; if (!c?.regions?.length) return '';
    return c.regions.map((r) => { const e = r.etat; const ru = r.rupture_en_cours;
      return `<section class="carte-s"><h2>${t('cv_titre', { region: r.region.nom })}</h2>
        <p>${esc(t('cv_etat', { d: e.disponibles, g: e.engagees, i: e.immobilisees, h: e.indisponibles, x: e.inconnues, n: e.unites, p: e.a_la_porte_chrono }))}</p>
        <p class="note">${r.seuil_simulation == null ? t('cv_sans_seuil') : t('cv_seuil', { s: r.seuil_simulation })}</p>
        ${ru ? `<p class="alerte">${esc(t('cv_rupture', { min: ru.duree_min, d: ru.disponibles_min, i: ru.immobilisees_max }))}</p>
          <form data-couverture="${ru.id}" class="ligne"><label>${t('cv_cause')} <select name="cause">${['inconnue', 'immobilisations_hospitalieres', 'interventions_multiples', 'vehicules_hors_service', 'autre_documentee'].map((k) => `<option value="${k}"${k === ru.cause ? ' selected' : ''}>${t('cv_causes.' + k)}</option>`).join('')}</select></label>
          <label>${t('cv_mesure')} <select name="mesure">${['aucune', 'renfort_demande', 'redistribution_decidee', 'contingence_autorite', 'autre_documentee'].map((k) => `<option value="${k}"${k === ru.mesure ? ' selected' : ''}>${t('cv_mesures.' + k)}</option>`).join('')}</select></label>
          <button class="btn" type="submit">${t('qp_enregistrer')}</button></form>` : ''}
        ${r.historique.filter((h) => h.fin).length ? `<p class="note">${esc(t('cv_historique', { n: r.historique.filter((h) => h.fin).length }))}</p>` : ''}
        <p class="note">${esc(c.regle)}</p></section>`; }).join('');
  }
  function resumeOg() {
    const d = etat.destinations;
    const sat = d.filter((h) => h.urgence?.niveau === 'rouge' || (h.statut_declare && !h.statut_declare.perime && ['saturation', 'delestage'].includes(h.statut_declare.statut)));
    const libre = [...d].filter((h) => !sat.includes(h)).sort((a, b) => (b.urgence?.civieres_libres || 0) - (a.urgence?.civieres_libres || 0))[0];
    const pa = etat.prealertes.filter((p) => OUVERTES.includes(p.statut));
    const vers = libre ? pa.filter((p) => p.destination_id === libre.id).length : 0;
    const x = [sat.length ? t('og_sat', { noms: sat.map((h) => ArrimoCarte.court(h.nom)).join(', ') }) : t('og_aucune_sat'),
      libre ? t('og_libre', { nom: ArrimoCarte.court(libre.nom), n: libre.urgence?.civieres_libres ?? 0, vers }) : null, t('og_pa', { n: pa.length })].filter(Boolean);
    return `<p class="og-phrase"><img src="og-robot.svg" alt="" width="22" height="22"> <span><strong>OG :</strong> ${esc(x.join(' '))}</span></p>`;
  }
  function appelsDemo() {
    const libres = etat.vehicules.filter((v) => (v.etat || 'disponible') === 'disponible' && !v.mission);
    return `<section class="carte-s"><h2>${esc(t('o_appels'))}</h2><p class="note">${esc(t('appels_demo_info'))}</p>
      <div class="actions">${['malaise', 'chute'].map((scenario) => `<button type="button" class="btn" data-appel-demo="${scenario}">${esc(t('appels_demo_' + scenario))}</button>`).join('')}</div>
      ${(etat.interventionsDemo || []).map((i) => `<article class="ligne-s"><div><strong>SIM-${i.id}</strong> · ${esc(t('appels_demo_' + i.scenario))}
        <p class="note">${heure(i.recue_le)} · ${i.mission ? `${esc(i.mission)} · ${esc(t('mi.' + i.statut))} · ${esc(i.unite)}` : esc(t('appels_demo_attente'))}</p></div>
        ${(!i.mission || ['refusee', 'annulee'].includes(i.statut)) && libres.length ? `<div class="actions"><label for="appel-unite-${i.id}">${esc(t('c_unite'))}</label>
          <select id="appel-unite-${i.id}">${libres.map((v) => `<option value="${v.id}">${esc(v.numero)}</option>`).join('')}</select>
          <button type="button" class="btn pri" data-affecter-appel="${i.id}">${esc(t('appels_demo_affecter'))}</button></div>` : ''}</article>`).join('') || `<p class="note">${esc(t('appels_demo_aucun'))}</p>`}</section>`;
  }
  /**
   * Tableau de dispatch du CCS (29 nov. 2026) : toutes les demandes (CHSLD → hôpital, hôpital → CHSLD, entre CHSLD, entre hôpitaux,
   * domicile) arrivent ici ; filtres par sens et par état, regroupement (sens, établissement d'origine, heure), urgences et retards
   * en tête, recommandations OG en un clic, affectation groupée confirmée par le répartiteur. Le CCS décide toujours.
   */
  const DSP = {
    fr: { titre: 'Dispatch des transports', tous: 'Tous', sens: { hebergement_hopital: 'CHSLD → Hôpital', hopital_hebergement: 'Hôpital → CHSLD', interhebergement: 'Entre CHSLD', interhospitalier: 'Entre hôpitaux', domicile: 'Domicile' },
      etats: { a_affecter: 'À affecter', attente: 'Attente de l’équipage', en_cours: 'En cours', retards: 'En retard', tout: 'Tout actif' },
      grouper: 'Regrouper par', g: { sens: 'type de mouvement', origine: 'établissement d’origine', heure: 'heure souhaitée', aucun: 'aucun' },
      og_tous: 'Recommandations OG pour les demandes à affecter ({n})', affecter_tous: 'Affecter les {n} recommandations OG', confirmer_tous: 'Confirmer : affecter {n} véhicules ?',
      bilan: '{ok} affectée(s), {ko} refusée(s)', urgent: 'Urgent', retard: 'Retard', aucune: 'Aucune demande dans ce filtre.', vehicule: 'Véhicule', souhaite: 'souhaité {h}' },
    en: { titre: 'Transport dispatch', tous: 'All', sens: { hebergement_hopital: 'Residence → Hospital', hopital_hebergement: 'Hospital → Residence', interhebergement: 'Between residences', interhospitalier: 'Between hospitals', domicile: 'Home' },
      etats: { a_affecter: 'To assign', attente: 'Awaiting crew', en_cours: 'In progress', retards: 'Late', tout: 'All active' },
      grouper: 'Group by', g: { sens: 'movement type', origine: 'origin facility', heure: 'requested time', aucun: 'none' },
      og_tous: 'OG recommendations for requests to assign ({n})', affecter_tous: 'Assign the {n} OG recommendations', confirmer_tous: 'Confirm: assign {n} vehicles?',
      bilan: '{ok} assigned, {ko} refused', urgent: 'Urgent', retard: 'Late', aucune: 'No request in this filter.', vehicule: 'Vehicle', souhaite: 'requested {h}' },
  };
  const dT = () => DSP[L === 'en' ? 'en' : 'fr'];
  const debutDemande = (d) => new Date(d.plage_confirmee_debut || d.heure_souhaitee || d.plage_debut || d.cree_le).getTime();
  const enRetard = (d) => ['demandee', 'acceptee'].includes(d.statut) && debutDemande(d) < Date.now() - 15 * 60000;
  const ETATS_DSP = {
    a_affecter: (d) => d.statut === 'demandee' && !d.unite_id,
    attente: (d) => d.statut === 'demandee' && !!d.unite_id,
    en_cours: (d) => ['acceptee', 'en_route', 'pris_en_charge'].includes(d.statut) || (d.statut === 'arrivee' && d.motif_transport && !d.terminee_le),
    retards: enRetard,
    tout: () => true,
  };
  function demandesEtablissements() {
    const D = dT(); const vue = window.ArrimoVueTransferts;
    if (!etat.dispatch) { try { etat.dispatch = JSON.parse(lire('arrimo-ccs-dispatch') || 'null'); } catch { etat.dispatch = null; } }
    const f = etat.dispatch = { sens: 'tous', etat: 'a_affecter', groupe: 'sens', ...(etat.dispatch || {}) };
    const actifs = etat.transports.filter((d) => !d.terminee_le && !['refusee', 'annulee', 'a_valider'].includes(d.statut) && !(d.statut === 'arrivee' && !d.motif_transport));
    const parSens = (d) => f.sens === 'tous' || d.sens === f.sens;
    const filtrees = actifs.filter((d) => parSens(d) && ETATS_DSP[f.etat](d))
      .sort((a, b) => (b.urgent - a.urgent) || (enRetard(b) - enRetard(a)) || (debutDemande(a) - debutDemande(b)));
    const puce = (attr, val, lib, n, actif) => `<button type="button" class="btn" data-${attr}="${val}" aria-pressed="${actif}">${esc(lib)} · ${n}</button>`;
    const chipsSens = [puce('dsp-sens', 'tous', D.tous, actifs.filter((d) => ETATS_DSP[f.etat](d)).length, f.sens === 'tous'),
      ...Object.keys(D.sens).map((k) => puce('dsp-sens', k, D.sens[k], actifs.filter((d) => d.sens === k && ETATS_DSP[f.etat](d)).length, f.sens === k))].join('');
    const chipsEtat = Object.keys(D.etats).map((k) => puce('dsp-etat', k, D.etats[k], actifs.filter((d) => parSens(d) && ETATS_DSP[k](d)).length, f.etat === k)).join('');
    const cle = { sens: (d) => D.sens[d.sens] || d.sens, origine: (d) => d.origine || '—', heure: (d) => heure(new Date(Math.floor(debutDemande(d) / 3600000) * 3600000)), aucun: () => '' }[f.groupe] || (() => '');
    const groupes = new Map(); for (const d of filtrees) { const k = cle(d); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(d); }
    const carte = (d) => `<div class="ligne-s"${d.urgent ? ' style="border-left:4px solid #DC2626;padding-left:8px"' : enRetard(d) ? ' style="border-left:4px solid #F59E0B;padding-left:8px"' : ''}><div>
        <strong>${esc(d.numero)}</strong> · <b>${esc(D.sens[d.sens] || '')}</b> · ${esc(d.resident_ref)}${d.urgent ? ` · <span class="erreur">${esc(D.urgent)}</span>` : ''}${enRetard(d) ? ` · <span class="alerte">${esc(D.retard)}</span>` : ''}${d.suite_de_numero ? ` · <span class="note">${esc(L === 'en' ? `after ${d.suite_de_numero}` : `à la suite de ${d.suite_de_numero}`)}</span>` : ''}<br>
        <span class="note">${esc(d.origine || '')} → ${esc(d.destination || '')}${d.heure_souhaitee ? ` · ${esc(D.souhaite.replace('{h}', heure(d.heure_souhaitee)))}` : ''}${(d.plage_confirmee_debut || d.plage_debut) ? ` · ${esc(d.plage_confirmee_debut ? t('tp_plage_conf', { d: heure(d.plage_confirmee_debut), f: heure(d.plage_confirmee_fin) }) : t('tp_plage', { d: heure(d.plage_debut), f: heure(d.plage_fin) }))}` : ''}</span><br>
        <span class="note">${esc(t('trs.' + d.statut))}${d.unite ? ` · ${esc(D.vehicule)} ${esc(d.unite)}` : ''}${d.organisation ? ` · ${esc(d.organisation)}` : ''}</span></div>
        <div>${affectationCcs(d)}<div class="actions">${window.ArrimoSillage?.bouton('demande_transport', d.id) || ''}</div></div></div>`;
    const aAffecter = filtrees.filter(ETATS_DSP.a_affecter);
    const prets = aAffecter.filter((d) => etat.recosCcs?.[d.id]?.recommandee);
    const lot = prets.length ? `<button type="button" class="btn pri" data-dsp-lot="1"${etat.dspArme ? ' data-arme="1"' : ''}>${esc((etat.dspArme ? D.confirmer_tous : D.affecter_tous).replace('{n}', prets.length))}</button>` : '';
    return `<section class="carte-s" id="dispatch-ccs"><h2>${esc(D.titre)}</h2>
      <div class="actions" role="group" aria-label="${esc(D.titre)}">${chipsSens}</div>
      <div class="actions" role="group">${chipsEtat}</div>
      <div class="actions"><label for="dsp-groupe">${esc(D.grouper)}</label> <select id="dsp-groupe" data-dsp-groupe>${Object.keys(D.g).map((k) => `<option value="${k}"${k === f.groupe ? ' selected' : ''}>${esc(D.g[k])}</option>`).join('')}</select>
        ${aAffecter.length ? `<button type="button" class="btn" data-dsp-og="1">${esc(D.og_tous.replace('{n}', aAffecter.length))}</button>` : ''}${lot}</div>
      ${etat.dspBilan ? `<p class="note" role="status">${esc(etat.dspBilan)}</p>` : ''}
      ${filtrees.length ? [...groupes.entries()].map(([k, l]) => `${k ? `<h3>${esc(k)} · ${l.length}</h3>` : ''}${l.map(carte).join('')}`).join('') : `<p class="note">${esc(D.aucune)}</p>`}
      ${actifs.length ? `<details><summary>${esc(t('demandes_etab'))}</summary>${vue.kanban(actifs, { colonne: vue.colonneTransport, maxClos: 0, carte: (d) => `
        <div class="t"><b>${esc(d.numero)}</b>${d.unite ? `<span class="note">${esc(d.unite)}</span>` : ''}</div>
        <div style="font-size:12px">${esc(d.origine || '')} → ${esc(d.destination || '')}</div>` })}</details>` : ''}</section>`;
  }
  /** Cahier de stabilisation (29 nov. 2026) : OG recommande, le CCS décide (affecter, réaffecter, retirer), l'équipage exécute. */
  function affectationCcs(d) {
    const a = d.actions || []; if (!a.some((x) => /_ccs$/.test(x))) return '';
    const fr = L !== 'en';
    const reco = (etat.recosCcs || {})[d.id];
    const action = a.includes('affecter_ccs') ? 'affecter_ccs' : 'reaffecter_ccs';
    const lib = { affecter_ccs: fr ? 'Affecter un véhicule' : 'Assign a vehicle', reaffecter_ccs: fr ? 'Réaffecter' : 'Reassign', desaffecter_ccs: fr ? 'Retirer l’affectation' : 'Remove assignment' };
    const raison = (r) => (r.startsWith('engage:') ? (fr ? `engagé ${r.slice(7)}` : `committed ${r.slice(7)}`) : { hors_service: fr ? 'hors service' : 'out of service', type_incompatible: fr ? 'type incompatible' : 'incompatible type' }[r] || r);
    // Véhicule occupé par un seul transport qui finit avant cette demande : proposé « à la suite » (enchaînement)
    const optSuite = (l) => `<option value="${l.unite_id}:suite">${esc(l.numero)} · ${esc(l.organisation)} · ${esc(fr ? `à la suite de ${l.a_la_suite_de}` : `after ${l.a_la_suite_de}`)}</option>`;
    const opt = (l) => (!l.eligible && l.a_la_suite_de ? optSuite(l) : `<option value="${l.unite_id}"${l.eligible ? '' : ' disabled'}${l.unite_id === reco.recommandee ? ' selected' : ''}>${esc(l.numero)} · ${esc(l.organisation)} · ${l.eta_min == null ? (fr ? 'position inconnue' : 'position unknown') : `${l.distance_km} km · ~${l.eta_min} min`}${l.eligible ? '' : ` · ${esc(l.raisons.map(raison).join(', '))}`}${l.unite_id === reco.recommandee ? ' · OG' : ''}</option>`);
    const motifs = ['refus_equipage', 'panne', 'incident', 'equipage_indisponible', 'erreur_affectation', 'autre'];
    const libMotif = { refus_equipage: fr ? 'Refus de l’équipage' : 'Crew declined', panne: fr ? 'Panne' : 'Breakdown', incident: 'Incident', equipage_indisponible: fr ? 'Équipage indisponible' : 'Crew unavailable', erreur_affectation: fr ? 'Affectation incorrecte' : 'Wrong assignment', autre: fr ? 'Autre' : 'Other' };
    return `<div class="actions" style="flex-wrap:wrap;gap:6px">${reco ? `<select id="ccs-unite-${d.id}" aria-label="${esc(lib[action])}">${reco.unites.filter((l) => !l.actuelle).map(opt).join('')}</select>
      ${action === 'reaffecter_ccs' ? `<select id="ccs-motif-${d.id}" aria-label="${fr ? 'Motif' : 'Reason'}">${motifs.map((m) => `<option value="${m}">${esc(libMotif[m])}</option>`).join('')}</select>` : ''}
      <button type="button" class="btn pri" data-ccs-affecter="${action}" data-id="${d.id}" data-version="${d.version}">${esc(lib[action])}</button>
      <span class="note">${esc(fr ? 'OG recommande, le CCS décide.' : 'OG recommends, the centre decides.')}</span>`
      : `<button type="button" class="btn" data-ccs-reco="${d.id}">${esc(lib[action])}</button>`}
      ${a.includes('desaffecter_ccs') ? `<button type="button" class="btn" data-ccs-affecter="desaffecter_ccs" data-id="${d.id}" data-version="${d.version}">${esc(lib.desaffecter_ccs)}</button>` : ''}</div>`;
  }
  function bipMission() {
    if (window.ArrimoSon) return window.ArrimoSon.jouer('alerte');   // même réglage que le reste d'Arrimo (bouton de l'en-tête)
    try { const ac = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.45].forEach((d) => { const o = ac.createOscillator(); const g = ac.createGain();
      o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + d); o.stop(ac.currentTime + d + 0.3); }); } catch { /* son bloqué */ }
  }
  const libMission = (m) => `${esc(m.numero)} · ${esc(t('mi.' + m.statut))}`;
  /* Mission proposée par le CCS (16 nov. 2026) : Arrimo transmet, le CCS décide, l'équipage accepte ou refuse */
  function missionsCcs() {
    const libres = etat.vehicules.filter((v) => (v.etat || 'disponible') === 'disponible' && !v.mission);
    const f = etat.mission || {};
    const liste = etat.missions || [];
    return `<section class="carte-s" id="missions-ccs"><h2>${t('mi_titre')}</h2><p class="note">${t('mi_aide')}</p>
      ${libres.length ? `<div style="display:grid;gap:6px;max-width:560px"><label for="mi-unite">${t('c_unite')}</label><select id="mi-unite" style="min-height:48px;font-size:17px;max-width:100%"><option value="">—</option>${libres.map((v) => `<option value="${v.id}"${String(v.id) === String(f.unite || '') ? ' selected' : ''}>${esc(v.numero)} · ${esc(lieuActuel(v))}</option>`).join('')}</select>
        <label for="mi-lieu">${t('mi_lieu')}</label><input id="mi-lieu" maxlength="120" autocomplete="off" value="${esc(f.lieu || '')}" placeholder="${t('mi_lieu_ex')}" style="min-height:48px;font-size:17px;width:100%">
        <label for="mi-prio">${t('priorite')}</label><select id="mi-prio" style="min-height:48px;font-size:17px">${['immediate', 'urgente', 'non_urgente'].map((x) => `<option value="${x}"${f.priorite === x ? ' selected' : ''}>${esc(t('prio.' + x))}</option>`).join('')}</select>
        <label for="mi-cat">${t('categorie')}</label><select id="mi-cat" style="min-height:48px;font-size:17px">${Object.keys(TXT[L].cat).map((x) => `<option value="${x}"${f.categorie === x ? ' selected' : ''}>${esc(t('cat.' + x))}</option>`).join('')}</select>
        <button class="btn pri" type="button" data-act="proposer-mission" style="margin-top:10px">${t('mi_proposer')}</button></div>` : `<p class="note">${t('mi_aucune_dispo')}</p>`}
      ${liste.length ? `<table class="classe" style="margin-top:12px"><thead><tr><th>${t('mi_num')}</th><th>${t('c_unite')}</th><th>${t('mi_lieu')}</th><th>${t('c_etat')}</th><th></th></tr></thead><tbody>
        ${liste.map((m) => `<tr data-mission="${esc(m.numero)}"><td data-l="${t('mi_num')}"><strong>${esc(m.numero)}</strong> · ${esc(t('prio.' + m.priorite))}</td><td data-l="${t('c_unite')}">${esc(m.unite)}</td><td data-l="${t('mi_lieu')}">${esc(m.lieu)}</td>
          <td data-l="${t('c_etat')}">${esc(t('mi.' + m.statut))}${m.motif_refus ? ` (${esc(t('mi_motif.' + m.motif_refus))})` : ''}</td>
          <td>${m.peut_annuler && ['proposee', 'acceptee', 'sur_place'].includes(m.statut) ? `<button class="btn" type="button" data-mi="annuler" data-id="${m.id}" data-version="${m.version}">${t('mi_annuler')}</button>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}</section>`;
  }
  function carteMissionAmb(u) {
    const m = (etat.missions || []).find((x) => x.unite_id === u.id && ['proposee', 'acceptee', 'sur_place'].includes(x.statut));
    if (!m) return '';
    const btn = (a, pri = false) => `<button class="btn${pri ? ' pri' : ''}" type="button" data-mi="${a}" data-id="${m.id}" data-version="${m.version}" style="min-height:52px;font-size:18px">${t('mi_' + a)}</button>`;
    return `<section class="carte-s" id="mission-ccs" style="border:2px solid ${m.statut === 'proposee' ? '#DC2626' : '#2563EB'}"><h2>${t('mi_recue', { numero: m.numero })}</h2>
      <p style="font-size:18px"><strong>${esc(m.lieu)}</strong><br>${esc(t('prio.' + m.priorite))} · ${esc(t('cat.' + m.categorie))}</p><p class="note">${t('mi_par_ccs')} · ${esc(t('mi.' + m.statut))}</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">${m.statut === 'proposee' ? `${btn('accepter', true)}<label class="lbl" for="mi-motif-${m.id}">${t('mi_choisir_motif')}</label><select id="mi-motif-${m.id}" style="min-height:48px">${['equipage_indisponible', 'deja_en_mission', 'hors_secteur', 'autre'].map((x) => `<option value="${x}">${esc(t('mi_motif.' + x))}</option>`).join('')}</select>${btn('refuser')}` : `${m.statut === 'acceptee' ? btn('sur_place', true) : ''}${btn('terminer')}`}</div>
      ${m.statut !== 'proposee' ? `<p class="note">${t('mi_suite')}</p>` : ''}</section>`;
  }
  async function ouvrirVehicule(id) {
    try {
      const { vehicule: v, etats, transports } = await api('GET', `/secours/vehicules/${Number(id)}`);
      const d = $('#fiche-vehicule');
      d.innerHTML = `<form method="dialog"><button type="submit" class="btn">${esc(t('fermer_fiche'))}</button></form>
        <h2 id="titre-fiche-vehicule">${esc(t('flotte_fiche'))} · ${esc(v.numero)}</h2>
        <p>${esc(v.organisation)} · ${pastilleV(v.etat)}${v.destination ? ` · ${esc(v.destination)}` : ''}</p>
        <p class="note">${v.position?.le ? `${esc(t('flotte_position'))} · ${esc(heure(v.position.le))}` : esc(t('sans_position'))}</p>
        <h3>${esc(t('fv_mission'))}</h3><p>${v.mission ? `<strong>${esc(v.mission.numero)}</strong> · ${esc(v.mission.type === 'prealerte' ? t('e_' + v.mission.statut) : v.mission.type === 'mission' ? t('mi.' + v.mission.statut) : t('trs.' + v.mission.statut))}` : esc(t('fv_aucune'))}</p>
        <h3>${esc(t('flotte_etats'))}</h3><ul>${etats.map((x) => `<li>${esc(heure(x.cree_le))} · ${pastilleV(x.etat)}${x.destination ? ` · ${esc(x.destination)}` : ''}</li>`).join('') || '<li>—</li>'}</ul>
        <h3>${esc(t('o_transports'))}</h3><ul>${transports.map((x) => `<li><strong>${esc(x.numero)}</strong> · ${esc(x.origine)} → ${esc(x.destination)} · ${esc(t('trs.' + x.statut))}
          ${window.ArrimoSillage?.bouton('demande_transport', x.id) || ''}</li>`).join('') || '<li>—</li>'}</ul>`;
      if (!d.open) d.showModal();
    } catch (e) {
      etat.erreur = e.message;
      rendre();
    }
  }
  function tableauFlotte() {
    const age = (d) => { const n = d ? Math.round((Date.now() - new Date(d).getTime()) / 60000) : null; return n == null ? '—' : n < 60 ? t('ma_min', { n }) : n < 1440 ? `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}` : heure(d); };
    const F = { tous: () => true, disponible: (v) => v.etat === 'disponible' && !v.mission, engages: (v) => !!v.mission || ['en_route', 'sur_place', 'transport_hopital'].includes(v.etat), a_l_hopital: (v) => v.etat === 'a_l_hopital', hors_service: (v) => v.etat === 'hors_service' };
    const choisi = F[etat.flotteFiltre] ? etat.flotteFiltre : 'tous';
    const nom = (k) => (k === 'tous' ? t('fl_tous') : k === 'engages' ? t('fl_engages') : t('ev.' + k));
    const L0 = etat.vehicules; const lignes = L0.filter(F[choisi]); const td = (l, v) => `<td data-l="${l}">${v}</td>`; const dest = t('destination').split(' (')[0];
    // Résumé de flotte par catégorie (cahier 3) : même correspondance que le serveur (src/vehicules.js, CATEGORIES_FLOTTE)
    const CAT = { disponible: 'disponibles', en_route: 'en_intervention', sur_place: 'en_intervention', transport_hopital: 'en_transport', a_l_hopital: 'a_l_hopital', en_preparation: 'en_preparation', desinfection: 'en_preparation', hors_service: 'indisponibles' };
    const parCat = { disponibles: 0, en_intervention: 0, en_transport: 0, a_l_hopital: 0, en_preparation: 0, indisponibles: 0, sans_etat: 0 };
    for (const v of L0) parCat[CAT[v.etat] || 'sans_etat'] += 1;
    const resume = `<dl class="compteurs flotte-resume" aria-label="${esc(t('fl_resume'))}">${Object.entries(parCat).filter(([k, n]) => k !== 'sans_etat' || n).map(([k, n]) => `<div><dt>${esc(t('fl_cat.' + k))}</dt><dd class="num">${n}</dd></div>`).join('')}</dl>`;
    return `<section class="carte-s"><h2>${t('flotte')}</h2><p class="note">${t('vehicules_aide')}</p>${resume}
      <div class="actions" role="group" aria-label="${t('fl_chercher')}">${Object.keys(F).map((k) => `<button type="button" class="btn" data-flotte-filtre="${k}" aria-pressed="${k === choisi}">${esc(nom(k))} · ${L0.filter(F[k]).length}</button>`).join('')}</div>
      <table class="classe"><thead><tr><th>${t('c_unite')}</th><th>${t('fl_org')}</th><th>${t('c_etat')}</th><th>${t('c_mission')}</th><th>${dest}</th><th>${t('c_lieu')}</th><th>${t('fl_engagement')}</th><th>${t('fl_maj')}</th></tr></thead><tbody>
      ${lignes.map((v) => `<tr data-vehicule="${esc(v.numero)}"><td data-l="${t('c_unite')}"><button type="button" class="btn" data-fiche-vehicule="${v.id}">${esc(v.numero)}</button>${v.plaque ? `<div class="note">${esc(v.plaque)}</div>` : ''}</td>${td(t('fl_org'), esc(v.organisation || '—'))}${td(t('c_etat'), pastilleV(v.etat))}
        ${td(t('c_mission'), v.mission ? `${esc(v.mission.numero)} · ${esc(v.mission.type === 'prealerte' ? t('e_' + v.mission.statut) : v.mission.type === 'mission' ? t('mi.' + v.mission.statut) : t('trs.' + v.mission.statut))}` : '—')}
        ${td(dest, v.destination ? esc(ArrimoCarte.court(v.destination)) : '—')}${td(t('c_lieu'), esc(lieuActuel(v)))}${td(t('fl_engagement'), v.mission ? age(v.mission.modifie_le) : '—')}${td(t('fl_maj'), v.modifie_le ? heure(v.modifie_le) : '—')}</tr>`).join('') || `<tr><td colspan="8">${t('aucun_vehicule')}</td></tr>`}</tbody></table></section>`;
  }
  function positionCarte(u) {
    return `<p style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 8px"><button class="btn" type="button" data-act="actualiser">${t('actualiser')}</button>
      <span class="note">${etat.position ? esc(t('position_prise', { heure: heure(etat.position.le) })) : ''}</span></p><p class="note">${t('position_regle')}</p>`;
  }
  function carteOg(amb) {
    const qs = amb ? ['og_q_reception', 'og_q_manque', 'og_q_urgences', 'og_q_en_cours', 'og_q_transports'] : ['og_q_ccs_route', 'og_q_ccs_attente', 'og_q_urgences', 'og_q_transports'];
    return `<section class="carte-s" aria-label="OG"><h2><img src="og-robot.svg" alt="" width="28" height="28" style="vertical-align:middle;margin-right:8px">${t('og_titre')}</h2>
      <p class="note">${t('og_aide')}</p>
      <div class="grille">${qs.map((k) => `<button type="button" class="btn" data-og="${k}">${t(k)}</button>`).join('')}</div>
      <form id="og-form" style="display:flex;gap:8px;margin-top:10px"><input id="og-q" type="text" maxlength="500" aria-label="${t('og_question')}" placeholder="${t('og_question')}" style="flex:1;min-height:56px;font-size:18px">
        <button class="btn pri" type="submit">${t('og_envoyer')}</button></form>
      ${etat.og ? `<div class="bandeau" role="status" style="margin-top:10px;white-space:pre-line;border-color:var(--principal)">${esc(etat.og)}</div>` : ''}</section>`;
  }
  async function demanderOg(question) {
    if (!question) return;
    try { etat.og = (await api('POST', '/secours/og', { question })).reponse; } catch (e) { etat.og = estReseau(e) ? t('hors_ligne') : e.message; }
    rendre();
  }
  const COUL = { vert: '#16A34A', jaune: '#F59E0B', orange: '#D97706', rouge: '#DC2626' };
  function alertes() {
    const a = etat.destinations.filter((h) => h.urgence?.niveau === 'rouge' || (h.statut_declare && ['saturation', 'delestage'].includes(h.statut_declare.statut)));
    return `<section class="carte-s"><h2>${t('alertes')}</h2>${a.length ? a.map((h) => `<div class="ligne-s"><div><span class="pt-niveau rouge" aria-hidden="true"></span><strong>${esc(h.nom)}</strong></div>
      <div class="note">${esc([h.urgence?.niveau === 'rouge' ? t('alerte_niveau') : null, h.statut_declare && ['saturation', 'delestage'].includes(h.statut_declare.statut) ? `${t('alerte_declare', { statut: t('st.' + h.statut_declare.statut), age: h.statut_declare.age_min })}${h.statut_declare.perime ? ` · ${t('ancien')}` : ''}` : null].filter(Boolean).join(' · '))}</div></div>`).join('') : `<p class="note">${t('aucune_alerte')}</p>`}</section>`;
  }
  let leaflet = null; let carteRegion = null;
  const chargerLeaflet = () => leaflet || (leaflet = new Promise((ok, ko) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'vendor/leaflet/leaflet.js'; js.onload = () => ok(window.L); js.onerror = ko; document.head.appendChild(js);
  }));
  /* Cartes (carte commune ArrimoCarte) : CCS = toute la région ; ambulance = urgences proches et son trajet */
  const etiqHopital = (h) => {
    const d = h.statut_declare && !h.statut_declare.perime && h.statut_declare.statut !== 'ouvert' ? t('st.' + h.statut_declare.statut) : null;
    return `${ArrimoCarte.court(h.nom)} · ${d || (h.urgence ? t(h.urgence.civieres_libres > 1 ? 'civieres' : 'civiere1', { n: h.urgence.civieres_libres }) : t('sans_donnee'))}`;
  };
  const hopitauxCarte = () => etat.destinations.map((h) => ({ ...h, niveau: ArrimoCarte.niveau(h), etiquette: etiqHopital(h),
    details: [h.ville, h.urgence ? t(h.urgence.civieres_libres > 1 ? 'civieres' : 'civiere1', { n: h.urgence.civieres_libres }) : t('sans_donnee'),
      h.statut_declare ? t('declare', { statut: t('st.' + h.statut_declare.statut), age: h.statut_declare.age_min }) : null, h.distance_km != null ? t('vol_oiseau', { km: h.distance_km }) : null] }));
  function ambulanceCarte(v, pos) {
    const p = etat.prealertes.find((x) => x.unite_id === v.id && OUVERTES.includes(x.statut));
    const dest = etat.destinations.find((d) => d.id === (p?.destination_id ?? v.destination_id));
    const mission = ['en_route', 'sur_place', 'transport_hopital'].includes(v.etat) || Boolean(p);
    const min = p ? minutes(p.heure_prevue) : null;
    const lettre = dest ? ArrimoCarte.lettre(dest.nom) : null;
    return { idVehicule: v.id, libFiche: t('flotte_fiche'), numero: v.numero, latitude: pos?.latitude, longitude: pos?.longitude, mission, etat: v.etat,
      etiquette: `${v.numero}${lettre && mission ? ` → ${lettre}${min != null && min > 0 ? ` · ${min} min` : ''}` : ` · ${v.etat ? t('ev.' + v.etat).toLowerCase() : t('non_declare')}`}`,
      details: [v.plaque, v.etat ? t('ev.' + v.etat) : t('non_declare'), dest ? t('vers', { dest: dest.nom }) : null, p ? `${t('arrivee_prevue')} : ${eta(p)}` : null, v.modifie_le ? t('maj', { heure: heure(v.modifie_le) }) : null],
      vers: p && dest ? { latitude: dest.latitude, longitude: dest.longitude } : null, minutes: min != null && min > 0 ? min : null };
  }
  async function dessinerCarte() {
    const zone = document.getElementById('carte-region'); if (!zone) return;
    await ArrimoCarte.dessiner(zone, { langue: L, hopitaux: hopitauxCarte(), hebergements: etat.hebergements || [],
      ambulances: etat.vehicules.filter((v) => v.position).map((v) => ambulanceCarte(v, v.position)) });
  }
  async function dessinerCarteAmbulance(u) {
    const zone = document.getElementById('carte-amb'); if (!zone) return;
    const v = etat.vehicules.find((x) => x.id === u.id) || { id: u.id, numero: u.numero };
    const pos = etat.position || v.position || u.position;
    const p = etat.prealertes.find((x) => x.unite_id === u.id && OUVERTES.includes(x.statut));
    // Urgences proches (les plus proches d'abord) et son propre trajet ; l'hôpital de destination est toujours montré
    const hops = hopitauxCarte().filter((h, i) => i < 5 || (p && h.id === p.destination_id));
    await ArrimoCarte.dessiner(zone, { langue: L, hopitaux: hops, ambulances: pos ? [ambulanceCarte(v, pos)] : [] });
  }
  function missionsVisibles() {
    const u = uniteCourante();
    const superviseur = etat.moi.utilisateur.role === 'superviseur_secours';
    return etat.transports.filter((d) => superviseur || d.unite_id == null || d.unite_id === u?.id);
  }
  function filtresMissions() {
    const maintenant = Date.now();
    const aujourdHui = new Date().toDateString();
    return {
      rm_toutes: () => true,
      rm_a_accepter: (d) => d.statut === 'demandee',
      rm_acceptees: (d) => d.statut === 'acceptee',
      rm_programmees: (d) => d.statut === 'acceptee' && new Date(d.plage_confirmee_debut).getTime() > maintenant,
      rm_en_cours: (d) => ['en_route', 'pris_en_charge'].includes(d.statut),
      rm_remise: (d) => d.statut === 'arrivee' && !d.terminee_le && !!d.motif_transport,
      rm_retards: (d) => ['demandee', 'acceptee'].includes(d.statut) && !!(d.plage_confirmee_fin || d.plage_fin)
        && new Date(d.plage_confirmee_fin || d.plage_fin).getTime() < maintenant,
      rm_terminees: (d) => !!(d.terminee_le || (!d.motif_transport && d.arrivee_le))
        && new Date(d.terminee_le || d.arrivee_le).toDateString() === aujourdHui,
      rm_refusees: (d) => d.statut === 'refusee',
      rm_annulees: (d) => d.statut === 'annulee',
      rm_incidents: (d) => d.incident_le && !d.terminee_le,
    };
  }
  function carteTransports(amb) {
    const u = uniteCourante();
    const missions = missionsVisibles();
    const filtres = filtresMissions();
    const filtre = Object.hasOwn(filtres, etat.filtreMissions) ? etat.filtreMissions : 'rm_toutes';
    const boutons = Object.entries(filtres).map(([cle, garder]) =>
      `<button type="button" class="btn" data-filtre-missions="${cle}" aria-pressed="${cle === filtre}">${esc(t(cle))} · ${missions.filter(garder).length}</button>`).join('');
    const lignes = missions.filter(filtres[filtre]).map((d) => {
      const infos = [...(d.infos?.accessibilite || []).map((x) => t('acc.' + x)), ...(d.infos?.accompagnateur ? [t('accompagnateur')] : []), ...(d.infos?.langue ? [t('langue', { l: d.infos.langue.toUpperCase() })] : [])];
      const a = amb ? d.actions : [];
      const unites = etat.unites.filter((x) => x.organisation_id === d.organisation_id
        && (!d.motif_transport || !d.type_vehicule || d.type_vehicule === x.type_vehicule));
      const choisirUnite = a.includes('accepter') || a.includes('affecter') || (a.includes('en_route') && !d.unite_id);
      const uniteParDefaut = d.unite_id || (unites.some((x) => x.id === u?.id) ? u.id : unites[0]?.id);
      const dateLocale = (v) => {
        if (!v) return '';
        const d = new Date(v);
        return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      };
      const horaires = a.includes('replanifier') ? `<details><summary>${t('rm_replanifier')}</summary>
        <div><label for="tr-debut-${d.id}">${t('rm_debut')}</label><input type="datetime-local" id="tr-debut-${d.id}" data-tr-horaire required value="${dateLocale(d.plage_confirmee_debut || d.plage_debut)}"></div>
        <div><label for="tr-fin-${d.id}">${t('rm_fin')}</label><input type="datetime-local" id="tr-fin-${d.id}" data-tr-horaire required value="${dateLocale(d.plage_confirmee_fin || d.plage_fin)}"></div>
        <button type="button" class="btn" data-tr="replanifier" data-id="${d.id}" data-version="${d.version}">${t('rm_replanifier')}</button></details>` : '';
      const selectUnite = choisirUnite && unites.length ? `<div><label for="tr-unite-${d.id}">${t('rm_vehicule')}</label>
        <select id="tr-unite-${d.id}">${unites.map((unite) => `<option value="${unite.id}"${unite.id === uniteParDefaut ? ' selected' : ''}>${esc(unite.numero)}</option>`).join('')}</select></div>` : '';
      return `<div class="ligne-s"><div><strong>${esc(d.numero)}</strong>${d.sens ? ` · ${esc(dT().sens[d.sens] || '')}` : ''} · ${esc(d.resident_ref)} · <b>${esc(t('trs.' + d.statut))}</b>${d.suite_de_numero ? ` · <span class="note">${esc(L === 'en' ? `next mission, after ${d.suite_de_numero}` : `prochaine mission, après ${d.suite_de_numero}`)}</span>` : ''}<br>
        <span class="note">${esc(t('tr_de', { origine: `${d.origine}${d.origine_adresse ? `, ${d.origine_adresse}` : ''}` }))} ${esc(t('tr_vers', { dest: d.destination }))}${d.heure_souhaitee ? ` · ${esc(t('tr_heure', { heure: heure(d.heure_souhaitee) }))}` : ''}${d.unite ? ` · ${esc(d.unite)}` : ''}</span>
        ${d.motif_transport ? `<br><span class="note">${esc(t('tp_motif', { m: t('tp_m.' + d.motif_transport) }))} · ${esc(d.plage_confirmee_debut ? t('tp_plage_conf', { d: heure(d.plage_confirmee_debut), f: heure(d.plage_confirmee_fin) }) : t('tp_plage', { d: heure(d.plage_debut), f: heure(d.plage_fin) }))}${d.type_vehicule ? ` · ${esc(t('tp_v.' + d.type_vehicule))}` : ''}</span>` : ''}
        ${infos.length ? `<br><span class="note">${esc(infos.join(' · '))}</span>` : ''}
        ${d.categorie_urgence || d.hopital_prefere ? `<br><span class="note">${esc([d.categorie_urgence ? t('tr_cat', { cat: t('cat.' + d.categorie_urgence) }) : null, d.hopital_prefere ? t('tr_pref', { h: d.hopital_prefere }) : null].filter(Boolean).join(' · '))}</span>` : ''}</div>
        ${a.length ? `<div class="grille" style="min-width:min(100%,320px)">${selectUnite}${a.includes('accepter') && unites.length ? `<button class="btn pri" data-tr="accepter" data-id="${d.id}" data-version="${d.version}">${t('rm_accepter')}</button>` : ''}
          ${a.includes('affecter') && unites.length ? `<button class="btn" data-tr="affecter" data-id="${d.id}" data-version="${d.version}">${t('rm_affecter')}</button>` : ''}${horaires}
          ${a.includes('refuser') ? `<div><label for="tr-refus-${d.id}">${t('rm_motif')}</label><select id="tr-refus-${d.id}" required><option value="">${t('rm_choisir_motif')}</option>${['aucune_unite', 'hors_territoire', 'autre'].map((motif) => `<option value="${motif}">${t('rm_' + motif)}</option>`).join('')}</select>
          <button class="btn" data-tr="refuser" data-id="${d.id}" data-version="${d.version}">${t('tr_refuser')}</button></div>` : ''}
          ${d.statut === 'pris_en_charge' && amb && (!d.destination_type || d.destination_type === 'hopital') ? `<button class="btn pri" data-tr-pa="${d.id}">${esc(t('tr_prealerte', { dest: d.hopital_prefere || d.destination }))}</button>` : ''}
          ${a.includes('prealerter') ? `<label class="lbl" for="tr-eta-${d.id}">${t('pa_eta')}</label><select id="tr-eta-${d.id}">${['', 5, 10, 15, 20, 30, 45, 60, 90].map((m) => `<option value="${m}">${m === '' ? t('pa_eta_inconnue') : `${m} min`}</option>`).join('')}</select>
            <button class="btn" data-tr-prealerter="${d.id}" data-version="${d.version}">${esc(t(d.prealerte_le ? 'pa_maj' : 'pa_envoyer', { dest: d.destination }))}</button>` : ''}
          ${['sur_place', 'partir_destination', 'remis', 'terminer'].filter((x) => a.includes(x)).map((x) => `<button class="btn pri" data-tr-etape="${x}" data-id="${d.id}" data-version="${d.version}">${t('tr_' + x)}</button>`).join('')}
          ${a.includes('incident') ? `<input id="tr-inc-${d.id}" maxlength="300" placeholder="${esc(t('tr_incident_motif'))}" aria-label="${esc(t('tr_incident_motif'))}" style="max-width:220px"><button class="btn" data-tr-etape="incident" data-id="${d.id}" data-version="${d.version}">${t('tr_incident')}</button>` : ''}
          ${['en_route', 'pris_en_charge', 'arrivee'].filter((x) => a.includes(x)).map((x) => `<button class="btn${x === 'arrivee' ? '' : ' pri'}" data-tr="${x}" data-id="${d.id}" data-version="${d.version}" data-confirmer="${esc(t('tr_confirmer_' + x, { dest: d.destination }))}">${t('tr_' + x)}</button>`).join('')}</div>` : ''}
        ${[['sur_place_le', 'tr_fait_sur_place'], ['pris_en_charge_le', 'tr_fait_pris'], ['arrivee_le', 'tr_fait_arrivee'], ['remis_le', 'tr_fait_remis'], ['terminee_le', 'tr_fait_terminee']].filter(([k]) => d[k]).length ? `<p class="note">${[['sur_place_le', 'tr_fait_sur_place'], ['pris_en_charge_le', 'tr_fait_pris'], ['arrivee_le', 'tr_fait_arrivee'], ['remis_le', 'tr_fait_remis'], ['terminee_le', 'tr_fait_terminee']].filter(([k]) => d[k]).map(([k, l]) => `${t(l)} ${heure(d[k])}`).join(' · ')}</p>` : ''}
        ${d.incident_le ? `<p class="erreur"><svg class="ic" aria-hidden="true" focusable="false"><use href="/icones.svg#i-triangle-alert"/></svg> ${esc(t('tr_incident_le', { h: heure(d.incident_le) }))} : ${esc(d.incident_motif || '')}</p>` : ''}
        ${d.prealerte_le ? `<p class="note">${esc(t('pa_etat', { h: heure(d.prealerte_le), eta: d.prealerte_eta_min == null ? t('pa_eta_inconnue') : `${d.prealerte_eta_min} min` }))} · <b>${t(d.prealerte_recue_le ? 'pa_recue' : 'pa_attente')}</b></p>` : ''}</div>`;
    });
    const vue = window.ArrimoVueTransferts;
    const tableau = vue.rendre(missions.filter(filtres[filtre]).map(vue.depuisTransport), {
      sections: true, heure, actions: (l) => window.ArrimoSillage?.bouton('demande_transport', l.id) || '',
    });
    return `<section class="carte-s"><h2>${t('transports')}</h2><p class="note">${t('tr_aide')}</p><div class="actions">${boutons}</div>
      <details><summary>${esc(t('rm_tableau'))}</summary>${tableau}</details>
      ${lignes.join('') || `<p class="note">${t('tr_aucune')}</p>`}</section>`;
  }
  const ligneListe = (p) => `<div class="ligne-s prio-${esc(p.priorite)}" style="padding-left:10px"><div style="flex:1 1 100%"><strong>${esc(p.numero)}</strong> · ${esc(p.unite)} → ${esc(p.destination)}
    <div class="note">${t('prio.' + p.priorite)} · ${t('cat.' + p.categorie)} · ${t('s_' + p.statut)}${OUVERTES.includes(p.statut) ? ` · ${p.eta?.minutes != null ? `${p.eta.minutes} min · ${p.eta.distance_km} km` : esc(eta(p))}` : ''}</div>${reponseHopital(p)}</div></div>`;

  function rendre() {
    const saisie = document.getElementById('og-q')?.value || ''; const actif = document.activeElement?.id;
    rendreEcran();
    const champ = document.getElementById('og-q');
    if (champ && saisie) champ.value = saisie;
    if (champ && actif === 'og-q') champ.focus();
    // Recherche de l'historique : la saisie et le curseur restent en place malgré les mises à jour en direct
    const rh = document.getElementById('recherche-hist');
    if (rh && actif === 'recherche-hist') { rh.focus(); const n = rh.value.length; rh.setSelectionRange(n, n); }
  }
  /** Tableau de bord de l'équipage (cahier ultime, 4.4) : missions à accepter, acceptées, en cours, terminées aujourd'hui, retards, incidents. */
  function resumeMissions() {
    const lignes = missionsVisibles();
    const filtres = filtresMissions();
    const titre = etat.moi.utilisateur.role === 'superviseur_secours' ? 'rm_organisation' : 'rm_titre';
    return `<section class="carte-s"><h2>${esc(t(titre))}</h2><div class="kpis-amb">
      ${Object.entries(filtres).filter(([cle]) => cle !== 'rm_toutes').map(([cle, garder]) => {
        const n = lignes.filter(garder).length;
        const alerte = n && ['rm_a_accepter', 'rm_retards', 'rm_incidents'].includes(cle);
        return `<button type="button" class="kpi-amb ds-kpi${alerte ? ' kpi-alerte alerte' : ''}" style="--k-couleur:var(--m-${alerte ? 'urgences' : 'transferts'})" data-filtre-missions="${cle}"><b class="num ds-kpi-val">${n}</b><span class="ds-kpi-lib">${esc(t(cle))}</span></button>`;
      }).join('')}</div></section>`;
  }
  function rendreEcran() {
    if (!etat.moi) return;
    enTete();
    const m = $('#contenu'); const amb = ROLES_AMB.includes(etat.moi.utilisateur.role);
    const repartiteur = ['repartiteur', 'superviseur_secours'].includes(etat.moi.utilisateur.role);
    const alertesCrise = (etat.alertesCrise || []).map((x) => `<section class="carte-s crise-c"><h2>${esc(t('cr_titre', { numero: x.numero, lieu: x.lieu }))}${x.simulation ? ` <span class="pastille-n">${t('cr_sim')}</span>` : ''}</h2>
      <p><b>${esc(t(`cr_st_${x.statut}`))}</b>${x.unite ? ` · ${esc(x.unite)}` : ''}</p>
      <div class="actions">${['envoyee', 'escaladee'].includes(x.statut) ? `<button class="btn pri" data-crise-act="accuser" data-id="${x.id}">${t('cr_accuser')}</button>` : ''}
        ${x.statut === 'recue' ? `<button class="btn pri" data-crise-act="accepter" data-id="${x.id}">${t('cr_accepter')}</button><button class="btn" data-crise-act="refuser" data-id="${x.id}">${t('cr_refuser')}</button>` : ''}
        ${x.statut === 'acceptee' && repartiteur ? `<label for="cr-u-${x.id}">${t('cr_unite')}</label><select id="cr-u-${x.id}">${(etat.vehicules || []).map((v) => `<option value="${v.id}">${esc(v.numero)}${v.etat ? ` · ${esc(t('ev.' + v.etat))}` : ''}</option>`).join('')}</select>
          <label for="cr-eta-${x.id}">${t('cr_eta')}</label><input id="cr-eta-${x.id}" type="number" min="0" max="600" style="max-width:110px"><button class="btn pri" data-crise-act="affecter" data-id="${x.id}">${t('cr_affecter')}</button>` : ''}</div>
      <details><summary>${t('cr_plus')}</summary><p>${esc(t('cr_detail', { motif: x.motif.replaceAll('_', ' '), gravite: x.gravite ? t('gravites.' + x.gravite) : '—', n: x.residents, a: x.a_placer }))}</p>${x.point_rassemblement ? `<p>${esc(t('cr_point', { p: x.point_rassemblement }))}</p>` : ''}<p class="note">${t('cr_note')}</p></details></section>`).join('');
    const msg = `${alertesCrise}${etat.erreur ? `<p class="erreur" role="alert">${esc(etat.erreur)}</p>` : ''}${etat.message ? `<p class="bandeau" role="status">${esc(etat.message)}</p>` : ''}`;
    if (!amb) {
      const ouvertes = etat.prealertes.filter((p) => OUVERTES.includes(p.statut));
      // CCS simplifié (13 nov. 2026) : état des véhicules (carte et liste) et disponibilité des urgences ; aucune attribution
      // CCS par onglets (maquette) : vue régionale, flotte, préalertes, demandes des établissements, historique, OG
      const opts = [...etat.vehicules.filter((v) => v.position).map((v) => [`u:${v.id}`, `${v.numero} · ${lieuActuel(v)}`]), ...(etat.hebergements || []).map((e) => [`e:${e.id}`, ArrimoCarte.court(e.nom)])];
      const r = etat.classees; const o = ongletCourant(false);
      const fermees = etat.prealertes.filter((p) => !OUVERTES.includes(p.statut));
      const bandeau = `<p class="bandeau" style="border-color:#F59E0B"><strong>${t('ccs_consult')}</strong> ${t('ccs_consult_suite')}</p>`;
      const flotte = `<details class="carte-s flotte-ccs"${etat.flotteOuverte ? ' open' : ''}><summary>${esc(t('flotte_details', { n: etat.vehicules.length }))}</summary>${tableauFlotte()}</details>`;
      const enCoursPa = `<section class="carte-s"><h2>${t('ccs_en_cours')}</h2>${ouvertes.map(ligneListe).join('') || `<p class="note">${t('aucune')}</p>`}</section>`;
      const sections = {
        missions: `${chiffresCcs()}${etat.interventionsDemo ? appelsDemo() : ''}${demandesEtablissements()}${missionsCcs()}${enCoursPa}`,
        capacites: `${bandeau}${couvertureCcs()}${resumeOg()}
          <section class="carte-s" id="ccs-capacites"><h2>${t('classees')}</h2><label for="depart">${t('depuis')}</label><select id="depart" style="min-height:48px;font-size:17px;max-width:100%">${opts.map(([v, l]) => `<option value="${v}"${v === etat.depart ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
            ${r?.depart ? `<p class="note">${esc(r.depart.le ? t('classees_aide', { depart: r.depart.nom || '', heure: heure(r.depart.le) }) : t('classees_aide_lieu', { depart: ArrimoCarte.court(r.depart.nom || '') }))}</p>` : ''}${tableauClasse(r, { demander: true })}
            <details class="voir-carte"><summary class="btn">${t('voir_carte')}</summary><div id="carte-region" style="height:min(60vh,440px);margin-top:10px"></div></details></section>
          ${formulaireDemande()}`,
        chrono: carteChrono(false),
        historique: historiqueRecherche(fermees, etat.transports),
        og: carteOg(false),
      };
      sections.bourse = sections.capacites;
      const centre = window.ArrimoCentre?.section(o, { moi: etat.moi, classees: etat.classees, demo: etat.moi.demo, resumeOg, tableauClasse: () => tableauClasse(etat.classees, { demander: true }) });
      m.innerHTML = `${msg}${centre ?? sections[o] ?? sections.missions}`;
      window.ArrimoCentre?.brancher(m);
      if (o === 'accueil' && document.getElementById('carte-region')) dessinerCarte().catch(() => {});
      const det = m.querySelector('.voir-carte'); if (det) det.addEventListener('toggle', () => { if (det.open) dessinerCarte().catch(() => {}); });
      return;
    }
    const u = uniteCourante();
    if (!u) { m.innerHTML = `${msg}<section class="carte-s"><p>${t('aucune_unite')}</p></section>`; return; }
    const enCours = etat.prealertes.find((p) => p.unite_id === u.id && OUVERTES.includes(p.statut));
    const enAttente = lireFile().some((x) => x.chemin === '/secours/prealertes' && Number(x.corps.unite_id) === u.id);
    const recentes = etat.prealertes.filter((p) => p.unite_id === u.id && !OUVERTES.includes(p.statut));
    const superviseur = etat.moi.utilisateur.role === 'superviseur_secours';
    const r = etat.classees; const o = ongletCourant(true);
    const sections = {
      // Mission en cours d'abord (préalerte 911 ou transport) ; « aucune mission active » n'est jamais affiché pendant une préalerte
      mission: `${enCours ? carteEnCours(enCours) : ''}${carteMissionAmb(u)}${enCours && !missionActive(u) ? '' : carteMissionActive(u)}${superviseur ? resumeMissions() : `<details class="carte-s autres-missions"${etat.autresOuvertes ? ' open' : ''}><summary>${esc(t('autres_missions'))}</summary>${carteTransports(true)}</details>`}${carteVehicule(u)}${enCours || enAttente ? '' : formulaire(u)}`,
      urgences: `<section class="carte-s"><h2>${t('classees')}</h2>${positionCarte(u)}
        ${r?.depuis_etab ? `<label for="depart-amb">${t('depuis_attente')}</label><select id="depart-amb" style="min-height:48px;font-size:17px;max-width:100%">${(etat.hebergements || []).map((e) => `<option value="e:${e.id}"${`e:${e.id}` === etat.departAmb ? ' selected' : ''}>${esc(ArrimoCarte.court(e.nom))}</option>`).join('')}</select>` : ''}
        ${r?.depart ? `<p class="note">${esc(r.depart.le ? t('classees_aide', { depart: u.numero, heure: heure(r.depart.le) }) : t('classees_aide_lieu', { depart: ArrimoCarte.court(r.depart.nom || '') }))}</p>` : ''}${tableauClasse(r, { choisir: !enCours })}
        <details class="voir-carte"><summary class="btn">${t('voir_carte')}</summary><div id="carte-amb" style="height:320px;margin-top:10px"></div></details></section>`,
      transports: carteTransports(true),
      chrono: `${compteurMission(u)}<details class="carte-s ch-detail"${etat.chrono?.a_la_porte?.some((x) => x.unite === u.numero) ? ' open' : ''}><summary>${t('cg_detail')}</summary>${carteChrono(true)}</details>`,
      historique: `${superviseur ? `<section class="carte-s"><h2>${t('organisation')}</h2>${etat.prealertes.filter((p) => OUVERTES.includes(p.statut)).map(ligneListe).join('') || `<p class="note">${t('aucune')}</p>`}</section>` : ''}
        ${historiqueAmb(u, recentes)}`,
      og: carteOg(true),
    };
    sections.missions = `${sections.mission}${sections.transports}`;
    const centre = window.ArrimoCentre?.section(o, { moi: etat.moi, unite: u, demo: etat.moi.demo, compteur: compteurMission(u) });
    m.innerHTML = `${msg}${centre ?? sections[o] ?? sections.mission}`;
    window.ArrimoCentre?.brancher(m);
    if (o === 'accueil' && document.getElementById('carte-amb')) dessinerCarteAmbulance(u).catch(() => {});
    const det = m.querySelector('.voir-carte'); if (det) det.addEventListener('toggle', () => { if (det.open) dessinerCarteAmbulance(u).catch(() => {}); });
  }

  /* Chrono (19 nov. 2026) : les mêmes heures que l'urgence ; l'équipage peut signaler son départ (H15) après la civière libérée. */
  function dureesChronoPlanifiees(amb, filtres) {
    const termes = ['vehicule', 'organisation', 'etablissement'].map((cle) => String(filtres[cle] || '').trim().toLocaleLowerCase());
    const lignes = (amb ? missionsVisibles() : etat.transports).filter((d) => d.durees_planifiees && d.statut !== 'a_valider'
      && (!termes[0] || d.unite?.toLocaleLowerCase().includes(termes[0]))
      && (!termes[1] || d.organisation?.toLocaleLowerCase().includes(termes[1]))
      && (!termes[2] || [d.origine, d.destination].some((n) => n?.toLocaleLowerCase().includes(termes[2]))));
    if (!lignes.length) return '';
    const delais = ['reponse', 'mobilisation', 'vers_prise_en_charge', 'attente_prise_en_charge', 'trajet_patient', 'attente_remise', 'remise_en_condition', 'engagement'];
    return `<section class="carte-s"><h2>${esc(t('ch_planifies'))}</h2><p class="note">${esc(t('ch_planifies_note'))}</p>
      <div class="tableau"><table data-transferts-commun><thead><tr><th>${esc(t('c_transport'))}</th>
        ${delais.map((k) => `<th>${esc(t('ch_delais.' + k))}</th>`).join('')}</tr></thead><tbody>
        ${lignes.map((d) => `<tr><th scope="row">${esc(d.numero)} ${window.ArrimoSillage?.bouton('demande_transport', d.id) || ''}</th>
          ${delais.map((k) => `<td>${d.durees_planifiees[k] == null ? '—' : `${esc(d.durees_planifiees[k])} min`}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div></section>`;
  }
  /* Grand compteur Chrono de l'équipage (cahier V4 3.3, 26 nov. 2026) : mission en cours seulement ; compte à rebours jusqu'à
     l'arrivée estimée (GPS du serveur, sinon heure prévue), puis temps sur place. Durées tirées des horodatages du serveur,
     mises à jour chaque seconde ; aucune estimation inventée. */
  function finEstimee(p) {
    if (p.eta?.minutes != null && p.eta?.le) return new Date(p.eta.le).getTime() + p.eta.minutes * 60000;
    return p.heure_prevue ? new Date(p.heure_prevue).getTime() : null;
  }
  function compteurMission(u) {
    const p = etat.prealertes.find((x) => x.unite_id === u.id && OUVERTES.includes(x.statut));
    // Cohérence (cahier §7) : le compteur suit seulement la mission affectée à CE véhicule ; une demande encore sans véhicule n'est jamais chronométrée ici
    const d0 = p ? null : missionActive(u); const d = d0 && d0.unite_id === u.id ? d0 : null;
    if (!p && !d) return `<section class="carte-s chrono-grand"><h2>${t('cg_titre')}</h2><p class="note">${t('cg_aucune')}</p></section>`;
    let mode; let repere; let libelle; let etapes; let distance = null; let numero; let vers; let categorie;
    if (p) {
      const arrivee = p.arrivee_confirmee_le || p.arrivee_signalee_le; const fin = finEstimee(p);
      numero = p.numero; vers = p.destination; categorie = t('cat.' + p.categorie);
      etapes = [['cg_envoyee', p.cree_le], ['cg_recue', p.prise_en_compte_le || p.recue_le], ['cg_arrivee', arrivee], ['cg_remise', p.remise_le]];
      if (arrivee) { mode = 'depuis'; repere = arrivee; libelle = t('cg_sur_place'); }
      else if (fin) { mode = 'jusqua'; repere = new Date(fin).toISOString(); libelle = t('cg_avant_arrivee'); distance = p.eta?.distance_km ?? null; }
      else { mode = 'depuis'; repere = p.cree_le; libelle = t('cg_sans_eta'); }
    } else {
      numero = d.numero; vers = d.statut === 'en_route' && !d.sur_place_le ? d.origine : d.destination; categorie = t('cg_transport');
      etapes = [['cg_acceptee', d.acceptee_le], ['cg_en_route', d.en_route_le], ['cg_sur_place_dep', d.sur_place_le], ['cg_prise', d.pris_en_charge_le], ['cg_arrivee', d.arrivee_le], ['cg_remise', d.remis_le], ['cg_liberee', d.terminee_le]];
      const derniere = [...etapes].reverse().find(([, h]) => h);
      mode = 'depuis'; repere = derniere ? derniere[1] : d.cree_le; libelle = derniere ? t('cg_depuis_etape', { e: t(derniere[0]) }) : t('cg_en_attente');
    }
    const faites = etapes.filter(([, h]) => h).length;
    // T−5 : préparation du patient (indicateur vert dès la confirmation) et de l'accueil ; objectif avant l'arrivée estimée
    const VT = window.ArrimoVueTransferts;
    const fin5 = p ? finEstimee(p) : null;
    const prep = d ? `<div class="cg-prep"><dt>${t('cg_preparation')}</dt><dd>${VT.preparation(d, { heure })}</dd></div>`
      : fin5 && !(p.arrivee_confirmee_le || p.arrivee_signalee_le) ? `<div><dt>${t('cg_t5')}</dt><dd class="num" data-decompte="${esc(new Date(fin5 - 5 * 60000).toISOString())}" data-decompte-fin="${esc(t('cg_t5_passe'))}">--:--:--</dd></div>` : '';
    return `<section class="carte-s chrono-grand" aria-labelledby="cg-titre"><h2 id="cg-titre">${t('cg_titre')} · ${esc(numero)}</h2>
      <div class="cg-corps"><div class="cg-anneau" data-cg-mode="${mode}" data-cg-repere="${esc(repere)}" data-cg-lib="${esc(libelle)}" role="timer" aria-live="off">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="cg-fond" cx="60" cy="60" r="52"/><circle class="cg-arc" cx="60" cy="60" r="52" pathLength="60" stroke-dasharray="0 60"/></svg>
        <div class="cg-centre"><span class="cg-valeur num">--:--</span><span class="cg-lib">${esc(libelle)}</span></div></div>
        <dl class="cg-infos"><div><dt>${t('cg_ambulance')}</dt><dd>${esc(u.numero)}</dd></div><div><dt>${t('cg_vers')}</dt><dd>${esc(vers || '—')}</dd></div>
          <div><dt>${t('cg_categorie')}</dt><dd>${esc(categorie || '—')}</dd></div>${prep}${distance != null ? `<div><dt>${t('cg_distance')}</dt><dd class="num">${esc(String(distance).replace('.', L === 'en' ? '.' : ','))} km</dd></div>` : ''}</dl></div>
      <ol class="cg-etapes">${etapes.map(([k, h], i) => `<li class="${h ? 'fait' : i === faites ? 'courant' : ''}"><span>${t(k)}</span><span class="num">${h ? heure(h) : ''}</span></li>`).join('')}</ol></section>`;
  }
  /** Mise à jour chaque seconde des compteurs (heure de l'appareil, repères du serveur). */
  function tictac() {
    document.querySelectorAll('.cg-anneau[data-cg-repere]').forEach((a) => {
      const r = new Date(a.dataset.cgRepere).getTime(); if (!Number.isFinite(r)) return;
      const ms = a.dataset.cgMode === 'jusqua' ? r - Date.now() : Date.now() - r;
      const ss = Math.floor(Math.abs(ms) / 1000) % 60;
      const txt = window.ArrimoDuree ? window.ArrimoDuree.hhmmss(ms) : '--:--:--';
      const enRetard = a.dataset.cgMode === 'jusqua' && ms < 0;
      // Heure estimée dépassée : le grand compteur montre le dépassement, qui continue d'avancer (jamais figé à 00:00)
      // Composant partagé : jours sur une ligne, HH:MM:SS sur la suivante, toujours à l'intérieur de l'anneau
      if (window.ArrimoDuree?.poser) window.ArrimoDuree.poser(a.querySelector('.cg-valeur'), ms, enRetard ? '+' : ''); else a.querySelector('.cg-valeur').textContent = enRetard ? `+${txt}` : txt;
      a.querySelector('.cg-arc').setAttribute('stroke-dasharray', `${ss} 60`);
      if (a.classList.contains('retard') !== enRetard) { a.classList.toggle('retard', enRetard); a.querySelector('.cg-lib').textContent = enRetard ? t('cg_depasse') : a.dataset.cgLib; }
    });
  }
  function carteChrono(amb) {
    const d = etat.chronoFiltre || etat.chrono;
    const filtres = etat.filtresChrono || {};
    if (!d) return `<section class="carte-s"><h2>${t('ch_titre')}</h2><p class="note">${t('ch_inactif')}</p></section>${dureesChronoPlanifiees(amb, filtres)}`;
    const E = ['H11', 'H12', 'H13', 'H14', 'H15'];
    const heures = (p) => `<ol class="ch-etapes">${E.map((e) => `<li>${e} · ${t('ch_' + e)} : ${p.heures[e] ? `${heure(p.heures[e].heure)}${p.heures[e].corrigee ? ` (${t('ch_corrigee')})` : ''}` : '—'}</li>`).join('')}</ol>`;
    const porte = d.a_la_porte.map((p) => `<article class="carte-s ch-porte niveau-${esc(p.niveau || '')}${p.palier === 'critique' ? ' palier-critique' : ''}"><h3>${esc(p.unite)} · ${esc(p.hopital)}</h3>
      ${p.a_la_porte_min != null ? `<p><strong>${t('ch_min', { n: p.a_la_porte_min })} · ${esc(t('ch_niveaux.' + (p.palier === 'critique' ? 'critique' : p.niveau)))}</strong></p>` : ''}${heures(p)}
      ${window.ArrimoChronoRetards?.champ(p, amb) || ''}
      ${amb && p.heures.H14 && !p.heures.H15 ? `<button class="btn pri" data-ch-depart="${p.id}">${t('ch_depart')}</button>` : ''}</article>`).join('');
    return `<section class="carte-s"><h2>${t('ch_titre')}</h2><p class="note">${t('ch_intro')}</p>
      <form id="secours-chrono-filtres" class="ligne">
        ${['vehicule', 'organisation', 'etablissement'].map((cle) => `<label>${esc(t('ch_filtre_' + cle))}
          <input type="search" name="${cle}" maxlength="100" value="${esc(filtres[cle] || '')}"></label>`).join('')}
        <label>${esc(t('ch_filtre_periode'))}<select name="heures_historique">${[12, 24, 48, 168].map((h) =>
          `<option value="${h}"${h === Number(filtres.heures_historique || 12) ? ' selected' : ''}>${esc(t('ch_periode', { n: h }))}</option>`).join('')}</select></label>
        <button type="submit" class="btn">${esc(t('ch_filtrer'))}</button>
      </form>
      <h3>${t('ch_porte')}</h3>${porte || `<p class="note">${t('ch_aucun')}</p>`}
      <h3>${t('ch_route')}</h3>${d.en_route.length ? `<ul>${d.en_route.map((p) => `<li>${esc(p.unite)} → ${esc(p.hopital)}${p.eta_min != null ? ` · ${p.eta_min} min` : ''}</li>`).join('')}</ul>` : `<p class="note">${t('ch_aucun')}</p>`}
      ${window.ArrimoCentre ? window.ArrimoCentre.syntheseChrono() : ''}</section>${dureesChronoPlanifiees(amb, filtres)}`;
  }

  async function agir(p, corps) {
    etat.erreur = null; etat.message = null;
    try { const r = await envoyer(`/secours/prealertes/${p.id}/action`, { version: p.version, ...corps }, { garder: ['signaler_arrivee', 'mettre_a_jour'].includes(corps.action) }); if (r) etat.message = t('fait'); }
    catch (e) { etat.erreur = e.message; }
    await charger();
  }
  // Historique de l'équipage : filtre immédiat par numéro, sans appel au serveur
  document.addEventListener('input', (ev) => { if (ev.target.id === 'recherche-hist') { etat.rechercheHist = ev.target.value; rendre(); } });
  document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.langue) { L = b.dataset.langue; ecrire('arrimo-langue', L); document.documentElement.lang = L === 'en' ? 'en-CA' : 'fr-CA'; rendre(); return; }
    if (b.dataset.og) return demanderOg(t(b.dataset.og));
    if (b.matches('[data-mode-bas]')) { $('#theme').click(); setTimeout(() => enTete(), 0); return; }
    if (b.dataset.appelDemo || b.dataset.affecterAppel) {
      const id = b.dataset.affecterAppel;
      b.disabled = true;
      etat.erreur = null; etat.message = null;
      try {
        if (id) await api('POST', `/secours/interventions-demo/${id}/affecter`, { unite_id: Number(document.getElementById(`appel-unite-${id}`)?.value) });
        else await api('POST', '/secours/interventions-demo', { scenario: b.dataset.appelDemo });
        etat.message = t('fait');
      } catch (e) { etat.erreur = e.message; }
      await charger();
      if (b.isConnected) b.disabled = false;
      return;
    }
    if (b.dataset.ficheVehicule) return ouvrirVehicule(b.dataset.ficheVehicule);
    if (b.dataset.criseAct) {   // COR-003 : accusé de réception, acceptation, refus, affectation par le répartiteur
      const id = b.dataset.id; const corps = { action: b.dataset.criseAct };
      if (corps.action === 'affecter') { corps.unite_id = Number(document.getElementById(`cr-u-${id}`)?.value); const eta = document.getElementById(`cr-eta-${id}`)?.value; if (eta !== '') corps.eta_min = Number(eta); }
      try { await api('POST', `/secours/crise/alertes/${id}/action`, corps); etat.message = t('fait'); } catch (e) { etat.erreur = e.message; }
      await charger(); return;
    }
    if (b.dataset.filtreMissions) {
      etat.filtreMissions = b.dataset.filtreMissions;
      // Embarqué : les autres missions sont dans l'onglet Mission (section dépliée) ; le superviseur a son onglet Transports
      if (cleOnglets(true) === 'sup') etat.onglet = 'transports'; else { etat.onglet = 'mission'; etat.autresOuvertes = true; }
      rendre();
      document.querySelector(`[data-filtre-missions="${etat.filtreMissions}"]`)?.focus();
      return;
    }
    if (b.dataset.trPa) { etat.onglet = 'mission';
      // Préalerte qui prolonge le transport : hôpital de destination prérempli ; l'équipe choisit priorité et catégorie
      const d = etat.transports.find((x) => String(x.id) === b.dataset.trPa); if (!d) return;
      if (d.unite_id && etat.unites.some((unite) => unite.id === d.unite_id)) ecrire('arrimo-secours-unite', String(d.unite_id));
      const souhaite = d.hopital_prefere_id && etat.destinations.some((x) => x.id === d.hopital_prefere_id) ? d.hopital_prefere_id : d.destination_id;
      etat.formulaire = { ...etat.formulaire, destination: String(souhaite), transport: d.id };
      rendre(); document.querySelector('[data-choix="priorite"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return;
    }
    if (b.dataset.ma) {
      // Action principale de la mission active : toujours en deux appuis (étape physique ou engagement), jamais confirmée sans le serveur
      const a = b.dataset.ma;
      if (!b.dataset.arme) { b.dataset.arme = '1'; b.textContent = t('ma_armer', { a: t('ma_a.' + a) }); setTimeout(() => { if (b.isConnected) { delete b.dataset.arme; b.textContent = t('ma_a.' + a); } }, 8000); return; }
      b.disabled = true; etat.erreur = null; etat.message = null;
      try { await api('POST', `/secours/transports/${b.dataset.id}/action`, { action: a, version: Number(b.dataset.version), ...(['accepter', 'en_route'].includes(a) ? { unite_id: Number(b.dataset.unite) } : {}) }); etat.message = t('fait'); }
      catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; }
      return charger();
    }
    if (b.dataset.dspSens || b.dataset.dspEtat) {
      etat.dispatch = { ...(etat.dispatch || {}), ...(b.dataset.dspSens ? { sens: b.dataset.dspSens } : { etat: b.dataset.dspEtat }) }; etat.dspArme = false;
      ecrire('arrimo-ccs-dispatch', JSON.stringify(etat.dispatch)); rendre(); return;
    }
    if (b.dataset.dspOg) {
      // OG calcule une proposition par demande à affecter ; un même véhicule n'est jamais proposé deux fois dans le lot
      const ids = etat.transports.filter((d) => d.statut === 'demandee' && !d.unite_id && (etat.dispatch?.sens === 'tous' || d.sens === etat.dispatch?.sens)).map((d) => d.id);
      b.disabled = true; etat.erreur = null;
      try {
        const r = await Promise.all(ids.map((id) => api('GET', `/secours/transports/${id}/recommandations`).catch(() => null)));
        const pris = new Set(); etat.recosCcs = { ...(etat.recosCcs || {}) };
        ids.forEach((id, i) => { const reco = r[i]; if (!reco) return;
          const choix = reco.unites.find((l) => l.eligible && !l.actuelle && !pris.has(l.unite_id));
          if (choix) pris.add(choix.unite_id);
          etat.recosCcs[id] = { ...reco, recommandee: choix ? choix.unite_id : null }; });
      } finally { if (b.isConnected) b.disabled = false; }
      rendre(); return;
    }
    if (b.dataset.dspLot) {
      // Deux appuis : la décision reste celle du répartiteur ; chaque affectation passe par les contrôles du serveur
      if (!etat.dspArme) { etat.dspArme = true; rendre(); return; }
      etat.dspArme = false; b.disabled = true;
      const lot = Object.entries(etat.recosCcs || {}).filter(([id, r]) => r.recommandee && etat.transports.some((d) => String(d.id) === id && d.statut === 'demandee' && !d.unite_id));
      let ok = 0; let ko = 0;
      for (const [id, r] of lot) {
        const d = etat.transports.find((x) => String(x.id) === id);
        try { await api('POST', `/secours/transports/${id}/action`, { action: 'affecter_ccs', unite_id: r.recommandee, version: d.version }); ok += 1; } catch { ko += 1; }
        delete etat.recosCcs[id];
      }
      etat.dspBilan = dT().bilan.replace('{ok}', ok).replace('{ko}', ko);
      return charger();
    }
    if (b.dataset.ccsReco) {
      etat.erreur = null;
      try { etat.recosCcs = { ...(etat.recosCcs || {}), [b.dataset.ccsReco]: await api('GET', `/secours/transports/${b.dataset.ccsReco}/recommandations`) }; }
      catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; }
      rendre(); return;
    }
    if (b.dataset.ccsAffecter) {
      const id = b.dataset.id; const a = b.dataset.ccsAffecter;
      const corps = { action: a, version: Number(b.dataset.version) };
      if (a !== 'desaffecter_ccs') { const v = String(document.getElementById(`ccs-unite-${id}`)?.value || ''); corps.unite_id = Number(v.split(':')[0]) || null; if (v.endsWith(':suite')) corps.a_la_suite = true; }
      if (a === 'reaffecter_ccs') corps.motif = document.getElementById(`ccs-motif-${id}`)?.value;
      b.disabled = true; etat.erreur = null; etat.message = null;
      // Un refus (véhicule engagé, version périmée) s'affiche aussitôt ; le bouton n'attend jamais indéfiniment
      try { await api('POST', `/secours/transports/${id}/action`, corps); etat.message = t('fait'); if (etat.recosCcs) delete etat.recosCcs[id]; }
      catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; if (etat.recosCcs) delete etat.recosCcs[id]; }
      finally { if (b.isConnected) b.disabled = false; }
      return charger();
    }
    if (b.dataset.flotteFiltre) { etat.flotteFiltre = b.dataset.flotteFiltre; rendre(); return; }
    if (b.dataset.trEtape) {
      const a = b.dataset.trEtape; const id = b.dataset.id; const corps = { action: a, version: Number(b.dataset.version) };
      if (a === 'incident') { corps.motif = document.getElementById(`tr-inc-${id}`)?.value || ''; }
      else if (!b.dataset.arme) { b.dataset.arme = '1'; b.textContent = t('tr_confirmer_' + a); return; }   // confirmation explicite
      try { await api('POST', `/secours/transports/${id}/action`, corps); etat.message = t('fait'); } catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; }
      return charger();
    }
    if (b.dataset.trPrealerter) {
      const id = b.dataset.trPrealerter; const eta = document.getElementById(`tr-eta-${id}`)?.value;
      try { await api('POST', `/secours/transports/${id}/action`, { action: 'prealerter', version: Number(b.dataset.version), eta_min: eta === '' ? null : Number(eta) }); etat.message = t('pa_envoyee'); } catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; }
      return charger();
    }
    if (b.dataset.tr && ['pris_en_charge', 'arrivee'].includes(b.dataset.tr) && !b.dataset.arme) {
      // Étape physique : une confirmation explicite (deuxième appui), jamais une boîte du navigateur
      b.dataset.arme = '1'; b.textContent = b.dataset.confirmer; b.classList.add('pri'); setTimeout(() => { if (b.isConnected) { delete b.dataset.arme; } }, 8000); return;
    }
    if (b.dataset.tr) {
      const a = b.dataset.tr;
      const uniteId = Number(document.getElementById(`tr-unite-${b.dataset.id}`)?.value);
      const refus = a === 'refuser' ? document.getElementById(`tr-refus-${b.dataset.id}`) : null;
      const plage = {};
      if (a === 'replanifier') {
        const debut = document.getElementById(`tr-debut-${b.dataset.id}`);
        const fin = document.getElementById(`tr-fin-${b.dataset.id}`);
        if (!debut.reportValidity() || !fin.reportValidity()) return;
        plage.plage_confirmee_debut = new Date(debut.value).toISOString();
        plage.plage_confirmee_fin = new Date(fin.value).toISOString();
      }
      if (refus && (!refus.reportValidity() || !confirm(t('tr_confirmer_refus')))) return;
      etat.erreur = null; etat.message = null;
      try { await api('POST', `/secours/transports/${b.dataset.id}/action`, { action: a, version: Number(b.dataset.version), ...(['accepter', 'affecter', 'en_route'].includes(a) && uniteId ? { unite_id: uniteId } : {}), ...(refus ? { motif: refus.value } : {}), ...plage }); etat.message = t('fait'); }
      catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; }
      return charger();
    }
    if (b.dataset.act === 'proposer-mission') {
      const corps = { unite_id: Number(document.getElementById('mi-unite')?.value), lieu: document.getElementById('mi-lieu')?.value.trim(), priorite: document.getElementById('mi-prio')?.value, categorie: document.getElementById('mi-cat')?.value };
      etat.erreur = null; etat.message = null;
      if (!corps.unite_id || !corps.lieu) { etat.erreur = t('choisir'); rendre(); return; }
      try { const m = await api('POST', '/secours/missions', corps); etat.mission = null; etat.message = t('mi_envoyee', { numero: m.numero, unite: m.unite }); } catch (e) { etat.erreur = e.message; }
      return charger();
    }
    if (b.dataset.mi) {
      const a = b.dataset.mi; let motif;
      if (a === 'refuser') { if (!confirm(t('mi_confirmer_refus'))) return; motif = document.getElementById(`mi-motif-${b.dataset.id}`)?.value || 'equipage_indisponible'; }
      if (a === 'annuler' && !confirm(t('mi_confirmer_annuler'))) return;
      etat.erreur = null; etat.message = null;
      try { await api('POST', `/secours/missions/${b.dataset.id}/action`, { action: a, ...(b.dataset.version ? { version: Number(b.dataset.version) } : {}), ...(motif ? { motif } : {}) }); etat.message = t('mi_ok_' + a); if (a !== 'refuser' && a !== 'annuler') prendrePosition(); }
      catch (e) { etat.erreur = estReseau(e) ? t('hors_ligne') : e.message; }
      return charger();
    }
    if (b.id === 'sortir') { try { await api('POST', '/deconnexion'); } catch { /* session déjà close */ } ecrire('arrimo-token', null); location.replace('/'); return; }
    const u = uniteCourante(); const p = u && etat.prealertes.find((x) => x.unite_id === u.id && OUVERTES.includes(x.statut));
    if (b.dataset.demander) {
      const h = etat.classees?.urgences?.find((x) => String(x.id) === b.dataset.demander);
      const v0 = etat.depart?.startsWith('u:') ? etat.depart.slice(2) : null;
      const v = v0 && !etat.prealertes.some((p) => String(p.unite_id) === v0 && OUVERTES.includes(p.statut)) ? v0 : null;
      etat.onglet = 'capacites'; etat.demande = { destination: Number(b.dataset.demander), unite: v, priorite: null, categorie: null, delai: Math.min(30, Math.max(5, Math.round((h?.temps_min || 10) / 5) * 5)), signes: [] };
      rendre(); document.getElementById('demande-ccs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return;
    }
    if (b.dataset.act === 'fermer-demande') { etat.demande = null; rendre(); return; }
    if (b.dataset.act === 'envoyer-demande' && etat.demande) {
      const d = etat.demande; etat.erreur = null; etat.message = null;
      if (!d.unite || !d.priorite || !d.categorie) { etat.erreur = t('choisir'); rendre(); return; }
      const profil = etat.listes?.profil && (d.tranche || d.sexe || d.signes.length) ? { tranche_age: d.tranche || null, sexe: d.sexe || null, signes: d.signes } : undefined;
      try { await api('POST', '/secours/prealertes', { unite_id: Number(d.unite), destination_id: d.destination, priorite: d.priorite, categorie: d.categorie, delai_min: Number(d.delai), cle: cle(), ...(profil ? { profil } : {}) }); etat.message = t('demande_envoyee'); etat.demande = null; }
      catch (e) { etat.erreur = e.message; }
      return charger();
    }
    if (b.dataset.autreDest) {
      const p = etat.prealertes.find((x) => String(x.id) === b.dataset.pa); const h = etat.alternatives[p?.id]?.og;
      if (p && h && confirm(t('confirmer_dest', { dest: h.nom }))) return agir(p, { action: 'changer_destination', destination_id: h.id });
      return;
    }
    if (b.dataset.chDepart) { etat.erreur = null; try { await api('POST', `/secours/chrono/passages/${b.dataset.chDepart}/depart`, {}); etat.message = t('fait'); } catch (e) { etat.erreur = e.message; } await charger(); return; }
    if (b.dataset.onglet) { etat.onglet = b.dataset.onglet; ecrire('arrimo-secours-onglet', etat.onglet); rendre(); if (b.dataset.ancre) document.getElementById(b.dataset.ancre)?.scrollIntoView(); else window.scrollTo(0, 0); return; }
    if (b.id === 'theme') {
      const MODES = ['clair', 'sombre', 'automatique']; const m0 = window.ArrimoApparence?.mode() || 'automatique';
      const suivant = MODES[(MODES.indexOf(m0) + 1) % MODES.length]; window.ArrimoApparence?.definir(suivant);
      api('PUT', '/moi/apparence', { apparence: suivant }).catch(() => {}); rendre(); return;
    }
    if (b.dataset.choisirDest) { etat.onglet = 'mission'; etat.formulaire.destination = b.dataset.choisirDest; rendre(); document.querySelector('[data-choix="priorite"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (b.dataset.act === 'actualiser') { await prendrePosition(); return charger(); }
    const zoneEtat = b.closest('[data-etat-v]');
    if (zoneEtat) {
      etat.erreur = null; etat.message = null;
      try { const r = await envoyer(`/secours/unites/${zoneEtat.dataset.etatV}/etat`, { etat: b.dataset.v }, { garder: true }); if (r) etat.message = t('fait'); await prendrePosition(); }
      catch (e) { etat.erreur = e.message; }
      return charger();
    }
    const groupe = b.closest('[data-choix]')?.dataset.choix;
    if (groupe === 'prio-maj' && p) return agir(p, { action: 'mettre_a_jour', priorite: b.dataset.v });
    if (groupe === 'dest-maj' && p) {
      const d = etat.destinations.find((x) => String(x.id) === b.dataset.v);
      if (d && confirm(t('confirmer_dest', { dest: d.nom }))) return agir(p, { action: 'changer_destination', destination_id: d.id });
      return;
    }
    if (groupe && groupe.startsWith('d-') && etat.demande) {
      const k = groupe.slice(2);
      if (k === 'signes') { const s0 = etat.demande.signes; etat.demande.signes = s0.includes(b.dataset.v) ? s0.filter((x) => x !== b.dataset.v) : s0.length < 4 ? [...s0, b.dataset.v] : s0; }
      else etat.demande[k] = etat.demande[k] === b.dataset.v && ['tranche', 'sexe'].includes(k) ? null : b.dataset.v;
      rendre(); return;
    }
    if (groupe) { etat.formulaire[groupe] = groupe === 'delai' ? Number(b.dataset.v) : b.dataset.v; rendre(); return; }
    const act = b.dataset.act;
    if (act === 'retard' && p) { const base = Math.max(0, minutes(p.heure_prevue) ?? 0); return agir(p, { action: 'mettre_a_jour', delai_min: base + Number(b.dataset.n) }); }
    if (act === 'arrivee' && p) return agir(p, { action: 'signaler_arrivee' });
    if (act === 'annuler' && p) { if (confirm(t('confirmer_annuler'))) return agir(p, { action: 'annuler' }); return; }
    if (act === 'envoyer' && u) {
      const f = etat.formulaire; etat.erreur = null; etat.message = null;
      if (!f.destination || !f.priorite || !f.categorie) { etat.erreur = t('choisir'); rendre(); return; }
      await prendrePosition();
      try {
        const r = await envoyer('/secours/prealertes', { unite_id: u.id, destination_id: Number(f.destination), priorite: f.priorite, categorie: f.categorie, delai_min: f.delai, cle: cle(), ...(f.transport ? { demande_transport_id: f.transport } : {}) }, { garder: true });
        if (r) { etat.message = t('transmise'); etat.formulaire = { priorite: null, categorie: null, destination: null, delai: null }; }
      } catch (e) { etat.erreur = e.message; }
      await charger();
    }
  });
  document.addEventListener('submit', async (ev) => {
    if (ev.target.matches('[data-couverture]')) {
      ev.preventDefault(); const d = new FormData(ev.target);
      try { await api('POST', `/secours/couverture/${ev.target.dataset.couverture}`, { cause: d.get('cause'), mesure: d.get('mesure') }); etat.message = t('fait'); } catch (e) { etat.erreur = e.message; }
      await charger(); return;
    }
    if (ev.target.matches('[data-quote-part]')) {
      ev.preventDefault();
      const f = ev.target; const d = new FormData(f);
      etat.erreur = null; etat.message = null;
      try {
        await api('POST', '/secours/quotes-parts', { etablissement_id: Number(f.dataset.quotePart), valeur: Number(d.get('valeur')), periode_min: Number(d.get('periode_min')),
          autorite: String(d.get('autorite') || ''), fiabilite: String(d.get('fiabilite')) });
        etat.message = t('fait');
      } catch (e) { etat.erreur = e.message; }
      await charger();
      return;
    }
    if (ev.target.matches('[data-chrono-retard]')) {
      ev.preventDefault();
      const f = ev.target;
      if (ev.submitter) ev.submitter.disabled = true;
      etat.erreur = null; etat.message = null;
      try {
        await api('POST', `/secours/chrono/passages/${f.dataset.chronoRetard}/retard`,
          { motif: new FormData(f).get('motif'), version: Number(f.dataset.version) });
        etat.message = t('fait');
      } catch (e) { etat.erreur = e.message; }
      document.activeElement?.blur();
      await charger();
      if (ev.submitter?.isConnected) ev.submitter.disabled = false;
      return;
    }
    if (ev.target.id === 'og-form') { ev.preventDefault(); demanderOg($('#og-q').value.trim()); }
    if (ev.target.id === 'secours-chrono-filtres') {
      ev.preventDefault();
      etat.filtresChrono = Object.fromEntries(new FormData(ev.target));
      document.activeElement?.blur();
      charger();
    }
  });
  document.addEventListener('change', (ev) => {
    if (ev.target.id === 'unite') { ecrire('arrimo-secours-unite', ev.target.value); rendre(); }
    if (ev.target.dataset.dspGroupe != null) { etat.dispatch = { ...(etat.dispatch || {}), groupe: ev.target.value }; ecrire('arrimo-ccs-dispatch', JSON.stringify(etat.dispatch)); rendre(); }
    // Choix du répartiteur conservé entre deux actualisations automatiques de l'écran
    const m = ev.target.id.match(/^ccs-unite-(\d+)$/); if (m && etat.recosCcs?.[m[1]]) etat.recosCcs[m[1]].recommandee = Number(ev.target.value);
    if (ev.target.id === 'depart-amb') { etat.departAmb = ev.target.value; ecrire('arrimo-amb-depart', ev.target.value); chargerClassees().then(rendre); }
    if (['mi-unite', 'mi-prio', 'mi-cat', 'mi-lieu'].includes(ev.target.id)) { etat.mission = { ...(etat.mission || {}), unite: document.getElementById('mi-unite')?.value, priorite: document.getElementById('mi-prio')?.value, categorie: document.getElementById('mi-cat')?.value, lieu: document.getElementById('mi-lieu')?.value }; }
    if (ev.target.id === 'depart') { etat.depart = ev.target.value; ecrire('arrimo-ccs-depart', etat.depart); chargerClassees().then(rendre); }
  });

  /* Position (13 nov. 2026) : prise par le téléphone à chaque changement d'état, à l'envoi de la préalerte, sur « Actualiser »
     et environ chaque minute pendant le transport ; jamais de suivi continu. Conservée 24 h par le serveur. */
  function prendrePosition() {
    const u = uniteCourante();
    if (!u || !navigator.geolocation) return Promise.resolve(null);
    return new Promise((ok) => navigator.geolocation.getCurrentPosition(async (pos) => {
      etat.position = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, le: Date.now() };
      try { await api('POST', `/secours/unites/${u.id}/position`, { latitude: pos.coords.latitude, longitude: pos.coords.longitude, precision_m: pos.coords.accuracy, horodatage: new Date(pos.timestamp || Date.now()).toISOString() }); } catch { /* prochaine prise */ }
      ok(etat.position);
    }, () => { etat.erreur = t('position_refus'); ok(null); }, { enableHighAccuracy: true, maximumAge: 20000, timeout: 15000 }));
  }
  const enTransport = () => {
    const u = uniteCourante(); if (!u) return false;
    const v = etat.vehicules.find((x) => x.id === u.id);
    return etat.prealertes.some((p) => p.unite_id === u.id && OUVERTES.includes(p.statut) && p.statut !== 'arrivee') || ['en_route', 'transport_hopital'].includes(v?.etat);
  };

  window.addEventListener('online', () => { etat.enLigne = true; viderFile(); });
  window.addEventListener('offline', () => { etat.enLigne = false; rendre(); });
  async function demarrer() {
    if (!etat.token) { location.replace('/'); return; }
    document.documentElement.lang = L === 'en' ? 'en-CA' : 'fr-CA';
    try { etat.moi = await api('GET', '/moi'); } catch (e) { if (!estReseau(e)) { location.replace('/'); return; } }
    if (!etat.moi) { $('#contenu').innerHTML = `<p class="bandeau">${t('hors_ligne')}</p>`; setTimeout(demarrer, 10000); return; }
    if (![...ROLES_AMB, 'repartiteur'].includes(etat.moi.utilisateur.role)) { location.replace('/'); return; }
    window.ArrimoApparence?.definir(etat.moi.utilisateur.apparence || 'automatique');
    etat.listes = await api('GET', '/secours/listes').catch(() => null);
    await viderFile(); await charger();
    // Mise à jour en direct (signal du serveur) ; la relecture lente reste en secours
    if (window.ArrimoFlux) window.ArrimoFlux.ecouter(() => etat.token, () => { if (!lireFile().length) charger(); });
    setInterval(tictac, 1000);
    setInterval(() => document.querySelectorAll('[data-echeance]').forEach((x) => { x.textContent = `${Math.max(0, Math.round((new Date(x.dataset.echeance).getTime() - Date.now()) / 1000))} s`; }), 1000);
    // Environ chaque minute pendant le transport
    setInterval(() => { if (ROLES_AMB.includes(etat.moi.utilisateur.role) && enTransport()) prendrePosition().then(() => charger()); }, 60000);
    // Décision du 16 nov. 2026 : le CCS voit aussi la position d'une ambulance « Disponible » (jamais hors service), pour lui proposer une mission
    setInterval(() => { if (!ROLES_AMB.includes(etat.moi.utilisateur.role) || enTransport()) return; const u = uniteCourante(); const v = u && etat.vehicules.find((x) => x.id === u.id);
      if (v && (v.etat || 'disponible') === 'disponible') prendrePosition(); }, 120000);
    setInterval(() => { if (lireFile().length) viderFile(); else charger(); }, 60000);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw-secours.js', { scope: '/secours' }).catch(() => {});
  }
  demarrer();
})();
