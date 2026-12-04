/* Arrimo Passerelle (4 déc. 2026) : partenaire non connecté (hôpital, CLSC, agence…). Le jeton reste dans le fragment (#) : il n'est jamais
   envoyé dans l'adresse ni dans le référent ; il part dans l'en-tête X-Passerelle, avec le code à 6 chiffres reçu par un autre canal.
   Accès nominatif, limité à une demande, temporaire, révocable et journalisé ; 5 codes faux verrouillent l'accès. */
(() => {
  const TX = {
    fr: { titre: 'Accès partenaire', intro: 'Accès temporaire à une demande précise, ouvert pour vous par un établissement. Saisissez le code reçu séparément.', code: 'Code à 6 chiffres', ouvrir: 'Ouvrir',
      sans_jeton: 'Lien incomplet : ouvrez le lien complet reçu de l’établissement.', expire: 'Accès valable jusqu’au {h}', pour: 'Accès de {n} ({o})', infos: 'Informations', repondre: 'Répondre',
      contenu: 'Information (aucune donnée clinique)', heure: 'Heure réelle', retour: 'Retour prévu le', motif: 'Motif', date: 'Date prévue', envoyer: 'Envoyer', envoye: 'Réponse transmise à l’établissement.',
      liaison: 'Fiche de liaison', reponses: { arrivee_urgences: 'Arrivée aux urgences confirmée', hospitalisation: 'Hospitalisation confirmée', retour_annonce: 'Retour annoncé', information: 'Autre information',
        accepter: 'Accepter', refuser: 'Refuser', planifier: 'Planifier', realiser: 'Réalisée', non_realiser: 'Non réalisée' }, aucune: 'Consultation seulement.', fermer: 'Fermez cette page quand vous avez terminé.',
      champs: { reference: 'Référence', langue: 'Langue', accessibilite: 'Accessibilité', chambre: 'Chambre', prenom: 'Prénom', nom: 'Nom', date_naissance: 'Date de naissance' },
      etapes: { signale: 'Situation signalée', decision: 'Décision de transfert', fiche_liaison: 'Fiche de liaison', transport: 'Transport', depart: 'Départ', arrivee_urgences: 'Arrivée aux urgences', hospitalisation: 'Hospitalisation', suivi: 'Suivi', retour_annonce: 'Retour annoncé', retour_preparation: 'Préparation du retour', transport_retour: 'Transport de retour', arrivee_retour: 'Retour au milieu de vie', reprise_services: 'Reprise des services', cloture: 'Clôture' },
      niveaux: { confirme: 'confirmé', declare: 'déclaré', previsionnel: 'prévisionnel', inconnu: 'inconnu' },
      sources: { appel: 'appel', courriel: 'courriel', telecopie: 'télécopie', passerelle: 'Passerelle', arrimo: 'Arrimo', connect: 'Arrimo Connect', sur_place: 'sur place', autre: 'autre' } },
    en: { titre: 'Partner access', intro: 'Temporary access to a specific request, opened for you by a facility. Enter the code you received separately.', code: '6-digit code', ouvrir: 'Open',
      sans_jeton: 'Incomplete link: open the full link you received from the facility.', expire: 'Access valid until {h}', pour: 'Access for {n} ({o})', infos: 'Information', repondre: 'Respond',
      contenu: 'Information (no clinical data)', heure: 'Actual time', retour: 'Planned return', motif: 'Reason', date: 'Planned date', envoyer: 'Send', envoye: 'Response sent to the facility.',
      liaison: 'Liaison sheet', reponses: { arrivee_urgences: 'Arrival at ER confirmed', hospitalisation: 'Admission confirmed', retour_annonce: 'Return announced', information: 'Other information',
        accepter: 'Accept', refuser: 'Decline', planifier: 'Schedule', realiser: 'Done', non_realiser: 'Not done' }, aucune: 'Read-only.', fermer: 'Close this page when you are done.',
      champs: { reference: 'Reference', langue: 'Language', accessibilite: 'Accessibility', chambre: 'Room', prenom: 'First name', nom: 'Last name', date_naissance: 'Date of birth' },
      etapes: { signale: 'Situation reported', decision: 'Transfer decision', fiche_liaison: 'Liaison sheet', transport: 'Transport', depart: 'Departure', arrivee_urgences: 'Arrived at ER', hospitalisation: 'Admitted', suivi: 'Follow-up', retour_annonce: 'Return announced', retour_preparation: 'Return preparation', transport_retour: 'Return transport', arrivee_retour: 'Back at the home', reprise_services: 'Services resumed', cloture: 'Closed' },
      niveaux: { confirme: 'confirmed', declare: 'declared', previsionnel: 'forecast', inconnu: 'unknown' },
      sources: { appel: 'call', courriel: 'email', telecopie: 'fax', passerelle: 'Gateway', arrimo: 'Arrimo', connect: 'Arrimo Connect', sur_place: 'on site', autre: 'other' } },
  };
  let L = (navigator.language || 'fr').startsWith('en') ? 'en' : 'fr';
  const T = (k, p = {}) => String(k.split('.').reduce((o, c) => o?.[c], TX[L]) ?? k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const h = (iso) => (iso ? new Date(iso).toLocaleString(L === 'en' ? 'en-CA' : 'fr-CA', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
  const jeton = decodeURIComponent(location.hash.slice(1));
  history.replaceState(null, '', location.pathname);   // le jeton ne reste pas dans la barre d'adresse ni l'historique
  let code = '';
  const $ = (s) => document.querySelector(s);
  const appel = async (chemin, corps) => {
    const r = await fetch(`/api/passerelle/${chemin}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Passerelle': jeton, 'X-Langue': L }, body: JSON.stringify({ ...corps, code }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erreur || `Erreur ${r.status}`);
    return d;
  };
  function entete() { document.documentElement.lang = L === 'en' ? 'en-CA' : 'fr-CA'; $('#pa-titre').textContent = T('titre'); $('#pa-intro').textContent = T('intro'); }
  function formCode(msg) {
    entete();
    if (!jeton) { $('#pa-corps').innerHTML = `<p class="note">${e(T('sans_jeton'))}</p>`; return; }
    $('#pa-corps').innerHTML = `<form id="pa-f" class="panneau-c"><label class="lbl" for="pa-code">${e(T('code'))}</label><input id="pa-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required style="max-width:140px">
      <button class="btn pri" type="submit">${e(T('ouvrir'))}</button>${msg ? `<p class="note" role="alert">${e(msg)}</p>` : ''}</form>`;
    $('#pa-f').onsubmit = async (ev) => { ev.preventDefault(); code = $('#pa-code').value.trim(); try { afficher(await appel('ouvrir', {})); } catch (err) { code = ''; formCode(err.message); } };
    $('#pa-code').focus();
  }
  function afficher(d) {
    entete();
    const a = d.acces;
    const fl = d.fiche_liaison; const iv = d.intervention;
    $('#pa-corps').innerHTML = `<p class="note">${e(T('pour', { n: a.destinataire, o: a.organisation }))} · ${e(T('expire', { h: h(a.expire_le) }))}</p>
      <section class="panneau-c"><h2>${e(d.emetteur?.nom || '')}</h2>
        ${d.parcours ? `<p><b>${e(d.parcours.numero)}</b> · ${e(T(`etapes.${d.parcours.etape}`))}${d.parcours.retour_prevu_le ? ` · ${e(T('retour'))} ${h(d.parcours.retour_prevu_le)}` : ''}</p>` : ''}
        ${iv ? `<p><b>${e(iv.numero)}</b> · ${e(iv.titre)} · ${e(iv.statut.replace(/_/g, ' '))}${iv.prevue_le ? ` · ${h(iv.prevue_le)}` : ''}</p>${iv.consignes ? `<p>${e(iv.consignes)}</p>` : ''}` : ''}
        ${fl ? `<h3>${e(T('liaison'))}</h3><dl class="pa-fiche">${Object.entries(fl.resident || {}).filter(([, x]) => x != null && x !== '' && !(Array.isArray(x) && !x.length)).map(([k, x]) => `<dt>${e(T(`champs.${k}`))}</dt><dd>${e(k === 'date_naissance' ? String(x).slice(0, 10) : Array.isArray(x) ? x.join(', ') : String(x).slice(0, 60))}</dd>`).join('')}</dl>
          ${(fl.contacts || []).length ? `<ul>${fl.contacts.map((c) => `<li>${e([c.prenom, c.nom, c.relation, c.telephone].filter(Boolean).join(' · '))}</li>`).join('')}</ul>` : ''}
          <ul class="note">${(fl.avertissements || []).map((x) => `<li>${e(x)}</li>`).join('')}</ul>` : ''}
        ${(d.informations || []).length ? `<h3>${e(T('infos'))}</h3><ul>${d.informations.map((i) => `<li>${h(i.survenu_le)} · ${e(T(`etapes.${i.etape}`))} · <b>${e(T(`niveaux.${i.niveau}`))}</b> · ${e(T(`sources.${i.source}`))}${i.contenu ? ` : ${e(i.contenu)}` : ''}</li>`).join('')}</ul>` : ''}</section>
      <section class="panneau-c"><h3>${e(T('repondre'))}</h3>${d.reponses_possibles?.length ? `<form id="pa-r" class="pa-form">
        <select id="pa-rep" aria-label="${e(T('repondre'))}">${d.reponses_possibles.map((r) => `<option value="${e(r)}">${e(T(`reponses.${r}`))}</option>`).join('')}</select>
        <label class="lbl" for="pa-cont">${e(T('contenu'))}</label><textarea id="pa-cont" maxlength="500" rows="3"></textarea>
        <label class="lbl" for="pa-heure">${e(T('heure'))}</label><input id="pa-heure" type="datetime-local">
        <label class="lbl" for="pa-date">${e(d.parcours ? T('retour') : T('date'))}</label><input id="pa-date" type="datetime-local">
        ${d.motifs ? `<label class="lbl" for="pa-motif">${e(T('motif'))}</label><select id="pa-motif"><option value="">—</option>${d.motifs.map((m) => `<option>${e(m)}</option>`).join('')}</select>` : ''}
        <button class="btn pri" type="submit">${e(T('envoyer'))}</button></form>` : `<p class="note">${e(T('aucune'))}</p>`}<p class="note">${e(T('fermer'))}</p></section>`;
    const f = $('#pa-r');
    if (f) f.onsubmit = async (ev) => {
      ev.preventDefault();
      const iso = (x) => (x ? new Date(x).toISOString() : undefined);
      try {
        await appel('repondre', { reponse: $('#pa-rep').value, contenu: $('#pa-cont').value.trim() || undefined, survenu_le: iso($('#pa-heure').value),
          retour_prevu_le: d.parcours ? iso($('#pa-date').value) : undefined, prevue_le: d.parcours ? undefined : iso($('#pa-date').value), motif: $('#pa-motif')?.value || undefined });
        afficher({ ...(await appel('ouvrir', {})) }); alert(T('envoye'));
      } catch (err) { alert(err.message); }
    };
  }
  document.querySelectorAll('[data-pa-langue]').forEach((b) => { b.onclick = () => { L = b.dataset.paLangue; if (code) appel('ouvrir', {}).then(afficher).catch((err) => formCode(err.message)); else formCode(); }; });
  formCode();
})();
