/* Chrono régional (cahier n° 3 et addendum, 2 déc. 2026) : un niveau de consultation de l'espace Chrono (groupe, région, province),
   jamais un second moteur. Agrégé par défaut ; chaque indicateur ouvre la section et les établissements qui le composent ;
   liste nominative NSA seulement pour les établissements de l'utilisateur. Textes : système de traduction (regional.*). */
(() => {
  const SECTIONS = ['generale', 'etablissements', 'urgences', 'nsa', 'capacites', 'mouvements', 'transports', 'anticipation', 'interventions', 'performance'];
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let apiF = null; let tF = null; let carteGardee = null;
  const R = (k, v) => e(tF(`regional.${k}`, v));
  const n = (x) => (x && typeof x === 'object' && x.masque ? e(x.libelle) : x == null ? '—' : e(x));
  const h = (iso) => (iso ? new Date(iso).toLocaleString((document.documentElement.lang || '').startsWith('en') ? 'en-CA' : 'fr-CA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: typeof fuseau === 'function' ? fuseau() : undefined }) : '—');
  const etat = { section: 'generale', filtre: null, page: 1 };

  async function afficher(v, o, niveau) {
    apiF = o.api || window.api; tF = o.t || window.t;
    if (!v.querySelector('.rg-corps')) v.innerHTML = `<p class="note">${R('chargement')}</p>`;
    let d; try { d = await apiF('GET', `/chrono/regional?niveau=${encodeURIComponent(niveau.niveau)}${niveau.id ? `&id=${niveau.id}` : ''}${niveau.code ? `&code=${encodeURIComponent(niveau.code)}` : ''}`); }
    catch (err) { v.innerHTML = `<p class="note">${e(err.message)}</p>`; return; }
    const T = d.totaux; const lignes = d.etablissements;
    const kpi = (cle, val, section, filtre = '', ton = '') => `<button type="button" class="mvt-kpi${ton ? ` ${ton}` : ''}" data-rg-section="${section}" data-rg-filtre="${filtre}"><b class="num">${n(val)}</b><span>${R(`k.${cle}`)}</span></button>`;
    const titre = niveau.niveau === 'tout' ? R('niveau_tout') : niveau.niveau === 'reseau' ? `${R('niveau.reseau')} · ${R('partenaires_de', { e: niveau.nom || '' })}` : `${R(`niveau.${niveau.niveau}`)} · ${e((document.documentElement.lang || '').startsWith('en') && niveau.nom_en ? niveau.nom_en : (niveau.nom || niveau.code))}`;
    v.insertAdjacentHTML('afterbegin', '');
    v.innerHTML = `<div class="entete"><div><h2>${niveau.niveau === 'region' ? R('titre') : 'Chrono'} · ${titre}</h2><p class="note">${e(d.couverture.note)}${T.anciens ? ` · <b>${R('anciens', { n: T.anciens })}</b>` : ''}</p></div></div>
      <nav class="chips rg-sections" aria-label="${R('sections_titre')}">${SECTIONS.map((s) => `<button type="button" class="chip" data-rg-section="${s}" aria-pressed="${etat.section === s}">${R(`s.${s}`)}</button>`).join('')}</nav>
      <div class="rg-corps"></div><p class="note">${R('mesure', { ms: d.mesure_ms, h: h(d.maintenant) })}</p>`;
    const corps = v.querySelector('.rg-corps');
    const tableau = (cols, lignesTab) => `<div class="tableau"><table><thead><tr>${cols.map((c) => `<th>${R(`c.${c}`)}</th>`).join('')}</tr></thead><tbody>${lignesTab.join('') || `<tr><td colspan="${cols.length}" class="note">${R('aucun')}</td></tr>`}</tbody></table></div>`;
    const tableau2 = (cols, lignesTab) => `<div class="tableau"><table><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${lignesTab.join('')}</tbody></table></div>`;
    const fr = (x) => (x.fraicheur.ancienne ? `<span class="badge">${R('donnees_anciennes')}</span>` : '');
    const ligneEtab = (x) => `<tr data-rg-etab="${x.id}"><th><span class="donnee">${e(x.nom)}</span> ${fr(x)}<div class="note">${e(x.ville || '')} · ${R(`type.${x.type}`) || e(x.type)}</div></th>`;
    const detailTransports = () => (v.transports?.length ? `<h3>${R('transports_detail')}</h3>${tableau(['numero', 'statut', 'origine', 'destination', 'vehicule', 'attente'],
      v.transports.map((d) => `<tr><th>${e(d.numero)}</th><td>${e(tF(`transport_planifie.s_${d.statut}`))}${d.retard ? ` <b class="alerte-txt">${R('en_retard')}</b>` : ''}${d.non_affecte ? ` <b class="alerte-txt">${R('c.non_affectes')}</b>` : ''}</td>
        <td>${e(d.origine)}</td><td>${e(d.destination)}</td><td>${d.unite ? e(d.unite) : '—'}</td><td>${R('minutes', { n: d.attente_min })}</td></tr>`))}` : '');
    const vues = {
      generale: () => `<div class="mvt-kpis">${kpi('hopitaux', T.hopitaux, 'etablissements', 'hopital')}${kpi('chsld', T.chsld, 'etablissements', 'chsld')}${kpi('autres', T.autres, 'etablissements', 'autre')}${kpi('transporteurs', T.transporteurs, 'transports')}
          ${kpi('lits_libres', `${T.lits_hopital_libres} / ${T.lits_hopital}`, 'capacites')}${kpi('civieres_libres', T.civieres_libres, 'urgences')}${kpi('patients_urgence', T.civieres_occupees, 'urgences')}${kpi('ambulances', T.ambulances_attendues, 'urgences')}
          ${kpi('nsa', T.nsa, 'nsa', '', T.nsa ? 'alerte' : '')}${kpi('nsa_chsld', T.nsa_attente_chsld, 'nsa')}${kpi('places_chsld', T.places_chsld_libres, 'capacites')}${kpi('places_reservees', T.places_reservees, 'capacites')}
          ${kpi('preparation', T.chambres_preparation, 'capacites')}${kpi('admissions', T.admissions_prevues, 'mouvements')}${kpi('transports_attente', T.transports_attente, 'transports')}${kpi('transports_actifs', T.transports_actifs, 'transports')}
          ${kpi('vigilance', T.vigilance, 'interventions')}${kpi('escalade', T.escalade, 'interventions', '', T.escalade ? 'alerte' : '')}${kpi('blocages', d.interventions.length, 'interventions', '', d.interventions.length ? 'alerte' : '')}</div>
        <div class="rg-carte" id="rg-carte"></div><p class="note">${R('carte_note')}</p>`,
      etablissements: () => `${d.reference ? `<p class="note">${R('x2.ref', { e: d.reference.nom })}</p>` : ''}${tableau2([R('c.etablissement'), R('x2.pression'), R('x2.distance'), R('x2.temps')],
        lignes.filter((x) => !etat.filtre || (etat.filtre === 'autre' ? !['hopital', 'chsld'].includes(x.type) : x.type === etat.filtre)).map((x) => `${ligneEtab(x)}<td><span class="badge rg-p-${x.pression}">${R(`x2.niv.${x.pression}`)}</span></td>
          <td class="num">${x.distance_km == null ? '—' : R('x2.km', { n: x.distance_km })}</td><td class="num">${x.minutes_estimees == null ? '—' : R('x2.min', { n: x.minutes_estimees })}</td></tr>`))}
        <h3>${R('x2.secours_titre')}</h3>${(d.organisations || []).length ? tableau2([R('x2.organisation'), R('x2.type'), R('x2.vehicules'), R('x2.disponibles'), R('x2.en_mission'), R('x2.immobilises'), R('x2.actualise')],
          d.organisations.map((o) => `<tr><th><span class="donnee">${e(o.nom)}</span><div class="note">${e(o.region || '')}</div></th><td>${R(`x2.t_org.${o.type}`) || e(o.type)}</td><td class="num">${o.vehicules}</td><td class="num">${o.disponibles}</td><td class="num">${o.en_mission}</td><td class="num">${o.immobilises}</td><td class="note">${h(o.actualise_le)}</td></tr>`))
          : `<p class="note">${R('x2.aucun_secours')}</p>`}
        <h3>${R('s.etablissements')}</h3>${tableau(['etablissement', 'lits', 'urgences', 'nsa', 'demandes', 'transports', 'interventions', 'activite'],
        lignes.filter((x) => !etat.filtre || (etat.filtre === 'autre' ? !['hopital', 'chsld'].includes(x.type) : x.type === etat.filtre)).map((x) => `${ligneEtab(x)}<td>${x.lits ? `${x.lits.libres} / ${x.lits.total}` : '—'}</td>
          <td>${x.urgences ? `${x.urgences.taux} %` : '—'}</td><td>${x.nsa ? n(x.nsa.patients) : '—'}</td><td>${x.hebergement ? x.hebergement.demandes_attente : '—'}</td><td>${x.transports.en_attente + x.transports.actifs}</td>
          <td>${x.interventions.escalade}</td><td class="note">${h(x.fraicheur.derniere_activite)}</td></tr>`))}`,
      urgences: () => tableau(['etablissement', 'civieres', 'occupees', 'libres', 'taux', 'ambulances', 'statut'], lignes.filter((x) => x.urgences).sort((a, b) => b.urgences.taux - a.urgences.taux)
        .map((x) => `${ligneEtab(x)}<td>${x.urgences.civieres}</td><td>${x.urgences.occupees}</td><td>${x.urgences.libres}</td><td><b class="${x.urgences.taux >= 90 ? 'alerte-txt' : ''}">${x.urgences.taux} %</b></td><td>${x.urgences.ambulances_attendues}</td><td>${x.urgences.statut_declare ? R(`statut.${x.urgences.statut_declare}`) : '—'}</td></tr>`)),
      nsa: () => `${tableau(['etablissement', 'nsa', 'nsa_chsld', 'nsa_readaptation', 'nsa_domicile', 'mediane', 'cumul', 'prolonges'], lignes.filter((x) => x.type === 'hopital' && x.nsa)
          .map((x) => `${ligneEtab(x)}<td>${n(x.nsa.patients)}</td><td>${n(x.nsa.attente_chsld)}</td><td>${n(x.nsa.attente_readaptation)}</td><td>${n(x.nsa.attente_domicile)}</td><td>${x.nsa.mediane_j == null ? '—' : R('jours', { n: x.nsa.mediane_j })}</td><td>${x.nsa.journees_cumulees ?? '—'}</td><td>${n(x.nsa.prolonges)}</td></tr>`))}
        <h3>${R('correspondances')}</h3>${d.correspondances.length ? `<ul class="liste-simple">${d.correspondances.map((c) => `<li><b class="donnee">${e(c.hopital)}</b> · ${R('nsa_attente', { n: typeof c.nsa_attente_chsld === 'object' ? c.nsa_attente_chsld.libelle : c.nsa_attente_chsld })} → ${c.places.map((p) => `${e(p.nom)} (${R('km', { km: p.km })}, ${R('places', { n: p.libres })}${p.confirmees ? `, ${R('confirmees', { n: p.confirmees })}` : ''})`).join(' ; ') || R('aucune_place')}</li>`).join('')}</ul><p class="note">${R('correspondances_note')}</p>` : `<p class="note">${R('aucun')}</p>`}
        <h3>${R('nominatif')}</h3><div id="rg-nsa-nom"><p class="note">${R('chargement')}</p></div>`,
      capacites: () => `<section class="panneau-c rg-cap"><h3>${R('x2.cap_titre')}</h3><div id="rg-cap"><p class="note">${R('chargement')}</p></div></section>` + tableau(['etablissement', 'libres', 'confirmees', 'reservees', 'preparation', 'indisponibles', 'activite'], lignes.filter((x) => x.lits).map((x) => `${ligneEtab(x)}<td>${x.lits.libres}</td><td>${x.lits.confirmees}</td><td>${x.lits.reservees}</td><td>${x.lits.preparation}</td><td>${x.lits.indisponibles}</td><td class="note">${h(x.fraicheur.confirme_le)}</td></tr>`)),
      mouvements: () => tableau(['etablissement', 'demandes', 'admissions', 'bloquees'], lignes.filter((x) => x.hebergement).map((x) => `${ligneEtab(x)}<td>${x.hebergement.demandes_attente}</td><td>${x.hebergement.admissions_prevues}</td><td>${x.hebergement.admissions_bloquees}</td></tr>`)),
      transports: () => `${detailTransports()}${tableau(['etablissement', 'en_attente', 'actifs', 'non_affectes'], lignes.filter((x) => x.transports.en_attente + x.transports.actifs).map((x) => `${ligneEtab(x)}<td>${x.transports.en_attente}</td><td>${x.transports.actifs}</td><td>${x.transports.non_affectes}</td></tr>`))}<p class="note">${R('transports_note')}</p>`,
      anticipation: () => `${d.previsions ? `<h3>${R('x2.prev_titre')}</h3>${tableau2([R('x2.horizon'), R('x2.lits_prevus'), R('x2.sorties'), R('x2.places_prevues'), R('x2.sorties')],
          d.previsions.horizons.map((p) => `<tr><th>${p.heures === 168 ? R('x2.j7') : R('x2.h', { n: p.heures })}</th><td class="num">${p.lits_hopital_libres}</td><td class="num">${p.sorties_hopital}</td><td class="num">${p.places_libres}</td><td class="num">${p.sorties_hebergement}</td></tr>`))}
          <p class="note">${e(d.previsions.source)}</p>${d.previsions.risque.length ? `<p><b class="alerte-txt">${R('x2.risque', { e: d.previsions.risque.join(', ') })}</b></p>` : ''}` : ''}<ul class="liste-simple">${[
          ...lignes.filter((x) => x.urgences && x.urgences.taux >= 80).map((x) => R('a_urgence', { e: x.nom, t: x.urgences.taux, a: x.urgences.ambulances_attendues })),
          ...lignes.filter((x) => x.hebergement?.admissions_prevues).map((x) => R('a_admissions', { e: x.nom, n: x.hebergement.admissions_prevues })),
          ...lignes.filter((x) => x.lits && x.lits.libres === 0 && x.type !== 'hopital').map((x) => R('a_complet', { e: x.nom }))].map((s) => `<li>${e(s)}</li>`).join('') || `<li class="note">${R('aucun')}</li>`}</ul><p class="note">${R('anticipation_note')}</p>`,
      interventions: () => `${d.interventions.length ? `<div class="liste">${d.interventions.map((i) => `<article class="item mvt-carte etat-${i.priorite === 'haute' ? 'a_traiter' : 'en_cours'}"><div>
          <div><b>${R(`i.${i.type}`)}</b> <span class="badge">${R(`cause.${i.cause}`)}</span> <span class="badge">${R(`priorite.${i.priorite}`)}</span>${i.evitable ? ` <span class="note">${R('evitable')}</span>` : ''}</div>
          <div><span class="donnee">${e(i.etablissements.join(', '))}</span>${i.duree_min != null ? ` · <span class="note">${R('depuis', { d: i.duree_min >= 1440 ? R('jours', { n: Math.floor(i.duree_min / 1440) }) : `${i.duree_min} min` })}</span>` : ''}</div>
          <div><span class="note">${R('action')}</span> <b>${e(i.action_attendue)}</b> · <span class="note">${R('responsable')}</span> ${e(i.responsable)}</div>
          ${i.recommandation ? `<div class="note"><b>OG</b> ${e(i.recommandation)}</div>` : ''}<div class="note">${R('sources', { s: i.sources.map((x) => tF(`regional.src.${x}`) || x).join(', ') })}</div></div></article>`).join('')}</div>` : `<p class="note">${R('aucun')}</p>`}`,
      performance: () => `<h3>${R('causes_titre')}</h3>${tableau(['cause', 'nombre', 'evitable'], Object.entries(d.causes).filter(([, v]) => v).map(([c, v]) => `<tr><th>${R(`cause.${c}`)}</th><td>${v}</td><td>${['absence_place', 'ressources_indisponibles', 'autre'].includes(c) ? R('non') : R('oui')}</td></tr>`))}
        <p class="note">${R('causes_note')}</p>
        ${niveau.niveau === 'region' ? `<h3>${R('rapport_titre')}</h3><div class="ligne"><select id="rg-periode">${['quotidien', 'hebdomadaire', 'mensuel', 'trimestriel'].map((p) => `<option value="${p}">${R(`periode.${p}`)}</option>`).join('')}</select>
          <label>${R('reference')} <input type="date" id="rg-reference"></label><button type="button" class="btn" data-rg-rapport="csv">${R('rapport_csv')}</button><button type="button" class="btn" data-rg-rapport="imprimer">${R('rapport_imprimer')}</button></div><div id="rg-rapport"></div>` : ''}`,
    };
    const dessiner = () => {
      v.querySelectorAll('.rg-sections [data-rg-section]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rgSection === etat.section)));
      corps.innerHTML = vues[etat.section]();
      corps.querySelectorAll('[data-rg-section]').forEach((b) => { b.onclick = () => { etat.section = b.dataset.rgSection; etat.filtre = b.dataset.rgFiltre || null; dessiner(); }; });
      if (etat.section === 'generale') {
        // Carte conservée (zoom, position) si les établissements et leurs niveaux n'ont pas changé : aucun rechargement visible
        const sig = JSON.stringify(lignes.filter((x) => x.latitude != null).map((x) => [x.id, x.interventions.escalade, x.urgences?.taux ?? null, x.fraicheur.ancienne]));
        const z = corps.querySelector('#rg-carte');
        if (carteGardee && carteGardee.sig === sig && carteGardee.cle === JSON.stringify(niveau) && z) { z.replaceWith(carteGardee.el); }
        else carte().then(() => { const n = corps.querySelector('#rg-carte'); if (n) carteGardee = { sig, cle: JSON.stringify(niveau), el: n }; });
      }
      if (etat.section === 'nsa') nominatif();
      if (etat.section === 'capacites') capacite();
      corps.querySelectorAll('[data-rg-rapport]').forEach((b) => { b.onclick = () => rapport(b.dataset.rgRapport); });
      // Exploration : un clic sur un établissement affiche ses services (lits agrégés)
      corps.querySelectorAll('tr[data-rg-etab]').forEach((tr) => { tr.style.cursor = 'pointer'; tr.tabIndex = 0; tr.title = R('detail_aide');
        const ouvrir = async () => {
          const suiv = tr.nextElementSibling; if (suiv?.classList.contains('rg-detail')) { suiv.remove(); return; }
          const q = niveau.niveau === 'province' ? `niveau=province&code=${encodeURIComponent(niveau.code)}` : `niveau=${niveau.niveau}&id=${niveau.id ?? ''}`;
          const d = await apiF('GET', `/chrono/regional/etablissement/${tr.dataset.rgEtab}?${q}`).catch((err) => ({ erreur: err.message }));
          const l = document.createElement('tr'); l.className = 'rg-detail';
          l.innerHTML = `<td colspan="${tr.children.length}">${d.erreur ? `<p class="note">${e(d.erreur)}</p>` : d.services.length ? `<table class="rg-services"><thead><tr><th>${R('c.service')}</th><th>${R('c.lits_total')}</th><th>${R('c.libres')}</th><th>${R('c.occupes')}</th><th>${R('c.reserves')}</th><th>${R('c.indisponibles')}</th><th>${R('c.nsa')}</th></tr></thead><tbody>
            ${d.services.map((s) => `<tr><th>${e(s.nom)}</th><td>${s.total}</td><td>${s.libres}</td><td>${s.occupes}</td><td>${s.reserves}</td><td>${s.indisponibles}</td><td>${typeof s.nsa === 'object' ? e(s.nsa.libelle) : s.nsa}</td></tr>`).join('')}</tbody></table>` : `<p class="note">${R('detail_vide')}</p>`}</td>`;
          tr.after(l);
        };
        tr.onclick = ouvrir; tr.onkeydown = (ev) => { if (ev.key === 'Enter') ouvrir(); }; });
    };
    const carte = async () => {
      const z = corps.querySelector('#rg-carte'); if (!z || !window.ArrimoCarte) { if (z) z.hidden = true; return; }
      // Grand réseau : au-delà de 300 points, la liste remplace la carte (aucun regroupement de marqueurs disponible) ; jamais d'interface bloquée
      const niv = (x) => (x.interventions.escalade || (x.urgences && x.urgences.taux >= 90) ? 'rouge' : (x.urgences && x.urgences.taux >= 75) || x.fraicheur.ancienne ? 'orange' : 'vert');
      const geo = lignes.filter((x) => x.latitude != null);
      if (geo.length > 300) {
        // Grand réseau : regroupement des établissements par cases (≈ 20 × 20) ; chaque groupe montre le nombre et le niveau le plus élevé
        const la = geo.map((x) => x.latitude); const lo = geo.map((x) => x.longitude);
        const [a0, a1, o0, o1] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)]; const pa = (a1 - a0) / 20 || 1; const po = (o1 - o0) / 20 || 1;
        const cases = new Map(); const rang = { vert: 0, orange: 1, rouge: 2 };
        for (const x of geo) { const k = `${Math.floor((x.latitude - a0) / pa)}:${Math.floor((x.longitude - o0) / po)}`; if (!cases.has(k)) cases.set(k, []); cases.get(k).push(x); }
        try {
          await window.ArrimoCarte.dessiner(z, { langue: (document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr', legende: true,
            hopitaux: [...cases.values()].map((g) => { const pire = g.map(niv).sort((a, b) => rang[b] - rang[a])[0];
              return { nom: g.length === 1 ? g[0].nom : R('groupe_carte', { n: g.length }), latitude: g.reduce((s, x) => s + x.latitude, 0) / g.length, longitude: g.reduce((s, x) => s + x.longitude, 0) / g.length,
                niveau: pire, etiquette: String(g.length), details: [`${tF('regional.k.lits_libres')} : ${g.reduce((s, x) => s + (x.lits?.libres || 0), 0)}`, `${tF('regional.c.interventions')} : ${g.reduce((s, x) => s + x.interventions.escalade, 0)}`, ...g.slice(0, 8).map((x) => x.nom)] }; }) });
        } catch { z.innerHTML = `<p class="note">${R('carte_indisponible')}</p>`; }
        return;
      }
      try {
        await window.ArrimoCarte.dessiner(z, { langue: (document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr', legende: true,
          hopitaux: lignes.filter((x) => x.type === 'hopital' && x.latitude != null).map((x) => ({ id: x.id, nom: x.nom, latitude: x.latitude, longitude: x.longitude, niveau: niv(x),
            etiquette: x.urgences ? `${x.urgences.taux} %` : '', details: [x.lits ? `${tF('regional.k.lits_libres')} : ${x.lits.libres}` : '', x.nsa ? `${tF('regional.c.nsa')} : ${typeof x.nsa.patients === 'object' ? x.nsa.patients.libelle : x.nsa.patients}` : ''] })),
          hebergements: lignes.filter((x) => x.type !== 'hopital' && x.latitude != null).map((x) => ({ nom: x.nom, latitude: x.latitude, longitude: x.longitude, details: [x.lits ? `${tF('regional.k.places_chsld')} : ${x.lits.libres}` : ''] })) });
      } catch { z.innerHTML = `<p class="note">${R('carte_indisponible')}</p>`; }
    };
    const rapport = async (mode) => {
      const per = corps.querySelector('#rg-periode')?.value || 'hebdomadaire';
      const r = await apiF('GET', `/chrono/regional/rapport?niveau=region&id=${niveau.id}&periode=${per}${corps.querySelector('#rg-reference')?.value ? `&reference=${corps.querySelector('#rg-reference').value}` : ''}`).catch((err) => { corps.querySelector('#rg-rapport').innerHTML = `<p class="note">${e(err.message)}</p>`; return null; });
      if (!r) return;
      const lignesT = Object.entries(r.tendance).map(([k, v]) => [tF(`regional.t.${k}`), v ? v.premier : '—', v ? v.dernier : '—', v ? v.moyenne : '—', v ? v.mesures : 0]);
      if (mode === 'csv') {
        const q = (x) => `"${String(x ?? '').replace(/^([=+\-@\t\r])(?!\d)/, "'$1").replace(/"/g, '""')}"`;
        const aa = r.avant_apres ? ['', [tF('regional.c.indicateur'), tF('regional.c.avant'), tF('regional.c.apres'), tF('regional.c.ecart')].map(q).join(';'), ...Object.entries(r.avant_apres.indicateurs).map(([k, x]) => [tF(`regional.t.${k}`), x.avant, x.apres, x.ecart].map(q).join(';'))] : [];
        const out = [[tF('regional.c.indicateur'), tF('regional.c.premier'), tF('regional.c.dernier'), tF('regional.c.moyenne'), tF('regional.c.mesures')].map(q).join(';'), ...lignesT.map((l) => l.map(q).join(';')), '',
          [tF('regional.c.etablissement'), tF('regional.c.lits'), tF('regional.c.urgences'), tF('regional.c.nsa'), tF('regional.c.demandes'), tF('regional.c.interventions')].map(q).join(';'),
          ...lignes.map((x) => [x.nom, x.lits ? `${x.lits.libres}/${x.lits.total}` : '', x.urgences ? `${x.urgences.taux}%` : '', x.nsa ? (typeof x.nsa.patients === 'object' ? x.nsa.patients.libelle : x.nsa.patients) : '', x.hebergement?.demandes_attente ?? '', x.interventions.escalade].map(q).join(';')), ...aa, '', q(r.note)];
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        a.download = `chrono-regional-${per}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return;
      }
      const z = corps.querySelector('#rg-rapport');
      z.innerHTML = `<section class="rg-rapport-imprimable"><h3>${R('titre')} · ${e(niveau.nom_en && (document.documentElement.lang || '').startsWith('en') ? niveau.nom_en : niveau.nom)} · ${R(`periode.${per}`)}</h3><p class="note">${e(r.couverture.note)}</p>
        ${tableau(['indicateur', 'premier', 'dernier', 'moyenne', 'mesures'], lignesT.map((l) => `<tr><th>${e(l[0])}</th><td>${e(l[1])}</td><td>${e(l[2])}</td><td>${e(l[3])}</td><td>${e(l[4])}</td></tr>`))}
        ${r.avant_apres ? `<h3>${R('avant_apres', { d: r.avant_apres.reference })}</h3>${tableau(['indicateur', 'avant', 'apres', 'ecart'], Object.entries(r.avant_apres.indicateurs).map(([k, x]) => `<tr><th>${e(tF(`regional.t.${k}`))}</th><td>${x.avant ?? '—'}</td><td>${x.apres ?? '—'}</td><td>${x.ecart ?? '—'}</td></tr>`))}
          <p class="note">${R('avant_apres_jours', { a: r.avant_apres.jours_avant, b: r.avant_apres.jours_apres })} ${e(r.avant_apres.note)}</p>` : ''}
        <p class="note">${e(r.note)}</p></section>`;
      if (mode === 'imprimer') setTimeout(() => window.print(), 300);
    };
    // Recherche de capacité compatible (même moteur ; disponibilité déclarée, jamais garantie ; demande par la procédure officielle)
    const capacite = async (type = etat.capType || '') => {
      const z = corps.querySelector('#rg-cap'); if (!z) return;
      const base = `niveau=${encodeURIComponent(niveau.niveau)}${niveau.id ? `&id=${niveau.id}` : ''}${niveau.code ? `&code=${encodeURIComponent(niveau.code)}` : ''}`;
      const r = await apiF('GET', `/chrono/regional/capacites?${base}&type=${encodeURIComponent(type)}`).catch(() => null); if (!r) { z.innerHTML = `<p class="note">${R('aucun')}</p>`; return; }
      const en = (document.documentElement.lang || '').startsWith('en');
      z.innerHTML = `<form class="ligne rg-cap-form"><label for="rg-cap-type">${R('x2.cap_type')}</label><select id="rg-cap-type"><option value="">${R('x2.cap_choisir')}</option>${r.types.map((t) => `<option value="${e(t.code)}"${t.code === type ? ' selected' : ''}>${e(en && t.nom_en ? t.nom_en : t.nom)}</option>`).join('')}</select><button class="btn principal" type="submit">${R('x2.cap_chercher')}</button></form>
        ${type ? (r.resultats.length ? tableau2([R('c.etablissement'), R('x2.libres'), R('x2.confirmees'), R('x2.fraicheur'), R('x2.prochaine'), R('x2.distance'), R('x2.temps')], r.resultats.map((x) => `<tr data-rg-etab="${x.id}"><th><span class="donnee">${e(x.nom)}</span><div class="note">${e(x.ville || '')} · <span class="badge">${R('x2.non_garantie')}</span></div></th>
          <td class="num"><b>${x.libres}</b></td><td class="num">${x.confirmees}</td><td><span class="badge rg-f-${x.fraicheur}">${R(`x2.fr.${x.fraicheur}`)}</span></td><td class="note">${x.prochaine_liberation ? h(x.prochaine_liberation) : '—'}</td>
          <td class="num">${x.distance_km == null ? '—' : R('x2.km', { n: x.distance_km })}</td><td class="num">${x.minutes_estimees == null ? '—' : R('x2.min', { n: x.minutes_estimees })}</td></tr>`)) : `<p class="note">${R('x2.cap_aucun')}</p>`) : ''}
        <p class="note">${e(r.note || '')}</p>`;
      z.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); etat.capType = z.querySelector('#rg-cap-type').value; capacite(etat.capType); };
    };
    const nominatif = async () => {
      const z = corps.querySelector('#rg-nsa-nom'); if (!z) return;
      if (o.nominatif === false) { z.innerHTML = `<p class="note">${R('nominatif_limite')}</p>`; return; }   // direction régionale : aucun accès nominatif
      const r = await apiF('GET', `/chrono/regional/nsa?niveau=${encodeURIComponent(niveau.niveau)}${niveau.id ? `&id=${niveau.id}` : ''}${niveau.code ? `&code=${encodeURIComponent(niveau.code)}` : ''}&page=${etat.page}`).catch(() => null);
      if (!r || !r.lignes.length) { z.innerHTML = `<p class="note">${R(r?.note === 'acces_nominatif_limite' ? 'nominatif_limite' : 'aucun')}</p>`; return; }
      z.innerHTML = `${tableau(['reference', 'etablissement', 'unite', 'nsa_depuis', 'duree', 'orientation', 'demande'], r.lignes.map((x) => `<tr><th class="num">${e(x.reference || '—')}</th><td>${e(x.hopital)}</td><td>${e(x.unite || '')} ${e(x.lit || '')}</td><td>${h(x.nsa_depuis)}</td><td>${R('jours', { n: x.jours })}</td><td>${x.nsa_orientation ? R(`orientation.${x.nsa_orientation}`) : '—'}</td><td class="note">${e(x.demande || R('sans_demande'))}</td></tr>`))}
        ${r.pages > 1 ? `<p class="chips">${Array.from({ length: r.pages }, (_, i) => `<button type="button" class="chip" data-rg-page="${i + 1}" aria-pressed="${i + 1 === r.page}">${i + 1}</button>`).join('')}</p>` : ''}`;
      z.querySelectorAll('[data-rg-page]').forEach((b) => { b.onclick = () => { etat.page = Number(b.dataset.rgPage); nominatif(); }; });
    };
    v.querySelectorAll('.rg-sections [data-rg-section]').forEach((b) => { b.onclick = () => { etat.section = b.dataset.rgSection; etat.filtre = null; dessiner(); }; });
    dessiner();
  }
  window.ArrimoChronoRegional = { afficher };
})();
