/* « Chrono — Intelligence territoriale » (cahiers du 3 déc. 2026) : cinq cartes sur l'Accueil de TOUS les établissements (composant commun),
   une par périmètre (interne, groupe, réseau, régional, provincial). Les chiffres viennent du MÊME moteur (GET /chrono/regional/accueil,
   calcul partagé du Chrono régional) ; un périmètre non activé est affiché comme tel, sans chiffre inventé. Chaque carte ouvre le périmètre
   dans un nouvel onglet (même session, même établissement, même langue, mêmes permissions) ; « Ouvrir Chrono » ouvre l'espace complet. */
(() => {
  const TXT = {
    fr: { titre: 'Chrono — Intelligence territoriale', intro: 'Un seul moteur Chrono, cinq périmètres. Chaque carte s’ouvre dans un nouvel onglet.',
      ouvrir: 'Ouvrir Chrono', ecouter: 'Écouter le résumé', ouvrir_carte: 'Ouvrir dans un nouvel onglet', chargement: 'Chargement…', erreur: 'Résumé indisponible pour le moment.',
      p: { etablissement: 'Chrono interne', groupe: 'Chrono groupe', reseau: 'Chrono réseau', region: 'Chrono régional', province: 'Chrono provincial' },
      s: { etablissement: 'Mon établissement', groupe: 'Mon groupe', reseau: 'Mes partenaires', region: 'Ma région', province: 'Ma province' },
      raison: { role: 'Non autorisé pour votre rôle', aucun_groupe: 'Établissement sans groupe (réglage SH)', aucun_partenaire: 'Aucun échange avec un partenaire depuis un an',
        non_active: 'Non activé pour cette région (réglage SH)', indisponible: 'Indisponible pour le moment' },
      inactif: 'Non activé', etabs: '{n} établissements', etabs_un: '1 établissement', regions: '{n} régions', regions_un: '1 région', connectes: '{c} connectés sur {n}',
      lits: 'Lits libres', lits_places: 'Lits et places libres', places: 'Places libres', civieres: 'Civières occupées', nsa: 'NSA', transports: 'Transports en cours', attente: 'En attente d’admission',
      reservees: 'Réservées', preparation: 'En préparation', alertes: 'Escalades', partenaires: '{n} partenaires', hop: '{n} hôp.', chsld: '{n} hébergements',
      ambulances: '{n} services ambulanciers et transporteurs', og: 'OG', situations: '{n} situations à examiner', aucune_situation: 'Aucune situation à examiner',
      anciens: '{n} sans données récentes', calcule: 'Calculé à {h}', masque: '< 5' },
    en: { titre: 'Chrono — Territorial intelligence', intro: 'One Chrono engine, five scopes. Each card opens in a new tab.',
      ouvrir: 'Open Chrono', ecouter: 'Listen to the summary', ouvrir_carte: 'Open in a new tab', chargement: 'Loading…', erreur: 'Summary unavailable right now.',
      p: { etablissement: 'Internal Chrono', groupe: 'Group Chrono', reseau: 'Network Chrono', region: 'Regional Chrono', province: 'Provincial Chrono' },
      s: { etablissement: 'My facility', groupe: 'My group', reseau: 'My partners', region: 'My region', province: 'My province' },
      raison: { role: 'Not authorised for your role', aucun_groupe: 'Facility not in a group (SH setting)', aucun_partenaire: 'No exchange with a partner in the past year',
        non_active: 'Not enabled for this region (SH setting)', indisponible: 'Unavailable right now' },
      inactif: 'Not enabled', etabs: '{n} facilities', etabs_un: '1 facility', regions: '{n} regions', regions_un: '1 region', connectes: '{c} connected out of {n}',
      lits: 'Free beds', lits_places: 'Free beds and places', places: 'Free places', civieres: 'Occupied stretchers', nsa: 'ALC', transports: 'Active transports', attente: 'Awaiting admission',
      reservees: 'Reserved', preparation: 'Being prepared', alertes: 'Escalations', partenaires: '{n} partners', hop: '{n} hosp.', chsld: '{n} residential',
      ambulances: '{n} ambulance and transport services', og: 'OG', situations: '{n} situations to review', aucune_situation: 'No situation to review',
      anciens: '{n} without recent data', calcule: 'Calculated at {h}', masque: '< 5' },
  };
  const ORDRE = ['etablissement', 'groupe', 'reseau', 'region', 'province'];
  const ICONE = { etablissement: 'building-2', groupe: 'users', reseau: 'heart-handshake', region: 'map-pin', province: 'compass' };
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (k, v = {}) => { const s = k.split('.').reduce((o, x) => o?.[x], TXT[L()]) ?? k; return String(s).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? ''); };
  const nb = (x) => (x && typeof x === 'object' ? T('masque') : Number(x || 0).toLocaleString(L() === 'en' ? 'en-CA' : 'fr-CA'));
  const ic = (n) => `<svg class="ic" aria-hidden="true" focusable="false"><use href="/icones.svg#i-${n}"/></svg>`;
  /** Adresse d'un périmètre : même page, vue Chrono, même établissement ; la session et la langue viennent du stockage du navigateur. */
  const lien = (etab, c) => {
    const p = c && c.cible && c.perimetre !== 'etablissement' ? `&perimetre=${encodeURIComponent(`${c.cible.niveau}:${c.cible.id ?? c.cible.code ?? ''}`)}` : '';
    return `${location.pathname}?vue=chrono&autonome=1&ctx=${encodeURIComponent(etab)}${p}`;
  };
  function chiffres(c) {
    const t = c.totaux; const ligne = (lib, v, ton = '') => `<div class="ct-ch${ton ? ` ct-${ton}` : ''}"><b class="num">${esc(v)}</b><span>${esc(lib)}</span></div>`;
    const hebergement = c.perimetre === 'etablissement' && !t.hopitaux;
    const blocs = hebergement
      ? [ligne(T('places'), nb(t.places_chsld_libres)), ligne(T('reservees'), nb(t.places_reservees)), ligne(T('preparation'), nb(t.chambres_preparation)), ligne(T('attente'), nb(t.admissions_prevues))]
      : [ligne(T(c.perimetre === 'etablissement' ? 'lits' : 'lits_places'), nb(t.lits_hopital_libres + (c.perimetre === 'etablissement' ? 0 : t.places_chsld_libres))), ligne(T('civieres'), nb(t.civieres_occupees)),
        ligne(T('nsa'), nb(t.nsa)), ligne(T('transports'), nb(t.transports_actifs + t.transports_attente))];
    return `<div class="ct-chiffres">${blocs.join('')}</div>`;
  }
  function portee(c) {
    const t = c.totaux;
    if (c.perimetre === 'etablissement') return esc(c.cible?.nom || '');
    const n = t.etablissements; const base = n === 1 ? T('etabs_un') : T('etabs', { n });
    const r = c.perimetre === 'province' ? ` · ${t.regions === 1 ? T('regions_un') : T('regions', { n: t.regions })}` : '';
    const types = [t.hopitaux && T('hop', { n: t.hopitaux }), (t.chsld + t.autres) && T('chsld', { n: t.chsld + t.autres })].filter(Boolean).join(' · ');
    return `${esc(base)}${esc(r)}${types ? ` <span class="ct-types">(${esc(types)})</span>` : ''}`;
  }
  function carte(etab, c) {
    const titre = `<span class="ct-titre">${ic(ICONE[c.perimetre])}${esc(T(`p.${c.perimetre}`))}</span>`;
    if (!c.actif) {
      return `<div class="ct-carte ct-off" data-perimetre="${c.perimetre}"><div class="ct-tete">${titre}<span class="ct-etat">${esc(T('inactif'))}</span></div>
        <p class="ct-sous">${esc(T(`s.${c.perimetre}`))}</p><p class="ct-raison">${esc(T(`raison.${c.raison || 'indisponible'}`))}</p></div>`;
    }
    const t = c.totaux;
    const pied = [c.perimetre !== 'etablissement' && t.etablissements ? T('connectes', { c: t.connectes, n: t.etablissements }) : '',
      c.perimetre !== 'etablissement' && t.transporteurs ? T('ambulances', { n: t.transporteurs }) : '',
      t.anciens ? T('anciens', { n: t.anciens }) : ''].filter(Boolean);
    const og = c.interventions ? T('situations', { n: c.interventions }) : T('aucune_situation');
    const h = c.calcule_le ? new Date(c.calcule_le).toLocaleTimeString(L() === 'en' ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit' }) : '';
    return `<a class="ct-carte" data-perimetre="${c.perimetre}" href="${esc(lien(etab, c))}" target="_blank" rel="noopener" title="${esc(T('ouvrir_carte'))}">
      <div class="ct-tete">${titre}${ic('arrow-up-right')}</div>
      <p class="ct-sous">${esc(T(`s.${c.perimetre}`))} · ${portee(c)}</p>
      ${chiffres(c)}
      <p class="ct-og${c.interventions ? ' ct-og-actif' : ''}"><b>${esc(T('og'))}</b> ${esc(og)}</p>
      ${pied.length ? `<p class="ct-pied">${esc(pied.join(' · '))}</p>` : ''}
      ${h ? `<p class="ct-heure">${esc(T('calcule', { h }))}</p>` : ''}</a>`;
  }
  /** Monte la section dans `zone` pour l'établissement `etab` ; `api(methode, chemin)` est l'appel authentifié de l'application. */
  async function monter(zone, { api, etablissement_id: etab }) {
    if (!zone || !etab) return;
    const tete = `<div class="ct-entete"><div><h3>${ic('timer')}${esc(T('titre'))}</h3><p class="note">${esc(T('intro'))}</p></div>
      <span class="ct-boutons"><button type="button" class="btn ct-ecouter" data-ct-ecouter>${ic('radio-tower')}${esc(T('ecouter'))}</button>
      <a class="btn principal ct-ouvrir" href="${esc(lien(etab, null))}" target="_blank" rel="noopener">${ic('arrow-up-right')}${esc(T('ouvrir'))}</a></span></div>`;
    if (!zone.querySelector('.ct-grille')) zone.innerHTML = `<section class="panneau-c ct-territoire" aria-label="${esc(T('titre'))}">${tete}<div class="ct-grille"><p class="note">${esc(T('chargement'))}</p></div></section>`;
    let d;
    try { d = await api('GET', `/chrono/regional/accueil?etablissement_id=${encodeURIComponent(etab)}`); } catch { zone.querySelector('.ct-grille').innerHTML = `<p class="note">${esc(T('erreur'))}</p>`; return; }
    const cartes = ORDRE.map((p) => d.cartes.find((c) => c.perimetre === p) || { perimetre: p, actif: false, raison: 'indisponible' });
    zone.querySelector('.ct-entete').outerHTML = tete;
    zone.querySelector('.ct-grille').innerHTML = cartes.map((c) => carte(etab, c)).join('');
  }
  // Écouteur unique (le contenu se redessine) : « Écouter le résumé » lit avec la voix d'OG
  document.addEventListener('click', (ev) => { if (ev.target.closest?.('[data-ct-ecouter]')) window.ArrimoOgSupervision?.ecouter(); });
  window.ArrimoChronoTerritoire = { monter, lien };
})();
