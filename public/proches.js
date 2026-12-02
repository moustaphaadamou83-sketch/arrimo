/* Portail des proches (pilote) : invitation, connexion, messages et demandes de rappel dans les catégories autorisées.
   Aucune chambre, localisation ni donnée clinique n'est affichée : le serveur ne les transmet pas. */
(() => {
  const TXT = {
    fr: { og_envoyer: "Écrire cette question à l’établissement", nav_accueil: "Accueil", nav_suivi: "Suivi", nav_messages: "Messages", nav_visites: "Visites", nav_demandes: "Demandes", nav_plus: "Plus", bonjour_court: "Bonjour {prenom}", intro: "Voici les dernières informations autorisées concernant votre proche.", derniere_conf: "Dernière confirmation : {date}", attente_conf: "En attente de confirmation", maj_il_y_a: "Mis à jour à {heure}", hors_ligne: "Hors ligne : ces informations peuvent ne plus être à jour.", act_suivi: "Voir le suivi", act_message: "Envoyer un message", act_visite: "Organiser une visite", act_besoin: "Signaler un besoin", act_og: "Poser une question à OG", prochaine_visite: "Prochaine visite", aucune_visite_prevue: "Aucune visite prévue.", demandes_ouvertes: "Demandes ouvertes", actions_attendues: "Vous avez {n} confirmation(s) à donner.", besoin_titre: "Signaler un besoin", besoin_aide: "Pour les besoins pratiques non urgents. Pour une urgence médicale, appelez le 911.", categorie_besoin: "Catégorie", envoyer_demande: "Envoyer la demande", demande_ok: "Demande transmise à l’établissement.", annuler: "Annuler", aucune_demande: "Aucune demande.", reponse_etab: "Réponse : {texte}", confirmations: "Confirmations demandées", je_confirme: "Je confirme", pas_dispo: "Je ne suis pas disponible", precisions: "J’ai besoin de précisions", reponse_ok: "Réponse enregistrée.", creneaux: "Créneaux disponibles", places: "{n} place(s)", participants: "Participants", reserver: "Réserver", aucun_creneau: "Aucun créneau proposé. Vous pouvez demander une date.", visite_annulee: "Visite annulée.", journal: "Journal de vie", og_titre: "OG, votre assistant", og_aide: "OG répond à partir de vos demandes et de vos visites. Il ne donne aucune information de santé.", og_question: "Votre question", demander: "Demander", parametres: "Paramètres", theme: "Apparence", theme_clair: "Clair", theme_sombre: "Sombre", theme_auto: "Automatique", langue: "Langue", profil: "Proche suivi", notif_prefs: "Me prévenir pour", fiabilite: "Seules les étapes confirmées par l’établissement ou l’hôpital sont affichées.", b_vetements: "Vêtements", b_lunettes: "Lunettes", b_effets_personnels: "Effets personnels", b_objet_oublie: "Objet oublié", b_rencontre: "Demande de rencontre", b_administratif: "Question administrative", b_autre: "Autre", d_nouvelle: "Nouvelle", d_recue: "Reçue", d_attribuee: "Attribuée", d_en_cours: "En cours", d_attente_information: "En attente d’information", d_attente_proche: "En attente de votre réponse", d_resolue: "Résolue", d_refusee: "Refusée", d_annulee: "Annulée", d_cloturee: "Clôturée", c_en_attente: "À répondre", c_confirmee: "Confirmée", c_indisponible: "Pas disponible", c_precisions: "Précisions demandées",
      s_evacuation_en_cours: 'Évacuation en cours : un lieu d’accueil est recherché ou confirmé.', s_evacuation_en_route: 'En route vers {hopital} (évacuation), départ le {date}.', s_evacuation_arrive: 'Arrivé(e) à {hopital} le {date} ; accueil à confirmer.', s_evacuation_accueilli: 'Accueilli(e) à {hopital} le {date}.', s_transfert_hebergement_prevu: 'Transfert prévu vers {hopital}.', s_transfert_hebergement_en_route: 'En route vers {hopital}, départ le {date}.', s_transfert_hebergement_arrive: 'Arrivé(e) à {hopital} le {date}.', e_evacuation_declenchee: 'Évacuation déclenchée', e_lieu_confirme: 'Lieu d’accueil confirmé', e_accueil_confirme: 'Accueil confirmé', e_demande_envoyee: 'Demande envoyée', e_accepte: 'Accepté par l’établissement d’accueil',
      s_transfert_preparation: 'Transfert en préparation vers {hopital} (demande du {date}). Le départ n’est pas encore confirmé.', s_transfert_entre_hopitaux: 'En transfert vers {hopital} — départ confirmé le {date}.', s_retour_en_route: 'En route vers l’établissement — départ confirmé le {date}.', s_arrivee_confirmee: 'Arrivé(e) à l’établissement le {date}. Réintégration dans la chambre à confirmer.', s_reintegre: 'De retour dans sa chambre depuis le {date}.',
      parcours: 'Étapes confirmées', e_transfert_preparation: 'Transfert en préparation', e_depart_confirme: 'Départ confirmé', e_ambulance_en_route: 'En ambulance vers l’hôpital', e_hospitalisation_en_cours: 'Hospitalisation en cours', e_retour_prevu: 'Retour prévu', e_arrivee_confirmee: 'Arrivée confirmée', e_reintegre: 'Réintégration dans sa chambre', a_venir: 'à venir',
      nouveau_dispo: 'De nouvelles informations sont disponibles.', actualiser: 'Actualiser', notif_titre: 'Notifications', notif_aide: 'Une notification discrète vous invite à ouvrir le portail. Elle ne contient ni nom ni renseignement.', notif_activer: 'Activer les notifications', notif_retirer: 'Retirer les notifications', notif_refus: 'Le téléphone a refusé les notifications.', notif_iphone: 'Sur iPhone : ajoutez d’abord le portail à l’écran d’accueil.', notif_ok: 'Notifications activées.', notif_non: 'Notifications retirées.', activites: 'Activités de l’établissement', visites: 'Mes visites', visite_date: 'Date souhaitée', visite_demander: 'Demander une visite', visite_ok: 'Demande de visite transmise.', v_demandee: 'demande reçue', v_acceptee: 'confirmée', v_refusee: 'refusée', v_annulee: 'annulée', v_alternative_proposee: 'autre horaire proposé', v_en_cours: 'visite en cours', v_terminee: 'terminée', alt_propose: 'L’établissement propose : {h}', alt_accepter: 'Accepter cet horaire', alt_decliner: 'Décliner', alt_ok: 'Réponse envoyée.', code_arrivee: 'Mon code d’arrivée', code_aide: 'Présentez ce code à l’accueil : il enregistre votre arrivée. Il ne contient aucune donnée personnelle.', vis_nb: 'Nombre de visiteurs', vis_note: 'Information complémentaire (facultative)', vis_note_aide: 'Aucune information médicale.', titre: 'Portail des proches', connexion: 'Connexion', courriel: 'Courriel', mdp: 'Mot de passe', entrer: 'Se connecter', invitation: 'Bienvenue',
      invitation_aide: 'Choisissez votre mot de passe : au moins 12 caractères, avec des lettres et des chiffres.', choisir: 'Enregistrer mon mot de passe', invitation_ok: 'Votre accès est prêt. Connectez-vous.',
      bonjour: 'Bonjour {prenom}', resident: 'Vous êtes associé(e) à {resident}, {etab}.', categories: 'Vous pouvez échanger sur : {liste}.', messages: 'Vos échanges avec l’établissement',
      aucun: 'Aucun message pour l’instant.', ecrire: 'Écrire à l’établissement', categorie: 'Sujet', texte: 'Votre message', envoyer: 'Envoyer', rappel: 'Demander qu’on me rappelle',
      envoye: 'Message envoyé à l’établissement.', rappel_ok: 'Demande de rappel transmise.', deconnexion: 'Se déconnecter', vous: 'Vous', etab: 'L’établissement',
      expire: 'Accès valable jusqu’au {date}.', situation: 'Situation de {resident}', maj: 'Mis à jour le {date}.', nouveaux: '{n} nouveau(x) message(s) de l’établissement.',
      s_present: 'Présent(e) à l’établissement.', s_absence_temporaire: 'En absence temporaire.', s_absent_etablissement: 'Absent(e) de l’établissement pour le moment.',
      s_hospitalise_confirme: 'Hospitalisé(e) à {hopital} — arrivée confirmée par l’hôpital le {date}.', s_hospitalise_depart_confirme: 'Parti(e) vers {hopital} le {date} — arrivée non encore confirmée par l’hôpital.',
      retour: 'Retour prévu le {date}.', s_autre: 'Situation en cours de mise à jour.', pas_temps_reel: 'Ces informations reprennent les dernières étapes confirmées ; ce n’est pas une position en temps réel.', confidentialite: 'Ce portail ne contient aucune information médicale. Pour une urgence, appelez le 911.',
      cat: { administratif: 'Questions administratives', hebergement: 'Hébergement', rendez_vous: 'Rendez-vous et visites', mouvements: 'Hospitalisation et retour' } },
    en: { og_envoyer: "Write this question to the facility", nav_accueil: "Home", nav_suivi: "Updates", nav_messages: "Messages", nav_visites: "Visits", nav_demandes: "Requests", nav_plus: "More", bonjour_court: "Hello {prenom}", intro: "Here is the latest authorized information about your loved one.", derniere_conf: "Last confirmed: {date}", attente_conf: "Awaiting confirmation", maj_il_y_a: "Updated at {heure}", hors_ligne: "Offline: this information may be out of date.", act_suivi: "See updates", act_message: "Send a message", act_visite: "Arrange a visit", act_besoin: "Report a need", act_og: "Ask OG", prochaine_visite: "Next visit", aucune_visite_prevue: "No visit planned.", demandes_ouvertes: "Open requests", actions_attendues: "You have {n} confirmation(s) to give.", besoin_titre: "Report a need", besoin_aide: "For non-urgent practical needs. For a medical emergency, call 911.", categorie_besoin: "Category", envoyer_demande: "Send request", demande_ok: "Request sent to the facility.", annuler: "Cancel", aucune_demande: "No request.", reponse_etab: "Answer: {texte}", confirmations: "Confirmations requested", je_confirme: "I confirm", pas_dispo: "I am not available", precisions: "I need more details", reponse_ok: "Answer saved.", creneaux: "Available time slots", places: "{n} spot(s)", participants: "Visitors", reserver: "Book", aucun_creneau: "No time slot offered. You can request a date.", visite_annulee: "Visit cancelled.", journal: "Life journal", og_titre: "OG, your assistant", og_aide: "OG answers using your requests and visits. It gives no health information.", og_question: "Your question", demander: "Ask", parametres: "Settings", theme: "Appearance", theme_clair: "Light", theme_sombre: "Dark", theme_auto: "Automatic", langue: "Language", profil: "Person followed", notif_prefs: "Notify me about", fiabilite: "Only steps confirmed by the facility or the hospital are shown.", b_vetements: "Clothing", b_lunettes: "Glasses", b_effets_personnels: "Personal belongings", b_objet_oublie: "Forgotten item", b_rencontre: "Meeting request", b_administratif: "Administrative question", b_autre: "Other", d_nouvelle: "New", d_recue: "Received", d_attribuee: "Assigned", d_en_cours: "In progress", d_attente_information: "Waiting for information", d_attente_proche: "Waiting for your answer", d_resolue: "Resolved", d_refusee: "Refused", d_annulee: "Cancelled", d_cloturee: "Closed", c_en_attente: "To answer", c_confirmee: "Confirmed", c_indisponible: "Not available", c_precisions: "Details requested",
      s_evacuation_en_cours: 'Evacuation under way: a receiving place is being found or confirmed.', s_evacuation_en_route: 'On the way to {hopital} (evacuation), left on {date}.', s_evacuation_arrive: 'Arrived at {hopital} on {date}; reception to be confirmed.', s_evacuation_accueilli: 'Received at {hopital} on {date}.', s_transfert_hebergement_prevu: 'Transfer planned to {hopital}.', s_transfert_hebergement_en_route: 'On the way to {hopital}, left on {date}.', s_transfert_hebergement_arrive: 'Arrived at {hopital} on {date}.', e_evacuation_declenchee: 'Evacuation started', e_lieu_confirme: 'Receiving place confirmed', e_accueil_confirme: 'Reception confirmed', e_demande_envoyee: 'Request sent', e_accepte: 'Accepted by the receiving facility',
      s_transfert_preparation: 'Transfer being prepared to {hopital} (requested on {date}). Departure not yet confirmed.', s_transfert_entre_hopitaux: 'Being transferred to {hopital} — departure confirmed on {date}.', s_retour_en_route: 'On the way to the facility — departure confirmed on {date}.', s_arrivee_confirmee: 'Arrived at the facility on {date}. Return to the room still to be confirmed.', s_reintegre: 'Back in their room since {date}.',
      parcours: 'Confirmed steps', e_transfert_preparation: 'Transfer being prepared', e_depart_confirme: 'Departure confirmed', e_ambulance_en_route: 'By ambulance to the hospital', e_hospitalisation_en_cours: 'Hospital stay in progress', e_retour_prevu: 'Return planned', e_arrivee_confirmee: 'Arrival confirmed', e_reintegre: 'Back in their room', a_venir: 'to come',
      nouveau_dispo: 'New information is available.', actualiser: 'Refresh', notif_titre: 'Notifications', notif_aide: 'A discreet notification invites you to open the portal. It contains no name or details.', notif_activer: 'Turn on notifications', notif_retirer: 'Turn off notifications', notif_refus: 'The phone refused notifications.', notif_iphone: 'On iPhone: first add the portal to the home screen.', notif_ok: 'Notifications on.', notif_non: 'Notifications off.', activites: 'Facility activities', visites: 'My visits', visite_date: 'Preferred date', visite_demander: 'Request a visit', visite_ok: 'Visit request sent.', v_demandee: 'request received', v_acceptee: 'confirmed', v_refusee: 'declined', v_annulee: 'cancelled', v_alternative_proposee: 'other time proposed', v_en_cours: 'visit in progress', v_terminee: 'completed', alt_propose: 'The facility suggests: {h}', alt_accepter: 'Accept this time', alt_decliner: 'Decline', alt_ok: 'Answer sent.', code_arrivee: 'My arrival code', code_aide: 'Show this code at reception: it records your arrival. It contains no personal data.', vis_nb: 'Number of visitors', vis_note: 'Additional information (optional)', vis_note_aide: 'No medical information.', titre: 'Family portal', connexion: 'Sign in', courriel: 'Email', mdp: 'Password', entrer: 'Sign in', invitation: 'Welcome',
      invitation_aide: 'Choose your password: at least 12 characters, with letters and numbers.', choisir: 'Save my password', invitation_ok: 'Your access is ready. Sign in.',
      bonjour: 'Hello {prenom}', resident: 'You are linked to {resident}, {etab}.', categories: 'You can exchange about: {liste}.', messages: 'Your exchanges with the facility',
      aucun: 'No message yet.', ecrire: 'Write to the facility', categorie: 'Subject', texte: 'Your message', envoyer: 'Send', rappel: 'Ask to be called back',
      envoye: 'Message sent to the facility.', rappel_ok: 'Callback request sent.', deconnexion: 'Sign out', vous: 'You', etab: 'The facility',
      expire: 'Access valid until {date}.', situation: '{resident}’s situation', maj: 'Updated on {date}.', nouveaux: '{n} new message(s) from the facility.',
      s_present: 'At the facility.', s_absence_temporaire: 'Temporarily away.', s_absent_etablissement: 'Away from the facility for now.',
      s_hospitalise_confirme: 'In hospital at {hopital} — arrival confirmed by the hospital on {date}.', s_hospitalise_depart_confirme: 'Left for {hopital} on {date} — arrival not yet confirmed by the hospital.',
      retour: 'Return planned on {date}.', s_autre: 'Situation being updated.', pas_temps_reel: 'This reflects the latest confirmed steps; it is not a real-time location.', confidentialite: 'This portal contains no medical information. In an emergency, call 911.',
      cat: { administratif: 'Administrative questions', hebergement: 'Accommodation', rendez_vous: 'Appointments and visits', mouvements: 'Hospital stay and return' } },
  };
  /* Arrimo Famille : compte créé par le proche, demandes de rattachement (rien n'est visible avant la validation de l'établissement) */
  Object.assign(TXT.fr, { creer_compte: 'Créer un compte', mdp_oublie: 'Mot de passe oublié', inscription_titre: 'Créer votre compte Arrimo Famille', inscription_aide: 'Votre compte ne montre rien tant qu’un établissement n’a pas vérifié votre identité et accepté votre demande.', mdp_regle: 'Au moins 12 caractères, avec des lettres et des chiffres.', avis: 'J’ai lu l’avis de confidentialité : Arrimo conserve mon courriel et mes demandes pour me relier à mon proche ; aucune information de santé n’est transmise ; je peux supprimer mon compte à tout moment.', creer: 'Créer mon compte', verifier_courriel: 'Si cette adresse peut être utilisée, un courriel vient de vous être envoyé. Ouvrez le lien qu’il contient (valable 24 heures).', renvoyer: 'Renvoyer le lien', renvoye: 'Si un compte attend une confirmation, un nouveau lien a été envoyé.', courriel_confirme: 'Courriel confirmé. Vous pouvez vous connecter.', oubli_titre: 'Mot de passe oublié', oubli_envoye: 'Si un compte existe pour cette adresse, un lien vient d’être envoyé (valable 1 heure).', envoyer_lien: 'Recevoir un lien', reinit_titre: 'Nouveau mot de passe', reinit_ok: 'Mot de passe changé. Connectez-vous.', retour_connexion: 'Retour à la connexion', mes_proches: 'Mes proches', aucun_proche: 'Vous ne suivez encore aucun proche.', ouvrir: 'Ouvrir', quitter: 'Ne plus suivre', confirmer_quitter: 'Ne plus suivre ce proche ? Il faudra une nouvelle demande pour le suivre à nouveau.', ajouter_proche: '+ Ajouter un proche', mes_demandes: 'Mes demandes', retirer: 'Retirer', r_en_attente: 'Envoyée · en vérification par l’établissement', r_acceptee: 'Acceptée', r_refusee: 'Non retenue. Communiquez avec l’établissement.', r_retiree: 'Retirée', r_expiree: 'Expirée sans réponse', ajouter_titre: 'Ajouter un proche', ajouter_aide: 'L’établissement vérifiera votre identité (par exemple en vous rappelant) avant tout accès. Aucune information n’est affichée avant.', type_hebergement: 'Type d’hébergement', etablissement: 'Établissement', vos_infos: 'Vous', prenom: 'Prénom', nom: 'Nom', telephone: 'Téléphone (pour vous rappeler)', le_resident: 'Votre proche résident', lien: 'Votre lien avec lui ou elle', representant: 'Je suis son représentant légal (mandat, tutelle ou curatelle)', code: 'Code de rattachement (facultatif, remis par l’établissement)', consentement: 'Je déclare que mon proche, ou son représentant légal, accepte que je reçoive des informations de l’établissement. L’établissement le vérifiera.', envoyer_rattachement: 'Envoyer la demande', demande_transmise: 'Demande transmise. L’établissement vérifiera votre identité avant tout accès.', mon_compte: 'Mon compte', mdp_actuel: 'Mot de passe actuel', mdp_nouveau: 'Nouveau mot de passe', changer_mdp: 'Changer le mot de passe', mdp_change: 'Mot de passe changé.', supprimer_compte: 'Supprimer mon compte', supprimer_aide: 'Tous vos accès seront coupés et vos demandes retirées. Entrez votre mot de passe pour confirmer.', compte_supprime: 'Votre compte a été supprimé.', aucun_etab: 'Aucun établissement n’accepte de demandes pour le moment.', choisir_option: '— Choisir —', t_chsld: 'CHSLD', t_maison_aines: 'Maison des aînés', t_rpa: 'Résidence privée pour aînés (RPA)', t_ressource_intermediaire: 'Ressource intermédiaire (RI)', t_rtf: 'Ressource de type familial (RTF)', l_fille: 'Fille', l_fils: 'Fils', l_conjoint: 'Conjoint(e)', l_soeur: 'Sœur', l_frere: 'Frère', l_parent: 'Parent', l_petit_enfant: 'Petit-enfant', l_ami: 'Ami(e)', l_voisin: 'Voisin(e)', l_tuteur: 'Tuteur ou tutrice', l_autre: 'Autre', autre_proche: 'Mes proches et mon compte' });
  Object.assign(TXT.en, { creer_compte: 'Create an account', mdp_oublie: 'Forgot password', inscription_titre: 'Create your Arrimo Family account', inscription_aide: 'Your account shows nothing until a facility has verified your identity and accepted your request.', mdp_regle: 'At least 12 characters, with letters and numbers.', avis: 'I have read the privacy notice: Arrimo keeps my email and my requests to link me to my loved one; no health information is shared; I can delete my account at any time.', creer: 'Create my account', verifier_courriel: 'If this address can be used, an email has just been sent. Open the link it contains (valid 24 hours).', renvoyer: 'Resend the link', renvoye: 'If an account is awaiting confirmation, a new link has been sent.', courriel_confirme: 'Email confirmed. You can sign in.', oubli_titre: 'Forgot password', oubli_envoye: 'If an account exists for this address, a link has just been sent (valid 1 hour).', envoyer_lien: 'Get a link', reinit_titre: 'New password', reinit_ok: 'Password changed. Sign in.', retour_connexion: 'Back to sign in', mes_proches: 'My loved ones', aucun_proche: 'You do not follow anyone yet.', ouvrir: 'Open', quitter: 'Stop following', confirmer_quitter: 'Stop following this person? A new request will be needed to follow them again.', ajouter_proche: '+ Add a loved one', mes_demandes: 'My requests', retirer: 'Withdraw', r_en_attente: 'Sent · being verified by the facility', r_acceptee: 'Accepted', r_refusee: 'Not accepted. Contact the facility.', r_retiree: 'Withdrawn', r_expiree: 'Expired without answer', ajouter_titre: 'Add a loved one', ajouter_aide: 'The facility will verify your identity (for example by calling you back) before any access. No information is shown before that.', type_hebergement: 'Type of residence', etablissement: 'Facility', vos_infos: 'You', prenom: 'First name', nom: 'Last name', telephone: 'Phone (to call you back)', le_resident: 'Your loved one (resident)', lien: 'Your relationship with them', representant: 'I am their legal representative (mandate, tutorship or curatorship)', code: 'Link code (optional, given by the facility)', consentement: 'I declare that my loved one, or their legal representative, agrees that I receive information from the facility. The facility will check this.', envoyer_rattachement: 'Send the request', demande_transmise: 'Request sent. The facility will verify your identity before any access.', mon_compte: 'My account', mdp_actuel: 'Current password', mdp_nouveau: 'New password', changer_mdp: 'Change password', mdp_change: 'Password changed.', supprimer_compte: 'Delete my account', supprimer_aide: 'All your access will be cut and your requests withdrawn. Enter your password to confirm.', compte_supprime: 'Your account has been deleted.', aucun_etab: 'No facility accepts requests right now.', choisir_option: '— Choose —', t_chsld: 'Long-term care centre (CHSLD)', t_maison_aines: 'Seniors’ home (maison des aînés)', t_rpa: 'Private seniors’ residence (RPA)', t_ressource_intermediaire: 'Intermediate resource (RI)', t_rtf: 'Family-type resource (RTF)', l_fille: 'Daughter', l_fils: 'Son', l_conjoint: 'Spouse', l_soeur: 'Sister', l_frere: 'Brother', l_parent: 'Parent', l_petit_enfant: 'Grandchild', l_ami: 'Friend', l_voisin: 'Neighbour', l_tuteur: 'Tutor', l_autre: 'Other', autre_proche: 'My loved ones and account' });
  let langue = (() => { try { return localStorage.getItem('arrimo-langue') === 'en' ? 'en' : 'fr'; } catch { return 'fr'; } })();
  let jeton = null; try { jeton = sessionStorage.getItem('arrimo-proche'); } catch { /* */ }
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (k, v) => { let s = k.split('.').reduce((o, x) => o?.[x], TXT[langue]) ?? k; if (v) s = s.replace(/\{(\w+)\}/g, (m, x) => v[x] ?? m); return s; };
  let compte = null; try { compte = sessionStorage.getItem('arrimo-proche-compte'); } catch { /* */ }
  async function api(m, chemin, corps, avecCompte = false) {
    const tok = avecCompte ? compte : jeton;
    const r = await fetch(`/api${chemin}`, { method: m, headers: { 'Content-Type': 'application/json', 'X-Langue': langue, ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: corps ? JSON.stringify(corps) : undefined });
    const d = await r.json().catch(() => null);
    if (r.status === 401 && tok && !avecCompte) { jeton = null; try { sessionStorage.removeItem('arrimo-proche'); } catch { /* */ } }
    if (r.status === 401 && tok && avecCompte) { compte = null; try { sessionStorage.removeItem('arrimo-proche-compte'); } catch { /* */ } }
    if (!r.ok) throw Object.assign(new Error((d && d.erreur) || `Erreur ${r.status}`), { code: d?.code, statut: r.status });
    return d;
  }
  const apiC = (m, chemin, corps) => api(m, chemin, corps, true);
  const z = () => $('#contenu');
  const message = (cls, texte) => `<p class="${cls}" role="${cls === 'erreur' ? 'alert' : 'status'}">${esc(texte)}</p>`;
  const garderProfils = (liste) => { try { sessionStorage.setItem('arrimo-proche-profils', JSON.stringify(liste || [])); } catch { /* */ } };
  function ecranConnexion(info) {
    z().innerHTML = `<form id="f" class="panneau-c"><h2>${esc(T('connexion'))}</h2>${info ? message('succes-msg', info) : ''}
      <label class="lbl" for="c">${esc(T('courriel'))}</label><input id="c" type="email" autocomplete="username" required>
      <label class="lbl" for="m">${esc(T('mdp'))}</label><input id="m" type="password" autocomplete="current-password" required>
      <div id="e"></div><button class="btn pri" type="submit">${esc(T('entrer'))}</button>
      <div class="actions-f"><button class="btn" type="button" id="b-creer">${esc(T('creer_compte'))}</button><button class="btn" type="button" id="b-oubli">${esc(T('mdp_oublie'))}</button></div>
      <p class="note">${esc(T('confidentialite'))}</p></form>`;
    $('#b-creer').onclick = () => ecranInscription(); $('#b-oubli').onclick = () => ecranOubli($('#c').value);
    $('#f').onsubmit = async (ev) => { ev.preventDefault(); try { const r = await api('POST', '/proches/connexion', { courriel: $('#c').value, mot_de_passe: $('#m').value });
      jeton = r.token; compte = r.compte || null;
      try { if (jeton) sessionStorage.setItem('arrimo-proche', jeton); else sessionStorage.removeItem('arrimo-proche'); if (compte) sessionStorage.setItem('arrimo-proche-compte', compte); } catch { /* */ }
      garderProfils(r.profils); if (jeton) ecranAccueil(); else ecranMesProches(); } catch (e) {
        $('#e').innerHTML = message('erreur', e.message);
        if (e.code === 'courriel_non_confirme') { $('#e').insertAdjacentHTML('beforeend', `<button class="btn" type="button" id="b-renv">${esc(T('renvoyer'))}</button>`); $('#b-renv').onclick = async () => { try { await api('POST', '/proches/compte/renvoyer', { courriel: $('#c').value }); $('#e').innerHTML = message('succes-msg', T('renvoye')); } catch (x) { $('#e').innerHTML = message('erreur', x.message); } }; }
      } };
  }
  const retour = () => `<button class="btn" type="button" id="b-retour">${esc(T('retour_connexion'))}</button>`;
  const brancherRetour = () => { if ($('#b-retour')) $('#b-retour').onclick = () => { history.replaceState(null, '', '/proches'); ecranConnexion(); }; };
  function ecranInscription() {
    z().innerHTML = `<form id="f" class="panneau-c"><h2>${esc(T('inscription_titre'))}</h2><p class="note">${esc(T('inscription_aide'))}</p>
      <label class="lbl" for="c">${esc(T('courriel'))}</label><input id="c" type="email" autocomplete="email" maxlength="120" required>
      <label class="lbl" for="m">${esc(T('mdp'))}</label><input id="m" type="password" autocomplete="new-password" required><p class="note">${esc(T('mdp_regle'))}</p>
      <label class="case"><input type="checkbox" id="avis" required> ${esc(T('avis'))}</label>
      <div id="e"></div><button class="btn pri" type="submit">${esc(T('creer'))}</button>${retour()}</form>`;
    brancherRetour();
    $('#f').onsubmit = async (ev) => { ev.preventDefault(); const c = $('#c').value; try { await api('POST', '/proches/compte/inscription', { courriel: c, mot_de_passe: $('#m').value, avis: $('#avis').checked });
      z().innerHTML = `<section class="panneau-c"><h2>${esc(T('inscription_titre'))}</h2>${message('succes-msg', T('verifier_courriel'))}<div id="e"></div><div class="actions-f"><button class="btn" type="button" id="b-renv">${esc(T('renvoyer'))}</button>${retour()}</div></section>`;
      brancherRetour(); $('#b-renv').onclick = async () => { try { await api('POST', '/proches/compte/renvoyer', { courriel: c }); $('#e').innerHTML = message('succes-msg', T('renvoye')); } catch (x) { $('#e').innerHTML = message('erreur', x.message); } };
    } catch (e) { $('#e').innerHTML = message('erreur', e.message); } };
  }
  async function ecranConfirmer(cle) {
    history.replaceState(null, '', '/proches');
    try { await api('POST', '/proches/compte/confirmer', { jeton: cle }); ecranConnexion(T('courriel_confirme')); } catch (e) { ecranConnexion(); $('#e').innerHTML = message('erreur', e.message); }
  }
  function ecranOubli(c0) {
    z().innerHTML = `<form id="f" class="panneau-c"><h2>${esc(T('oubli_titre'))}</h2><label class="lbl" for="c">${esc(T('courriel'))}</label><input id="c" type="email" autocomplete="email" value="${esc(c0 || '')}" required>
      <div id="e"></div><button class="btn pri" type="submit">${esc(T('envoyer_lien'))}</button>${retour()}</form>`;
    brancherRetour();
    $('#f').onsubmit = async (ev) => { ev.preventDefault(); try { await api('POST', '/proches/compte/oubli', { courriel: $('#c').value }); $('#e').innerHTML = message('succes-msg', T('oubli_envoye')); } catch (e) { $('#e').innerHTML = message('erreur', e.message); } };
  }
  function ecranReinit(cle) {
    z().innerHTML = `<form id="f" class="panneau-c"><h2>${esc(T('reinit_titre'))}</h2><p class="note">${esc(T('mdp_regle'))}</p><label class="lbl" for="m">${esc(T('mdp_nouveau'))}</label><input id="m" type="password" autocomplete="new-password" required>
      <div id="e"></div><button class="btn pri" type="submit">${esc(T('changer_mdp'))}</button></form>`;
    $('#f').onsubmit = async (ev) => { ev.preventDefault(); try { await api('POST', '/proches/compte/reinitialiser', { jeton: cle, mot_de_passe: $('#m').value }); history.replaceState(null, '', '/proches'); ecranConnexion(T('reinit_ok')); } catch (e) { $('#e').innerHTML = message('erreur', e.message); } };
  }
  /* Mes proches : résidents suivis (chacun dans sa session étanche), demandes, compte */
  async function ecranMesProches(info) {
    let k; try { k = await apiC('GET', '/proches/compte'); } catch (e) { ecranConnexion(); $('#e').innerHTML = message('erreur', e.message); return; }
    z().innerHTML = `${info ? message('succes-msg', info) : ''}<section class="panneau-c carte-f" id="mes-proches"><h2>${esc(T('mes_proches'))}</h2>
        ${k.proches.length ? k.proches.map((p) => `<div class="ligne-f"><span><b>${esc(p.resident)}</b><br><span class="note">${esc(p.etablissement)}</span></span><span><button class="btn pri" type="button" data-ouvrir="${p.acces_id}">${esc(T('ouvrir'))}</button> <button class="btn" type="button" data-quitter="${p.acces_id}">${esc(T('quitter'))}</button></span></div>`).join('') : `<p class="note">${esc(T('aucun_proche'))}</p>`}
        <button class="btn pri" type="button" id="b-ajouter">${esc(T('ajouter_proche'))}</button></section>
      <section class="panneau-c carte-f" id="mes-demandes"><h2>${esc(T('mes_demandes'))}</h2>${k.demandes.length ? k.demandes.map((d) => `<div class="ligne-f"><span><b>${esc(d.resident_prenom)} ${esc(d.resident_nom)}</b> · ${esc(d.etablissement)}<br><span class="note">${esc(dt(d.cree_le))} · <b data-statut="${esc(d.statut)}">${esc(T(`r_${d.statut}`))}</b></span></span>${d.statut === 'en_attente' ? `<button class="btn" type="button" data-retirer="${d.id}">${esc(T('retirer'))}</button>` : ''}</div>`).join('') : `<p class="note">${esc(T('aucune_demande'))}</p>`}</section>
      <section class="panneau-c carte-f" id="mon-compte"><h2>${esc(T('mon_compte'))}</h2><p class="note">${esc(k.courriel)}</p>
        <details><summary>${esc(T('changer_mdp'))}</summary><label class="lbl" for="mdp-a">${esc(T('mdp_actuel'))}</label><input id="mdp-a" type="password" autocomplete="current-password"><label class="lbl" for="mdp-n">${esc(T('mdp_nouveau'))}</label><input id="mdp-n" type="password" autocomplete="new-password"><p class="note">${esc(T('mdp_regle'))}</p><button class="btn" type="button" id="b-mdp">${esc(T('changer_mdp'))}</button></details>
        <details><summary>${esc(T('supprimer_compte'))}</summary><p class="note">${esc(T('supprimer_aide'))}</p><label class="lbl" for="mdp-s">${esc(T('mdp'))}</label><input id="mdp-s" type="password" autocomplete="current-password"><button class="btn dan" type="button" id="b-suppr">${esc(T('supprimer_compte'))}</button></details>
        <div id="e"></div><button class="btn" type="button" id="dec-c">${esc(T('deconnexion'))}</button><p class="note">${esc(T('confidentialite'))}</p></section>`;
    const err = (e) => { $('#e').innerHTML = message('erreur', e.message); };
    $('#b-ajouter').onclick = () => ecranAjouter();
    document.querySelectorAll('[data-ouvrir]').forEach((b) => { b.onclick = async () => { try { const r = await apiC('POST', '/proches/compte/profils'); garderProfils(r.profils);
      const p = r.profils.find((x) => String(x.acces_id) === b.dataset.ouvrir); if (p) changerProfil(p.token); else ecranMesProches(); } catch (e) { err(e); } }; });
    document.querySelectorAll('[data-quitter]').forEach((b) => { b.onclick = async () => { if (!window.confirm(T('confirmer_quitter'))) return; try { await apiC('POST', `/proches/compte/acces/${b.dataset.quitter}/quitter`); ecranMesProches(); } catch (e) { err(e); } }; });
    document.querySelectorAll('[data-retirer]').forEach((b) => { b.onclick = async () => { try { await apiC('POST', `/proches/compte/rattachements/${b.dataset.retirer}/retirer`); ecranMesProches(); } catch (e) { err(e); } }; });
    $('#b-mdp').onclick = async () => { try { await apiC('POST', '/proches/compte/mot-de-passe', { actuel: $('#mdp-a').value, nouveau: $('#mdp-n').value }); ecranMesProches(T('mdp_change')); } catch (e) { err(e); } };
    $('#b-suppr').onclick = async () => { try { await apiC('POST', '/proches/compte/supprimer', { mot_de_passe: $('#mdp-s').value }); oublierSessions(); ecranConnexion(T('compte_supprime')); } catch (e) { err(e); } };
    $('#dec-c').onclick = () => deconnecter();
  }
  async function ecranAjouter() {
    let etabs = []; try { etabs = await apiC('GET', '/proches/compte/etablissements'); } catch (e) { ecranMesProches(); return; }
    const types = [...new Set(etabs.map((x) => x.type))];
    const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
    z().innerHTML = `<form id="f" class="panneau-c carte-f"><h2>${esc(T('ajouter_titre'))}</h2><p class="note">${esc(T('ajouter_aide'))}</p>
      ${etabs.length ? '' : message('erreur', T('aucun_etab'))}
      <label class="lbl" for="r-type">${esc(T('type_hebergement'))}</label><select id="r-type">${types.map((x) => opt(x, T(`t_${x}`))).join('')}</select>
      <label class="lbl" for="r-etab">${esc(T('etablissement'))}</label><select id="r-etab" required></select>
      <h3>${esc(T('vos_infos'))}</h3><label class="lbl" for="r-pp">${esc(T('prenom'))}</label><input id="r-pp" maxlength="80" autocomplete="given-name" required><label class="lbl" for="r-pn">${esc(T('nom'))}</label><input id="r-pn" maxlength="80" autocomplete="family-name" required>
      <label class="lbl" for="r-tel">${esc(T('telephone'))}</label><input id="r-tel" type="tel" maxlength="30" autocomplete="tel">
      <h3>${esc(T('le_resident'))}</h3><label class="lbl" for="r-rp">${esc(T('prenom'))}</label><input id="r-rp" maxlength="80" required><label class="lbl" for="r-rn">${esc(T('nom'))}</label><input id="r-rn" maxlength="80" required>
      <label class="lbl" for="r-lien">${esc(T('lien'))}</label><select id="r-lien">${['fille', 'fils', 'conjoint', 'soeur', 'frere', 'parent', 'petit_enfant', 'ami', 'voisin', 'tuteur', 'autre'].map((x) => opt(x, T(`l_${x}`))).join('')}</select>
      <label class="case"><input type="checkbox" id="r-rep"> ${esc(T('representant'))}</label>
      <label class="lbl" for="r-code">${esc(T('code'))}</label><input id="r-code" maxlength="12" autocomplete="off" autocapitalize="characters">
      <label class="case"><input type="checkbox" id="r-cons" required> ${esc(T('consentement'))}</label>
      <div id="e"></div><button class="btn pri" type="submit"${etabs.length ? '' : ' disabled'}>${esc(T('envoyer_rattachement'))}</button><button class="btn" type="button" id="b-annuler">${esc(T('annuler'))}</button></form>`;
    const remplir = () => { $('#r-etab').innerHTML = etabs.filter((x) => x.type === $('#r-type').value).map((x) => opt(x.id, x.nom)).join(''); };
    $('#r-type').onchange = remplir; remplir();
    $('#b-annuler').onclick = () => ecranMesProches();
    $('#f').onsubmit = async (ev) => { ev.preventDefault(); try { await apiC('POST', '/proches/compte/rattachements', { etablissement_id: Number($('#r-etab').value), proche_prenom: $('#r-pp').value, proche_nom: $('#r-pn').value,
      proche_telephone: $('#r-tel').value, resident_prenom: $('#r-rp').value, resident_nom: $('#r-rn').value, lien: $('#r-lien').value, representant_legal: $('#r-rep').checked, code: $('#r-code').value, consentement: $('#r-cons').checked });
      ecranMesProches(T('demande_transmise')); } catch (e) { $('#e').innerHTML = message('erreur', e.message); } };
  }
  function oublierSessions() { jeton = null; compte = null; try { for (const x of ['arrimo-proche', 'arrimo-proche-profils', 'arrimo-proche-compte']) sessionStorage.removeItem(x); } catch { /* */ } }
  async function deconnecter() {
    for (const p of profils()) { jeton = p.token; await api('POST', '/proches/deconnexion').catch(() => {}); }
    if (compte) await apiC('POST', '/proches/compte/deconnexion').catch(() => {});
    oublierSessions(); ecranConnexion();
  }
  function ecranInvitation(cle) {
    z().innerHTML = `<form id="f" class="panneau-c"><h2>${esc(T('invitation'))}</h2><p>${esc(T('invitation_aide'))}</p>
      <label class="lbl" for="m">${esc(T('mdp'))}</label><input id="m" type="password" autocomplete="new-password" required>
      <div id="e"></div><button class="btn pri" type="submit">${esc(T('choisir'))}</button></form>`;
    $('#f').onsubmit = async (ev) => { ev.preventDefault(); try { await api('POST', '/proches/invitation', { jeton: cle, mot_de_passe: $('#m').value });
      history.replaceState(null, '', '/proches'); ecranConnexion(T('invitation_ok')); } catch (e) { $('#e').innerHTML = message('erreur', e.message); } };
  }
  const dt = (iso) => (iso ? new Date(iso).toLocaleString(langue === 'en' ? 'en-CA' : 'fr-CA', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  /* Actualisation automatique : page visible seulement, sans marquer les messages comme lus et sans effacer une saisie en cours. */
  let empreinte = null;
  async function verifierNouveautes() {
    if (!jeton || document.hidden || !charge) return;
    let e; try { e = await api('GET', '/proches/etat'); } catch { return; }
    if (!empreinte || e.empreinte === empreinte) return;
    const saisie = $('#txt')?.value || $('#vis')?.value || $('#b-txt')?.value || $('#og-q')?.value;
    if (!saisie) { ecranAccueil(); return; }
    if (!$('#nouveau-dispo')) { $('#contenu').insertAdjacentHTML('afterbegin', `<p id="nouveau-dispo" class="panneau-c" role="status">${esc(T('nouveau_dispo'))} <button class="btn" id="b-actualiser">${esc(T('actualiser'))}</button></p>`); $('#b-actualiser').onclick = () => ecranAccueil(); }
  }
  setInterval(verifierNouveautes, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verifierNouveautes(); });
  /* Notifications : demandées par le proche, sans contenu. */
  const cleOctets = (c) => Uint8Array.from(atob(c.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(c.length / 4) * 4, '=')), (x) => x.charCodeAt(0));
  async function panneauNotifications() {
    const z = $('#notifications'); if (!z) return;
    const n = await api('GET', '/proches/notifications').catch(() => null);
    if (!n?.disponible) return;
    const pris = 'serviceWorker' in navigator && 'PushManager' in window;
    z.hidden = false;
    const cats = charge?.d?.autorisations || [];
    z.innerHTML = `<h2>${esc(T('notif_titre'))}</h2><p class="note">${esc(T(pris ? 'notif_aide' : 'notif_iphone'))}</p>${pris ? `<button class="btn" id="b-notif">${esc(T(n.abonne ? 'notif_retirer' : 'notif_activer'))}</button>` : ''}
      ${n.abonne ? `<fieldset><legend class="lbl">${esc(T('notif_prefs'))}</legend>${cats.map((c) => `<label class="case"><input type="checkbox" data-pref="${c}"${n.preferences?.[c] === false ? '' : ' checked'}> ${esc(T(`cat.${c}`))}</label>`).join('')}</fieldset>` : ''}<div id="notif-msg"></div>`;
    z.querySelectorAll('[data-pref]').forEach((x) => { x.onchange = () => api('PUT', '/proches/notifications/preferences', { [x.dataset.pref]: x.checked }).catch((e) => { $('#notif-msg').innerHTML = message('erreur', e.message); }); });
    if (!pris) return;
    $('#b-notif').onclick = async () => { try {
      const reg = await navigator.serviceWorker.ready; const ab = await reg.pushManager.getSubscription();
      if (n.abonne) { await ab?.unsubscribe(); await api('DELETE', '/proches/notifications'); ecranAccueil(T('notif_non')); return; }
      if (await Notification.requestPermission() !== 'granted') { $('#notif-msg').innerHTML = message('erreur', T('notif_refus')); return; }
      const s = ab || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleOctets(n.cle) });
      await api('POST', '/proches/notifications', { endpoint: s.endpoint }); ecranAccueil(T('notif_ok'));
    } catch (e) { $('#notif-msg').innerHTML = message('erreur', e.message); } };
  }
  /* ------------------------------------------------------------ application : tableau de bord et onglets */
  let onglet = 'accueil'; let charge = null;
  const profils = () => { try { return JSON.parse(sessionStorage.getItem('arrimo-proche-profils') || '[]'); } catch { return []; } };
  const changerProfil = (tok) => { jeton = tok; try { sessionStorage.setItem('arrimo-proche', tok); } catch { /* */ } onglet = 'accueil'; ecranAccueil(); };
  const heure = (iso) => (iso ? new Date(iso).toLocaleTimeString(langue === 'en' ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit' }) : '');
  const carte = (titre, corps, id = '') => `<section class="panneau-c carte-f"${id ? ` id="${id}"` : ''}>${titre ? `<h2>${esc(titre)}</h2>` : ''}${corps}</section>`;
  async function ecranAccueil(info) {
    let d; try { d = await api('GET', '/proches/moi'); } catch (e) { if (compte) { ecranMesProches(); return; } ecranConnexion(); $('#contenu').insertAdjacentHTML('afterbegin', message('erreur', e.message)); return; }
    const opt = (p) => p.catch(() => null);
    const [demandes, confirmations, creneaux, journal] = await Promise.all([opt(api('GET', '/proches/demandes')), opt(api('GET', '/proches/confirmations')), opt(api('GET', '/proches/creneaux')), opt(api('GET', '/proches/journal-vie')).then((j) => (j?.actif ? j.publications : null))]);
    charge = { d, demandes: demandes || [], confirmations: confirmations || [], creneaux: creneaux || [], journal, le: new Date() };
    empreinte = (await api('GET', '/proches/etat').catch(() => ({}))).empreinte || null;
    rendre(info);
  }
  function rendre(info) {
    const { d, demandes, confirmations, creneaux, journal } = charge; const cats = d.autorisations;
    const nom = `${d.resident.prenom} ${d.resident.initiale}`;
    const sit = d.situation;
    const statut = sit ? `<p class="statut-f"><b>${esc(T(`s_${sit.statut}`, { hopital: sit.hopital || '', date: dt(sit.depuis) }))}</b></p><p class="note">${sit.depuis ? esc(T('derniere_conf', { date: dt(sit.depuis) })) : sit.mis_a_jour_le ? esc(T('maj', { date: dt(sit.mis_a_jour_le) })) : ''}</p>` : '';
    const prochaine = (d.visites || []).filter((v) => ['demandee', 'acceptee', 'alternative_proposee'].includes(v.statut) && new Date(v.souhaitee_le) > new Date()).sort((a, b) => new Date(a.souhaitee_le) - new Date(b.souhaitee_le))[0];
    const ouvertes = demandes.filter((x) => !['resolue', 'refusee', 'annulee', 'cloturee'].includes(x.statut));
    const attendues = confirmations.filter((x) => x.statut === 'en_attente');
    const onglets = [['accueil', 'nav_accueil'], ...(cats.includes('mouvements') || cats.includes('hebergement') ? [['suivi', 'nav_suivi']] : []), ['messages', 'nav_messages'],
      ...(cats.includes('rendez_vous') ? [['visites', 'nav_visites']] : []), ...(cats.includes('administratif') ? [['demandes', 'nav_demandes']] : []), ['plus', 'nav_plus']];
    if (!onglets.some(([o]) => o === onglet)) onglet = 'accueil';
    const vues = {
      accueil: () => `${carte('', `<h2>${esc(T('bonjour_court', { prenom: d.proche.prenom }))}</h2><p class="note">${esc(T('intro'))}</p>`)}
        ${carte(nom, `<p class="note">${esc(d.etablissement.nom)}</p>${statut}`, 'carte-resident')}
        ${attendues.length ? carte('', `<p><b>${esc(T('actions_attendues', { n: attendues.length }))}</b></p><button class="btn pri" data-aller="demandes">${esc(T('confirmations'))}</button>`) : ''}
        <nav class="actions-f">${[['suivi', 'act_suivi'], ['messages', 'act_message'], ['visites', 'act_visite'], ['demandes', 'act_besoin'], ['plus', 'act_og']].filter(([o]) => onglets.some(([x]) => x === o)).map(([o, k]) => `<button class="btn" data-aller="${o}">${esc(T(k))}</button>`).join('')}</nav>
        ${cats.includes('rendez_vous') ? carte(T('prochaine_visite'), `<p>${prochaine ? `${esc(dt(prochaine.souhaitee_le))} · ${esc(T(`v_${prochaine.statut}`))}` : esc(T('aucune_visite_prevue'))}</p>`) : ''}
        ${ouvertes.length ? carte(T('demandes_ouvertes'), ouvertes.slice(0, 3).map((x) => `<p>${esc(T(`b_${x.categorie}`))} · <b>${esc(T(`d_${x.statut}`))}</b></p>`).join('')) : ''}
        ${d.messages.length ? carte(T('messages'), d.messages.slice(-2).map((m) => `<div class="message ${m.sens}"><b>${esc(T(m.sens === 'proche' ? 'vous' : 'etablissement'))}</b> · <span class="note">${esc(dt(m.cree_le))}</span><p>${esc(m.texte)}</p></div>`).join('')) : ''}
        ${d.activites?.length ? carte(T('activites'), d.activites.slice(0, 3).map((x) => `<p><b>${esc(x.titre)}</b> · ${esc(dt(x.debut_le))}</p>`).join(''), 'activites') : ''}`,
      suivi: () => carte(nom, `${statut}${sit?.retour_prevu_le ? `<p>${esc(T('retour', { date: dt(sit.retour_prevu_le) }))}</p>` : ''}
        ${sit?.parcours ? `<ol class="frise" id="parcours">${sit.parcours.map((x) => `<li class="${x.fait ? 'fait' : 'attente'}"><span class="point" aria-hidden="true"></span><div><b>${esc(T(`e_${x.code}`))}</b><div class="note">${x.fait ? esc(dt(x.date)) : esc(T('attente_conf'))}</div></div></li>`).join('')}</ol>` : ''}
        <p class="note">${esc(T('fiabilite'))} ${esc(T('pas_temps_reel'))}</p>`, 'suivi'),
      messages: () => `${carte(T('ecrire'), `<label class="lbl" for="cat">${esc(T('categorie'))}</label><select id="cat">${cats.map((c) => `<option value="${c}">${esc(T(`cat.${c}`))}</option>`).join('')}</select>
          <label class="lbl" for="txt">${esc(T('texte'))}</label><textarea id="txt" maxlength="2000"></textarea><div id="e"></div>
          <div class="ligne"><button class="btn pri" id="env">${esc(T('envoyer'))}</button><button class="btn" id="rap">${esc(T('rappel'))}</button></div>`)}
        ${carte(T('messages'), `<div class="fil">${d.messages.length ? d.messages.slice().reverse().map((m) => `<div class="message ${m.sens}"><b>${esc(T(m.sens === 'proche' ? 'vous' : 'etablissement'))}</b> · <span class="note">${esc(T(`cat.${m.categorie}`))} · ${esc(dt(m.cree_le))}</span><p>${esc(m.texte)}</p></div>`).join('') : `<p class="note">${esc(T('aucun'))}</p>`}</div>`)}`,
      visites: () => `${creneaux.length ? carte(T('creneaux'), `<div class="champ"><label class="lbl" for="vis-part">${esc(T('participants'))}</label><input id="vis-part" type="number" min="1" max="6" value="1"></div>${creneaux.map((c) => `<div class="ligne-f"><span>${esc(dt(c.debut))} · ${esc(T('places', { n: c.places }))}</span>${c.places > 0 ? `<button class="btn" data-creneau="${c.id}">${esc(T('reserver'))}</button>` : ''}</div>`).join('')}`) : carte(T('creneaux'), `<p class="note">${esc(T('aucun_creneau'))}</p>`)}
        ${carte(T('visites'), `${(d.visites || []).map((x) => `<div class="ligne-f"><span>${esc(dt(x.souhaitee_le))} · <b>${esc(T(`v_${x.statut}`))}</b>${x.statut === 'alternative_proposee' && x.alternative_le ? `<br>${esc(T('alt_propose', { h: dt(x.alternative_le) }))}` : ''}</span>${x.statut === 'alternative_proposee' ? `<button class="btn pri" data-alt-visite="${x.id}" data-accepter="1">${esc(T('alt_accepter'))}</button><button class="btn" data-alt-visite="${x.id}" data-accepter="0">${esc(T('alt_decliner'))}</button>` : ''}${x.statut === 'acceptee' ? `<button class="btn pri" data-code-visite="${x.id}">${esc(T('code_arrivee'))}</button>` : ''}${['demandee', 'acceptee'].includes(x.statut) && new Date(x.souhaitee_le) > new Date() ? `<button class="btn" data-annuler-visite="${x.id}">${esc(T('annuler'))}</button>` : ''}</div>`).join('')}
          <label class="lbl" for="vis">${esc(T('visite_date'))}</label><input id="vis" type="datetime-local"><label class="lbl" for="vis-nb">${esc(T('vis_nb'))}</label><input id="vis-nb" type="number" min="1" max="6" value="1"><label class="lbl" for="vis-note">${esc(T('vis_note'))}</label><input id="vis-note" maxlength="200" autocomplete="off" placeholder="${esc(T('vis_note_aide'))}"><div id="ev"></div><button class="btn pri" id="vis-ok">${esc(T('visite_demander'))}</button>`, 'visites')}`,
      demandes: () => `${attendues.length || confirmations.length ? carte(T('confirmations'), confirmations.map((c) => `<div class="confirmation-f"><b>${esc(c.sujet)}</b>${c.explication ? `<p>${esc(c.explication)}</p>` : ''}<p class="note">${esc(T(`c_${c.statut}`))}${c.echeance ? ` · ${esc(dt(c.echeance))}` : ''}</p>
          ${c.statut === 'en_attente' ? `<div class="actions-f"><button class="btn pri" data-conf="${c.id}" data-rep="confirmee">${esc(T('je_confirme'))}</button><button class="btn" data-conf="${c.id}" data-rep="indisponible">${esc(T('pas_dispo'))}</button><button class="btn" data-conf="${c.id}" data-rep="precisions">${esc(T('precisions'))}</button></div>` : ''}</div>`).join(''), 'confirmations') : ''}
        ${carte(T('besoin_titre'), `<p class="note">${esc(T('besoin_aide'))}</p><label class="lbl" for="b-cat">${esc(T('categorie_besoin'))}</label><select id="b-cat">${['vetements', 'lunettes', 'effets_personnels', 'objet_oublie', 'rencontre', 'administratif', 'autre'].map((c) => `<option value="${c}">${esc(T(`b_${c}`))}</option>`).join('')}</select>
          <label class="lbl" for="b-txt">${esc(T('texte'))}</label><textarea id="b-txt" maxlength="1000"></textarea><div id="eb"></div><button class="btn pri" id="b-ok">${esc(T('envoyer_demande'))}</button>`)}
        ${carte(T('demandes_ouvertes'), demandes.length ? demandes.map((x) => `<div class="ligne-f"><span>${esc(T(`b_${x.categorie}`))} · <b>${esc(T(`d_${x.statut}`))}</b><br><span class="note">${esc(x.texte)}</span>${x.reponse ? `<br>${esc(T('reponse_etab', { texte: x.reponse }))}` : ''}</span>${['resolue', 'refusee', 'annulee', 'cloturee'].includes(x.statut) ? '' : `<button class="btn" data-annuler-demande="${x.id}">${esc(T('annuler'))}</button>`}</div>`).join('') : `<p class="note">${esc(T('aucune_demande'))}</p>`, 'demandes')}`,
      plus: () => `${journal ? carte(T('journal'), journal.length ? journal.map((j) => `<p><b>${esc(j.titre)}</b> · <span class="note">${esc(dt(j.publie_le))}</span><br>${esc(j.texte)}</p>`).join('') : `<p class="note">${esc(T('aucun'))}</p>`, 'journal') : ''}
        ${carte(T('og_titre'), `<p class="note">${esc(T('og_aide'))}</p><label class="lbl" for="og-q">${esc(T('og_question'))}</label><input id="og-q" maxlength="500"><button class="btn pri" id="og-ok">${esc(T('demander'))}</button><div id="og-r" aria-live="polite"></div>`, 'og')}
        <section class="panneau-c carte-f" id="notifications" hidden></section>
        ${carte(T('parametres'), `${profils().length > 1 ? `<label class="lbl" for="profil">${esc(T('profil'))}</label><select id="profil">${profils().map((x) => `<option value="${esc(x.token)}"${x.token === jeton ? ' selected' : ''}>${esc(x.resident)} · ${esc(x.etablissement)}</option>`).join('')}</select>` : ''}
          <fieldset><legend class="lbl">${esc(T('theme'))}</legend>${[['clair', 'theme_clair'], ['sombre', 'theme_sombre'], ['automatique', 'theme_auto']].map(([v, k]) => `<label class="case"><input type="radio" name="theme" value="${v}"${(localStorage.getItem('arrimo-proche-theme') || 'automatique') === v ? ' checked' : ''}> ${esc(T(k))}</label>`).join(' ')}</fieldset>
          ${compte ? `<button class="btn" type="button" id="b-mes-proches">${esc(T('autre_proche'))}</button>` : ''}<button class="btn" id="dec">${esc(T('deconnexion'))}</button><p class="note">${esc(T('confidentialite'))}</p>`, 'parametres')}`,
    };
    z().innerHTML = `${info ? message('succes-msg', info) : ''}<p class="note fraicheur" id="fraicheur">${navigator.onLine ? esc(T('maj_il_y_a', { heure: heure(charge.le) })) : esc(T('hors_ligne'))}</p>${vues[onglet]()}
      <nav class="barre-f" aria-label="${esc(T('nav_plus'))}">${onglets.map(([o, k]) => `<button type="button" data-onglet="${o}"${o === onglet ? ' aria-current="page"' : ''}>${esc(T(k))}${o === 'demandes' && attendues.length ? ` <span class="pastille-f">${attendues.length}</span>` : ''}${o === 'messages' && d.nouveaux_messages ? ` <span class="pastille-f">${d.nouveaux_messages}</span>` : ''}</button>`).join('')}</nav>`;
    brancher();
  }
  const agir = async (fn, ok, zone) => { try { await fn(); await ecranAccueil(T(ok)); } catch (e) { const el = zone && $(zone); if (el) el.innerHTML = message('erreur', e.message); else z().insertAdjacentHTML('afterbegin', message('erreur', e.message)); } };
  function brancher() {
    document.querySelectorAll('[data-onglet]').forEach((b) => { b.onclick = () => { onglet = b.dataset.onglet; rendre(); window.scrollTo(0, 0); }; });
    document.querySelectorAll('[data-aller]').forEach((b) => { b.onclick = () => { onglet = b.dataset.aller; rendre(); window.scrollTo(0, 0); }; });
    const envoyer = (rappel) => agir(() => api('POST', '/proches/messages', { categorie: $('#cat').value, texte: $('#txt').value || (rappel ? T('rappel') : ''), rappel }), rappel ? 'rappel_ok' : 'envoye', '#e');
    if ($('#env')) { $('#env').onclick = () => envoyer(false); $('#rap').onclick = () => envoyer(true); }
    if ($('#vis-ok')) $('#vis-ok').onclick = () => agir(() => api('POST', '/proches/visites', { souhaitee_le: new Date($('#vis').value).toISOString(), participants: Number($('#vis-nb').value) || 1, note: $('#vis-note').value || undefined }), 'visite_ok', '#ev');
    document.querySelectorAll('[data-creneau]').forEach((b) => { b.onclick = () => agir(() => api('POST', '/proches/visites/creneau', { creneau_id: Number(b.dataset.creneau), participants: Number($('#vis-part').value) }), 'visite_ok', '#ev'); });
    document.querySelectorAll('[data-annuler-visite]').forEach((b) => { b.onclick = () => agir(() => api('POST', `/proches/visites/${b.dataset.annulerVisite}/annuler`), 'visite_annulee'); });
    document.querySelectorAll('[data-code-visite]').forEach((b) => { b.onclick = async () => { try { const c = await api('GET', `/proches/visites/${b.dataset.codeVisite}/code`);
      const z = document.createElement('div'); z.className = 'carte code-visite'; z.innerHTML = `<p><b>${esc(T('code_arrivee'))}</b> · ${esc(dt(c.souhaitee_le))}</p><div class="qr">${c.qr_svg}</div><p class="note">${esc(T('code_aide'))}</p>`;
      b.closest('.ligne-f')?.after(z); b.remove(); } catch (err) { alert(err.message); } }; });
    document.querySelectorAll('[data-alt-visite]').forEach((b) => { b.onclick = () => agir(() => api('POST', `/proches/visites/${b.dataset.altVisite}/alternative`, { accepter: b.dataset.accepter === '1' }), 'alt_ok'); });
    if ($('#b-ok')) $('#b-ok').onclick = () => agir(() => api('POST', '/proches/demandes', { categorie: $('#b-cat').value, texte: $('#b-txt').value }), 'demande_ok', '#eb');
    document.querySelectorAll('[data-annuler-demande]').forEach((b) => { b.onclick = () => agir(() => api('POST', `/proches/demandes/${b.dataset.annulerDemande}/annuler`), 'reponse_ok'); });
    document.querySelectorAll('[data-conf]').forEach((b) => { b.onclick = () => agir(() => api('POST', `/proches/confirmations/${b.dataset.conf}/repondre`, { reponse: b.dataset.rep }), 'reponse_ok'); });
    if ($('#og-ok')) $('#og-ok').onclick = async () => { const question = $('#og-q').value; try { const r = await api('POST', '/proches/og', { question, langue });
      $('#og-r').innerHTML = `<p style="white-space:pre-wrap">${esc(r.reponse)}</p>${r.proposer_message ? `<button class="btn" id="og-envoyer">${esc(T('og_envoyer'))}</button>` : ''}`;
      if ($('#og-envoyer')) $('#og-envoyer').onclick = () => { onglet = 'messages'; rendre(); if ($('#txt')) { $('#txt').value = question; $('#txt').focus(); } };
    } catch (e) { $('#og-r').innerHTML = message('erreur', e.message); } };
    if ($('#og-q')) $('#og-q').onkeydown = (e) => { if (e.key === 'Enter') $('#og-ok').click(); };
    if ($('#profil')) $('#profil').onchange = (e) => changerProfil(e.target.value);
    document.querySelectorAll('input[name="theme"]').forEach((r) => { r.onchange = () => { try { localStorage.setItem('arrimo-proche-theme', r.value); } catch { /* */ } appliquerTheme(); }; });
    if ($('#dec')) $('#dec').onclick = () => deconnecter();
    if ($('#b-mes-proches')) $('#b-mes-proches').onclick = () => ecranMesProches();
    panneauNotifications();
  }
  function appliquerTheme() {
    let v = 'automatique'; try { v = localStorage.getItem('arrimo-proche-theme') || 'automatique'; } catch { /* */ }
    const sombre = v === 'sombre' || (v === 'automatique' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = sombre ? 'sombre' : 'clair';
  }
  appliquerTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', appliquerTheme);
  window.addEventListener('online', () => verifierNouveautes()); window.addEventListener('offline', () => { const f = $('#fraicheur'); if (f) f.textContent = T('hors_ligne'); });
  function demarrer() {
    document.documentElement.lang = langue === 'en' ? 'en-CA' : 'fr-CA'; $('#titre').textContent = T('titre');
    document.querySelectorAll('[data-langue]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.langue === langue)); b.onclick = () => { langue = b.dataset.langue; try { localStorage.setItem('arrimo-langue', langue); } catch { /* */ } demarrer(); }; });
    const inv = (location.hash.match(/invitation=([a-f0-9]{64})/) || [])[1];
    const conf = (location.hash.match(/confirmer=([a-f0-9]{64})/) || [])[1], reinit = (location.hash.match(/reinitialiser=([a-f0-9]{64})/) || [])[1];
    if (inv) ecranInvitation(inv); else if (conf) ecranConfirmer(conf); else if (reinit) ecranReinit(reinit); else if (jeton) ecranAccueil(); else if (compte) ecranMesProches(); else ecranConnexion();
  }
  demarrer();
  // Lien d'un courriel ouvert alors que le portail est déjà affiché : seule l'ancre change
  window.addEventListener('hashchange', () => { if (/(invitation|confirmer|reinitialiser)=/.test(location.hash)) demarrer(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw-proches.js', { scope: '/proches' }).catch(() => {});
})();
