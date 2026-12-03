/* OG Voix — supervision vocale (cahiers des 3 et 4 déc. 2026). Lit avec la VOIX D'OG (même choix de voix que la conversation OG,
   public/og-vocal-moteur.js) ; un seul moteur vocal.
   - Bulletin MODULE PAR MODULE (GET /og/voix/bulletin → sections) : complet, intelligent (changements et actions seulement ; silence
     s'il n'y a rien de nouveau) ou personnalisé (modules choisis). Transitions naturelles ; jamais deux bulletins superposés.
   - Annonces immédiates des événements (changements de faits, notifications) ; un même changement n'est pas répété par le bulletin.
   - À la demande : « Écouter le résumé » (bulletin complet).
   - Conversation d'abord : pendant qu'on parle à OG, la supervision se tait (et s'interrompt si la personne commence à parler) ;
     elle reprend ensuite d'elle-même, sans perdre les annonces importantes.
   - Lecture robuste (Chrome sur Mac) : phrases courtes, surveillance du démarrage, voix par défaut en secours, autorisation au premier clic.
   Aucun nom de patient ni diagnostic : le serveur ne produit que des références et des nombres. Un seul onglet parle à la fois. */
(() => {
  const CLE = 'arrimo-og-voix-supervision'; const VERROU = 'arrimo-og-voix-verrou'; const ID = Math.random().toString(36).slice(2);
  const MODULES = ['reseau', 'capacites', 'urgences', 'admissions', 'nsa', 'residents', 'mouvements', 'ambulances', 'transports', 'entretien', 'personnel', 'agenda', 'pilotage', 'og'];
  const DEF = { actif: false, evenements: true, bulletin: true, frequence: 5, volume: 0.9, vitesse: 1, perimetre: 'etablissement', silence_debut: '', silence_fin: '', mode: 'intelligent', modules: MODULES };
  const lire = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(CLE) || '{}') }; } catch { return { ...DEF }; } };
  // Réglages gardés dans le COMPTE (PUT /moi/og-supervision) et sur le poste ; le compte fait foi à la connexion
  let envoi = null;
  const ecrire = (p) => { try { localStorage.setItem(CLE, JSON.stringify(p)); } catch { /* stockage indisponible */ }
    clearTimeout(envoi); envoi = setTimeout(() => { if (typeof api === 'function') api('PUT', '/moi/og-supervision', p).catch(() => {}); }, 800); };
  let regles = null;   // règles de l'établissement (fréquence par défaut, annonces autorisées), reçues avec chaque bulletin
  let reprise = false;
  const reprendreCompte = () => { if (reprise || typeof etat === 'undefined' || !etat.moi) return; reprise = true;
    const c = etat.moi.utilisateur?.preferences_og?.supervision; if (c) { try { localStorage.setItem(CLE, JSON.stringify({ ...lire(), ...c })); } catch { /* */ } programmer(); } };
  setInterval(reprendreCompte, 1500);
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const TX = {
    fr: { titre: 'OG — Supervision vocale', ecouter: 'Écouter le résumé', activer: 'Activer la supervision vocale', desactiver: 'Désactiver', pause: 'Pause', reprendre: 'Reprendre',
      reecouter: 'Réécouter', suivant: 'Suivant', precedent: 'Précédent', arreter: 'Arrêter', ouvrir_module: 'Ouvrir le module', frequence: 'Bulletin toutes les', minutes: 'min', perso: 'Autre (min)',
      evenements: 'Annonces immédiates des événements', bulletin: 'Bulletin périodique', mode: 'Mode du bulletin', modes: { intelligent: 'Intelligent (changements et actions)', complet: 'Complet (tous les modules)', personnalise: 'Personnalisé (modules choisis)' },
      modules_choisis: 'Modules du bulletin personnalisé', volume: 'Volume', vitesse: 'Vitesse', perimetre: 'Périmètre écouté', silence: 'Silence de', a: 'à', historique: 'Historique',
      aucun: 'Aucune annonce pour l’instant.', sans_voix: 'Voix indisponible sur ce poste : le texte reste affiché.', en_cours: 'En cours', module: 'Module', mis_a_jour: 'Données de', conversation: 'Conversation avec OG : la supervision attend la fin de l’échange.',
      tester: 'Tester la voix', rien: 'Rien de nouveau depuis le dernier bulletin.', p: { etablissement: 'Mon établissement', groupe: 'Mon groupe', reseau: 'Mon réseau', region: 'Ma région', province: 'Ma province' }, fermer: 'Fermer',
      intro: (h) => `Bulletin OG de ${h}.`, transitions: ['Commençons par', 'Passons au module', 'Ensuite,', 'Au module', 'Puis'], fin: 'Fin du bulletin.',
      ev: { mes_taches: (a, b) => `Nouvelle tâche : vous en avez maintenant ${b}.`, a_preparer: (a, b) => `${b - a} chambre${b - a > 1 ? 's' : ''} de plus à préparer.`, chambres_a_preparer: (a, b) => `${b - a} chambre${b - a > 1 ? 's' : ''} de plus à préparer.`,
        places_libres: (a, b) => `Disponibilité : ${b} place${b > 1 ? 's' : ''} libre${b > 1 ? 's' : ''}, contre ${a} au dernier point.`, lits_libres: (a, b) => `Lits libres : ${b}, contre ${a}.`,
        ambulances: (a, b) => `${b} ambulance${b > 1 ? 's' : ''} annoncée${b > 1 ? 's' : ''}.`, escalades: (a, b) => `Escalades ouvertes : ${b}, contre ${a}.`, transports_attente: (a, b) => `Transports en attente : ${b}.`,
        admissions: (a, b) => `Admissions prévues : ${b}.`, situations: (a, b) => `OG a détecté ${b} situation${b > 1 ? 's' : ''} à examiner.` } },
    en: { titre: 'OG — Voice supervision', ecouter: 'Listen to the summary', activer: 'Turn on voice supervision', desactiver: 'Turn off', pause: 'Pause', reprendre: 'Resume',
      reecouter: 'Replay', suivant: 'Next', precedent: 'Previous', arreter: 'Stop', ouvrir_module: 'Open the module', frequence: 'Bulletin every', minutes: 'min', perso: 'Other (min)',
      evenements: 'Immediate event announcements', bulletin: 'Periodic bulletin', mode: 'Bulletin mode', modes: { intelligent: 'Smart (changes and actions)', complet: 'Full (all modules)', personnalise: 'Custom (chosen modules)' },
      modules_choisis: 'Modules in the custom bulletin', volume: 'Volume', vitesse: 'Speed', perimetre: 'Scope', silence: 'Quiet from', a: 'to', historique: 'History',
      aucun: 'No announcement yet.', sans_voix: 'No voice available on this device: the text stays on screen.', en_cours: 'Now', module: 'Module', mis_a_jour: 'Data as of', conversation: 'Conversation with OG: supervision waits for the exchange to end.',
      tester: 'Test the voice', rien: 'Nothing new since the last bulletin.', p: { etablissement: 'My facility', groupe: 'My group', reseau: 'My network', region: 'My region', province: 'My province' }, fermer: 'Close',
      intro: (h) => `OG bulletin at ${h}.`, transitions: ['First,', 'Moving on to', 'Next,', 'Now,', 'Then'], fin: 'End of bulletin.',
      ev: { mes_taches: (a, b) => `New task: you now have ${b}.`, a_preparer: (a, b) => `${b - a} more room${b - a > 1 ? 's' : ''} to prepare.`, chambres_a_preparer: (a, b) => `${b - a} more room${b - a > 1 ? 's' : ''} to prepare.`,
        places_libres: (a, b) => `Availability: ${b} free place${b > 1 ? 's' : ''}, compared with ${a} at the last update.`, lits_libres: (a, b) => `Free beds: ${b}, compared with ${a}.`,
        ambulances: (a, b) => `${b} ambulance${b > 1 ? 's' : ''} announced.`, escalades: (a, b) => `Open escalations: ${b}, compared with ${a}.`, transports_attente: (a, b) => `Transports waiting: ${b}.`,
        admissions: (a, b) => `Planned admissions: ${b}.`, situations: (a, b) => `OG detected ${b} situation${b > 1 ? 's' : ''} to review.` } },
  };
  const T = (k) => k.split('.').reduce((o, x) => o?.[x], TX[L()]) ?? k;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const historique = []; let faitsPrec = null; let sectionsPrec = null; let file = []; let enLecture = false; let pause = false; let minBulletin = null; let minEvenements = null;
  let courant = null; let dernier = null; let bulletinCourant = null; let seq = 0; let jetonLecture = 0; let titresModules = {};
  const voixOk = () => typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
  const etab = () => (typeof etat !== 'undefined' ? etat.ctx : null);
  const apiF = (m, c) => (typeof api === 'function' ? api(m, c) : Promise.reject(new Error('api')));
  const heure = (d = new Date()) => d.toLocaleTimeString(L() === 'en' ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit' });

  /* Un seul onglet parle : verrou renouvelé toutes les 5 s, repris s'il n'est plus entretenu */
  const chef = () => { try { const v = JSON.parse(localStorage.getItem(VERROU) || 'null'); if (!v || v.id === ID || Date.now() - v.t > 12000) { localStorage.setItem(VERROU, JSON.stringify({ id: ID, t: Date.now() })); return true; } return false; } catch { return true; } };
  const prendreLaMain = () => { try { localStorage.setItem(VERROU, JSON.stringify({ id: ID, t: Date.now() })); } catch { /* */ } };
  setInterval(() => { if (lire().actif) chef(); }, 5000);
  window.addEventListener('beforeunload', () => { try { const v = JSON.parse(localStorage.getItem(VERROU) || 'null'); if (v?.id === ID) localStorage.removeItem(VERROU); } catch { /* */ } });
  const enSilence = (p) => { if (!p.silence_debut || !p.silence_fin) return false; const h = new Date().toTimeString().slice(0, 5); return p.silence_debut <= p.silence_fin ? h >= p.silence_debut && h < p.silence_fin : h >= p.silence_debut || h < p.silence_fin; };

  /* Conversation avec OG (moteur vocal existant) : la supervision se tait pendant l'échange */
  const etatConversation = () => window.ArrimoOgVocalUI?.etat?.() || 'pret';
  const conversationActive = () => !!window.ArrimoOgVocalUI?.conversationActive?.() || ['ecoute', 'conversation_ecoute', 'parole', 'traitement', 'lecture'].includes(etatConversation());
  const personneParle = () => ['ecoute', 'conversation_ecoute', 'parole'].includes(etatConversation());

  /* ---------- Lecture robuste ---------- */
  const diag = { voix: null, etat: 'jamais', erreur: null, voixDisponibles: 0 };
  let attenteClic = null;
  document.addEventListener('pointerdown', () => { if (!attenteClic) return; const a = attenteClic; attenteClic = null; diag.etat = 'jamais'; setTimeout(() => { file.unshift(a); suivant(); }, 150); }, true);
  const voixPretes = () => new Promise((ok) => {
    const v = window.speechSynthesis.getVoices(); if (v.length) return ok(v);
    const fini = () => ok(window.speechSynthesis.getVoices()); window.speechSynthesis.addEventListener?.('voiceschanged', fini, { once: true }); setTimeout(fini, 1500);
  });
  const phrases = (t) => String(t).match(/[^.!?;]+[.!?;]?/g)?.map((x) => x.trim()).filter(Boolean).reduce((acc, x) => { const d = acc[acc.length - 1]; if (d && d.length + x.length < 180) acc[acc.length - 1] = `${d} ${x}`; else acc.push(x); return acc; }, []) || [String(t)];
  /** Lit un texte ; `fin(statut)` est appelé UNE fois ('fini', 'echec', 'autorisation') — jamais si la lecture a été interrompue volontairement */
  async function lireTexte(texte, fin) {
    const p = lire(); const S = window.speechSynthesis; const jeton = ++jetonLecture;
    if (!voixOk()) { diag.etat = 'indisponible'; fin?.('echec'); rendre(); return false; }
    const lang = L() === 'en' ? 'en-CA' : 'fr-CA';
    const liste = await voixPretes(); diag.voixDisponibles = liste.length;
    if (jeton !== jetonLecture) return false;
    const genre = (typeof etat !== 'undefined' && etat.moi?.utilisateur?.preferences_og?.genre) || 'feminine';
    const choix = window.ArrimoOgVocal?.choisirVoix?.(liste, lang, genre);
    const morceaux = phrases(texte); let i = 0; let parVoixDefaut = false; let termine = false;
    const finir = (statut) => { if (termine) return; termine = true; window.__ogvPhrase = null; if (diag.etat === 'lecture') diag.etat = 'lu'; fin?.(statut); rendre(); };
    const dire = () => {
      if (jeton !== jetonLecture) { termine = true; return; }   // interrompue (suivant, arrêt, conversation) : silence, sans enchaîner
      if (i >= morceaux.length) return finir('fini');
      const u = new window.SpeechSynthesisUtterance(morceaux[i]); u.lang = lang;
      if (choix?.voix && !parVoixDefaut) u.voice = choix.voix;
      diag.voix = u.voice ? `${u.voice.name} (${u.voice.lang})` : (L() === 'en' ? 'device default voice' : 'voix par défaut du poste');
      u.volume = Math.max(0.1, Math.min(1, Number(p.volume) || 0.9)); u.rate = Math.max(0.6, Math.min(1.6, Number(p.vitesse) || 1));
      let demarre = false;
      u.onstart = () => { demarre = true; diag.etat = 'lecture'; diag.erreur = null; rendre(); };
      u.onend = () => { clearTimeout(garde); i += 1; dire(); };
      u.onerror = (ev) => { clearTimeout(garde); if (jeton !== jetonLecture) { termine = true; return; } diag.erreur = ev?.error || 'erreur';
        // Chrome refuse la voix tant qu'aucun clic n'a eu lieu sur la page (après un rechargement) : lecture reprise au premier clic
        if (ev?.error === 'not-allowed') { diag.etat = 'autorisation'; termine = true; fin?.('autorisation'); rendre(); return; }
        if (!demarre && !parVoixDefaut) { parVoixDefaut = true; dire(); } else { i += 1; dire(); } };
      window.__ogvPhrase = u;
      if (S.paused) S.resume();
      S.speak(u);
      // Surveillance : sans démarrage en 2,5 s, nouvel essai avec la voix par défaut ; puis on passe à la suite (jamais de file bloquée)
      const garde = setTimeout(() => {
        if (demarre || jeton !== jetonLecture) return;
        diag.erreur = 'voix_sans_demarrage'; S.cancel();
        if (!parVoixDefaut) { parVoixDefaut = true; dire(); } else { diag.etat = 'echec'; finir('echec'); }
      }, 2500);
    };
    dire(); return true;
  }
  /** Interrompt la lecture en cours ; `garder` remet l'annonce en tête de file (reprise après une conversation) */
  function interrompre({ garder = false, vider = false } = {}) {
    jetonLecture += 1; try { window.speechSynthesis?.cancel(); } catch { /* */ }
    if (garder && courant) file.unshift(courant);
    if (vider) file = [];
    courant = null; enLecture = false; rendre();
  }
  function suivant() {
    if (enLecture || pause || !file.length) return;
    if (conversationActive()) { setTimeout(suivant, 1500); return; }   // la conversation passe d'abord ; reprise ensuite
    file.sort((a, b) => a.priorite - b.priorite || a.seq - b.seq);
    const a = file.shift(); courant = a; enLecture = true; if (a.module) dernier = a;
    lireTexte(a.lecture || a.texte, (statut) => { if (statut === 'autorisation') attenteClic = a; courant = null; enLecture = false; suivant(); })
      .then((ok) => { if (!ok && courant === a) { courant = null; enLecture = false; suivant(); } });
    rendre();
  }
  /** Ajoute une annonce : priorité 0 action immédiate, 1 escalade, 2 arrivée/départ, 3 disponibilité, 4 bulletin. */
  function annoncer(texte, priorite = 4, { forcer = false, module = null, titre = null, vue = null, lecture = null, bulletin = null, index = null, total = null } = {}) {
    const p = lire();
    historique.unshift({ t: new Date(), texte, module, titre }); historique.splice(60);
    rendre();
    if (!forcer && (!p.actif || enSilence(p) || !chef())) return;
    if (file.some((x) => x.texte === texte)) return;
    file.push({ texte, lecture, priorite, seq: ++seq, module, titre, vue, bulletin, index, total }); suivant();
  }
  function tester() {
    interrompre({ vider: true }); prendreLaMain();
    setTimeout(() => annoncer(L() === 'en' ? 'Hello, this is OG. Voice supervision is working.' : 'Bonjour, ici OG. La supervision vocale fonctionne.', 0, { forcer: true }), 200);
  }
  /* ---------- Bulletin module par module ---------- */
  const signature = (s) => JSON.stringify(s.faits || {});
  async function lireBulletin() {
    const p = lire();
    return apiF('GET', `/og/voix/bulletin?etablissement_id=${etab()}&perimetre=${encodeURIComponent(p.perimetre || 'etablissement')}`).catch(() => null);
  }
  /** Sections à lire selon le mode ; « forcer » (résumé à la demande) = bulletin complet */
  function choisirSections(d, mode) {
    const p = lire(); const secs = d.sections || [];
    if (mode === 'complet') return secs;
    if (mode === 'personnalise') return secs.filter((s) => (p.modules || MODULES).includes(s.module));
    // Intelligent : modules qui ont changé depuis le dernier bulletin, et situations qui demandent une action (rappel avec durée actualisée)
    return secs.filter((s) => s.action || (sectionsPrec && sectionsPrec[s.module] != null && sectionsPrec[s.module] !== signature(s)));
  }
  async function bulletin({ forcer = false } = {}) {
    if (!etab()) return;
    // Jamais deux bulletins superposés : un bulletin encore en lecture n'est pas recouvert (le suivant aura les données à jour)
    if (!forcer && (file.some((x) => x.bulletin) || courant?.bulletin)) return;
    const d = await lireBulletin(); if (!d) return;
    if (d.regles) { const avant = JSON.stringify(regles); regles = d.regles; if (avant !== JSON.stringify(regles)) programmer(); }
    const p = lire(); const mode = forcer ? 'complet' : p.mode || 'intelligent';
    const secs = choisirSections(d, mode);
    sectionsPrec = Object.fromEntries((d.sections || []).map((s) => [s.module, signature(s)])); faitsPrec = d.faits;
    (d.sections || []).forEach((s) => { titresModules[s.module] = s.titre; });
    if (forcer) { interrompre({ vider: true }); prendreLaMain(); }
    if (!secs.length) { if (forcer) annoncer(T('rien'), 4, { forcer }); return; }   // mode intelligent : silence s'il n'y a rien de nouveau
    const id = ++seq; const h = heure(d.calcule_le ? new Date(d.calcule_le) : new Date());
    bulletinCourant = { id, sections: secs, heure: h };
    secs.forEach((s, i) => {
      const tr = TX[L()].transitions[Math.min(i, TX[L()].transitions.length - 1)];
      const lecture = `${i === 0 ? `${TX[L()].intro(h)} ` : ''}${tr} ${s.titre}. ${s.texte}${i === secs.length - 1 ? ` ${T('fin')}` : ''}`;
      annoncer(s.texte, 4, { forcer, module: s.module, titre: s.titre, vue: s.vue, lecture, bulletin: id, index: i, total: secs.length });
    });
  }
  /** Annonces immédiates : changements de faits (une lecture par minute, calcul partagé côté serveur) ; le bulletin ne les répète pas */
  async function evenements() {
    const p = lire(); if (!p.actif || !p.evenements || !etab() || !chef()) return;
    const d = await lireBulletin(); if (!d) return;
    if (faitsPrec) {
      const prio = { mes_taches: 0, escalades: 1, ambulances: 2, chambres_a_preparer: 2, places_libres: 3, lits_libres: 3, transports_attente: 2, admissions: 2, situations: 1 };
      for (const [k, v] of Object.entries(d.faits || {})) {
        const a = faitsPrec[k]; if (a == null || v == null || v === a || !TX[L()].ev[k]) continue;
        const hausse = v > a; if (['mes_taches', 'chambres_a_preparer', 'ambulances', 'escalades', 'situations', 'transports_attente', 'admissions'].includes(k) && !hausse) continue;
        annoncer(TX[L()].ev[k](a, v), prio[k] ?? 3);
      }
    }
    faitsPrec = d.faits; if (d.sections) sectionsPrec = Object.fromEntries(d.sections.map((s) => [s.module, signature(s)]));
  }
  /** Notifications de l'application (titres déjà sans donnée clinique) : annoncées comme événements */
  let derniereNotif = null;
  function notifications(liste) {
    const p = lire(); if (!p.actif || !p.evenements || !Array.isArray(liste)) return;
    const max = liste.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0);
    if (derniereNotif != null) liste.filter((x) => Number(x.id) > derniereNotif && !x.lu).slice(0, 3).forEach((x) => annoncer(String(x.titre || x.message || '').slice(0, 220), 1));
    derniereNotif = max;
  }
  function programmer() {
    clearInterval(minBulletin); clearInterval(minEvenements);
    const p = lire(); if (!p.actif) return;
    const freq = p.frequence_perso ? Number(p.frequence) : Number(regles?.frequence_defaut_min || p.frequence);
    if (p.bulletin) minBulletin = setInterval(() => bulletin(), Math.max(1, freq || 5) * 60000);
    if (p.evenements && regles?.annonces !== false) minEvenements = setInterval(evenements, 60000);
  }
  /* Surveillance de la conversation : si la personne se met à parler à OG pendant une annonce, l'annonce s'arrête et reprendra ensuite */
  setInterval(() => {
    const b = document.querySelector('#b-og-voix');
    if (b) { b.classList.toggle('ogv-actif', !!lire().actif); b.classList.toggle('ogv-parle', !!enLecture && !pause); }
    if (enLecture && personneParle()) interrompre({ garder: true });
  }, 400);

  /* ---------- Panneau ---------- */
  let panneau = null;
  function rendre() {
    if (!panneau || panneau.hidden) return;
    const p = lire(); const freq = [1, 2, 3, 5, 10, 15, 30];
    const c = courant || dernier;
    const prog = c?.bulletin ? `${c.index + 1} / ${c.total}` : '';
    const etatsDiag = { jamais: L() === 'en' ? 'not played yet' : 'pas encore lu', lecture: L() === 'en' ? 'playing' : 'lecture en cours', lu: L() === 'en' ? 'last reading completed' : 'dernière lecture terminée', autorisation: L() === 'en' ? 'click anywhere on the page to allow the voice' : 'cliquez n’importe où dans la page pour autoriser la voix', echec: L() === 'en' ? 'the browser did not play the voice: check the sound and the site permissions' : 'le navigateur n’a pas lu la voix : vérifiez le son et les autorisations du site', indisponible: T('sans_voix') };
    const groupes = {}; historique.forEach((h) => { const k = h.titre || (L() === 'en' ? 'Announcements' : 'Annonces'); (groupes[k] ||= []).push(h); });
    panneau.innerHTML = `<div class="ogv-tete"><b>${esc(T('titre'))}</b><button type="button" class="btn" data-ogv="fermer">${esc(T('fermer'))}</button></div>
      ${voixOk() ? '' : `<p class="note">${esc(T('sans_voix'))}</p>`}
      <div class="ogv-actions"><button type="button" class="btn principal" data-ogv="ecouter">${esc(T('ecouter'))}</button>
        <button type="button" class="btn" data-ogv="actif">${esc(p.actif ? T('desactiver') : T('activer'))}</button>
        <button type="button" class="btn" data-ogv="tester">${esc(T('tester'))}</button></div>
      <div class="ogv-lecteur">
        <div class="ogv-l-tete"><span class="ogv-l-mod">${esc(c?.titre || (c ? (L() === 'en' ? 'Announcement' : 'Annonce') : '—'))}</span>${prog ? `<span class="ogv-l-prog">${esc(prog)}</span>` : ''}${bulletinCourant ? `<span class="note">${esc(T('mis_a_jour'))} ${esc(bulletinCourant.heure)}</span>` : ''}</div>
        <p class="ogv-l-texte">${esc(c?.texte || T('aucun'))}</p>
        ${conversationActive() ? `<p class="note">${esc(T('conversation'))}</p>` : ''}
        <div class="ogv-l-btns">
          <button type="button" class="btn" data-ogv="precedent" ${c?.bulletin && c.index > 0 ? '' : 'disabled'} aria-label="${esc(T('precedent'))}">${esc(T('precedent'))}</button>
          <button type="button" class="btn" data-ogv="pause">${esc(pause ? T('reprendre') : T('pause'))}</button>
          <button type="button" class="btn" data-ogv="suivant" ${enLecture || file.length ? '' : 'disabled'} aria-label="${esc(T('suivant'))}">${esc(T('suivant'))}</button>
          <button type="button" class="btn" data-ogv="reecouter" ${c ? '' : 'disabled'}>${esc(T('reecouter'))}</button>
          <button type="button" class="btn" data-ogv="ouvrir" ${c?.vue ? '' : 'disabled'}>${esc(T('ouvrir_module'))}</button>
          <button type="button" class="btn" data-ogv="arreter" ${enLecture || file.length ? '' : 'disabled'}>${esc(T('arreter'))}</button></div>
      </div>
      <p class="note ogv-diag">${esc(L() === 'en' ? 'Voice' : 'Voix')} : ${esc(diag.voix || '—')} · ${esc(L() === 'en' ? 'voices on this device' : 'voix sur ce poste')} : ${diag.voixDisponibles} · ${esc(etatsDiag[diag.etat] || diag.etat)}${diag.erreur ? ` (${esc(diag.erreur)})` : ''}</p>
      <details class="ogv-reglages-d"><summary>${esc(L() === 'en' ? 'Settings' : 'Réglages')}</summary><div class="ogv-reglages">
        <label><input type="checkbox" id="ogv-ev" ${p.evenements ? 'checked' : ''}> ${esc(T('evenements'))}</label>
        <label><input type="checkbox" id="ogv-bu" ${p.bulletin ? 'checked' : ''}> ${esc(T('bulletin'))}</label>
        <label>${esc(T('mode'))} <select id="ogv-mode">${['intelligent', 'complet', 'personnalise'].map((m) => `<option value="${m}"${p.mode === m ? ' selected' : ''}>${esc(T(`modes.${m}`))}</option>`).join('')}</select></label>
        ${p.mode === 'personnalise' ? `<fieldset class="ogv-mods"><legend class="lbl">${esc(T('modules_choisis'))}</legend>${MODULES.filter((m) => titresModules[m]).map((m) => `<label><input type="checkbox" name="ogv-mod" value="${m}"${(p.modules || MODULES).includes(m) ? ' checked' : ''}> ${esc(titresModules[m])}</label>`).join('')}</fieldset>` : ''}
        <label>${esc(T('frequence'))} <select id="ogv-freq">${freq.map((f) => `<option value="${f}"${Number(p.frequence) === f ? ' selected' : ''}>${f} ${esc(T('minutes'))}</option>`).join('')}${freq.includes(Number(p.frequence)) ? '' : `<option selected value="${esc(p.frequence)}">${esc(p.frequence)} ${esc(T('minutes'))}</option>`}</select></label>
        <label>${esc(T('perso'))} <input type="number" id="ogv-perso" min="1" max="240" step="1" value="${freq.includes(Number(p.frequence)) ? '' : esc(p.frequence)}"></label>
        <label>${esc(T('perimetre'))} <select id="ogv-per">${(window.__ogvPerimetres || [{ k: 'etablissement' }]).map((x) => `<option value="${esc(x.k)}"${x.k === p.perimetre ? ' selected' : ''}>${esc(T(`p.${x.k.split(':')[0]}`))}</option>`).join('')}</select></label>
        <label>${esc(T('volume'))} <input type="range" id="ogv-vol" min="0" max="1" step="0.1" value="${esc(p.volume)}"></label>
        <label>${esc(T('vitesse'))} <input type="range" id="ogv-vit" min="0.7" max="1.4" step="0.1" value="${esc(p.vitesse)}"></label>
        <label>${esc(T('silence'))} <input type="time" id="ogv-sd" value="${esc(p.silence_debut)}"> ${esc(T('a'))} <input type="time" id="ogv-sf" value="${esc(p.silence_fin)}"></label>
      </div></details>
      <h4>${esc(T('historique'))}</h4><div class="ogv-histo">${historique.length ? Object.entries(groupes).map(([k, l]) => `<details><summary>${esc(k)} <span class="note">(${l.length})</span></summary><ol>${l.slice(0, 12).map((h) => `<li><span class="note">${esc(heure(h.t))}</span> ${esc(h.texte)}</li>`).join('')}</ol></details>`).join('') : `<p class="note">${esc(T('aucun'))}</p>`}</div>`;
    const maj = (k, v) => { ecrire({ ...lire(), [k]: v }); programmer(); };
    const q = (s) => panneau.querySelector(s);
    q('[data-ogv="fermer"]').onclick = () => { panneau.hidden = true; };
    q('[data-ogv="ecouter"]').onclick = () => { pause = false; bulletin({ forcer: true }); };
    q('[data-ogv="actif"]').onclick = () => { const a = !lire().actif; maj('actif', a); if (a) { pause = false; prendreLaMain(); bulletin({ forcer: true }); } else interrompre({ vider: true }); rendre(); };
    q('[data-ogv="tester"]').onclick = () => tester();
    q('[data-ogv="pause"]').onclick = () => { pause = !pause; if (pause) window.speechSynthesis?.pause(); else { window.speechSynthesis?.resume(); suivant(); } rendre(); };
    q('[data-ogv="suivant"]').onclick = () => { interrompre(); setTimeout(suivant, 150); };
    q('[data-ogv="arreter"]').onclick = () => { interrompre({ vider: true }); bulletinCourant = null; };
    q('[data-ogv="reecouter"]').onclick = () => { const a = c; if (!a) return; interrompre({ garder: false }); setTimeout(() => { file.unshift({ ...a, seq: ++seq, priorite: -1 }); prendreLaMain(); suivant(); }, 150); };
    q('[data-ogv="precedent"]').onclick = () => { if (!c?.bulletin || !bulletinCourant || c.index < 1) return; const s = bulletinCourant.sections[c.index - 1]; interrompre({ garder: true });
      setTimeout(() => { file.unshift({ texte: s.texte, lecture: `${s.titre}. ${s.texte}`, priorite: -1, seq: ++seq, module: s.module, titre: s.titre, vue: s.vue, bulletin: bulletinCourant.id, index: c.index - 1, total: c.total }); suivant(); }, 150); };
    q('[data-ogv="ouvrir"]').onclick = () => { if (c?.vue && window.ArrimoOgNavigation) window.ArrimoOgNavigation.aller({ vue: c.vue }); };
    q('#ogv-ev').onchange = (e) => maj('evenements', e.target.checked);
    q('#ogv-bu').onchange = (e) => maj('bulletin', e.target.checked);
    q('#ogv-mode').onchange = (e) => { maj('mode', e.target.value); rendre(); };
    panneau.querySelectorAll('input[name="ogv-mod"]').forEach((x) => { x.onchange = () => maj('modules', [...panneau.querySelectorAll('input[name="ogv-mod"]:checked')].map((y) => y.value)); });
    q('#ogv-freq').onchange = (e) => { ecrire({ ...lire(), frequence: Number(e.target.value), frequence_perso: true }); programmer(); };
    q('#ogv-perso').onchange = (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 240) { ecrire({ ...lire(), frequence: v, frequence_perso: true }); programmer(); rendre(); } };
    q('#ogv-per').onchange = (e) => { faitsPrec = null; sectionsPrec = null; maj('perimetre', e.target.value); };
    q('#ogv-vol').onchange = (e) => maj('volume', Number(e.target.value));
    q('#ogv-vit').onchange = (e) => maj('vitesse', Number(e.target.value));
    q('#ogv-sd').onchange = (e) => maj('silence_debut', e.target.value);
    q('#ogv-sf').onchange = (e) => maj('silence_fin', e.target.value);
  }
  async function ouvrir() {
    if (!panneau) { panneau = document.createElement('section'); panneau.className = 'ogv-panneau panneau-c'; panneau.setAttribute('aria-label', T('titre')); document.body.appendChild(panneau); }
    panneau.hidden = false;
    if (!window.__ogvPerimetres) {
      // Les périmètres élargis ne concernent que la direction et la coordination (mêmes rôles que Chrono régional)
      const n = ['gestionnaire', 'direction_regionale', 'admin_etab', 'coordonnateur'].includes(etat?.moi?.utilisateur?.role) ? await apiF('GET', '/chrono/regional/perimetres').catch(() => ({ niveaux: [] })) : { niveaux: [] };
      window.__ogvPerimetres = [{ k: 'etablissement' }, ...(n.niveaux || []).filter((x) => ['groupe', 'reseau', 'region', 'province'].includes(x.niveau)).map((x) => ({ k: `${x.niveau}:${x.id ?? x.code}` }))];
    }
    rendre();
  }
  /** Bouton de la barre (tous les écrans, tous les établissements et rôles autorisés), tout à droite après le compte */
  function bouton() {
    if (document.querySelector('#b-og-voix') || !document.querySelector('.barre-droite')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'b-og-voix'; b.className = 'btn barre-btn icone'; b.title = T('titre'); b.setAttribute('aria-label', T('titre'));
    // Icône OG Voix : haut-parleur et trois barres d'égaliseur, animées pendant la lecture ; pastille quand la supervision est active
    b.innerHTML = `<svg class="ic ogv-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 9.5v5h3.2L11 18.6V5.4L6.2 9.5z" fill="currentColor" fill-opacity=".18"/>
      <line class="ogv-b ogv-b1" x1="14.5" y1="10" x2="14.5" y2="14"/><line class="ogv-b ogv-b2" x1="18" y1="7.5" x2="18" y2="16.5"/><line class="ogv-b ogv-b3" x1="21.5" y1="9.5" x2="21.5" y2="14.5"/></svg><span class="ogv-point" aria-hidden="true"></span>`;
    b.onclick = ouvrir;
    const compte = document.querySelector('.barre-droite .menu-compte');
    if (compte) compte.after(b); else document.querySelector('.barre-droite').append(b);
  }
  setInterval(bouton, 2000); setTimeout(bouton, 600);
  setInterval(() => { if (panneau && !panneau.hidden && enLecture) rendre(); }, 3000);
  programmer();
  window.ArrimoOgSupervision = { ouvrir, tester, ecouter: () => { pause = false; return bulletin({ forcer: true }); }, annoncer, notifications, lireTexte, interrompre };
})();
