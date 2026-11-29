/* Préalertes de transport (cahier de stabilisation du 29 nov. 2026, §6) : bandeau visuel et sonore pour les hôpitaux, CHSLD, RPA
   et autres ressources, y compris l'équipe d'entretien qui prépare les chambres. États distincts : reçue (livrée à ce poste),
   consultée (ouverte), prise en compte (accusé de réception). Arrivée estimée actualisée chaque minute ; « estimation indisponible »
   affiché explicitement. Un même événement ne sonne qu'une fois. Aucune information clinique : numéro, établissements, véhicule. */
(() => {
  const D = {
    fr: { titre: 'Préalertes de transport', prendre: 'Pris en compte', voir: 'Consulter', historique: 'Historique des préalertes (24 h)', aucune: 'Aucune préalerte dans les dernières 24 h.',
      approche: 'Transports en cours', eta: 'arrivée estimée dans {m} min', eta_imm: 'arrivée imminente', eta_ind: 'estimation d’arrivée indisponible', vers_nous: 'vers nous', depuis_nous: 'depuis chez nous',
      etats: { recue: 'reçue', consultee: 'consultée', prise_en_compte: 'prise en compte' }, par: 'par {n}', autres: '+ {n} autre(s)', fait: 'Préalerte prise en compte.',
      a_bord: 'patient à bord', en_route: 'en route vers la prise en charge', acceptee: 'mission acceptée',
      m: { affectee: 'Un transport a été organisé ({o} → {d}) · véhicule {u}.', acceptee: 'L’équipage {u} a accepté la mission ({o} → {d}).', pris_en_charge: 'Le patient est en cours de transport vers {d}.',
        eta_10: 'L’ambulance {u} arrivera à {c} dans environ {e} min.', eta_5: 'Arrivée imminente de l’ambulance {u} à {c}.', arrivee: 'L’ambulance {u} est arrivée à {c}.',
        retard: 'Heure d’arrivée à {c} mise à jour : environ {e} min.', reaffectee: 'Le véhicule affecté au transport a changé : {u}.', eta_indisponible: 'Estimation d’arrivée indisponible pour {c} (position de l’ambulance non reçue).' } },
    en: { titre: 'Transport pre-alerts', prendre: 'Acknowledge', voir: 'View', historique: 'Pre-alert history (24 h)', aucune: 'No pre-alert in the last 24 h.',
      approche: 'Transports in progress', eta: 'estimated arrival in {m} min', eta_imm: 'arriving now', eta_ind: 'arrival estimate unavailable', vers_nous: 'to us', depuis_nous: 'from us',
      etats: { recue: 'received', consultee: 'viewed', prise_en_compte: 'acknowledged' }, par: 'by {n}', autres: '+ {n} more', fait: 'Pre-alert acknowledged.',
      a_bord: 'patient on board', en_route: 'on the way to pick-up', acceptee: 'mission accepted',
      m: { affectee: 'A transport has been organized ({o} → {d}) · vehicle {u}.', acceptee: 'Crew {u} accepted the mission ({o} → {d}).', pris_en_charge: 'The patient is being transported to {d}.',
        eta_10: 'Ambulance {u} will reach {c} in about {e} min.', eta_5: 'Ambulance {u} arriving at {c} shortly.', arrivee: 'Ambulance {u} has arrived at {c}.',
        retard: 'Arrival time at {c} updated: about {e} min.', reaffectee: 'The vehicle assigned to the transport changed: {u}.', eta_indisponible: 'Arrival estimate unavailable for {c} (ambulance position not received).' } },
  };
  const L = () => (String(locale()).startsWith('en') ? D.en : D.fr);
  const f = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
  const vus = new Set(); let premier = true; let donnees = null; let ctxDonnees = null;

  const message = (p) => f(L().m[p.code] || p.code, { o: p.origine || '—', d: p.destination || '—', u: p.unite || '—', e: p.eta_min ?? '—',
    c: (p.cible === 'origine' ? p.origine : p.destination) || '—' });
  const etaTexte = (a) => (!a.estimation_disponible ? L().eta_ind : a.eta_min <= 1 ? L().eta_imm : f(L().eta, { m: a.eta_min }));
  const zone = () => {
    let z = document.getElementById('pa-transport');
    if (!z) { z = document.createElement('div'); z.id = 'pa-transport'; z.className = 'pa-transport'; z.setAttribute('role', 'region'); z.setAttribute('aria-live', 'polite');
      const ref = document.getElementById('bandeau-dispo'); if (ref) ref.after(z); else document.body.prepend(z); }
    return z;
  };

  function afficher() {
    const z = zone(); const x = L();
    if (!donnees || ctxDonnees !== etat.ctx) { z.hidden = true; return; }
    const ouvertes = donnees.prealertes.filter((p) => !p.prise_en_compte_le);
    const approche = donnees.approche;
    if (!ouvertes.length && !approche.length && !donnees.prealertes.length) { z.hidden = true; z.innerHTML = ''; return; }
    const carte = (p) => `<div class="pa-t-item pa-t-${p.code === 'eta_5' || p.code === 'retard' || p.code === 'eta_indisponible' ? 'fort' : 'info'}" data-pa-t="${p.id}">
        <span class="pa-t-msg"><b>${esc(p.numero)}</b> · ${esc(message(p))} <span class="note">${esc(heureCourte(p.cree_le))} · ${esc(x.etats[p.etat])}</span></span>
        <span class="pa-t-actions">${p.consultee_le ? '' : `<button class="btn" type="button" data-pa-t-voir="${p.id}">${esc(x.voir)}</button>`}<button class="btn pri" type="button" data-pa-t-ok="${p.id}">${esc(x.prendre)}</button></span></div>`;
    const ligneApproche = (a) => `<li><b>${esc(a.numero)}</b> · ${esc(a.unite || '—')} · ${esc(a.origine || '—')} → ${esc(a.destination || '—')} · ${esc(a.statut === 'pris_en_charge' ? x.a_bord : a.statut === 'en_route' ? x.en_route : x.acceptee)}${a.statut === 'acceptee' ? '' : ` · <b class="${a.estimation_disponible ? '' : 'pa-t-ind'}">${esc(etaTexte(a))}</b>`}</li>`;
    const hist = donnees.prealertes.map((p) => `<li><span class="num">${esc(heureCourte(p.cree_le))}</span> · <b>${esc(p.numero)}</b> · ${esc(message(p))} · <span class="badge">${esc(x.etats[p.etat])}</span>${p.prise_en_compte_par ? ` <span class="note">${esc(f(x.par, { n: p.prise_en_compte_par }))}</span>` : ''}</li>`).join('');
    z.innerHTML = `${ouvertes.length ? `<div class="pa-t-liste">${ouvertes.slice(0, 3).map(carte).join('')}${ouvertes.length > 3 ? `<p class="note">${esc(f(x.autres, { n: ouvertes.length - 3 }))}</p>` : ''}</div>` : ''}
      <details class="pa-t-details"><summary>${esc(x.titre)}${approche.length ? ` · ${esc(x.approche)} : ${approche.length}` : ''}</summary>
        ${approche.length ? `<h4>${esc(x.approche)}</h4><ul class="pa-t-approche">${approche.map(ligneApproche).join('')}</ul>` : ''}
        <h4>${esc(x.historique)}</h4>${hist ? `<ul class="pa-t-hist">${hist}</ul>` : `<p class="note">${esc(x.aucune)}</p>`}</details>`;
    z.hidden = false;
    const agir = async (id, action) => {
      try { await api('POST', `/prealertes-transport/${id}/action`, { action }); if (action === 'prendre_en_compte') toast(x.fait); } catch (e) { toast(e.message, true); }
      await charger();
    };
    z.querySelectorAll('[data-pa-t-voir]').forEach((b) => { b.onclick = () => { b.disabled = true; agir(b.dataset.paTVoir, 'consulter'); }; });
    z.querySelectorAll('[data-pa-t-ok]').forEach((b) => { b.onclick = () => { b.disabled = true; agir(b.dataset.paTOk, 'prendre_en_compte'); }; });
    // Ouvrir l'historique vaut consultation des préalertes affichées
    const det = z.querySelector('.pa-t-details');
    if (det) det.ontoggle = () => { if (det.open) ouvertes.filter((p) => !p.consultee_le).forEach((p) => api('POST', `/prealertes-transport/${p.id}/action`, { action: 'consulter' }).catch(() => {})); };
  }

  async function charger() {
    if (!window.etat || !etat.token || !etat.moi || !etat.ctx || document.visibilityState !== 'visible') return;
    const ctx = etat.ctx;
    const r = await api('GET', `/prealertes-transport?etablissement_id=${ctx}`).catch(() => null);
    if (!r || ctx !== etat.ctx) return;
    // Son : une seule fois par nouvelle préalerte (jamais au premier chargement de la page)
    const nouvelles = r.prealertes.filter((p) => !vus.has(p.id) && !p.prise_en_compte_le);
    r.prealertes.forEach((p) => vus.add(p.id));
    if (!premier && nouvelles.length) window.ArrimoSon?.jouer?.(nouvelles.some((p) => ['eta_5', 'retard', 'eta_indisponible'].includes(p.code)) ? 'alerte' : 'prealerte');
    premier = false; donnees = r; ctxDonnees = ctx;
    // Ne pas redessiner pendant qu'on lit l'historique ouvert (évite de le refermer)
    const det = document.querySelector('#pa-transport .pa-t-details');
    const ouvert = det?.open;
    afficher();
    if (ouvert) document.querySelector('#pa-transport .pa-t-details')?.setAttribute('open', '');
  }
  setInterval(charger, Number(window.ARRIMO_VEILLE_MS || 15000));
  setTimeout(charger, 1500);
  window.ArrimoPrealertesTransport = { charger, message };
})();
