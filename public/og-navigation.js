/* OG — navigation intelligente (cahier « OG conversation interactive et navigation », 4 déc. 2026).
   Comprend les commandes écrites ou dites (« emmène-moi dans la Bourse des places », « montre-moi les lits disponibles »,
   « ouvre la demande 243 », « retourne à l'accueil », « take me to Chrono », « show them »…) et OUVRE réellement l'écran,
   seulement s'il fait partie des écrans autorisés de la personne (mêmes droits que les menus). Aucune donnée n'est modifiée :
   les actions (valider, admettre, transférer…) restent dans les écrans, avec leur confirmation. */
(() => {
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();
  const COMMANDE = /(emmene|amene|conduis|ouvre|ouvrir|montre|affiche|va (dans|a|au|aux|sur|vers)|aller (dans|a|au)|retourne|reviens|retour (a|au)|navigue|passe (a|au|aux)|take me|bring me|open|show|go (to|back)|display|navigate|switch to)/;
  const PRONOM = /(montre[- ]les[- ]moi|montre[- ]la[- ]moi|montre[- ]le[- ]moi|ouvre[- ]la|ouvre[- ]le|show (them|it|me those|me these)|open (it|them))/;
  // [nom, motif, écran hôpital, écran hébergement, écran entretien, options]
  const CIBLES = [
    ['chrono_regional', /(chrono (regional|de la region|du territoire)|regional chrono|chrono for the region)/, 'chrono', 'chrono', null, { perimetre: 'region', fr: 'Chrono régional', en: 'Regional Chrono' }],
    ['chrono_groupe', /(chrono (du |de notre )?groupe|group chrono)/, 'chrono', 'chrono', null, { perimetre: 'groupe', fr: 'Chrono groupe', en: 'Group Chrono' }],
    ['chrono_province', /(chrono provincial|chrono de la province|provincial chrono)/, 'chrono', 'chrono', null, { perimetre: 'province', fr: 'Chrono provincial', en: 'Provincial Chrono' }],
    ['bourse', /(bourse|bed exchange|marketplace)/, 'bourse', 'bourse', null, { fr: 'la Bourse des places', en: 'the Bed exchange' }],
    ['lits', /((lits?|chambres?|places?)( \w+){0,3} (disponibles?|libres?|vacantes?)|(available|free) (beds?|rooms?|places?)|(beds?|rooms?|places?)( \w+){0,3} (available|free)|capacit)/, 'lits', 'c-chambres', null, { fr: 'les lits et chambres', en: 'beds and rooms', filtre: 'libre' }],
    ['nsa', /(\bnsa\b|\balc\b|niveau de soins alternatif|alternate level)/, 'nsa', null, null, { fr: 'la liste des patients NSA', en: 'the ALC list' }],
    ['demande_num', /(demande|request|dh)[^0-9]{0,12}(\d{1,6})/, 'transferts', 'c-demandes', null, { fr: 'la demande', en: 'the request', numero: true }],
    ['admissions', /(admission)/, 'admissions', 'c-admissions', null, { fr: 'les admissions', en: 'admissions' }],
    ['demandes', /(demandes?|requests?)/, 'transferts', 'c-demandes', null, { fr: 'les demandes', en: 'requests' }],
    ['transferts', /(transferts?|transfers?)/, 'transferts', 'c-mouvements', null, { fr: 'les transferts', en: 'transfers' }],
    ['mouvements', /(mouvements?|movements?|departs?|departures?)/, 'mouvements', 'c-mouvements', null, { fr: 'les mouvements', en: 'movements' }],
    ['ambulances', /(ambulances?|prealertes?|pre-alerts?|vehicules? en approche|vehicles? (approaching|en route))/, 'liaison', 'c-urgences', null, { fr: 'les arrivées ambulancières', en: 'ambulance arrivals' }],
    ['transports', /(transports?)/, 'transports-planifies', 'transports-planifies', null, { fr: 'les transports', en: 'transport' }],
    ['urgences', /(urgences?|emergenc|\bed\b|civieres?|stretchers?)/, 'urgence', 'c-urgences', null, { fr: 'les urgences', en: 'the emergency department' }],
    ['taches', /(taches?|tasks?)/, 'mes-taches', 'mes-taches', 'mes-taches', { fr: 'vos tâches', en: 'your tasks', filtreRetard: true }],
    ['entretien', /(nettoyage|entretien|menage|housekeeping|cleaning|chambres? a preparer|rooms? to prepare)/, 'nettoyage', 'nettoyage', 'nettoyage', { fr: 'l’entretien', en: 'housekeeping' }],
    ['residents', /(residents?|dossier (du|de ce) resident)/, null, 'c-residents', null, { fr: 'les résidents', en: 'residents' }],
    ['agenda', /(agenda|visites?|visits?|calendar)/, null, 'agenda', null, { fr: 'l’agenda des visites', en: 'the visit calendar' }],
    ['proches', /(proches|family|families|famille)/, null, 'proches', null, { fr: 'les proches', en: 'family members' }],
    ['alertes', /(alertes?|escalades?|interventions?|pilotage|alerts?|escalations?|steering)/, 'vigilance', 'c-alertes', null, { fr: 'le centre d’intervention', en: 'the intervention centre' }],
    ['reseau', /(reseau|network)/, 'reseau', 'c-reseau', null, { fr: 'le réseau', en: 'the network' }],
    ['indicateurs', /(indicateurs?|rapports?|reports?|statistiques)/, 'indicateurs', 'c-indicateurs', null, { fr: 'les indicateurs', en: 'indicators' }],
    ['chrono', /(chrono)/, 'chrono', 'chrono', null, { fr: 'Chrono', en: 'Chrono' }],
    ['accueil', /(accueil|home|tableau de bord|dashboard|page principale)/, 'copilote', 'c-accueil', 'entretien-accueil', { fr: 'l’accueil', en: 'the home page' }],
  ];
  let dernierSujet = null;   // contexte : « Combien de chambres sont disponibles ? » puis « Montre-les-moi »
  const type = () => (typeof etabCtx === 'function' ? etabCtx()?.type_etablissement : null) || 'hopital';
  const entretien = () => typeof etat !== 'undefined' && etat.moi?.utilisateur?.role === 'entretien';
  const autorises = () => new Set([...(typeof etabCtx === 'function' ? etabCtx()?.ecrans || [] : []), ...[...document.querySelectorAll('#onglets button[data-v]:not([hidden])')].map((b) => b.dataset.v)]);
  function cibleDe(qn) { return CIBLES.find(([, re]) => re.test(qn)) || null; }
  /** Sujet d'une question (sans commande) mémorisé pour une suite « montre-les-moi » */
  function memoriser(question) { const c = cibleDe(norm(question)); if (c) dernierSujet = { c, q: norm(question) }; }
  /** Commande de navigation reconnue → { vue, libelle, recherche, perimetre } ou null (la question suit le parcours habituel d'OG) */
  function detecter(question) {
    const qn = norm(question);
    let c = null; let qref = qn;
    if (PRONOM.test(qn) && dernierSujet) { c = dernierSujet.c; qref = dernierSujet.q; }
    else if (COMMANDE.test(qn)) c = cibleDe(qn.replace(COMMANDE, ' '));
    if (!c) return null;
    const [nom, , vHop, vHeb, vEnt, o] = c;
    const ok = autorises();
    const candidats = (entretien() ? [vEnt] : type() === 'hopital' ? [vHop, vHeb] : [vHeb, vHop]).filter(Boolean);
    const vue = candidats.find((x) => ok.has(x)) || null;
    const en = (document.documentElement.lang || '').startsWith('en');
    let recherche = null;
    if (o.numero) { const m = qref.match(/(\d{1,6})/); if (m) recherche = (type() === 'hopital' ? '' : 'DH-') + m[1].padStart(type() === 'hopital' ? 1 : 5, '0'); }
    if (o.filtreRetard && /(retard|late|overdue)/.test(qref)) recherche = en ? 'late' : 'retard';
    return { nom, vue, libelle: en ? o.en : o.fr, recherche, perimetre: o.perimetre || null, refuse: !vue };
  }
  /** Ouvre réellement l'écran, puis applique le filtre (recherche) ou le périmètre Chrono demandé */
  async function aller(cmd) {
    if (!cmd?.vue) return false;
    const autonome = document.body.classList.contains('chrono-autonome');
    if (autonome && cmd.vue !== 'chrono') {   // l'espace Chrono autonome renvoie vers le dashboard (même session)
      try { if (window.opener && !window.opener.closed && window.opener.ArrimoOgNavigation) { window.opener.ArrimoOgNavigation.aller(cmd); window.opener.focus(); return true; } } catch { /* autre fenêtre */ }
      location.href = '/'; return true;
    }
    if (typeof allerA === 'function') allerA(cmd.vue); else document.querySelector(`#onglets button[data-v="${cmd.vue}"]`)?.click();
    const attendre = (sel, ms = 8000) => new Promise((ok) => { const t0 = Date.now(); const f = () => { const x = document.querySelector(sel); if (x || Date.now() - t0 > ms) ok(x); else setTimeout(f, 150); }; f(); });
    if (cmd.perimetre) { const b = await attendre(`.chr-p[data-perimetre^="${cmd.perimetre}:"]`); b?.click(); }
    if (cmd.recherche) {
      const champ = await attendre(`#v-${cmd.vue} input[type="search"], #v-${cmd.vue} input[placeholder*="echerch"], #v-${cmd.vue} input[placeholder*="earch"]`, 6000);
      if (champ) { champ.value = cmd.recherche; champ.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    return true;
  }
  window.ArrimoOgNavigation = { detecter, aller, memoriser };
})();
