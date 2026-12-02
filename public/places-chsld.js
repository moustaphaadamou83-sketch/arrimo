/* Bourse des places d'un CHSLD (refonte CHSLD / LTC, 2 déc. 2026, §4) : en tête de la Bourse, la situation des places internes et du réseau,
   la liste d'attente dans l'ordre officiel (jamais réordonnée par OG), les compatibilités et les départs prévisionnels.
   Une place déclarée n'est pas une place confirmée ; un départ prévisionnel n'est jamais une place libérée. */
(() => {
  const TXT = {
    fr: { titre: 'Places de l’établissement et du réseau', libres: 'Disponibles', confirmees: 'dont confirmées', reservees: 'Réservées', preparation: 'En préparation', indisponibles: 'Indisponibles',
      conservees: 'Conservées (absence ou hospitalisation)', susceptibles: 'Susceptibles de se libérer', reseau: 'Disponibles dans le réseau', attente: 'Liste d’attente (ordre officiel)', aucune: 'Aucune demande en attente.',
      rang: 'Rang', attend: 'attend depuis {n} j', compatibles: 'places compatibles : {n}', blocage: 'Blocage', responsable: 'Responsable', ouvrir: 'Ouvrir les demandes', prevus: 'Départs prévisionnels', aucun_prevu: 'Aucun départ prévisionnel.',
      conf: { envisage: 'envisagé', probable: 'probable', confirme: 'confirmé' } },
    en: { titre: 'Facility and network beds', libres: 'Available', confirmees: 'of which confirmed', reservees: 'Reserved', preparation: 'Being prepared', indisponibles: 'Unavailable',
      conservees: 'Held (leave or hospital stay)', susceptibles: 'Likely to become free', reseau: 'Available in the network', attente: 'Waiting list (official order)', aucune: 'No request waiting.',
      rang: 'Rank', attend: 'waiting for {n} days', compatibles: 'compatible beds: {n}', blocage: 'Blocker', responsable: 'Responsible', ouvrir: 'Open the requests', prevus: 'Planned departures', aucun_prevu: 'No planned departure.',
      conf: { envisage: 'considered', probable: 'likely', confirme: 'confirmed' } },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], TXT[L()]) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  async function panneau(v, o) {
    if (!v || v.querySelector('.places-chsld')) return;
    let d; try { d = await o.api('GET', `/chsld/places-synthese?etablissement_id=${o.etablissement_id}`); } catch { return; }
    const k = (lib, n, cls = '') => `<div class="mvt-kpi ${cls}"><b class="num">${n}</b><span>${e(lib)}</span></div>`;
    const s = document.createElement('section'); s.className = 'panneau-c places-chsld';
    s.innerHTML = `<h3>${e(T('titre'))}</h3><div class="mvt-kpis">
        ${k(`${T('libres')} (${T('confirmees')} ${d.internes.confirmees})`, d.internes.libres)}${k(T('reservees'), d.internes.reservees)}${k(T('preparation'), d.internes.preparation)}
        ${k(T('indisponibles'), d.internes.indisponibles)}${k(T('conservees'), d.internes.conservees)}${k(T('susceptibles'), d.internes.susceptibles)}${k(T('reseau'), d.reseau.libres)}</div>
      <p class="note">${e(d.note)}</p>
      <div class="deux"><div><h4>${e(T('attente'))} <span class="num">${d.demandes.length}</span></h4>${d.demandes.length ? `<ol class="liste-simple">${d.demandes.slice(0, 12).map((x) => `<li><b class="num">${x.rang}.</b> <b class="num">${e(x.numero)}</b>
          ${x.nom ? `<span class="donnee">${e(x.nom)}</span>` : `<span class="note num">${e(x.reference || '')}</span>`} · ${e(x.origine || '')}${x.type_place ? ` · ${e(x.type_place)}` : ''}
          · <span class="note">${e(T('attend', { n: x.attente_jours }))} · ${e(T('compatibles', { n: x.places_compatibles }))}${x.blocage ? ` · ${e(T('blocage'))} : ${e(x.blocage)}` : ''}${x.responsable ? ` · ${e(T('responsable'))} : ${e(x.responsable)}` : ''}</span></li>`).join('')}</ol>
          <p><button type="button" class="btn" data-pc-demandes>${e(T('ouvrir'))}</button></p>` : `<p class="note">${e(T('aucune'))}</p>`}</div>
        <div><h4>${e(T('prevus'))} <span class="num">${d.departs_prevus.length}</span></h4>${d.departs_prevus.length ? `<ul class="liste-simple">${d.departs_prevus.map((x) => `<li><span class="num">${e(x.le)}</span> · <span class="donnee">${e(x.nom)}</span> · ${e(x.lit || '')} · ${e(T(`conf.${x.confirmation}`))}${x.destination ? ` → <span class="donnee">${e(x.destination)}</span>` : ''}${x.conditions ? ` <span class="note">(${e(x.conditions)})</span>` : ''}</li>`).join('')}</ul>` : `<p class="note">${e(T('aucun_prevu'))}</p>`}</div></div>`;
    const ent = v.querySelector(':scope > .entete'); if (ent) ent.after(s); else v.prepend(s);
    s.querySelector('[data-pc-demandes]')?.addEventListener('click', () => o.ouvrir?.('c-demandes'));
  }
  window.ArrimoPlacesChsld = { panneau };
})();
