/* Identité et poste de la personne connectée (cahier « Espaces personnels », 30 nov. 2026) : même bandeau sur tous les Accueils,
   et « Nom · Fonction » dans la barre de chaque écran — on sait toujours qui fait quoi. Tout vient du compte réel (/api/moi/poste).
   Heure locale de l'établissement (fuseau saisi, position exacte ou pays), qui avance seule. */
(() => {
  const TXT = {
    fr: { bonjour: 'Bonjour, {nom}', departement: 'Département', unite: 'Unité', etage: 'Étage', zone: 'Zone', quart: 'Quart', en_cours: 'en cours', hors: 'hors quart',
      heure: 'Heure locale', non_defini: 'Poste non précisé : la direction peut le compléter (Administration › Personnel).' },
    en: { bonjour: 'Hello, {nom}', departement: 'Department', unite: 'Unit', etage: 'Floor', zone: 'Zone', quart: 'Shift', en_cours: 'on shift', hors: 'off shift',
      heure: 'Local time', non_defini: 'Position not specified: management can complete it (Administration › Staff).' },
  };
  const e = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const L = () => ((document.documentElement.lang || '').startsWith('en') ? 'en' : 'fr');
  const T = (k, p = {}) => String(TXT[L()][k] || k).replace(/\{(\w+)\}/g, (_, n) => p[n] ?? '');
  const cache = new Map();
  let minuteur = null;
  async function charger(o, force = false) {
    const cle = o.etablissement_id;
    if (!force && cache.has(cle) && Date.now() - cache.get(cle).t < 60000) return cache.get(cle).d;
    const d = await o.api('GET', `/moi/poste?etablissement_id=${cle}`);
    d.decalage = new Date(d.maintenant).getTime() - Date.now();   // heure du serveur, jamais celle du poste
    cache.set(cle, { t: Date.now(), d }); return d;
  }
  const heureLocale = (d) => new Date(Date.now() + (d.decalage || 0)).toLocaleString(L() === 'en' ? 'en-CA' : 'fr-CA',
    { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: d.fuseau });
  /** « Nom · Fonction » dans la barre (tous les écrans). */
  async function barre(o) {
    const z = document.getElementById('nom-utilisateur'); if (!z) return;
    try { const d = await charger(o); z.textContent = `${d.nom} · ${d.fonction}`; z.title = [d.fonction, d.etablissement.nom, d.departement, d.zone].filter(Boolean).join(' · '); } catch { /* barre inchangée */ }
  }
  /** Bandeau d'identité en tête d'un Accueil. extra : html ajouté à droite (ex. état de synchronisation). */
  async function bandeau(zone, o, extra = '') {
    if (!zone) return;
    let d; try { d = await charger(o); } catch { zone.innerHTML = ''; return; }
    const ini = String(d.nom || '?').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
    const puce = (k, v) => (v ? `<span class="id-puce"><span class="note">${T(k)}</span> ${e(v)}</span>` : '');
    const q = d.quart ? `<span class="id-puce${d.quart.en_cours ? ' ok' : ''}"><span class="note">${T('quart')}</span> ${e(d.quart.debut)} – ${e(d.quart.fin)} · ${T(d.quart.en_cours ? 'en_cours' : 'hors')}</span>` : '';
    const lieu = [puce('departement', d.departement), puce('unite', d.unite), puce('etage', d.etage), puce('zone', d.zone), q].join('');
    zone.innerHTML = `<section class="panneau-c id-bandeau" data-identite="${e(d.email)}"><div class="en-avatar" aria-hidden="true">${e(ini)}</div>
      <div class="id-texte"><h2>${e(T('bonjour', { nom: d.nom }))}</h2><p class="id-fonction"><b>${e(d.fonction)}</b> · ${e(d.etablissement.nom)}</p>
        ${lieu ? `<div class="id-puces">${lieu}</div>` : (d.poste_defini ? '' : `<p class="note">${T('non_defini')}</p>`)}</div>
      <div class="id-droite"><div class="id-heure" title="${e(d.fuseau)}"><span class="note">${T('heure')}</span> <b data-id-heure>${e(heureLocale(d))}</b></div>${extra}</div></section>`;
    clearInterval(minuteur);
    minuteur = setInterval(() => { const h = document.querySelector('[data-id-heure]'); if (!h) { clearInterval(minuteur); return; } h.textContent = heureLocale(d); }, 15000);
  }
  window.ArrimoIdentite = { charger, barre, bandeau, vider: () => cache.clear() };
})();
