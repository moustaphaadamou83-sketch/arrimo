/* Disponibilité par chambre (4 déc. 2026, demande de Moustafa) : une chambre libre n'est pas un lit libre.
   Pour chaque établissement : combien de lits libres, dans combien de chambres, lesquelles sont entièrement libres
   et lesquelles n'ont qu'une partie de leurs lits libres (chambre partagée), avec les codes des lits. Lecture seule.
   Entrée : liste de lits { id, code, etat, unite, chambre, confirme (bool) } ; même composant pour hôpitaux et hébergements. */
(() => {
  const TXT = {
    fr: { titre: 'Disponibilité par chambre', lits_libres: 'lits libres', lit_libre: 'lit libre', dont_conf: 'dont {n} confirmé(s)',
      ch_entieres: 'chambres entièrement libres', ch_entiere: 'chambre entièrement libre', ch_partielles: 'chambres partiellement libres', ch_partielle: 'chambre partiellement libre',
      preparation: 'en préparation', voir: 'Voir lesquelles', masquer: 'Masquer', entiere: 'Entièrement libre', partielle: '{l} lit(s) libre(s) sur {n}',
      chambre: 'Chambre {c}', aucune: 'Aucun lit libre pour le moment.', confirme: 'confirmé', a_confirmer: 'à confirmer', filtre: 'Afficher seulement les lits libres',
      aide: 'Une chambre partiellement libre est partagée : un lit y est libre, l’autre est occupé ou réservé.', unite: '{n} lit(s) libre(s) dans {c} chambre(s)' },
    en: { titre: 'Availability by room', lits_libres: 'free beds', lit_libre: 'free bed', dont_conf: '{n} confirmed',
      ch_entieres: 'fully free rooms', ch_entiere: 'fully free room', ch_partielles: 'partly free rooms', ch_partielle: 'partly free room',
      preparation: 'being prepared', voir: 'Show which ones', masquer: 'Hide', entiere: 'Fully free', partielle: '{l} of {n} bed(s) free',
      chambre: 'Room {c}', aucune: 'No free bed right now.', confirme: 'confirmed', a_confirmer: 'to confirm', filtre: 'Show free beds only',
      aide: 'A partly free room is shared: one bed is free, the other is occupied or reserved.', unite: '{n} free bed(s) in {c} room(s)' },
  };
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, x = {}) => String(TXT[L()][k]).replace(/\{(\w+)\}/g, (m, y) => x[y] ?? m);
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ouvert = false;

  /** Calcul : chambres regroupées par unité et numéro */
  function calculer(lits) {
    const chambres = new Map();
    for (const l of lits) {
      const k = `${l.unite || ''}\u0001${l.chambre ?? l.code}`;
      if (!chambres.has(k)) chambres.set(k, { unite: l.unite || '', chambre: l.chambre ?? l.code, lits: [] });
      chambres.get(k).lits.push(l);
    }
    const liste = [...chambres.values()].map((c) => {
      const libres = c.lits.filter((l) => l.etat === 'libre');
      return { ...c, libres, entiere: libres.length > 0 && libres.length === c.lits.length };
    });
    const avec = liste.filter((c) => c.libres.length);
    const tousLibres = avec.flatMap((c) => c.libres);
    return { avec, entieres: avec.filter((c) => c.entiere), partielles: avec.filter((c) => !c.entiere),
      libres: tousLibres.length, confirmes: tousLibres.filter((l) => l.confirme).length, preparation: lits.filter((l) => l.etat === 'nettoyage').length };
  }

  /** Bandeau + liste détaillée. options.filtre(actif) : rappel pour masquer les lits non libres de l'écran. */
  function html(lits) {
    const r = calculer(lits);
    const n = (v, un, plusieurs) => `<b class="num">${v}</b> ${e(v === 1 ? T(un) : T(plusieurs))}`;
    const unites = [...new Set(r.avec.map((c) => c.unite))];
    const detail = unites.map((u) => {
      const cs = r.avec.filter((c) => c.unite === u);
      return `<div class="dc-unite"><h4>${e(u)} <span class="note">${e(T('unite', { n: cs.reduce((s, c) => s + c.libres.length, 0), c: cs.length }))}</span></h4>
        <ul class="dc-liste">${cs.map((c) => `<li class="dc-ch ${c.entiere ? 'dc-entiere' : 'dc-partielle'}"><b>${e(T('chambre', { c: c.chambre }))}</b>
          <span class="badge">${e(c.entiere ? T('entiere') : T('partielle', { l: c.libres.length, n: c.lits.length }))}</span>
          <span class="dc-lits">${c.libres.map((l) => `<span class="chip num">${e(l.code)} · ${e(l.confirme ? T('confirme') : T('a_confirmer'))}</span>`).join(' ')}</span></li>`).join('')}</ul></div>`;
    }).join('');
    return `<section class="panneau-c dispo-chambres" aria-label="${e(T('titre'))}">
      <div class="dc-tete"><h3>${e(T('titre'))}</h3>
        ${r.libres ? `<button class="btn" type="button" data-dc-voir aria-expanded="${ouvert}">${e(ouvert ? T('masquer') : T('voir'))}</button>` : ''}</div>
      ${r.libres ? `<div class="dc-resume">
        <span class="dc-kpi">${n(r.libres, 'lit_libre', 'lits_libres')} <span class="note">(${e(T('dont_conf', { n: r.confirmes }))})</span></span>
        <span class="dc-kpi">${n(r.entieres.length, 'ch_entiere', 'ch_entieres')}</span>
        <span class="dc-kpi">${n(r.partielles.length, 'ch_partielle', 'ch_partielles')}</span>
        ${r.preparation ? `<span class="dc-kpi"><b class="num">${r.preparation}</b> ${e(T('preparation'))}</span>` : ''}</div>
        <p class="note">${e(T('aide'))}</p>
        <div class="dc-detail"${ouvert ? '' : ' hidden'}>${detail}</div>` : `<p class="vide">${e(T('aucune'))}</p>`}
    </section>`;
  }
  /** Monte le bandeau au début de la zone donnée (remplace l'ancien) */
  function monter(zone, lits, ref = null) {
    if (!zone) return;
    zone.querySelector('.dispo-chambres')?.remove();
    const tmp = document.createElement('div'); tmp.innerHTML = html(lits);
    const el = tmp.firstElementChild;
    if (ref && ref.parentNode === zone) zone.insertBefore(el, ref); else zone.prepend(el);
    const b = el.querySelector('[data-dc-voir]');
    if (b) b.onclick = () => { ouvert = !ouvert; el.querySelector('.dc-detail').hidden = !ouvert; b.setAttribute('aria-expanded', String(ouvert)); b.textContent = ouvert ? T('masquer') : T('voir'); };
  }
  window.ArrimoDispoChambres = { calculer, html, monter };
})();
