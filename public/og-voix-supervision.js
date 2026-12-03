/* OG Voix — supervision vocale (cahiers du 3 déc. 2026). Lit avec la VOIX D'OG (même choix de voix que la conversation OG,
   public/og-vocal-moteur.js) ; un seul moteur vocal. Trois modes : annonces (événements), bulletin périodique (1 à 30 min ou personnalisé),
   résumé à la demande. Le texte vient du serveur (GET /og/voix/bulletin) à partir des données réelles ; aucun nom de patient ni diagnostic.
   Un seul onglet parle à la fois (verrou partagé entre onglets) ; file d'attente par priorité, sans doublon ; historique écrit.
   Le navigateur n'autorise la voix qu'après un clic : la supervision s'active par un bouton. Sans voix disponible, le texte reste affiché. */
(() => {
  const CLE = 'arrimo-og-voix-supervision'; const VERROU = 'arrimo-og-voix-verrou'; const ID = Math.random().toString(36).slice(2);
  const DEF = { actif: false, evenements: true, bulletin: true, frequence: 5, volume: 0.9, vitesse: 1, perimetre: 'etablissement', silence_debut: '', silence_fin: '' };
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
      reecouter: 'Réécouter', frequence: 'Bulletin toutes les', minutes: 'min', perso: 'Autre (min)', evenements: 'Annonces des événements', bulletin: 'Bulletin périodique',
      volume: 'Volume', vitesse: 'Vitesse', perimetre: 'Périmètre écouté', silence: 'Silence de', a: 'à', historique: 'Historique', aucun: 'Aucune annonce pour l’instant.',
      sans_voix: 'Voix indisponible sur ce poste : le texte reste affiché.', autre_onglet: 'Un autre onglet parle déjà : celui-ci reste silencieux.', changements: 'Depuis le dernier bulletin :',
      p: { etablissement: 'Mon établissement', groupe: 'Mon groupe', reseau: 'Mon réseau', region: 'Ma région', province: 'Ma province' }, fermer: 'Fermer',
      ev: { mes_taches: (a, b) => `Nouvelle tâche : vous en avez maintenant ${b}.`, chambres_a_preparer: (a, b) => `${b - a} chambre${b - a > 1 ? 's' : ''} de plus à préparer.`,
        places_libres: (a, b) => `Disponibilité : ${b} place${b > 1 ? 's' : ''} libre${b > 1 ? 's' : ''}, contre ${a} au dernier point.`, lits_libres: (a, b) => `Lits libres : ${b}, contre ${a}.`,
        ambulances: (a, b) => `${b} ambulance${b > 1 ? 's' : ''} annoncée${b > 1 ? 's' : ''}.`, escalades: (a, b) => `Escalades ouvertes : ${b}, contre ${a}.`, transports_attente: (a, b) => `Transports en attente : ${b}.`,
        admissions: (a, b) => `Admissions prévues : ${b}.`, situations: (a, b) => `OG a détecté ${b} situation${b > 1 ? 's' : ''} à examiner.` } },
    en: { titre: 'OG — Voice supervision', ecouter: 'Listen to the summary', activer: 'Turn on voice supervision', desactiver: 'Turn off', pause: 'Pause', reprendre: 'Resume',
      reecouter: 'Replay', frequence: 'Bulletin every', minutes: 'min', perso: 'Other (min)', evenements: 'Event announcements', bulletin: 'Periodic bulletin',
      volume: 'Volume', vitesse: 'Speed', perimetre: 'Scope', silence: 'Quiet from', a: 'to', historique: 'History', aucun: 'No announcement yet.',
      sans_voix: 'No voice available on this device: the text stays on screen.', autre_onglet: 'Another tab is already speaking: this one stays quiet.', changements: 'Since the last bulletin:',
      p: { etablissement: 'My facility', groupe: 'My group', reseau: 'My network', region: 'My region', province: 'My province' }, fermer: 'Close',
      ev: { mes_taches: (a, b) => `New task: you now have ${b}.`, chambres_a_preparer: (a, b) => `${b - a} more room${b - a > 1 ? 's' : ''} to prepare.`,
        places_libres: (a, b) => `Availability: ${b} free place${b > 1 ? 's' : ''}, compared with ${a} at the last update.`, lits_libres: (a, b) => `Free beds: ${b}, compared with ${a}.`,
        ambulances: (a, b) => `${b} ambulance${b > 1 ? 's' : ''} announced.`, escalades: (a, b) => `Open escalations: ${b}, compared with ${a}.`, transports_attente: (a, b) => `Transports waiting: ${b}.`,
        admissions: (a, b) => `Planned admissions: ${b}.`, situations: (a, b) => `OG detected ${b} situation${b > 1 ? 's' : ''} to review.` } },
  };
  const T = (k) => k.split('.').reduce((o, x) => o?.[x], TX[L()]) ?? k;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const historique = []; let faitsPrec = null; let file = []; let enLecture = false; let pause = false; let minBulletin = null; let minEvenements = null; let dernierTexte = '';
  const voixOk = () => typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
  const etab = () => (typeof etat !== 'undefined' ? etat.ctx : null);
  const apiF = (m, c) => (typeof api === 'function' ? api(m, c) : Promise.reject(new Error('api')));

  /* Un seul onglet parle : verrou renouvelé toutes les 5 s, repris s'il n'est plus entretenu */
  const chef = () => { try { const v = JSON.parse(localStorage.getItem(VERROU) || 'null'); if (!v || v.id === ID || Date.now() - v.t > 12000) { localStorage.setItem(VERROU, JSON.stringify({ id: ID, t: Date.now() })); return true; } return false; } catch { return true; } };
  setInterval(() => { if (lire().actif) chef(); }, 5000);
  window.addEventListener('beforeunload', () => { try { const v = JSON.parse(localStorage.getItem(VERROU) || 'null'); if (v?.id === ID) localStorage.removeItem(VERROU); } catch { /* */ } });

  const enSilence = (p) => { if (!p.silence_debut || !p.silence_fin) return false; const h = new Date().toTimeString().slice(0, 5); return p.silence_debut <= p.silence_fin ? h >= p.silence_debut && h < p.silence_fin : h >= p.silence_debut || h < p.silence_fin; };
  /* Lecture avec la voix d'OG (même choix de voix que la conversation OG), robuste aux défauts de Chrome (Mac en particulier) :
     - texte découpé en phrases (Chrome coupe ou bloque les longues lectures) ;
     - référence gardée sur la phrase en cours (sinon le navigateur peut l'oublier et ne jamais signaler la fin) ;
     - synthèse relancée si elle est restée en pause ;
     - surveillance : si la voix ne démarre pas en 2,5 s, nouvel essai avec la voix par défaut du poste ; la file ne reste jamais bloquée. */
  const diag = { voix: null, etat: 'jamais', erreur: null, voixDisponibles: 0 };
  let attenteClic = null;
  document.addEventListener('pointerdown', () => { if (!attenteClic) return; const t = attenteClic; attenteClic = null; diag.etat = 'jamais'; setTimeout(() => annoncer(t, 0, { forcer: true }), 150); }, true);
  const voixPretes = () => new Promise((ok) => {
    const v = window.speechSynthesis.getVoices(); if (v.length) return ok(v);
    const fini = () => ok(window.speechSynthesis.getVoices()); window.speechSynthesis.addEventListener?.('voiceschanged', fini, { once: true }); setTimeout(fini, 1500);
  });
  const phrases = (t) => String(t).match(/[^.!?;]+[.!?;]?/g)?.map((x) => x.trim()).filter(Boolean).reduce((acc, x) => { const d = acc[acc.length - 1]; if (d && d.length + x.length < 180) acc[acc.length - 1] = `${d} ${x}`; else acc.push(x); return acc; }, []) || [String(t)];
  async function lireTexte(texte, fin) {
    const p = lire(); const S = window.speechSynthesis;
    if (!voixOk()) { diag.etat = 'indisponible'; fin?.(); rendre(); return false; }
    const lang = L() === 'en' ? 'en-CA' : 'fr-CA';
    const liste = await voixPretes(); diag.voixDisponibles = liste.length;
    const genre = (typeof etat !== 'undefined' && etat.moi?.utilisateur?.preferences_og?.genre) || 'feminine';
    const choix = window.ArrimoOgVocal?.choisirVoix?.(liste, lang, genre);
    const morceaux = phrases(texte); let i = 0; let parVoixDefaut = false; let termine = false;
    const finir = () => { if (termine) return; termine = true; window.__ogvPhrase = null; if (diag.etat === 'lecture') diag.etat = 'lu'; fin?.(); rendre(); };
    const dire = () => {
      if (i >= morceaux.length) return finir();
      const u = new window.SpeechSynthesisUtterance(morceaux[i]); u.lang = lang;
      if (choix?.voix && !parVoixDefaut) u.voice = choix.voix;
      diag.voix = u.voice ? `${u.voice.name} (${u.voice.lang})` : (L() === 'en' ? 'device default voice' : 'voix par défaut du poste');
      u.volume = Math.max(0.1, Math.min(1, Number(p.volume) || 0.9)); u.rate = Math.max(0.6, Math.min(1.6, Number(p.vitesse) || 1));
      let demarre = false;
      u.onstart = () => { demarre = true; diag.etat = 'lecture'; diag.erreur = null; rendre(); };
      u.onend = () => { clearTimeout(garde); i += 1; dire(); };
      u.onerror = (ev) => { clearTimeout(garde); diag.erreur = ev?.error || 'erreur';
        // Chrome refuse la voix tant qu'aucun clic n'a eu lieu sur la page (après un rechargement) : lecture reprise au premier clic
        if (ev?.error === 'not-allowed') { diag.etat = 'autorisation'; attenteClic = morceaux.slice(i).join(' '); termine = true; fin?.(); rendre(); return; }
        if (!demarre && !parVoixDefaut) { parVoixDefaut = true; dire(); } else { i += 1; dire(); } };
      window.__ogvPhrase = u;
      if (S.paused) S.resume();
      S.speak(u);
      // Surveillance : sans démarrage en 2,5 s, nouvel essai avec la voix par défaut ; puis on passe à la suite (jamais de file bloquée)
      const garde = setTimeout(() => {
        if (demarre) return;
        diag.erreur = 'voix_sans_demarrage'; S.cancel();
        if (!parVoixDefaut) { parVoixDefaut = true; dire(); } else { diag.etat = 'echec'; finir(); }
      }, 2500);
    };
    dire(); return true;
  }
  function tester() {
    window.speechSynthesis?.cancel(); enLecture = false; file = [];
    // Petit délai après l'annulation : Chrome ignore parfois une lecture demandée immédiatement après cancel()
    setTimeout(() => annoncer(L() === 'en' ? 'Hello, this is OG. Voice supervision is working.' : 'Bonjour, ici OG. La supervision vocale fonctionne.', 0, { forcer: true }), 200);
  }
  function suivant() {
    if (enLecture || pause || !file.length) return;
    file.sort((a, b) => a.priorite - b.priorite); const a = file.shift(); enLecture = true; dernierTexte = a.texte;
    lireTexte(a.texte, () => { enLecture = false; suivant(); }).then((ok) => { if (!ok) { enLecture = false; suivant(); } });
    rendre();
  }
  /** Ajoute une annonce : priorité 0 action immédiate, 1 escalade, 2 arrivée/départ, 3 disponibilité, 4 bulletin. Aucun doublon récent. */
  function annoncer(texte, priorite = 4, { forcer = false } = {}) {
    const p = lire(); const maintenant = Date.now();
    historique.unshift({ t: new Date(), texte }); historique.splice(40);
    rendre();
    if (!forcer && (!p.actif || enSilence(p) || !chef())) return;
    if (file.some((x) => x.texte === texte)) return;
    file = file.filter((x) => !(priorite === 4 && x.priorite === 4));   // un seul bulletin en attente (le plus récent)
    file.push({ texte, priorite, t: maintenant }); suivant();
  }
  async function bulletin({ forcer = false } = {}) {
    if (!etab()) return;
    const p = lire();
    const d = await apiF('GET', `/og/voix/bulletin?etablissement_id=${etab()}&perimetre=${encodeURIComponent(p.perimetre || 'etablissement')}`).catch(() => null); if (!d) return;
    // Changements d'abord, puis la situation
    const ch = faitsPrec ? Object.entries(d.faits).filter(([k, v]) => faitsPrec[k] != null && v != null && v !== faitsPrec[k] && TX[L()].ev[k]).map(([k, v]) => TX[L()].ev[k](faitsPrec[k], v)) : [];
    faitsPrec = d.faits; if (d.regles) { const avant = JSON.stringify(regles); regles = d.regles; if (avant !== JSON.stringify(regles)) programmer(); }
    annoncer(ch.length ? `${T('changements')} ${ch.join(' ')} ${d.texte}` : d.texte, 4, { forcer });
  }
  /** Annonces événementielles : comparaison légère des faits (une lecture par minute, calcul partagé côté serveur) */
  async function evenements() {
    const p = lire(); if (!p.actif || !p.evenements || !etab() || document.visibilityState !== 'visible' && !chef()) return;
    const d = await apiF('GET', `/og/voix/bulletin?etablissement_id=${etab()}&perimetre=${encodeURIComponent(p.perimetre || 'etablissement')}`).catch(() => null); if (!d) return;
    if (faitsPrec) {
      const prio = { mes_taches: 0, escalades: 1, ambulances: 2, chambres_a_preparer: 2, places_libres: 3, lits_libres: 3, transports_attente: 2, admissions: 2, situations: 1 };
      for (const [k, v] of Object.entries(d.faits)) {
        const a = faitsPrec[k]; if (a == null || v == null || v === a || !TX[L()].ev[k]) continue;
        const hausse = v > a; if (['mes_taches', 'chambres_a_preparer', 'ambulances', 'escalades', 'situations', 'transports_attente', 'admissions'].includes(k) && !hausse) continue;
        annoncer(TX[L()].ev[k](a, v), prio[k] ?? 3);
      }
    }
    faitsPrec = d.faits;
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

  /* ---------- Panneau ---------- */
  let panneau = null;
  function etatBouton() {
    const b = document.querySelector('#b-og-voix'); if (!b) return;
    b.classList.toggle('ogv-actif', !!lire().actif); b.classList.toggle('ogv-parle', !!enLecture && !pause);
  }
  setInterval(etatBouton, 400);
  function rendre() {
    if (!panneau || panneau.hidden) return;
    const p = lire(); const freq = [1, 2, 3, 5, 10, 15, 30];
    panneau.innerHTML = `<div class="ogv-tete"><b>${esc(T('titre'))}</b><button type="button" class="btn" data-ogv="fermer">${esc(T('fermer'))}</button></div>
      ${voixOk() ? '' : `<p class="note">${esc(T('sans_voix'))}</p>`}
      <div class="ogv-actions"><button type="button" class="btn principal" data-ogv="ecouter">${esc(T('ecouter'))}</button>
        <button type="button" class="btn" data-ogv="actif">${esc(p.actif ? T('desactiver') : T('activer'))}</button>
        <button type="button" class="btn" data-ogv="pause">${esc(pause ? T('reprendre') : T('pause'))}</button>
        <button type="button" class="btn" data-ogv="reecouter" ${dernierTexte ? '' : 'disabled'}>${esc(T('reecouter'))}</button>
        <button type="button" class="btn" data-ogv="tester">${esc(L() === 'en' ? 'Test the voice' : 'Tester la voix')}</button></div>
      <p class="note ogv-diag">${esc(L() === 'en' ? 'Voice' : 'Voix')} : ${esc(diag.voix || '—')} · ${esc(L() === 'en' ? 'voices on this device' : 'voix sur ce poste')} : ${diag.voixDisponibles} · ${esc({ jamais: L() === 'en' ? 'not played yet' : 'pas encore lu', lecture: L() === 'en' ? 'playing' : 'lecture en cours', lu: L() === 'en' ? 'last reading completed' : 'dernière lecture terminée', autorisation: L() === 'en' ? 'click anywhere on the page to allow the voice' : 'cliquez n’importe où dans la page pour autoriser la voix', echec: L() === 'en' ? 'the browser did not play the voice: check the sound and the site permissions' : 'le navigateur n’a pas lu la voix : vérifiez le son et les autorisations du site', indisponible: T('sans_voix') }[diag.etat] || diag.etat)}${diag.erreur ? ` (${esc(diag.erreur)})` : ''}</p>
      <div class="ogv-reglages">
        <label><input type="checkbox" id="ogv-ev" ${p.evenements ? 'checked' : ''}> ${esc(T('evenements'))}</label>
        <label><input type="checkbox" id="ogv-bu" ${p.bulletin ? 'checked' : ''}> ${esc(T('bulletin'))}</label>
        <label>${esc(T('frequence'))} <select id="ogv-freq">${freq.map((f) => `<option value="${f}"${Number(p.frequence) === f ? ' selected' : ''}>${f} ${esc(T('minutes'))}</option>`).join('')}${freq.includes(Number(p.frequence)) ? '' : `<option selected value="${esc(p.frequence)}">${esc(p.frequence)} ${esc(T('minutes'))}</option>`}</select></label>
        <label>${esc(T('perso'))} <input type="number" id="ogv-perso" min="1" max="240" step="1" value="${freq.includes(Number(p.frequence)) ? '' : esc(p.frequence)}"></label>
        <label>${esc(T('perimetre'))} <select id="ogv-per">${(window.__ogvPerimetres || [{ k: 'etablissement' }]).map((x) => `<option value="${esc(x.k)}"${x.k === p.perimetre ? ' selected' : ''}>${esc(T(`p.${x.k.split(':')[0]}`))}</option>`).join('')}</select></label>
        <label>${esc(T('volume'))} <input type="range" id="ogv-vol" min="0" max="1" step="0.1" value="${esc(p.volume)}"></label>
        <label>${esc(T('vitesse'))} <input type="range" id="ogv-vit" min="0.7" max="1.4" step="0.1" value="${esc(p.vitesse)}"></label>
        <label>${esc(T('silence'))} <input type="time" id="ogv-sd" value="${esc(p.silence_debut)}"> ${esc(T('a'))} <input type="time" id="ogv-sf" value="${esc(p.silence_fin)}"></label>
      </div>
      <h4>${esc(T('historique'))}</h4><ol class="ogv-histo">${historique.length ? historique.map((h) => `<li><span class="note">${esc(h.t.toLocaleTimeString(L() === 'en' ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit' }))}</span> ${esc(h.texte)}</li>`).join('') : `<li class="note">${esc(T('aucun'))}</li>`}</ol>`;
    const maj = (k, v) => { ecrire({ ...lire(), [k]: v }); programmer(); };
    panneau.querySelector('[data-ogv="fermer"]').onclick = () => { panneau.hidden = true; };
    panneau.querySelector('[data-ogv="ecouter"]').onclick = () => { window.speechSynthesis?.cancel(); enLecture = false; file = []; pause = false; bulletin({ forcer: true }); };
    panneau.querySelector('[data-ogv="actif"]').onclick = () => { const a = !lire().actif; maj('actif', a); if (a) { pause = false; try { localStorage.setItem(VERROU, JSON.stringify({ id: ID, t: Date.now() })); } catch { /* */ } bulletin({ forcer: true }); } else { window.speechSynthesis?.cancel(); file = []; enLecture = false; } rendre(); };
    panneau.querySelector('[data-ogv="pause"]').onclick = () => { pause = !pause; if (pause) window.speechSynthesis?.pause(); else { window.speechSynthesis?.resume(); suivant(); } rendre(); };
    panneau.querySelector('[data-ogv="tester"]').onclick = () => tester();
    panneau.querySelector('[data-ogv="reecouter"]').onclick = () => { if (dernierTexte) { window.speechSynthesis?.cancel(); enLecture = false; file = []; const t = dernierTexte; setTimeout(() => annoncer(t, 0, { forcer: true }), 200); } };
    panneau.querySelector('#ogv-ev').onchange = (e) => maj('evenements', e.target.checked);
    panneau.querySelector('#ogv-bu').onchange = (e) => maj('bulletin', e.target.checked);
    panneau.querySelector('#ogv-freq').onchange = (e) => { ecrire({ ...lire(), frequence: Number(e.target.value), frequence_perso: true }); programmer(); };
    panneau.querySelector('#ogv-perso').onchange = (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 240) { ecrire({ ...lire(), frequence: v, frequence_perso: true }); programmer(); rendre(); } };
    panneau.querySelector('#ogv-per').onchange = (e) => { faitsPrec = null; maj('perimetre', e.target.value); };
    panneau.querySelector('#ogv-vol').onchange = (e) => maj('volume', Number(e.target.value));
    panneau.querySelector('#ogv-vit').onchange = (e) => maj('vitesse', Number(e.target.value));
    panneau.querySelector('#ogv-sd').onchange = (e) => maj('silence_debut', e.target.value);
    panneau.querySelector('#ogv-sf').onchange = (e) => maj('silence_fin', e.target.value);
  }
  async function ouvrir() {
    if (!panneau) { panneau = document.createElement('section'); panneau.className = 'ogv-panneau panneau-c'; panneau.setAttribute('aria-label', T('titre')); document.body.appendChild(panneau); }
    panneau.hidden = false;
    if (!window.__ogvPerimetres) {
      const n = await apiF('GET', '/chrono/regional/perimetres').catch(() => ({ niveaux: [] }));
      window.__ogvPerimetres = [{ k: 'etablissement' }, ...(n.niveaux || []).filter((x) => ['groupe', 'reseau', 'region', 'province'].includes(x.niveau)).map((x) => ({ k: `${x.niveau}:${x.id ?? x.code}` }))];
    }
    rendre();
  }
  /** Bouton de la barre (tous les écrans) : ouvre le panneau ; « Écouter le résumé » lit immédiatement */
  function bouton() {
    if (document.querySelector('#b-og-voix') || !document.querySelector('.barre-droite')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'b-og-voix'; b.className = 'btn barre-btn icone'; b.title = T('titre'); b.setAttribute('aria-label', T('titre'));
    // Icône OG Voix : haut-parleur et trois barres d'égaliseur, animées pendant la lecture ; pastille quand la supervision est active
    b.innerHTML = `<svg class="ic ogv-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 9.5v5h3.2L11 18.6V5.4L6.2 9.5z" fill="currentColor" fill-opacity=".18"/>
      <line class="ogv-b ogv-b1" x1="14.5" y1="10" x2="14.5" y2="14"/><line class="ogv-b ogv-b2" x1="18" y1="7.5" x2="18" y2="16.5"/><line class="ogv-b ogv-b3" x1="21.5" y1="9.5" x2="21.5" y2="14.5"/></svg><span class="ogv-point" aria-hidden="true"></span>`;
    b.onclick = ouvrir;
    // Tout à droite de la barre, juste après le compte
    const compte = document.querySelector('.barre-droite .menu-compte');
    if (compte) compte.after(b); else document.querySelector('.barre-droite').append(b);
  }
  setInterval(bouton, 2000); setTimeout(bouton, 600);
  programmer();
  window.ArrimoOgSupervision = { ouvrir, tester, ecouter: () => { window.speechSynthesis?.cancel(); enLecture = false; file = []; pause = false; return bulletin({ forcer: true }); }, annoncer, notifications, lireTexte };
})();
