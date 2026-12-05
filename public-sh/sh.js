/* Console SH : interface (français ; console interne de l'équipe SH). Aucun script en ligne : la politique de sécurité l'interdit. */
const F = window.ArrimoFormat;
const BASE_SH = new URL('.',document.currentScript.src).pathname.replace(/\/$/,'');
let langueUI = (() => { try { return localStorage.getItem('arrimo-sh-langue') === 'en' ? 'en' : 'fr'; } catch { return 'fr'; } })();
let L = langueUI === 'en' ? 'en-CA' : 'fr-CA';
const LEXIQUE_EN = (window.ARRIMO_SH_I18N || {}).en || {};
const LEXIQUE_FR = Object.fromEntries(Object.entries(LEXIQUE_EN).map(([fr,en])=>[en,fr]));
const traduireTexte = (texte) => langueUI==='en'?window.ArrimoShLocalisation.traduire(texte,'en'):LEXIQUE_FR[String(texte??'').trim()]||texte;
const textesOriginaux=new WeakMap();
function traduireNoeuds(racine = document) {
  const walker = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const ancien=textesOriginaux.get(n);
    const original=ancien&&n.nodeValue===ancien.traduit?ancien.original:n.nodeValue;
    const tr=langueUI==='en'?window.ArrimoShLocalisation.traduire(original,'en'):original;
    textesOriginaux.set(n,{original,traduit:tr});if(n.nodeValue!==tr)n.nodeValue=tr;
  }
  racine.querySelectorAll?.('[placeholder],[aria-label],[title]').forEach((el) => {
    for (const a of ['placeholder','aria-label','title']) if (el.hasAttribute(a)) el.setAttribute(a, traduireTexte(el.getAttribute(a)));
  });
}
function appliquerLangue(langue) {
  langueUI = langue === 'en' ? 'en' : 'fr'; L = langueUI === 'en' ? 'en-CA' : 'fr-CA';
  document.documentElement.lang = langueUI === 'en' ? 'en-CA' : 'fr-CA';
  const choix = $('#sh-langue'); if (choix) choix.value = langueUI;
  try { localStorage.setItem('arrimo-sh-langue', langueUI); } catch { /* préférence locale facultative */ }
  traduireNoeuds(document);
}
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icone = (nom) => `<svg class="ic" aria-hidden="true" focusable="false"><use href="icones.svg#i-${nom}"/></svg>`;
const pl = (modele, vars) => F.remplir(L, modele, vars);
const quand = (iso) => (iso ? new Date(iso).toLocaleString(L, { timeZone:etat.moi?.utilisateur?.fuseau_horaire||'America/Toronto',day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const jour = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(L, { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const lire = (k) => { try { return sessionStorage.getItem(BASE_SH?`${k}:${BASE_SH}`:k); } catch { return null; } };
const ecrire = (k, v) => { try { const cle=BASE_SH?`${k}:${BASE_SH}`:k;v == null ? sessionStorage.removeItem(cle) : sessionStorage.setItem(cle, v); } catch { /* stockage indisponible */ } };
appliquerLangue(langueUI);

const STATUTS = { prospect: 'Prospect', implantation: 'En implantation', actif: 'Actif', suspendu: 'Suspendu', retire: 'Retiré (créé par erreur)' };
const ENVS = { demo: 'Démonstration', demo_abc:'Démonstration ABC', recette: 'Recette', pilote:'Pilote', production: 'Production' };
const TYPES = { departements:'Départements',services: 'Services hospitaliers', unites: 'Unités', etages:'Étages et ailes', chambres: 'Chambres', lits: 'Lits', civieres: 'Civières de l’urgence', utilisateurs: 'Utilisateurs' };
const COLONNES = { departements:'departement;code;attributs_json;actif',services: 'service;code;departement;attributs_json;actif', unites: 'unite;type_unite;service;departement;attributs_json;actif', etages:'unite;etage;aile;attributs_json;actif', chambres: 'unite;chambre;etage;type_chambre;capacite;accessible;attributs_json;restrictions_json;statut_operationnel;actif', lits: 'unite;chambre;lit;isolement;pression_negative;ventilation;telemetrie;categorie;attributs_json;actif', civieres: 'civiere;categorie;unite;attributs_json;actif', utilisateurs: 'nom;courriel;role' };
const AIDE_TYPES = { departements:'Codes uniques à l’établissement. Importer avant les services.',services: 'Code stable et unique dans l’établissement. Importer les départements avant les services et unités.', unites: 'Type d’unité : SI, MED, CHIR, MAT ou leur nom. Service et département doivent déjà exister.', etages:'L’unité doit déjà exister. Étage et aile sont facultatifs selon l’organisation du site.', chambres: 'L’unité doit déjà exister. Étage facultatif; capacité déclarée distincte du nombre réel de lits.', lits: 'La chambre doit déjà exister. Équipement : oui ou non.',
  civieres: 'Catégorie : reguliere ou debordement. L’unité est facultative.', utilisateurs: 'Rôle : coordonnateur, entretien ou admin_etab. Chaque personne reçoit une invitation individuelle à usage unique.' };
const COLONNES_STRUCTURE = Object.fromEntries(Object.entries(COLONNES).filter(([k])=>k!=='utilisateurs'));
const TYPES_STRUCTURE = Object.keys(COLONNES_STRUCTURE);
/** Message d'une erreur d'import, à partir de son code (mêmes textes que l'administration d'Arrimo). */
const messageImport = (e) => {
  const modele = ((window.ARRIMO_I18N || {}).fr || {}).import?.e?.[e.code];
  return modele ? F.remplir(L, modele, { ...e.vars, colonne: e.colonne }) : e.code;
};
// Éléments cochés par la console elle-même
const AUTOMATIQUES = { module_active: 'suit le bouton Activer', formation_coordination: 'suit le parcours de formation', formation_entretien: 'suit le parcours de formation', formation_admin: 'suit le parcours de formation' };
const statutHTML = (s) => `<span class="etat-niveau s-${s}">${esc(STATUTS[s] || s)}</span>`;

const etat = { token: lire('sh-token'), moi: null, vue: 'hopitaux', hopital: null, filtres: { q: '', statut: '', environnement: '' }, imports: {}, jeton2fa: null };

/* ---------------- outils ---------------- */
function toast(msg, err) {
  const el = document.createElement('div');
  el.className = `toast${err ? ' err' : ''}`;
  el.textContent = traduireTexte(msg);
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), err ? 7000 : 4500);
}
async function api(methode, chemin, corps) {
  const r = await fetch(`${BASE_SH}/api${chemin}`, {
    method: methode,
    headers: { 'Content-Type': 'application/json','X-Langue':langueUI, ...(etat.token ? { Authorization: `Bearer ${etat.token}` } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  let data = null;
  try { data = await r.json(); } catch { /* réponse vide */ }
  if (r.status === 401 && etat.token) { deconnecter(); }
  if (!r.ok) throw new Error((data && data.erreur) || `Erreur ${r.status}.`);
  return data;
}
async function agir(bouton, fn, succes) {
  if (bouton) bouton.disabled = true;
  try {
    const r = await fn();
    if (succes) toast(typeof succes === 'function' ? succes(r) : succes);
    await afficher();
    return r;
  } catch (e) {
    toast(e.message, true);
    return null;
  } finally {
    if (bouton && bouton.isConnected) bouton.disabled = false;
  }
}
function modale(titre, corps, actions) {
  const m = $('#modale');
  m.innerHTML = `<div class="boite" role="dialog" aria-modal="true" aria-label="${esc(titre)}"><h3>${esc(titre)}</h3>${corps}<div class="actions"></div></div>`;
  const zone = $('.actions', m);
  actions.forEach((a) => {
    const b = document.createElement('button');
    b.className = `btn${a.pri ? ' pri' : ''}${a.dan ? ' dan' : ''}`;
    b.textContent = a.label;
    b.onclick = async () => {
      if (a.run) { b.disabled = true; const garder = await a.run(b); b.disabled = false; if (garder === false) return; }
      m.hidden = true;
    };
    zone.appendChild(b);
  });
  m.hidden = false;
  traduireNoeuds(m);
  ($('input, textarea', m) || zone.lastChild).focus();
}
$('#modale').addEventListener('click', (e) => { if (e.target.id === 'modale') e.target.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#modale').hidden = true; });
function telecharger(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function montrerSecret(titre, texte, explication) {
  modale(titre, `<p class="note">${esc(explication)}</p><div class="reponse num secret">${esc(texte)}</div>
    <p class="note">Affiché une seule fois : il n’est conservé nulle part en clair. Il devra être changé à la première connexion.</p>`,
  [{ label: 'Copier', run: async () => { try { await navigator.clipboard.writeText(texte); toast('Copié.'); } catch { toast('Copiez-le manuellement.', true); } return false; } }, { label: 'Fermer', pri: true }]);
}

/* ---------------- connexion ---------------- */
const FORMULAIRES = ['#f-connexion', '#f-2fa', '#f-mdp-temp', '#f-2fa-act', '#f-invitation', '#f-oubli', '#f-recuperation'];
function montrer(sel) {
  $('#ecran-app').hidden = true;
  $('#ecran-connexion').hidden = false;
  FORMULAIRES.forEach((f) => { $(f).hidden = f !== sel; });
  const champ = $(`${sel} input`);
  if (champ) champ.focus();
  traduireNoeuds($('#ecran-connexion'));
}
function erreurDans(id, msg) { const el = $(id); el.textContent = traduireTexte(msg || ''); el.hidden = !msg; }
function deconnecter() {
  etat.token = null; etat.moi = null; ecrire('sh-token', null);
  document.dispatchEvent(new Event('sh:session-reset'));
  ['#c-mdp', '#c-code', '#t-actuel', '#t-nouveau', '#t-confirme'].forEach((s) => { $(s).value = ''; });
  montrer('#f-connexion');
}
$('#f-connexion').onsubmit = async (e) => {
  e.preventDefault();
  erreurDans('#c-erreur');
  try {
    const r = await api('POST', '/connexion', { email: $('#c-email').value, mot_de_passe: $('#c-mdp').value });
    $('#c-mdp').value = '';
    if (r.etape === '2fa') { etat.jeton2fa = r.jeton; montrer('#f-2fa'); return; }
    ouvrir(r.token);
  } catch (err) { erreurDans('#c-erreur', err.message); }
};
$('#f-invitation').onsubmit = async (e) => {
  e.preventDefault(); erreurDans('#i-erreur');
  if ($('#i-nouveau').value !== $('#i-confirme').value) { erreurDans('#i-erreur', 'Les deux mots de passe sont différents.'); return; }
  try {
    await api('POST', '/invitations/consommer', { jeton: new URLSearchParams(location.hash.slice(1)).get('invitation'), nouveau: $('#i-nouveau').value });
    history.replaceState(null, '', location.pathname + location.search); $('#i-nouveau').value = ''; $('#i-confirme').value = '';
    toast('Accès activé. Connectez-vous et configurez la double authentification.'); montrer('#f-connexion');
  } catch (err) { erreurDans('#i-erreur', err.message); }
};
$('#f-2fa').onsubmit = async (e) => {
  e.preventDefault();
  erreurDans('#c-erreur-2fa');
  try {
    const r = await api('POST', '/connexion/2fa', { jeton: etat.jeton2fa, code: $('#c-code').value });
    $('#c-code').value = '';
    ouvrir(r.token);
  } catch (err) { erreurDans('#c-erreur-2fa', err.message); }
};
$('#b-retour').onclick = () => montrer('#f-connexion');
$('#f-mdp-temp').onsubmit = async (e) => {
  e.preventDefault();
  erreurDans('#t-erreur');
  if ($('#t-nouveau').value !== $('#t-confirme').value) { erreurDans('#t-erreur', 'Les deux mots de passe sont différents.'); return; }
  try {
    await api('PUT', '/moi/mot-de-passe', { actuel: $('#t-actuel').value, nouveau: $('#t-nouveau').value });
    ['#t-actuel', '#t-nouveau', '#t-confirme'].forEach((s) => { $(s).value = ''; });
    toast('Mot de passe enregistré.');
    demarrer();
  } catch (err) { erreurDans('#t-erreur', err.message); }
};
$('#b-2fa-prep').onclick = async () => {
  try {
    const r = await api('POST', '/moi/2fa/preparer');
    $('#zone-2fa').innerHTML = `<ol class="note etapes-2fa"><li>Ouvrez l’application et ajoutez un compte.</li><li>Scannez ce code QR (ou entrez la clé).</li><li>Entrez le code à 6 chiffres affiché.</li></ol>
      <div class="qr">${r.qr_svg}</div>
      <p class="note">Clé : <span class="num secret">${esc(r.secret)}</span></p>
      <label for="a-code">Code à 6 chiffres</label><input id="a-code" inputmode="numeric" maxlength="7" autocomplete="one-time-code">
      <button class="btn pri large" type="button" id="b-2fa-ok">Activer</button>`;
    traduireNoeuds($('#zone-2fa'));
    $('#a-code').focus();
    $('#b-2fa-ok').onclick = async () => {
      erreurDans('#a-erreur');
      try { await api('POST', '/moi/2fa/activer', { code: $('#a-code').value }); toast('Double authentification activée.'); demarrer(); } catch (err) { erreurDans('#a-erreur', err.message); }
    };
  } catch (err) { erreurDans('#a-erreur', err.message); }
};
$('#b-theme').onclick = () => { const ordre=['clair','sombre','automatique']; const m=etat.moi?.utilisateur?.apparence||'automatique'; choisirApparence(ordre[(ordre.indexOf(m)+1)%ordre.length]); };
$('#b-deconnexion').onclick = async () => { try { await api('POST', '/deconnexion'); } catch { /* déjà fermée */ } deconnecter(); };

/** Apparence : appliquée immédiatement, enregistrée sur le compte, retrouvée à la reconnexion. */
async function choisirApparence(choix){
  const u=etat.moi?.utilisateur;if(!u)return;
  let lieu;if(choix==='soleil'){lieu=await window.ArrimoApparence.localiser();if(!lieu)toast('Position refusée ou indisponible : la préférence du système s’applique.',true);}
  const avant=u.apparence||'automatique';
  window.ArrimoApparence?.definir(choix,lieu===undefined?{}:{lieu});majBoutonTheme(choix);
  try{const r=await api('PUT','/moi/apparence',{apparence:choix});u.apparence=r.apparence;window.ArrimoApparence?.definir(r.apparence,lieu===undefined?{}:{lieu});majBoutonTheme(r.apparence);toast('Apparence enregistrée.');}
  catch(err){window.ArrimoApparence?.definir(avant);majBoutonTheme(avant);toast(err.message,true);}
}
const LIBELLES_APPARENCE={clair:'Clair',sombre:'Sombre',automatique:'Automatique (système)',soleil:'Selon le soleil'};
function majBoutonTheme(m){const b=$('#b-theme');if(!b)return;const l=`${traduireTexte('Changer le thème')} · ${traduireTexte(LIBELLES_APPARENCE[m]||LIBELLES_APPARENCE.automatique)}`;b.setAttribute('aria-label',l);b.title=l;}
function ouvrir(token) { etat.token = token; ecrire('sh-token', token); demarrer(); }
async function demarrer() {
  try { etat.moi = await api('GET', '/moi'); } catch { deconnecter(); return; }
  for (const e of etat.moi.environnements || []) ENVS[e.code] = e.nom;
  const u = etat.moi.utilisateur;
  appliquerLangue(u.langue || langueUI);
  window.ArrimoApparence?.definir(u.apparence || 'automatique'); majBoutonTheme(u.apparence || 'automatique');
  if (u.mdp_temporaire) { montrer('#f-mdp-temp'); return; }
  if (!u.totp_actif) { montrer('#f-2fa-act'); return; }
  $('#ecran-connexion').hidden = true;
  $('#ecran-app').hidden = false;
  $('#nom-utilisateur').textContent = u.nom;
  reglerOnglets();
  afficher();
}

/* ---------------- navigation ---------------- */
document.querySelectorAll('#onglets button').forEach((b) => { b.onclick = () => { etat.vue = b.dataset.v; etat.hopital = null; etat.projet = null; afficher(); }; });
// Rendus en série : un clic pendant un rendu lent ne peut plus être écrasé par la vue précédente.
let fileRendu = Promise.resolve(), derniereDemande = 0;
function afficher() {
  const n = ++derniereDemande;
  fileRendu = fileRendu.then(() => (n === derniereDemande ? afficherVue() : null)).catch((e) => toast(e.message, true));
  return fileRendu;
}
async function afficherVue() {
  if (!etat.moi) return;
  document.querySelectorAll('#onglets button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === etat.vue)));
  const v = $('#contenu');
  try {
    if (etat.vue === 'accueil') await vueAccueil(v);
    else if (etat.vue === 'crm') await vueCRM(v);
    else if (etat.vue === 'demandes') await vueDemandes(v);
    else if (etat.vue === 'contrats') await vueContrats(v);
    else if (etat.vue === 'projets') await vueProjets(v);
    else if (etat.vue === 'taches') await vueTaches(v);
    else if (etat.vue === 'support') await vueSupport(v);
    else if (etat.vue === 'facturation') await vueFacturation(v);
    else if (etat.vue === 'calendrier') await vueCalendrier(v);
    else if (etat.vue === 'documents') await vueDocuments(v);
    else if (etat.vue === 'hebergement') await vueHebergement(v);
    else if (etat.vue === 'integrations') await vueIntegrations(v);
    else if (etat.vue === 'rapports') await vueRapports(v);
    else if (etat.vue === 'hopitaux') { if (etat.hopital) { await vueHopital(v); await completerHopital(v, { id: etat.hopital, relie: true }); } else await vueHopitaux(v); }
    else if (etat.vue === 'journal') await vueJournal(v);
    else if (etat.vue === 'equipe') { await vueEquipe(v); await completerEquipe(v); }
    else if (etat.vue === 'parametres') await vueParametres(v);
    else await vueCompte(v);
  } catch (e) { toast(e.message, true); }
  traduireNoeuds(v);
  if (etat.vue !== 'demandes' && ['administration', 'commercial'].includes(etat.moi.utilisateur.role) && typeof majCompteurDemandes === 'function') majCompteurDemandes();
  document.body.dataset.pret = '1';
  document.body.dataset.rendus = String(Number(document.body.dataset.rendus || 0) + 1);   // repère pour les tests d'interface
  if(typeof rafraichirPresence==='function')void rafraichirPresence();
}

$('#sh-langue').onchange = async () => {
  appliquerLangue($('#sh-langue').value);
  if (etat.token && etat.moi?.utilisateur?.totp_actif && !etat.moi.utilisateur.mdp_temporaire) {
    try { await api('PUT', '/moi/langue', { langue: langueUI }); if (etat.moi) etat.moi.utilisateur.langue = langueUI; }
    catch (e) { toast(e.message, true); }
  }
  traduireNoeuds(document);
  if (etat.moi && !$('#ecran-app').hidden) await afficher();
};

/* ---------------- hôpitaux ---------------- */
const champ = (id, libelle, valeur, attrs = '') => `<div class="champ"><label class="lbl" for="${id}">${esc(libelle)}</label><input id="${id}" value="${esc(valeur ?? '')}" autocomplete="off" ${attrs}></div>`;
const choixEnv = (id, choisi, verrou) => `<div class="champ"><label class="lbl" for="${id}">Environnement</label><select id="${id}"${verrou ? ' disabled' : ''}>
  ${Object.entries(ENVS).map(([k, n]) => `<option value="${k}"${k === choisi ? ' selected' : ''}>${esc(n)}${etat.moi.environnements.some((e) => e.code === k) ? '' : ' (non relié)'}</option>`).join('')}</select></div>`;
const nb = (n) => F.nombre(L, n, 6);
/* Type d'établissement : premier choix du formulaire ; seuls les types opérationnels sont sélectionnables. */
const TYPES_ETAB = [['hopital', 'Hôpital', true], ['chsld', 'CHSLD', true], ['maison_aines', 'Maison des aînés', false], ['rpa', 'Résidence privée pour aînés (RPA)', false], ['ressource_intermediaire', 'Ressource intermédiaire', false]];
const libelleType = (t) => (TYPES_ETAB.find((x) => x[0] === t) || [, 'Hôpital'])[1];
const STATUT_MODULE = { inclus: 'Inclus', disponible: 'Disponible', a_venir: 'À venir', etude: 'À l’étude' };
const CATEGORIE_MODULE = { commun: 'Modules communs', hopital: 'Modules hospitaliers', chsld: 'Modules CHSLD', secours: 'Profils de l’organisation de secours (activés un par un)', optionnel: 'Modules optionnels' };
/** Modules proposés pour le type : inclus (cochés, figés), disponibles (cochables), à venir ou à l'étude (non cochables). */
async function afficherModulesType(type, zone) {
  zone.innerHTML = '<p class="note">Chargement des modules…</p>';
  try {
    const r = await api('GET', `/catalogue-modules?type=${encodeURIComponent(type)}`);
    // Le catalogue est déjà filtré par type : chaque groupe présent est affiché (organisation de secours : ses profils)
    const groupes = ['commun', 'hopital', 'chsld', 'secours', 'optionnel'];
    zone.innerHTML = groupes.map((g) => { const ms = r.modules.filter((m) => m.categorie === g); if (!ms.length) return '';
      return `<fieldset class="modules-type"><legend>${esc(CATEGORIE_MODULE[g])}</legend>${ms.map((m) => `<label class="case module-${m.statut}">
        <input type="checkbox" data-module="${esc(m.code)}"${m.statut === 'inclus' || (m.statut === 'disponible' && m.categorie !== 'optionnel') ? ' checked' : ''}${m.statut === 'disponible' ? '' : ' disabled'}>
        <span>${esc(m.nom)} <span class="badge">${esc(STATUT_MODULE[m.statut])}</span>${m.dependances?.length ? ` <span class="note">requiert : ${esc(m.dependances.join(', '))}</span>` : ''}${m.note ? ` <span class="note">· ${esc(m.note)}</span>` : ''}</span></label>`).join('')}</fieldset>`; }).join('');
  } catch (e) { zone.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; }
}
/* Connexions des logiciels externes, client par client : activées ici, secrets remis au contact technique (jamais affichés). */
const GENRES_CONNEXION = { adt: 'Événements ADT (JSON)', hl7v2: 'HL7 v2 (ADT, sur HTTPS)', fhir: 'FHIR R4 (lecture de ses données)', connect: 'Client API Arrimo Connect v1', webhook: 'Webhooks signés (sortants)' };
const SECOURS_SH = ['ccs', 'entreprise_ambulanciere', 'urgences_sante', 'premiers_repondants'];
async function afficherConnexions(h) {
  const z = $('#zone-connexions'); if (!z) return;
  let d;
  try { d = await api('GET', `/hopitaux/${h.id}/connexions`); } catch (e) { z.innerHTML = `<p class="erreur">${esc(e.message)}</p>`; return; }
  const genres = SECOURS_SH.includes(h.type_etablissement) ? ['connect', 'webhook'] : ['adt', 'hl7v2', 'fhir', 'webhook'];
  const ligne = (c) => `<tr><td>${esc(c.nom)}</td><td>${esc(c.genre === 'connecteur' ? (c.portees || []).map((x) => GENRES_CONNEXION[x]).join(', ') : GENRES_CONNEXION[c.genre])}${c.url ? `<br><span class="note">${esc(c.url)}</span>` : ''}</td>
    <td>${c.actif ? 'Active' : 'Désactivée'}${c.abandonnees ? ` · ${nb(c.abandonnees)} ${c.abandonnees > 1 ? 'envois abandonnés' : 'envoi abandonné'}` : ''}</td><td class="note">${c.derniere_activite ? esc(new Date(c.derniere_activite).toLocaleString('fr-CA')) : '—'}</td>
    <td>${c.actif ? `<button class="btn" data-cx-revoquer="${esc(c.genre)}" data-id="${c.id}">Désactiver</button>` : ''}</td></tr>`;
  z.innerHTML = `<p class="note">Droits limités aux données de ce client. Clés et secrets générés sur le serveur et remis une seule fois au contact technique par un lien de 24 h : jamais affichés ici. Aucun port ouvert (HTTPS seulement).</p>
    <div class="tableau"><table><thead><tr><th>Nom</th><th>Type</th><th>État</th><th>Dernière activité</th><th></th></tr></thead><tbody>${d.connexions.map(ligne).join('') || '<tr><td colspan="5" class="note">Aucune connexion.</td></tr>'}</tbody></table></div>
    <div class="grille-form" style="margin-top:10px">
      <label>Type<select id="cx-genre">${genres.map((g) => `<option value="${g}">${esc(GENRES_CONNEXION[g])}</option>`).join('')}</select></label>
      <label>Nom<input id="cx-nom" maxlength="100" placeholder="Ex. moteur d’interface"></label>
      <label>Courriel du contact technique<input id="cx-courriel" type="email" value="${esc(h.contact_courriel || '')}"></label>
      <label>Adresse HTTPS (webhook)<input id="cx-url" placeholder="https://"></label>
    </div><button class="btn pri" id="b-cx-activer">Activer la connexion</button>`;
  $('#b-cx-activer').onclick = (ev) => agir(ev.currentTarget, async () => {
    const r = await api('POST', `/hopitaux/${h.id}/connexions`, { genre: $('#cx-genre').value, nom: $('#cx-nom').value, courriel_technique: $('#cx-courriel').value, url: $('#cx-url').value || undefined });
    afficherConnexions(h);
    return r;
  }, (r) => (r && r.remise && r.remise.envoyee ? `Connexion activée : lien unique envoyé à ${r.remise.destinataire} (24 h).` : 'Connexion activée, mais le courriel n’est pas configuré dans cet environnement : lien non envoyé.'));
  z.querySelectorAll('[data-cx-revoquer]').forEach((b) => { b.onclick = () => agir(b, async () => { await api('POST', `/hopitaux/${h.id}/connexions/${b.dataset.cxRevoquer}/${b.dataset.id}/revoquer`, {}); afficherConnexions(h); }, 'Connexion désactivée.'); });
}
/* Types locaux du pays saisi, limités au type choisi sur la fiche. */
async function afficherTypesLocaux() {
  const zone = $('#h-type-local'); if (!zone) return;
  const pays = $('#h-pays').value.trim().toUpperCase(); const actuel = zone.value || zone.dataset.actuel;
  const types = /^[A-Z]{2}$/.test(pays) ? await api('GET', `/types-locaux?pays=${encodeURIComponent(pays)}`).catch(() => []) : [];
  const proposes = types.filter((t) => t.modele === $('#h-type').value && (t.actif || String(t.id) === actuel));
  zone.innerHTML = `<option value="">Aucun</option>${proposes.map((t) => `<option value="${t.id}">${esc(t.nom)}</option>`).join('')}`;
  zone.value = proposes.some((t) => String(t.id) === actuel) ? actuel : '';
}
const lireModulesType = () => Object.fromEntries([...document.querySelectorAll('#h-modules [data-module]:not(:disabled)')].map((c) => [c.dataset.module, c.checked]));
function formHopital(h = {}) {
  const verrou = !!h.relie;
  const type = h.type_etablissement || 'hopital';
  return `<fieldset class="type-etab"><legend>1. Type d’établissement</legend><div class="ligne"><div class="champ"><label class="lbl" for="h-type">Type d’établissement</label>
      <select id="h-type"${verrou ? ' disabled' : ''}>${TYPES_ETAB.map(([c, n, ok]) => `<option value="${c}"${c === type ? ' selected' : ''}${ok ? '' : ' disabled'}>${esc(n)}${ok ? '' : ' (à venir)'}</option>`).join('')}</select></div>
      <div class="champ"><label class="lbl" for="h-type-local">Nom du type dans ce pays (facultatif)</label><select id="h-type-local" data-actuel="${esc(h.type_local_id ?? '')}"><option value="">Aucun</option></select></div></div>
      <p class="note">Hôpital et CHSLD sont opérationnels. Maison des aînés, RPA et Ressource intermédiaire sont prévus : ils seront activables après le développement et les tests de leurs parcours.</p>
      ${h.id ? '' : '<div id="h-modules" class="modules-proposes"></div>'}</fieldset>
    <fieldset><legend>2. Identité et environnement</legend>
    <div class="ligne">${champ('h-nom', 'Nom de l’établissement', h.nom)}${champ('h-code', 'Code d’établissement', h.code_etab, `placeholder="HOP-A"${verrou ? ' disabled' : ''}`)}${choixEnv('h-env', h.environnement || 'recette', verrou)}</div>
    <div class="ligne">${champ('h-raison', 'Raison sociale', h.raison_sociale)}${champ('h-legal', 'Identifiant légal', h.identifiant_legal)}${champ('h-pays', 'Pays (ISO)', h.pays_code || 'CA', `maxlength="2"${h.relie?' disabled':''}`)}</div>
    ${h.relie?'<p class="note">Le pays suit l’établissement relié.</p>':''}
    <div class="ligne">${champ('h-adresse', 'Adresse', h.adresse)}${champ('h-ville', 'Ville', h.ville)}</div>
    <div class="ligne">${champ('h-region', 'Province / région', h.region)}${champ('h-tz', 'Fuseau horaire', h.fuseau_horaire || 'America/Toronto')}${champ('h-prevus', 'Utilisateurs prévus', h.utilisateurs_prevus ?? 0, 'type="number" min="0"')}${champ('h-autorises', 'Utilisateurs autorisés', h.utilisateurs_autorises ?? 0, 'type="number" min="0"')}</div>
    <div class="ligne">${champ('h-lat', 'Latitude', h.latitude == null ? '' : nb(h.latitude), `inputmode="decimal" placeholder="${nb(45.4)}"`)}${champ('h-lon', 'Longitude', h.longitude == null ? '' : nb(h.longitude), `inputmode="decimal" placeholder="${nb(-71.89)}"`)}
      ${champ('h-sd', 'Lien propre (sous-domaine)', h.sous_domaine, 'placeholder="hopital-x"')}</div>
    </fieldset><div class="ligne">${champ('h-cnom', 'Contact : nom', h.contact_nom)}${champ('h-ccourriel', 'Contact : courriel', h.contact_courriel, 'type="email"')}${champ('h-ctel', 'Contact : téléphone', h.contact_telephone, 'type="tel"')}</div>`;
}
const lireFormHopital = () => ({
  ...($('#h-type-local') ? { type_local_id: $('#h-type-local').value ? Number($('#h-type-local').value) : null } : {}),
  type_etablissement: $('#h-type').value, ...($('#h-modules') ? { modules: lireModulesType() } : {}),
  nom: $('#h-nom').value, code_etab: $('#h-code').value, environnement: $('#h-env').value, adresse: $('#h-adresse').value, ville: $('#h-ville').value,
  raison_sociale: $('#h-raison').value, identifiant_legal: $('#h-legal').value, pays_code: $('#h-pays').value, region: $('#h-region').value,
  fuseau_horaire: $('#h-tz').value, utilisateurs_prevus: Number($('#h-prevus').value), utilisateurs_autorises: Number($('#h-autorises').value),
  latitude: $('#h-lat').value, longitude: $('#h-lon').value, sous_domaine: $('#h-sd').value,
  contact_nom: $('#h-cnom').value, contact_courriel: $('#h-ccourriel').value, contact_telephone: $('#h-ctel').value,
});
function etapeCourte(h) {
  if (!h.etape_en_cours) return 'Toutes les étapes terminées';
  const e = etat.moi.etapes.find((x) => x.rang === h.etape_en_cours);
  const g = { contrat: 1, configuration: 1, import: 2, tests: 4, formation: 5, golive: 6, production: 6 }[e?.code] || 1;
  return `${g}/6 · ${e ? e.nom : ''}`;
}

function friseSixEtapes(h) {
  const groupes = h.assistant_etapes || [];
  return `<ol class="frise">${groupes.map((g) => {
    const es = h.etapes.filter((e) => g.etapes.includes(e.code));
    const total = es.reduce((n,e) => n + e.verifications.length, 0);
    const faits = es.reduce((n,e) => n + e.verifications.filter((x) => x.faite).length, 0);
    const fini = total > 0 ? faits === total : g.code === 'acces_modules' && (h.modules || []).some((m) => m.licence === 'souscrit');
    const actuel = !fini && (es.some((e) => e.verifications.some((x) => !x.faite)) || g.code === 'acces_modules');
    const nbModules=(h.modules||[]).filter((m)=>m.licence==='souscrit').length;
    return `<li class="${fini ? 'fait' : actuel ? 'en-cours' : ''}"><a href="${g.code === 'structure' ? '#imports' : g.code === 'formation' ? '#formation' : g.code === 'activation' ? '#golive' : g.code === 'acces_modules' ? '#modules' : '#fiche'}"><span class="rond">${fini ? icone('check') : g.rang}</span><span>${esc(g.nom)}</span><span class="note">${total ? `${faits}/${total}` : esc(pl('{n|aucun module|# module|# modules}', {n:nbModules}))}</span></a></li>`;
  }).join('')}</ol>`;
}

async function configurationOperationnelle(h) {
  const config = await api('GET', `/hopitaux/${h.id}/configuration-operationnelle`).catch((e) => { toast(e.message, true); return null; });
  if (!config || etat.hopital !== h.id) return;
  // Cases construites depuis les drapeaux réellement exposés par l'environnement (compatibilité entre versions)
  const libelles = { urgence: 'Urgences et civières', nsa: 'NSA', nettoyage: 'Nettoyage', national: 'Vue nationale', liaison_chsld: 'Liaison CHSLD (arrivées, accueil, retours)' };
  const noms = Object.fromEntries((config.modules_modifiables || ['urgence', 'nsa', 'nettoyage', 'national']).map((k) => [k, libelles[k] || k]));
  const actives = new Set(config.specialites.map((s) => s.code));
  modale('Configuration hospitalière Arrimo', `<p>${esc(h.nom)} · ${esc(ENVS[h.environnement])}</p>
    <label class="lbl" for="co-vocation">Vocation</label><select id="co-vocation">${[['general','Hôpital général'],['pediatrique','Hôpital pédiatrique'],['specialise','Établissement spécialisé']].map(([k, nom]) => `<option value="${k}"${config.vocation === k ? ' selected' : ''}>${nom}</option>`).join('')}</select>
    <div class="pile">${Object.entries(noms).map(([k, nom]) => `<label><input type="checkbox" data-co-module="${k}"${config.modules?.[k] !== false ? ' checked' : ''}> ${nom}</label>`).join('')}</div>
    <p class="note">Désactiver un module masque son accès et conserve ses données. Les licences ERP restent gérées dans leur catalogue.</p>
    <h4>Catalogue des spécialités</h4><p class="note">Ajouter une spécialité la rend configurable ; cela ne crée aucun lit ni capacité. Le catalogue est partagé par les établissements de la même configuration.</p>
    <div class="pile">${config.catalogue.map((s) => `<div class="ligne"><span>${esc(s.nom)} · ${esc(s.groupe_age)}</span>${actives.has(s.code) ? '<span class="note">Disponible</span>' : `<button class="btn" data-co-specialite="${esc(s.code)}">Ajouter au catalogue</button>`}</div>`).join('')}</div>
    <h4>Référentiel de priorités approuvé</h4>${config.referentiel_priorites ? `<p class="note">Version ${config.referentiel_priorites.revision} · ${esc(config.referentiel_priorites.approuve_le)}</p><ul>${config.referentiel_priorites.categories.map((p) => `<li>${p.rang} · ${esc(p.libelle)}</li>`).join('')}</ul>` : '<p class="note">Aucun référentiel approuvé dans Arrimo.</p>'}
    <p class="note">Les référentiels de priorité et leurs habilitations sont validés dans Arrimo par les professionnels concernés ; aucune priorité patient n’est attribuée depuis cette fenêtre.</p>`,
  [{ label: 'Annuler' }, { label: 'Publier la configuration', pri: true, run: async () => {
    if (etat.hopital !== h.id) { toast('L’établissement sélectionné a changé. Rechargez la fiche.', true); return false; }
    const modules = Object.fromEntries([...document.querySelectorAll('[data-co-module]')].map((x) => [x.dataset.coModule, x.checked]));
    return (await agir(null, () => api('PUT', `/hopitaux/${h.id}/configuration-operationnelle`, { modules, vocation: $('#co-vocation').value, version: config.version }), 'Configuration hospitalière publiée.')) !== null || false;
  } }]);
  $('#modale').querySelectorAll('[data-co-specialite]').forEach((b) => { b.onclick = () => {
    const sp = config.catalogue.find((s) => s.code === b.dataset.coSpecialite);
    modale('Ajouter une spécialité au catalogue', `<p>${esc(sp.nom)} · ${esc(h.nom)}</p><p class="note">Cette modification concerne le catalogue partagé de cette configuration. Elle ne modifie aucune occupation.</p>`,
      [{ label: 'Annuler' }, { label: 'Confirmer', pri: true, run: async () => (await agir(null, () => api('POST', `/hopitaux/${h.id}/specialites`, { specialite: sp.code }), 'Spécialité ajoutée au catalogue.')) !== null || false }]);
  }; });
}

/* Architecture modulaire (27 nov. 2026) : offre commerciale, puis modules et sous-modules du registre universel. Une offre coche les licences
   compatibles (enregistrées comme le catalogue) ; un sous-module décoché disparaît des menus, cartes, filtres et routes de l'établissement. */
async function architectureModules(h, v) {
  const zone = $('#modules', v); if (!zone || !h.relie || etat.moi.utilisateur.role !== 'administration' || !window.ArrimoRegistre) return;
  const r = await api('GET', `/hopitaux/${h.id}/sous-modules`).catch(() => null); if (!r || !r.famille) return; r.offres = r.famille === 'secours' ? [] : r.offres;
  const off = new Set(r.desactives);
  const ligne = (cle, nom, niveau) => `<label class="case" style="margin-left:${niveau * 18}px"><input type="checkbox" data-sm="${esc(cle)}"${off.has(cle) ? '' : ' checked'}> ${esc(nom)}</label>`;
  zone.insertAdjacentHTML('beforeend', `<details class="architecture-modules" open><summary><b>Architecture des modules (registre universel)</b></summary>
    <p class="note">Quatre conditions : type d’établissement, licence, rôle de l’utilisateur, accès aux données. Désactiver un module rend ses sous-modules inaccessibles, sans supprimer de données ; la réactivation les restaure.</p>
    <div class="ligne"><label class="lbl" for="am-offre">Offre commerciale</label><select id="am-offre"><option value="">—</option>${r.offres.map((o) => `<option value="${esc(o.id)}">${esc(o.fr)}</option>`).join('')}</select>
      <button class="btn" type="button" id="am-appliquer-offre">Appliquer l’offre aux licences</button></div><p class="note" id="am-besoins"></p>
    <div class="pile">${r.nav.map((m) => ligne(m.id, m.fr, 0) + (m.sous || []).map((x) => ligne(`${m.id}.${x.id}`, x.fr, 1)).join('')).join('')}</div>
    ${r.famille === 'secours' ? `<div class="ligne"><label class="lbl" for="am-vig">Vigilance (min)</label><input id="am-vig" type="number" min="1" max="600" value="${r.seuils?.vigilance_min ?? 20}" style="max-width:90px">
      <label class="lbl" for="am-esc">Escalade (min)</label><input id="am-esc" type="number" min="2" max="1440" value="${r.seuils?.escalade_min ?? 30}" style="max-width:90px"></div>
      <p class="note">Seuils d’immobilisation indicatifs (défaut démo 20 / 30 min) : ils alertent le CCS, jamais une réorientation automatique ; ce ne sont pas des normes cliniques.</p>` : ''}
    <p class="note">Services techniques internes, toujours présents : ${r.services_techniques.map((x) => esc(x.fr)).join(' · ')}.</p>
    <button class="btn pri" type="button" id="am-enregistrer">Enregistrer les modules et sous-modules</button></details>
    ${r.famille !== 'secours' && r.heure ? `<details class="architecture-modules" open><summary><b>Heure locale et seuils Chrono</b></summary>
      <p class="note">Heure appliquée : <b>${esc(r.heure.fuseau)}</b> · ${r.heure.fuseau_saisi ? 'saisie ici' : r.heure.fuseau_auto ? `déduite de la position exacte (${esc(r.heure.fuseau_auto)})` : 'fuseau du pays'}. Laissez vide pour l’heure automatique selon la position.</p>
      <div class="ligne"><label class="lbl" for="hs-fuseau">Fuseau horaire</label><input id="hs-fuseau" maxlength="60" autocomplete="off" placeholder="automatique" value="${esc(r.heure.fuseau_saisi || '')}" style="max-width:240px"></div>
      <div class="ligne">${[['nettoyage', 'Nettoyage'], ['verification', 'Vérification'], ['preparation', 'Préparation'], ['tache', 'Tâche']].map(([k, l]) => `<label class="lbl" for="hs-${k}">${l} (min)</label><input id="hs-${k}" type="number" min="1" max="1440" value="${r.heure.seuils_operations?.[k] ?? ''}" placeholder="pays" style="max-width:90px">`).join('')}</div>
      <p class="note">Seuils au-delà desquels Chrono et OG signalent un dépassement ; vide = valeur du profil de pays. Ce ne sont pas des normes cliniques.</p>
      <button class="btn pri" type="button" id="hs-enregistrer">Enregistrer l’heure et les seuils</button></details>` : ''}`);
  // Territoire (cahier n° 3, 2 déc. 2026) : région, groupe et activation de Chrono régional / provincial ; vues agrégées seulement
  if (r.famille !== 'secours') {
    const tr = await api('GET', `/hopitaux/${h.id}/territoire`).catch(() => null);
    if (tr) {
      zone.insertAdjacentHTML('beforeend', `<details class="architecture-modules"><summary><b>Territoire et Chrono régional</b></summary>
        <p class="note">La région et le groupe donnent accès à des vues AGRÉGÉES de Chrono régional ; jamais à des données nominatives d’autres établissements.</p>
        <div class="ligne"><label class="lbl" for="tr-region">Région sanitaire</label><select id="tr-region"><option value="">—</option>${tr.regions.map((x) => `<option value="${esc(x.code)}"${x.code === tr.region_code ? ' selected' : ''}>${esc(x.code)} · ${esc(x.nom)}${x.chrono_regional ? ' (Chrono régional actif)' : ''}</option>`).join('')}</select></div>
        <div class="ligne"><label class="lbl" for="tr-groupe">Groupe (code)</label><input id="tr-groupe" maxlength="20" value="${esc(tr.groupe_code || '')}" placeholder="ex. GRP-EST" style="max-width:160px">
          <label class="lbl" for="tr-groupe-nom">Nom du groupe</label><input id="tr-groupe-nom" maxlength="120" value="${esc(tr.groupe_nom || '')}" style="max-width:280px"></div>
        <label class="case"><input type="checkbox" id="tr-reg"${tr.chrono_regional ? ' checked' : ''}> Activer Chrono régional pour cette région</label>
        <label class="case"><input type="checkbox" id="tr-prov"${tr.chrono_provincial ? ' checked' : ''}> Activer Chrono provincial pour cette région</label>
        <button class="btn pri" type="button" id="tr-enregistrer">Enregistrer le territoire</button></details>`);
      $('#tr-enregistrer', zone).onclick = (ev) => agir(ev.currentTarget, async () => {
        await api('PUT', `/hopitaux/${h.id}/territoire`, { region_code: $('#tr-region', zone).value, groupe_code: $('#tr-groupe', zone).value.trim(), groupe_nom: $('#tr-groupe-nom', zone).value.trim() || undefined });
        if ($('#tr-region', zone).value) return api('PUT', `/hopitaux/${h.id}/territoire`, { chrono_regional: $('#tr-reg', zone).checked, chrono_provincial: $('#tr-prov', zone).checked });
        return null;
      }, 'Territoire transmis à l’environnement.');
    }
  }
  // Grille d'escalade (2 déc. 2026) : responsables (rôles) et délais par type de situation ; mêmes règles que dans l'établissement
  if (r.famille !== 'secours') {
    const gr = await api('GET', `/hopitaux/${h.id}/escalades`).catch(() => null);
    if (gr?.grille && Object.keys(gr.grille).length) {
      const ROLES_E = { coordonnateur: 'Coordination', admin_etab: 'Direction', equipe_soins: 'Équipe de soins', entretien: 'Entretien', gestionnaire: 'Gestion du réseau' };
      zone.insertAdjacentHTML('beforeend', `<details class="architecture-modules"><summary><b>Escalades (centre d’intervention)</b></summary>
        <p class="note">Pour chaque type de situation : qui est responsable à chaque niveau et après combien de minutes sans réponse le niveau suivant est alerté. Une alerte consultée n’est jamais une résolution.</p>
        ${Object.entries(gr.grille).map(([type, g]) => `<div class="esc-type" data-esc-type="${esc(type)}"><p><b>${esc(type)}</b>${g.configuree ? '' : ' <span class="note">(grille par défaut)</span>'}</p>
          ${g.niveaux.map((n, i) => `<div class="ligne"><span class="note">Niveau ${i + 1}</span><select data-esc-role>${Object.entries(ROLES_E).map(([k, l]) => `<option value="${k}"${k === n.role ? ' selected' : ''}>${l}</option>`).join('')}</select>
            <input type="number" min="1" max="1440" value="${n.delai_min}" data-esc-delai style="max-width:90px"> <span class="note">min</span></div>`).join('')}
          <button class="btn" type="button" data-esc-enreg="${esc(type)}">Enregistrer « ${esc(type)} »</button></div>`).join('')}</details>`);
      zone.querySelectorAll('[data-esc-enreg]').forEach((b) => { b.onclick = (ev) => { const bloc = b.closest('[data-esc-type]');
        const niveaux = [...bloc.querySelectorAll('.ligne')].map((l) => ({ role: l.querySelector('[data-esc-role]').value, delai_min: Number(l.querySelector('[data-esc-delai]').value) }));
        agir(ev.currentTarget, () => api('PUT', `/hopitaux/${h.id}/escalades`, { type: b.dataset.escEnreg, niveaux }), 'Grille d’escalade transmise à l’établissement.'); }; });
    }
  }
  $('#hs-enregistrer', zone)?.addEventListener('click', (ev) => { const seuils = {}; ['nettoyage', 'verification', 'preparation', 'tache'].forEach((k) => { const x = $(`#hs-${k}`, zone).value; if (x) seuils[k] = Number(x); });
    agir(ev.currentTarget, () => api('PUT', `/hopitaux/${h.id}/heure-seuils`, { fuseau: $('#hs-fuseau', zone).value.trim(), seuils_operations: seuils }), 'Heure locale et seuils transmis à l’établissement.'); });
  $('#am-offre', zone).onchange = (e) => { const o = r.offres.find((x) => x.id === e.target.value); $('#am-besoins', zone).textContent = o?.besoins_fr || ''; };
  $('#am-appliquer-offre', zone).onclick = (ev) => { const o = r.offres.find((x) => x.id === $('#am-offre', zone).value); if (!o) return;
    const liste = (h.modules || []).map((m) => ({ code: m.code, licence: m.statut === 'inclus' || (['disponible', 'inclus'].includes(m.statut) && (o.modules === '*' || o.modules.includes(m.code))) ? 'souscrit' : (m.licence === 'souscrit' ? 'non_selectionne' : m.licence), parametres: m.parametres }));
    agir(ev.currentTarget, () => api('PUT', `/hopitaux/${h.id}/modules`, { modules: liste }), `Offre « ${o.fr} » appliquée aux licences.`); };
  $('#am-enregistrer', zone).onclick = (ev) => { const sm = {}; zone.querySelectorAll('[data-sm]').forEach((c) => { const avant = !off.has(c.dataset.sm); if (c.checked !== avant) sm[c.dataset.sm] = c.checked; });
    const seuils = r.famille === 'secours' ? { vigilance_min: Number($('#am-vig', zone).value), escalade_min: Number($('#am-esc', zone).value) } : null;
    if (!Object.keys(sm).length && !seuils) return toast('Aucun changement.');
    agir(ev.currentTarget, () => api('PUT', `/hopitaux/${h.id}/sous-modules`, { sous_modules: sm, ...(seuils ? { seuils } : {}) }), 'Modules et sous-modules transmis à l’établissement.'); };
}
function blocModules(h) {
  return `<p class="note">Catalogue et licences consignés dans SH. L'activation fonctionnelle des modules dépend des capacités réellement exposées par Arrimo.</p>
    <div class="pile">${(h.modules || []).map((m) => `<div class="module-sh"><div><b>${esc(m.nom)}</b><div class="note">${esc(m.description)} · dépendances : ${m.dependances.length ? esc(m.dependances.join(', ')) : 'aucune'}</div></div>
      <select data-module="${esc(m.code)}" aria-label="Licence ${esc(m.nom)}">${['non_selectionne','propose','souscrit','suspendu'].map((s) => `<option value="${s}"${m.licence===s?' selected':''}>${{non_selectionne:'Non sélectionné',propose:'Proposé',souscrit:'Souscrit',suspendu:'Suspendu'}[s]}</option>`).join('')}</select>
      ${m.code==='og'?'<p class="note note-longue">Licence OG : indiquez les fonctions incluses, par exemple {"vocal":true,"dictee":true,"conversation":true,"personnalisation":true,"actions":true,"patients":true,"rapports":true}. L’assistant texte est inclus dès la souscription. La licence est transmise à l’établissement relié à l’enregistrement.</p>':''}<label class="champ"><span class="lbl">Paramètres autorisés (JSON)</span><textarea data-param="${esc(m.code)}" rows="2" spellcheck="false">${esc(JSON.stringify(m.parametres || {}, null, 2))}</textarea></label></div>`).join('')}</div>
    <button class="btn" id="b-modules">Enregistrer le catalogue</button>`;
}

function blocDossier(h) {
  return `<div class="ligne"><b>Sites (${h.sites.length})</b><button class="btn" type="button" id="b-ajout-site">Ajouter un site</button></div><div id="liste-sites">${h.sites.map((s) => `<div class="ligne site-sh" data-site-id="${s.id}"><input aria-label="Code du site" data-k="code" value="${esc(s.code)}"><input aria-label="Nom du site" data-k="nom" value="${esc(s.nom)}"><input aria-label="Ville du site" data-k="ville" value="${esc(s.ville)}"><input aria-label="Adresse du site" data-k="adresse" value="${esc(s.adresse)}"></div>`).join('')}</div>
    <div class="ligne"><b>Contacts (${h.contacts.length})</b><button class="btn" type="button" id="b-ajout-contact">Ajouter un contact</button></div><div id="liste-contacts">${h.contacts.map((c) => `<div class="ligne contact-sh" data-contact-id="${c.id}"><input aria-label="Nom du contact" data-k="nom" value="${esc(c.nom)}"><input aria-label="Fonction du contact" data-k="fonction" value="${esc(c.fonction)}"><input aria-label="Courriel du contact" data-k="courriel" value="${esc(c.courriel)}"><input aria-label="Téléphone du contact" data-k="telephone" value="${esc(c.telephone)}"><input aria-label="Catégorie du contact" data-k="categorie" value="${esc(c.categorie)}"></div>`).join('')}</div>
    <button class="btn" id="b-dossier">Enregistrer sites et contacts</button>`;
}

async function vueHopitaux(v) {
  const f = etat.filtres;
  const qs = new URLSearchParams(Object.entries(f).filter(([, x]) => x)).toString();
  // L'état des environnements est réservé à l'administration, à l'implantation et au support
  const voitEnvs = ['administration', 'implantation', 'support'].includes(etat.moi.utilisateur.role);
  const [liste, envs] = await Promise.all([api('GET', `/hopitaux${qs ? `?${qs}` : ''}`), voitEnvs ? api('GET', '/environnements') : []]);
  v.innerHTML = `<div class="entete"><div><h2>Établissements clients</h2><p>Chaque établissement suit un assistant en 6 étapes. Les 7 étapes de contrôle existantes restent conservées sous le capot, et le module ne s’active qu’après validation des prérequis.</p></div>
      <div class="actions">${etat.moi?.utilisateur?.role === 'administration' ? `<button class="btn" id="b-demo-chsld">Créer les CHSLD de démonstration</button><button class="btn" id="b-demo-rpa">Créer la RPA de démonstration</button><button class="btn" id="b-demo-cont">Démo continuité et réseau</button>` : ''}<button class="btn pri" id="b-nouveau">${icone('plus')}Nouvel établissement</button></div></div>
    <div class="envs">${envs.map((e) => `<span class="env"><span class="etat-niveau ${e.joignable ? 'n-vert' : 'n-rouge'}">${esc(e.nom)}</span>
      <span class="note">${e.joignable ? pl('{n|aucun établissement|# établissement|# établissements}', { n: e.etablissements }) : 'ne répond pas'}</span></span>`).join('') || '<span class="note">Aucun environnement relié à la console.</span>'}</div>
    <div class="ligne filtres">
      <div class="champ"><label class="lbl" for="f-q">Rechercher</label><input id="f-q" type="search" value="${esc(f.q)}" placeholder="Nom, ville ou code"></div>
      <div class="champ"><label class="lbl" for="f-statut">Statut</label><select id="f-statut"><option value="">Tous</option>${Object.entries(STATUTS).map(([k, n]) => `<option value="${k}"${f.statut === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div class="champ"><label class="lbl" for="f-env">Environnement</label><select id="f-env"><option value="">Tous</option>${Object.entries(ENVS).map(([k, n]) => `<option value="${k}"${f.environnement === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
    </div>
    ${liste.length ? `<div class="tableau"><table><thead><tr><th>Établissement</th><th>Type</th><th>Contact</th><th>Environnement</th><th>Statut</th><th>Étape en cours</th><th>Lien d’accès</th></tr></thead><tbody>
      ${liste.map((h) => `<tr><td><button class="lien-ligne" data-h="${h.id}">${esc(h.nom)}</button><div class="note">${esc([h.code_etab, h.ville].filter(Boolean).join(' · '))}</div></td>
        <td><span class="badge">${esc(libelleType(h.type_etablissement))}</span></td>
        <td class="note">${esc(h.contact_nom || '—')}${h.contact_courriel ? `<br>${esc(h.contact_courriel)}` : ''}</td>
        <td>${esc(ENVS[h.environnement])}${h.distant && h.distant.injoignable ? '<div class="note">ne répond pas</div>' : ''}</td>
        <td>${statutHTML(h.statut)}</td>
        <td><div class="progres" title="${esc(pl('{n|# élément coché|# éléments cochés}', { n: h.faites }))}"><i style="width:${Math.round((h.faites / Math.max(h.total, 1)) * 100)}%"></i></div><div class="note">${esc(etapeCourte(h))}</div></td>
        <td class="note">${h.lien ? `<a href="${esc(h.lien)}" target="_blank" rel="noopener">${esc(h.lien.replace(/^https:\/\//, ''))}</a>` : '—'}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="panneau-c"><p>${qs ? 'Aucun hôpital ne correspond à ces filtres.' : 'Aucun hôpital pour l’instant. Créez le premier avec « Nouvel hôpital ».'}</p></div>`}`;
  let minuterie;
  $('#f-q').oninput = (e) => { clearTimeout(minuterie); minuterie = setTimeout(() => { f.q = e.target.value; afficher().then(() => { const q = $('#f-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }); }, 300); };
  $('#f-statut').onchange = (e) => { f.statut = e.target.value; afficher(); };
  $('#f-env').onchange = (e) => { f.environnement = e.target.value; afficher(); };
  v.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => { etat.hopital = Number(b.dataset.h); etat.imports = {}; afficher(); window.scrollTo(0, 0); }; });
  if (voitEnvs) blocNetwork(v, envs.filter((e) => e.joignable));
  $('#b-nouveau').onclick = () => {
    modale('Nouvel établissement', `<div class="form-modale">${formHopital()}</div><p class="note">La position sert à créer l’établissement dans l’environnement (proximité, carte). Vous pourrez tout modifier ensuite.</p>`,
      [{ label: 'Annuler' }, { label: 'Créer l’établissement', pri: true, run: async () => {
        try {
          const h = await api('POST', '/hopitaux', lireFormHopital());
          toast(`${h.nom} est créé.`);
          etat.hopital = h.id; etat.imports = {};
          afficher();
          return true;
        } catch (e) { toast(e.message, true); return false; }
      } }]);
    $('#modale .boite').classList.add('large');
    afficherModulesType($('#h-type').value, $('#h-modules'));
    $('#h-type').onchange = (e) => { afficherModulesType(e.target.value, $('#h-modules')); afficherTypesLocaux(); };
    $('#h-pays').onchange = afficherTypesLocaux; afficherTypesLocaux();
  };
  if ($('#b-demo-cont')) $('#b-demo-cont').onclick = () => modale('Démonstration continuité des soins et Arrimo Network',
    `<p>Ajoute, dans un environnement fictif déjà peuplé (CHSLD et RPA de démonstration) : un réseau, un CLSC fictif avec son compte d’intervenant, des conventions de partage et des scénarios (parcours hospitalier autonome, retour annoncé, demande au CLSC, incident). Rejouable.</p>
     <label class="lbl" for="dc-env">Environnement</label><select id="dc-env">${['demo_abc', 'pilote', 'demo', 'recette'].map((k) => `<option value="${k}">${esc(ENVS[k] || k)}</option>`).join('')}</select>`,
    [{ label: 'Annuler' }, { label: 'Lancer', pri: true, run: async () => { try { const r = await api('POST', '/demo-continuite', { environnement: $('#dc-env').value }); toast(r.deja ? 'Déjà en place dans cet environnement.' : `Créée : ${(r.etablissements || []).join(', ')} + ${r.organisation}.`); return true; } catch (e) { toast(e.message, true); return false; } } }]);
  if ($('#b-demo-rpa')) $('#b-demo-rpa').onclick = () => modale('Créer la RPA de démonstration',
    `<p>Crée <b>Résidence des Pins (RPA)</b> (40 logements) par le parcours SH habituel : type CHSLD avec le type local « Résidence privée pour aînés (RPA) », création dans l’environnement, import de la structure et des comptes, liste de contrôle, activation ; puis 29 résidents fictifs, une arrivée prévue et une proche invitée dans Arrimo Famille.</p>
     <p class="note">Environnement fictif seulement. Le compte de la RPA utilise le mot de passe de démonstration déjà en place. Aucune fonction clinique n’est activée.</p>
     <div class="champ"><label class="lbl" for="dr-env">Environnement</label><select id="dr-env"><option value="demo_abc">Démonstration ABC (demo.arrimo.senseafri.com)</option><option value="pilote">Pilote fictif</option></select></div>`,
    [{ label: 'Annuler' }, { label: 'Créer', pri: true, run: async () => {
      const env = $('#dr-env').value;
      try {
        await api('POST', '/demo-rpa', { environnement: env }); toast('Création lancée : structure, compte, activation, puis résidents fictifs (environ 1 minute).');
        const suivre = async () => { const r = await api('GET', `/demo-rpa?environnement=${env}`).catch(() => null);
          if (r?.statut === 'en_cours') return setTimeout(suivre, 4000);
          if (r?.statut === 'termine') toast(`${r.etablissements.map((e) => e.nom).join(', ')} : créée et activée (${r.residents} résidents fictifs). Compte : ${r.comptes.join(', ')}`); else if (r?.statut === 'echec') toast(r.erreur, true);
          afficher(); };
        setTimeout(suivre, 4000); return true;
      } catch (e) { toast(e.message, true); return false; }
    } }]);
  if ($('#b-demo-chsld')) $('#b-demo-chsld').onclick = () => modale('Créer les CHSLD de démonstration',
    `<p>Crée <b>CHSLD 1 — des Érables</b> (60 lits) et <b>CHSLD 2 — du Saint-Laurent</b> (90 lits) par le parcours SH habituel : type CHSLD et modules, création dans l’environnement, import de la structure et des comptes, liste de contrôle, activation ; puis les scénarios fictifs (résidents, proches, hospitalisation à l’Hôpital B, transfert inter-CHSLD).</p>
     <p class="note">Environnement fictif seulement. Les comptes des CHSLD utilisent le mot de passe de démonstration déjà en place pour les hôpitaux A, B et C. Aucun compte existant n’est modifié.</p>
     <div class="champ"><label class="lbl" for="dc-env">Environnement</label><select id="dc-env"><option value="demo_abc">Démonstration ABC (demo.arrimo.senseafri.com)</option><option value="pilote">Pilote fictif</option></select></div>`,
    [{ label: 'Annuler' }, { label: 'Créer', pri: true, run: async () => {
      const env = $('#dc-env').value;
      try {
        await api('POST', '/demo-chsld', { environnement: env }); toast('Création lancée : structure, comptes, activation, puis scénarios (environ 2 minutes).');
        const suivre = async () => { const r = await api('GET', `/demo-chsld?environnement=${env}`).catch(() => null);
          if (r?.statut === 'en_cours') return setTimeout(suivre, 4000);
          if (r?.statut === 'termine') toast(`${r.etablissements.map((e) => e.nom).join(' et ')} : créés et activés.`); else if (r?.statut === 'echec') toast(r.erreur, true);
          afficher(); };
        setTimeout(suivre, 4000); return true;
      } catch (e) { toast(e.message, true); return false; }
    } }]);
}

/** Arrimo Network (addendum du 4 déc. 2026) : réseaux, adhésions multiples et conventions de partage, par environnement. Rien n'est partagé sans convention. */
async function blocNetwork(v, envs) {
  if (!envs.length) return;
  const zone = document.createElement('details'); zone.className = 'architecture-modules'; v.append(zone);
  const env = etat.envNetwork && envs.some((e) => e.code === etat.envNetwork) ? etat.envNetwork : envs[0].code;
  const SERV = { parcours: 'Parcours hospitaliers', interventions: 'Interventions', transferts: 'Transferts et identités', messagerie: 'Messagerie', bourse: 'Bourse régionale', evenements: 'Notification des événements' };
  const TYPES = { groupe_prive: 'Groupe privé', territorial: 'Territorial', regional: 'Régional', provincial: 'Provincial', thematique: 'Thématique' };
  let d; try { d = await api('GET', `/reseaux-coordination?environnement=${encodeURIComponent(env)}`); } catch (e) { zone.innerHTML = `<summary><b>Arrimo Network</b></summary><p class="note">${esc(e.message)}</p>`; return; }
  zone.innerHTML = `<summary><b>Arrimo Network : réseaux et conventions de partage</b> <span class="note">(${d.reseaux.length} réseau(x), ${d.conventions.length} convention(s))</span></summary>
    <p class="note">Un établissement peut fonctionner seul ou appartenir à plusieurs réseaux. Aucune donnée ne circule entre organisations sans convention active : services autorisés, niveau d’information (référence ou liaison minimale), période. Tout est journalisé.</p>
    <div class="ligne"><label class="lbl" for="nw-env">Environnement</label><select id="nw-env">${envs.map((e) => `<option value="${esc(e.code)}"${e.code === env ? ' selected' : ''}>${esc(e.nom)}</option>`).join('')}</select></div>
    <h4>Réseaux</h4>${d.reseaux.length ? `<div class="tableau"><table><thead><tr><th>Code</th><th>Nom</th><th>Type</th><th>Membres actifs</th><th>Membres</th></tr></thead><tbody>${d.reseaux.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.nom)}${r.actif ? '' : ' <span class="note">(inactif)</span>'}</td><td>${esc(TYPES[r.type] || r.type)}</td><td>${r.membres}</td>
      <td class="note">${d.membres.filter((m) => m.reseau_id === r.id).map((m) => `${esc(m.etab_code || m.org_code)} (${esc(m.statut)})`).join(', ') || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Aucun réseau.</p>'}
    <div class="ligne"><input id="nw-code" maxlength="24" placeholder="Code (ex. RES-EST)" style="max-width:150px"><input id="nw-nom" maxlength="120" placeholder="Nom du réseau" style="max-width:260px">
      <select id="nw-type">${Object.entries(TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn" type="button" id="nw-creer">Enregistrer le réseau</button></div>
    <div class="ligne"><select id="nw-m-res">${d.reseaux.map((r) => `<option value="${esc(r.code)}">${esc(r.code)}</option>`).join('')}</select><input id="nw-m-etab" maxlength="40" placeholder="Code établissement" style="max-width:170px">
      <input id="nw-m-org" maxlength="40" placeholder="ou code organisation" style="max-width:170px"><select id="nw-m-statut"><option value="actif">Actif</option><option value="invite">Invité</option><option value="suspendu">Suspendu</option></select>
      <button class="btn" type="button" id="nw-membre">Enregistrer l’adhésion</button></div>
    <h4>Conventions de partage</h4>${d.conventions.length ? `<div class="tableau"><table><thead><tr><th>N°</th><th>Établissement</th><th>Partenaire</th><th>Services</th><th>Niveau</th><th>Période</th><th>Statut</th></tr></thead><tbody>${d.conventions.map((c) => `<tr><td>${c.id}</td><td>${esc(c.etab_code)}</td><td>${esc(c.partenaire_etab_code || c.partenaire_org_code)}</td>
      <td class="note">${c.services.map((x) => esc(SERV[x] || x)).join(', ')}</td><td>${c.niveau === 'liaison_minimale' ? 'Liaison minimale' : 'Référence'}</td><td class="note">${esc(String(c.debut).slice(0, 10))} → ${c.fin ? esc(String(c.fin).slice(0, 10)) : '—'}</td><td>${esc(c.statut)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="note">Aucune convention : chaque établissement fonctionne seul.</p>'}
    <div class="ligne"><input id="nw-c-id" type="number" min="1" placeholder="N° (modifier)" style="max-width:120px"><input id="nw-c-etab" maxlength="40" placeholder="Code établissement" style="max-width:170px">
      <input id="nw-c-pe" maxlength="40" placeholder="Partenaire : code établissement" style="max-width:220px"><input id="nw-c-po" maxlength="40" placeholder="ou code organisation" style="max-width:170px"></div>
    <div class="ligne">${Object.entries(SERV).map(([k, l]) => `<label class="case"><input type="checkbox" data-nw-serv="${k}"> ${l}</label>`).join('')}</div>
    <div class="ligne"><select id="nw-c-niveau"><option value="reference">Référence seulement</option><option value="liaison_minimale">Liaison minimale</option></select>
      <input id="nw-c-fin" type="date" aria-label="Fin (facultatif)"><select id="nw-c-statut"><option value="active">Active</option><option value="suspendue">Suspendue</option><option value="terminee">Terminée</option></select>
      <button class="btn pri" type="button" id="nw-convention">Enregistrer la convention</button></div>`;
  if (etat.networkOuvert) zone.open = true;
  zone.addEventListener('toggle', () => { etat.networkOuvert = zone.open; });
  const recharger = () => { zone.remove(); blocNetwork(v, envs); };
  $('#nw-env', zone).onchange = (e) => { etat.envNetwork = e.target.value; recharger(); };
  const val = (id) => $(id, zone).value.trim();
  $('#nw-creer', zone).onclick = (ev) => agir(ev.currentTarget, async () => { await api('POST', '/reseaux-coordination', { environnement: env, code: val('#nw-code'), nom: val('#nw-nom'), type: val('#nw-type') }); recharger(); }, 'Réseau enregistré.');
  $('#nw-membre', zone).onclick = (ev) => agir(ev.currentTarget, async () => { await api('POST', '/reseaux-coordination/membres', { environnement: env, reseau_code: val('#nw-m-res'),
    etablissement_code: val('#nw-m-etab') || undefined, organisation_code: val('#nw-m-org') || undefined, statut: val('#nw-m-statut') }); recharger(); }, 'Adhésion enregistrée.');
  $('#nw-convention', zone).onclick = (ev) => agir(ev.currentTarget, async () => { await api('POST', '/reseaux-coordination/conventions', { environnement: env, id: Number(val('#nw-c-id')) || undefined,
    etablissement_code: val('#nw-c-etab'), partenaire_etablissement_code: val('#nw-c-pe') || undefined, partenaire_organisation_code: val('#nw-c-po') || undefined,
    services: [...zone.querySelectorAll('[data-nw-serv]:checked')].map((x) => x.dataset.nwServ), niveau: val('#nw-c-niveau'), fin: val('#nw-c-fin') || undefined, statut: val('#nw-c-statut') }); recharger(); }, 'Convention enregistrée.');
}
async function vueHopital(v) {
  const h = await api('GET', `/hopitaux/${etat.hopital}`);
  const d = h.distant;
  const enCours = h.etapes.find((e) => e.verifications.some((x) => !x.faite));
  const etatEtab = !h.environnement_relie ? '<p class="note">Cet environnement n’est pas relié à la console.</p>'
    : d && d.injoignable ? '<p class="note">L’environnement ne répond pas pour l’instant.</p>'
      : !h.relie ? `<p>L’établissement n’existe pas encore dans l’environnement ${esc(ENVS[h.environnement])}.</p>
          <button class="btn pri" id="b-relier">${icone('building-2')}Créer l’établissement</button><p class="note">Code ${esc(h.code_etab)}. En recette, il est ouvert pour les tests et la formation ; ailleurs, il est créé inactif. S’il existe déjà avec ce code, il est simplement relié.</p>`
        : d ? `<div class="compteurs">${[['unites', 'unité', 'unités'], ['chambres', 'chambre', 'chambres'], ['lits', 'lit', 'lits'], ['civieres', 'civière', 'civières'], ['comptes', 'compte', 'comptes']]
          .map(([k, s, p]) => `<div><span class="v num">${nb(d[k])}</span><span class="note">${esc(d[k] > 1 ? p : s)}</span></div>`).join('')}</div>
          <p>Module ${d.module_actif ? '<span class="etat-niveau n-vert">activé</span>' : '<span class="etat-niveau">désactivé</span>'}</p>`
          : `<p class="note">Relié, mais l’établissement ${esc(h.code_etab)} est introuvable dans l’environnement.</p><button class="btn" id="b-relier">Relier de nouveau</button>`;

  v.innerHTML = `<div class="entete"><div><button class="btn discret retour" id="b-retour-liste">← Tous les hôpitaux</button>
      <h2>${esc(h.nom)}</h2><p>${statutHTML(h.statut)} · ${esc(h.code_etab)} · ${esc(ENVS[h.environnement])}${h.lien ? ` · <a href="${esc(h.lien)}" target="_blank" rel="noopener">${esc(h.lien.replace(/^https:\/\//, ''))}</a>` : ''}</p></div></div>
    ${friseSixEtapes(h)}
    <div class="deux hopital-fiche">
      <div class="pile">
        <div class="panneau-c"><h3>Établissement dans l’environnement</h3>${etatEtab}</div>
        ${['recette','pilote'].includes(h.environnement) || h.golive_le ? `<div class="panneau-c" id="golive"><h3>Go-live</h3>${blocGolive(h)}</div>` : ''}
        <div class="panneau-c"><h3>Activation du module</h3>${blocActivation(h)}</div>
        <div class="panneau-c"><h3>Rapport de go-live</h3><p class="note">Établissement, dates des contrôles, imports, comptes (sans mot de passe), formation et responsables, avec signatures.</p>
          <div><button class="btn" id="b-rapport">${icone('download')}Télécharger le rapport (PDF)</button></div></div>
        <div class="panneau-c" id="fiche"><h3>Identité de l’établissement</h3><div class="form-fiche">${formHopital(h)}</div>
          <div class="ligne">${['prospect', 'implantation'].includes(h.statut) && etat.moi.utilisateur.role !== 'commercial' ? `<div class="champ"><label class="lbl" for="h-statut">Statut</label><select id="h-statut">${['prospect', 'implantation'].map((k) => `<option value="${k}"${h.statut === k ? ' selected' : ''}>${STATUTS[k]}</option>`).join('')}</select></div>` : ''}
          <button class="btn pri" id="b-enregistrer">Enregistrer la fiche</button></div>
          ${h.relie ? '<p class="note">Relié à son établissement : l’environnement et le code ne changent plus.</p>' : ''}</div>
        <div class="panneau-c"><h3>Sites et responsables</h3>${blocDossier(h)}</div>
        <div class="panneau-c" id="modules"><h3>Modules et licences</h3><div id="zone-cartes-modules">${ArrimoModulesCartes.bloc(h)}</div><details class="avance-modules"><summary>${esc(ArrimoModulesCartes.T[langueUI === 'en' ? 'en' : 'fr'].avance)}</summary>${blocModules(h)}</details></div>
        ${etat.moi.utilisateur.role === 'administration' && h.relie ? '<div class="panneau-c" id="connexions"><h3>Connexions des logiciels externes</h3><div id="zone-connexions"><p class="note">Chargement…</p></div></div>' : ''}
        ${etat.moi.utilisateur.role === 'administration' && h.relie ? '<div class="panneau-c"><h3>Garantie de continuité</h3><p class="note">Export complet des données de ce client : un CSV par table, un JSON et un dictionnaire des données ; jamais de mot de passe, clé ni secret. Lien à usage unique, valable 1 h, journalisé. En production, l’archive contient des renseignements personnels : remettez-la seulement au responsable désigné du client.</p><button class="btn" id="b-export-client">Exporter toutes les données</button></div>' : ''}
        ${etat.moi.utilisateur.role === 'administration' && h.relie ? '<div class="panneau-c"><h3>Configuration hospitalière Arrimo</h3><p class="note">Consulter et régler les modules opérationnels, la vocation et le catalogue des spécialités. Les occupations, demandes, transferts et historiques sont conservés. Les priorités sont approuvées dans Arrimo par les professionnels habilités.</p><button class="btn" id="b-configuration-operationnelle">Configurer dans Arrimo</button></div>' : ''}
        <div class="panneau-c"><h3>Comptes de l’établissement</h3><p>${nb(h.utilisateurs_prevus)} prévus · ${nb(h.utilisateurs_autorises)} autorisés · ${h.comptes.invites == null ? '—' : nb(h.comptes.invites)} invités · ${h.comptes.actifs == null ? '—' : nb(h.comptes.actifs)} activés</p>${h.comptes.par_role ? `<ul>${Object.entries(h.comptes.par_role).map(([role,x])=>`<li>${esc(role)} : ${nb(x.invites)} invité(s), ${nb(x.actifs)} activé(s)</li>`).join('')}</ul>` : ''}<p class="note">Les comptes invités et activés sont lus depuis l’environnement relié; aucune donnée d’authentification n’est affichée.</p></div>
      </div>
      <div class="pile">
        <div class="panneau-c"><h3>Projet d’implantation</h3><div class="etapes">${h.etapes.map(blocEtape).join('')}</div></div>
        <div class="panneau-c" id="formation"><h3>Parcours de formation</h3>${blocFormation(h)}</div>
        <div class="panneau-c" id="imports"><h3>Import des données</h3>${h.relie ? blocImports(h) : '<p class="note">Créez d’abord l’établissement dans l’environnement.</p>'}</div>
      </div>
    </div>`;

  $('#b-retour-liste').onclick = () => { etat.hopital = null; afficher(); };
  const rel = $('#b-relier');
  if (rel) rel.onclick = () => relierHopitalAvecProfil(h,rel);
  $('#b-enregistrer').onclick = (ev) => agir(ev.target, () => {
    const data=lireFormHopital();
    if(etat.moi.utilisateur.role==='commercial'){
      for(const k of ['code_etab','environnement','sous_domaine','latitude','longitude','utilisateurs_prevus','utilisateurs_autorises']) delete data[k];
      const permises=['nom','adresse','ville','contact_nom','contact_courriel','contact_telephone','raison_sociale','identifiant_legal','pays_code','region','fuseau_horaire'];
      for(const k of Object.keys(data)) if(!permises.includes(k)) delete data[k];
    }
    return api('PUT', `/hopitaux/${h.id}`, { ...data, ...($('#h-statut') ? { statut: $('#h-statut').value } : {}) });
  }, 'Fiche enregistrée.');
  const lireLignes = (conteneur, classe) => [...v.querySelectorAll(`${conteneur} .${classe}`)].map((row) => ({ ...(row.dataset.siteId ? { id: Number(row.dataset.siteId) } : row.dataset.contactId ? { id: Number(row.dataset.contactId) } : {}), ...Object.fromEntries([...row.querySelectorAll('[data-k]')].map((x) => [x.dataset.k, x.value])) }));
  const ajouterLigne = (conteneur, classe, champs) => { const row=document.createElement('div'); row.className=`ligne ${classe}`; row.innerHTML=champs.map(([k,label])=>`<input aria-label="${label}" data-k="${k}" placeholder="${label}">`).join(''); $(conteneur,v).appendChild(row); };
  $('#b-ajout-site').onclick=()=>ajouterLigne('#liste-sites','site-sh',[['code','Code du site'],['nom','Nom du site'],['ville','Ville du site'],['adresse','Adresse du site']]);
  $('#b-ajout-contact').onclick=()=>ajouterLigne('#liste-contacts','contact-sh',[['nom','Nom du contact'],['fonction','Fonction'],['courriel','Courriel'],['telephone','Téléphone'],['categorie','Catégorie']]);
  $('#b-dossier').onclick=(ev)=>agir(ev.currentTarget,()=>api('PUT',`/hopitaux/${h.id}/dossier`,{sites:lireLignes('#liste-sites','site-sh'),contacts:lireLignes('#liste-contacts','contact-sh')}),'Dossier établissement enregistré.');
  $('#b-modules').onclick=(ev)=>agir(ev.currentTarget,()=>api('PUT',`/hopitaux/${h.id}/modules`,{modules:[...v.querySelectorAll('[data-module]')].map((x)=>({code:x.dataset.module,licence:x.value,parametres:JSON.parse(v.querySelector(`[data-param="${CSS.escape(x.dataset.module)}"]`).value)}))}),'Catalogue enregistré.');
  architectureModules(h, v);
  ArrimoModulesCartes.brancher(h, $('#zone-cartes-modules', v), { modale, enregistrer: (liste) => agir(null, () => api('PUT', `/hopitaux/${h.id}/modules`, { modules: liste }), ArrimoModulesCartes.T[langueUI === 'en' ? 'en' : 'fr'].enregistre) });
  if ($('#b-export-client')) $('#b-export-client').onclick = (ev) => agir(ev.currentTarget, async () => {
    const r = await api('POST', `/hopitaux/${h.id}/export`);
    const f = await fetch(r.lien, { headers: { Authorization: `Bearer ${etat.token}` } });
    if (!f.ok) throw new Error(traduireTexte('Lien expiré ou déjà utilisé.'));
    const url = URL.createObjectURL(await f.blob()); const a = document.createElement('a'); a.href = url; a.download = r.nom; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    return r;
  }, (r) => `${traduireTexte('Archive téléchargée')} : ${r.tables} tables, ${r.lignes} ${traduireTexte('lignes')}, SHA-256 ${r.sha256.slice(0, 16)}…`);
  if ($('#b-configuration-operationnelle')) $('#b-configuration-operationnelle').onclick = () => configurationOperationnelle(h);
  if ($('#zone-connexions')) afficherConnexions(h);
  v.querySelectorAll('[data-verif]').forEach((c) => { c.onchange = () => agir(null, () => api('PUT', `/verifications/${c.dataset.verif}`, { faite: c.checked })); });
  v.querySelectorAll('[data-etape]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.etape;
      const val = (k) => $(`[data-e="${id}"][data-k="${k}"]`).value;
      agir(b, () => api('PUT', `/etapes/${id}`, { date_prevue: val('date_prevue'), date_reelle: val('date_reelle'), responsable: val('responsable'), notes: val('notes') }), 'Étape enregistrée.');
    };
  });
  const act = $('#b-activer');
  if (act) {
    act.onclick = () => modale(`Activer Arrimo pour ${h.nom}`, `<p>Le module sera activé dans l’environnement ${esc(ENVS[h.environnement])} : les équipes de l’hôpital pourront s’en servir dès maintenant.</p>`,
      [{ label: 'Annuler' }, { label: 'Activer', pri: true, run: async () => { try { await api('POST', `/hopitaux/${h.id}/activation`); toast('Module activé.'); afficher(); return true; } catch (e) { toast(e.message, true); return false; } } }]);
  }
  const des = $('#b-desactiver');
  if (des) {
    des.onclick = () => modale(`Désactiver Arrimo pour ${h.nom}`, `<p>Les équipes de l’hôpital ne pourront plus modifier les lits ni les transferts. Les données et le journal sont conservés.</p>
      <div class="champ"><label class="lbl" for="d-motif">Motif (obligatoire)</label><textarea id="d-motif" rows="3" maxlength="300"></textarea></div>`,
    [{ label: 'Annuler' }, { label: 'Désactiver', dan: true, run: async () => { try { await api('POST', `/hopitaux/${h.id}/desactivation`, { motif: $('#d-motif').value }); toast('Module désactivé.'); afficher(); return true; } catch (e) { toast(e.message, true); return false; } } }]);
  }
  brancherImports(v, h);
  brancherFormation(v, h);
  $('#b-rapport').onclick = async (ev) => {
    const b = ev.currentTarget;
    b.disabled = true;
    try {
      const r = await fetch(`${BASE_SH}/api/hopitaux/${h.id}/rapport.pdf`, { headers: { Authorization: `Bearer ${etat.token}` } });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.erreur || 'Rapport indisponible.');
      telecharger(await r.blob(), `arrimo-rapport-golive-${h.code_etab}.pdf`);
      toast('Rapport téléchargé.');
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; }
  };
  const gl = $('#b-golive');
  if (gl) {
    gl.onclick = async () => {
      gl.disabled=true;
      try{
      const productions=h.golive.productions||[];
      let cibleProd=productions[0]?.code;
      if(productions.length>1){
        cibleProd=await choisirProduction(productions);
        if(!cibleProd)return;
      }
      const profil=await choixProfilProduction(h,cibleProd);
      modale(`Go-live de ${h.nom}`, `<p>La structure est prévalidée avant le transfert. Les comptes reçoivent des invitations individuelles à usage unique.</p>
      <p>Aucune donnée de test ne passe en production : ni patients, ni mouvements, ni journal. L’établissement de production est créé inactif ; vous l’activerez ensuite.</p>${profil.html}`,
    [{ label: 'Annuler' }, { label: 'Passer en production', pri: true, run: async () => {
      try {
        const choix={...profil.lire(),cible:cibleProd};
        const controle = await api('POST', `/hopitaux/${h.id}/golive/preflight`,choix);
        if (!controle.possible) { toast(`Go-live bloqué : ${controle.bloqueurs.join(', ')}`, true); return false; }
        await api('POST', `/hopitaux/${h.id}/golive`,choix);
        toast('Go-live fait : l’hôpital est en production.');
        await afficher();
        return true;
      } catch (e) { toast(e.message, true); return false; }
    } }]);
      }catch(e){toast(e.message,true);}
      finally{if(gl.isConnected)gl.disabled=false;}
    };
  }
}

function blocGolive(h) {
  if (h.golive_le) return `<p>Passé en production le ${esc(quand(h.golive_le))} par ${esc(h.golive_par)}.</p><p class="note">Structure importée depuis la recette et comptes invités par lien individuel. Les données de test sont restées en recette.</p>`;
  const raison = !h.golive.production_reliee ? 'La production n’est pas encore reliée à la console.'
    : !h.relie ? 'Créez d’abord l’établissement dans la recette.' : h.manquants.length ? 'Toutes les étapes avant le go-live doivent être cochées.' : '';
  return `<p>Prévalide puis importe en production la structure et les comptes validés en recette. Les comptes reçoivent un lien individuel à usage unique. Aucune donnée de test ne passe.</p>
    ${raison ? `<p class="note">${esc(raison)}</p>` : ''}
    <div><button class="btn pri" id="b-golive"${h.golive.possible ? '' : ' disabled aria-disabled="true"'}>Passer en production</button></div>`;
}

function blocFormation(h) {
  const gen = ['recette','pilote'].includes(h.environnement)
    ? `<div class="generateur"><p>Pour les séances : des patients et des mouvements fictifs (admissions, congés, nettoyages, civières, demandes de lit) dans la structure de l’hôpital.</p>
        <p class="note">Recette seulement : jamais en production. Références fictives P-9xxxx.</p>
        <div><button class="btn" id="b-generer"${h.relie ? '' : ' disabled'}>Générer des patients fictifs</button></div></div>` : '';
  return `${gen}<p class="note">Cochez au fil des séances. Quand un rôle est terminé, l’étape Formation se coche seule.</p>
    <div class="roles-formation">${h.formation.map((f) => {
    const faits = f.elements.filter((e) => e.faite).length;
    return `<details class="etape${faits === f.elements.length ? ' fini' : ''}"><summary><span class="rond">${faits === f.elements.length ? icone('check') : faits}</span><span class="titre">${esc(f.nom)}</span>
      <span class="note">${faits}/${f.elements.length}${f.seance_le ? ` · séance le ${esc(jour(f.seance_le))}` : ''}</span></summary>
      <div class="cases-etape">${f.elements.map((e) => `<label class="case"><input type="checkbox" data-formation="${e.id}"${e.faite ? ' checked' : ''}>
        <span>${esc(e.libelle)}${e.faite && e.par ? `<span class="note"> · ${esc(e.par)}, ${esc(quand(e.quand))}</span>` : ''}</span></label>`).join('')}</div>
      <div class="ligne"><div class="champ"><label class="lbl" for="fo-${f.role}-date">Séance</label><input id="fo-${f.role}-date" type="date" data-fo="${f.role}" data-k="seance_le" value="${esc(f.seance_le ? String(f.seance_le).slice(0, 10) : '')}"></div>
        <div class="champ"><label class="lbl" for="fo-${f.role}-formateur">Formateur</label><input id="fo-${f.role}-formateur" data-fo="${f.role}" data-k="formateur" value="${esc(f.formateur || '')}"></div>
        <div class="champ"><label class="lbl" for="fo-${f.role}-personnes">Personnes formées</label><input id="fo-${f.role}-personnes" type="number" min="0" inputmode="numeric" data-fo="${f.role}" data-k="personnes" value="${f.personnes ?? ''}"></div></div>
      <div><button class="btn" data-fo-enregistrer="${f.role}">Enregistrer la séance</button></div></details>`;
  }).join('')}</div>`;
}

function brancherFormation(v, h) {
  v.querySelectorAll('[data-formation]').forEach((c) => {
    c.onchange = () => { etat.ouvert = c.closest('details').querySelector('.titre').textContent; agir(null, () => api('PUT', `/formation/${c.dataset.formation}`, { faite: c.checked })); };
  });
  v.querySelectorAll('[data-fo-enregistrer]').forEach((b) => {
    const role = b.dataset.foEnregistrer;
    b.onclick = () => {
      etat.ouvert = b.closest('details').querySelector('.titre').textContent;
      const val = (k) => $(`[data-fo="${role}"][data-k="${k}"]`).value;
      agir(b, () => api('PUT', `/hopitaux/${h.id}/formation/${role}`, { seance_le: val('seance_le'), formateur: val('formateur'), personnes: val('personnes') }), 'Séance enregistrée.');
    };
  });
  // Le rôle en cours reste ouvert après l'enregistrement
  if (etat.ouvert) v.querySelectorAll('.roles-formation details').forEach((d) => { if (d.querySelector('.titre').textContent === etat.ouvert) d.open = true; });
  const gen = $('#b-generer');
  if (gen) {
    gen.onclick = () => modale('Générer des patients fictifs', `<p>Des patients et des mouvements fictifs sont ajoutés dans la recette de ${esc(h.nom)}, pour les séances de formation. Vous pouvez recommencer autant de fois que nécessaire.</p>`,
      [{ label: 'Annuler' }, { label: 'Générer', pri: true, run: async () => {
        try {
          const n = await api('POST', `/hopitaux/${h.id}/formation/generer`);
          toast(`Données de formation : ${pl('{n|aucune admission|# admission|# admissions}', { n: n.admissions })}, ${pl('{n|aucune civière occupée|# civière occupée|# civières occupées}', { n: n.civieres })}, ${pl('{n|aucune demande de lit|# demande de lit|# demandes de lit}', { n: n.demandes })}.`);
          afficher();
          return true;
        } catch (e) { toast(e.message, true); return false; }
      } }]);
  }
}

function blocActivation(h) {
  const actif = h.distant && h.distant.module_actif;
  const hist = h.activations.length ? `<ul class="historique">${h.activations.slice(0, 5).map((a) => `<li><b>${a.action === 'activation' ? 'Activé' : 'Désactivé'}</b> ${esc(quand(a.quand))} · ${esc(a.par)}${a.motif ? `<br><span class="note">Motif : ${esc(a.motif)}</span>` : ''}</li>`).join('')}</ul>` : '';
  if (actif) return `<p>Le module est activé.</p><button class="btn dan" id="b-desactiver">Désactiver…</button>${hist}`;
  const reste = h.manquants.length;
  return `${reste ? `<p>${esc(pl('{n|Reste # élément|Restent # éléments}', { n: reste }))} à cocher avant le go-live :</p><ul class="manquants">${h.manquants.slice(0, 6).map((m) => `<li>${esc(m)}</li>`).join('')}${reste > 6 ? `<li class="note">${esc(pl('{n|et # autre|et # autres}', { n: reste - 6 }))}</li>` : ''}</ul>`
    : h.relie ? '<p>Toutes les étapes avant le go-live sont cochées.</p>' : '<p>Créez d’abord l’établissement dans l’environnement.</p>'}
    <button class="btn pri" id="b-activer"${h.peut_activer ? '' : ' disabled aria-disabled="true"'}>Activer le module</button>${hist}`;
}

function blocEtape(e) {
  const faits = e.verifications.filter((x) => x.faite).length;
  const fini = faits === e.verifications.length;
  const ch = (k, lib, val, type = 'text') => `<div class="champ"><label class="lbl" for="e${e.id}-${k}">${lib}</label><input id="e${e.id}-${k}" type="${type}" data-e="${e.id}" data-k="${k}" value="${esc(val ? String(val).slice(0, 10) : '')}"></div>`;
  return `<details class="etape${fini ? ' fini' : ''}" id="etape-${e.rang}"${!fini && faits > 0 ? ' open' : ''}><summary><span class="rond">${fini ? icone('check') : e.rang}</span><span class="titre">${esc(e.nom)}</span>
      <span class="note">${faits}/${e.verifications.length}${e.date_reelle ? ` · terminée le ${esc(jour(e.date_reelle))}` : e.date_prevue ? ` · prévue le ${esc(jour(e.date_prevue))}` : ''}</span></summary>
    <div class="cases-etape">${e.verifications.map((x) => `<label class="case"><input type="checkbox" data-verif="${x.id}"${x.faite ? ' checked' : ''}${AUTOMATIQUES[x.code] ? ' disabled' : ''}>
      <span>${esc(x.libelle)}${x.faite && x.par ? `<span class="note"> · ${esc(x.par)}, ${esc(quand(x.quand))}</span>` : ''}${AUTOMATIQUES[x.code] ? `<span class="note"> · ${esc(AUTOMATIQUES[x.code])}</span>` : ''}</span></label>`).join('')}</div>
    <div class="ligne">${ch('date_prevue', 'Date prévue', e.date_prevue, 'date')}${ch('date_reelle', 'Date réelle', e.date_reelle, 'date')}${ch('responsable', 'Responsable', e.responsable)}</div>
    <div class="champ"><label class="lbl" for="e${e.id}-notes">Notes</label><textarea id="e${e.id}-notes" rows="2" data-e="${e.id}" data-k="notes">${esc(e.notes || '')}</textarea></div>
    <div><button class="btn" data-etape="${e.id}">Enregistrer l’étape</button></div></details>`;
}

function blocImports(h) {
  const carte = (type) => {
    const x = etat.imports[type] || {};
    const v = x.verif;
    const dernier = h.imports.find((i) => i.type === type);
    let res = '';
    if (v && v.nb_erreurs) {
      res = `<div class="import-res erreur-res"><p><b>${esc(pl('{n|# erreur à corriger|# erreurs à corriger}', { n: v.nb_erreurs }))}</b> : rien n’a été écrit.</p><div class="tableau"><table class="compact"><thead><tr><th>Ligne</th><th>Colonne</th><th>Problème</th></tr></thead><tbody>
        ${v.erreurs.map((e) => `<tr><td class="num">${e.ligne}</td><td class="donnee">${esc(e.colonne || '—')}</td><td>${esc(messageImport(e))}</td></tr>`).join('')}</tbody></table></div></div>`;
    } else if (v) {
      res = `<div class="import-res"><p>${esc(pl('{n|# ligne vérifiée|# lignes vérifiées}', { n: v.lignes }))}, aucune erreur.</p>
        <p class="note">${esc(pl('{n|rien à créer|# à créer|# à créer}', { n: v.resume.creer }))} · ${esc(pl('{n|rien à mettre à jour|# à mettre à jour|# à mettre à jour}', { n: v.resume.maj }))} · ${esc(pl('{n|aucune inchangée|# inchangée|# inchangées}', { n: v.resume.inchange }))}</p>
        <button class="btn pri" data-imp-importer="${type}"${v.resume.creer + v.resume.maj ? '' : ' disabled'}>Importer</button></div>`;
    }
    return `<div class="import-carte"><div><h4>${esc(TYPES[type])}</h4><p class="note">Colonnes : <code class="donnee">${esc(COLONNES[type])}</code>. ${esc(AIDE_TYPES[type])}</p>
        ${dernier ? `<p class="note">Dernier import : ${esc(quand(dernier.quand))}${dernier.environnement ? ` · ${esc(ENVS[dernier.environnement])}` : ''} · ${esc(dernier.auteur)} · ${esc(pl('{n|aucune création|# création|# créations}', { n: dernier.creations }))}</p>` : ''}</div>
      <div class="ligne"><button class="btn" data-imp-modele="${type}" data-format="csv">${icone('download')}Modèle CSV</button><button class="btn" data-imp-modele="${type}" data-format="xlsx">${icone('download')}Modèle Excel</button>
        <label class="btn">Choisir CSV ou Excel<input type="file" accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" data-imp-fichier="${type}" hidden></label>
        <span class="note donnee">${esc(x.nom || '')}</span>
        <button class="btn pri" data-imp-verifier="${type}"${x.contenu ? '' : ' disabled'}>Vérifier</button></div>
        ${x.analyse ? `<div class="carte"><h4>Correspondance des colonnes</h4><div class="ligne">${COLONNES[type].split(';').map(c=>`<div class="champ"><label class="lbl" for="map-${type}-${c}">${esc(c)}</label><select id="map-${type}-${c}" data-map-type="${type}" data-map-cible="${c}"><option value="">— ignorer —</option>${x.analyse.headers.map(h=>`<option value="${esc(h)}"${(x.mapping?.[c]||'')===h?' selected':''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div><p class="note">Aperçu : ${esc(JSON.stringify(x.analyse.apercu.slice(0,3)))}</p></div>`:''}${res}</div>`;
  };
  const editorAutorise=['administration','implantation'].includes(etat.moi?.utilisateur?.role) && ['recette','pilote'].includes(h.environnement) && !h.golive_le && h.statut!=='actif';
  const editeur=editorAutorise?`<section class="panneau-c" id="editeur-structure"><h3>Éditeur manuel de structure</h3><p class="note">Préparation initiale en recette. Enregistrer passe par la même prévalidation et le même import transactionnel que les fichiers CSV/Excel. Après le Go Live, les changements opérationnels se font dans Arrimo.</p>
    <div class="ligne"><div class="champ"><label class="lbl" for="sh-structure-type">Élément</label><select id="sh-structure-type">${TYPES_STRUCTURE.map(t=>`<option value="${t}">${esc(TYPES[t])}</option>`).join('')}</select></div>
    <div class="champ"><label class="lbl" for="sh-structure-existant">Modifier un élément (facultatif)</label><select id="sh-structure-existant"><option value="">Nouvel élément</option></select></div></div>
    <form id="sh-structure-form"><div class="ligne" id="sh-structure-champs"></div><button class="btn pri" type="submit">Valider puis enregistrer</button><span class="note" id="sh-structure-resultat" aria-live="polite"></span></form>
    <div id="sh-structure-arbre" class="tableau"></div></section>`:'';
  return `${editeur}<p class="note">Structure initiale préparée dans SH avant le Go Live : départements, services, unités, étages et ailes, chambres, lits et civières. Les imports CSV/Excel créent ou mettent à jour les enregistrements après prévalidation; ils ne suppriment rien. La capacité est calculée dans Arrimo à partir des lits enregistrés.</p>
    <p class="note">Après le Go Live, Arrimo est la référence opérationnelle pour les états, confirmations, équipements et changements de structure. SH conserve le suivi d’implantation et l’historique des imports; il n’existe pas de synchronisation bidirectionnelle automatique. Les modifications postérieures sont faites dans Arrimo par les responsables autorisés. Aucun compte ni donnée patient ne transite dans un import de structure.</p>
    <p class="note">CSV UTF-8 ou Excel .xlsx ; modèles téléchargeables, prévisualisation, correspondance et validation avant écriture. L’import est transactionnel, journalisé et rejouable sans doublon.</p>
    <div class="imports">${etat.moi.types_import.map(carte).join('')}</div>`;
}

function brancherImports(v, h) {
  v.querySelectorAll('[data-imp-modele]').forEach((b) => {
    b.onclick = async () => {
      try {
        const format=b.dataset.format||'csv';
        const r = await fetch(`${BASE_SH}/api/hopitaux/${h.id}/import/modeles/${b.dataset.impModele}?format=${format}`, { headers: { Authorization: `Bearer ${etat.token}` } });
        if (!r.ok) throw new Error('Modèle indisponible : l’environnement ne répond pas.');
        telecharger(await r.blob(), `arrimo-${b.dataset.impModele}.${format}`);
      } catch (e) { toast(e.message, true); }
    };
  });
  v.querySelectorAll('[data-imp-fichier]').forEach((inp) => {
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      if (f.size > 1024 * 1024) { toast('Fichier trop gros (1 Mo au plus).', true); return; }
      const type=inp.dataset.impFichier;
      if (f.name.toLowerCase().endsWith('.xlsx')) {
        const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
        const item={nom:f.name,format:'xlsx',contenu:btoa(binary),mapping:{}};
        item.analyse=await api('POST',`/hopitaux/${h.id}/import/analyser`,{type,contenu_xlsx:item.contenu});
        const normal=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,'_');
        for(const cible of COLONNES[type].split(';')) { const src=item.analyse.headers.find(hdr=>normal(hdr)===normal(cible));if(src)item.mapping[cible]=src; }
        etat.imports[type]=item;
      } else etat.imports[type] = { nom: f.name, format:'csv', contenu: await f.text() };
      afficher();
    };
  });
  v.querySelectorAll('[data-imp-verifier]').forEach((b) => {
    const type = b.dataset.impVerifier;
    b.onclick = () => agir(b, async () => { const x=etat.imports[type];x.verif = await api('POST', `/hopitaux/${h.id}/import/verifier`, { type, ...(x.format==='xlsx'?{contenu_xlsx:x.contenu,mapping:x.mapping}:{contenu:x.contenu}) }); });
  });
  v.querySelectorAll('[data-imp-importer]').forEach((b) => {
    const type = b.dataset.impImporter;
    b.onclick = () => agir(b, async () => {
      const x = etat.imports[type];
      const r = await api('POST', `/hopitaux/${h.id}/import/importer`, { type, ...(x.format==='xlsx'?{contenu_xlsx:x.contenu,mapping:x.mapping}:{contenu:x.contenu}), empreinte: x.verif.empreinte });
      delete etat.imports[type];
      if (r.invitations_envoyees) toast(`${r.invitations_envoyees} invitation(s) sécurisée(s) envoyée(s).`);
      return r;
    }, (r) => `Import fait : ${pl('{n|aucune création|# création|# créations}', { n: r.resume.creer })}, ${pl('{n|aucune mise à jour|# mise à jour|# mises à jour}', { n: r.resume.maj })}.`);
  });
  v.querySelectorAll('[data-map-type]').forEach(s=>s.onchange=()=>{const item=etat.imports[s.dataset.mapType];if(!item)return;if(s.value)item.mapping[s.dataset.mapCible]=s.value;else delete item.mapping[s.dataset.mapCible];item.verif=null;});
  brancherEditeurStructure(v,h);
}

function brancherEditeurStructure(v,h){
  const form=$('#sh-structure-form',v);if(!form)return;
  const types=COLONNES_STRUCTURE, labels={departements:'Département',services:'Service',unites:'Unité',etages:'Étage',chambres:'Chambre',lits:'Lit',civieres:'Civière'};
  const champs={
    departements:['departement','code','attributs_json','actif'],services:['service','code','departement','attributs_json','actif'],
    unites:['unite','type_unite','service','departement','attributs_json','actif'],etages:['unite','etage','aile','attributs_json','actif'],
    chambres:['unite','chambre','etage','type_chambre','capacite','accessible','attributs_json','restrictions_json','statut_operationnel','actif'],
    lits:['unite','chambre','lit','isolement','pression_negative','ventilation','telemetrie','categorie','attributs_json','actif'],
    civieres:['civiere','categorie','unite','attributs_json','actif']};
  let structure=null;const typeSel=$('#sh-structure-type',v), existSel=$('#sh-structure-existant',v), zone=$('#sh-structure-champs',v), arbre=$('#sh-structure-arbre',v);
  const nomChamp={departement:'Département',service:'Service',unite:'Unité',etage:'Étage',chambre:'Chambre',lit:'Identifiant du lit',civiere:'Identifiant de la civière',code:'Code',type_unite:'Type d’unité',type_chambre:'Type de chambre',capacite:'Capacité déclarée',accessible:'Accessible',aile:'Aile',categorie:'Catégorie',isolement:'Isolement',pression_negative:'Pression négative',ventilation:'Ventilation',telemetrie:'Télémétrie',attributs_json:'Attributs (JSON)',restrictions_json:'Restrictions (JSON)',statut_operationnel:'État opérationnel',actif:'Actif'};
  const cleLigne=(t,r)=>({departements:r.code,services:r.code,unites:r.unite,etages:`${r.unite} · ${r.etage}`,chambres:`${r.unite} · ${r.chambre}`,lits:r.lit,civieres:r.civiere}[t]);
  const renduArbre=()=>{
    if(!structure)return;
    const deps=structure.departements.map(d=>`<tr><td>Département</td><td>${esc(d.departement)} · ${esc(d.code)}</td><td>${d.actif?'Actif':'Inactif'}</td></tr>`);
    for(const u of structure.unites){const serv=structure.services.find(s=>s.service===u.service);deps.push(`<tr><td>Unité</td><td>↳ ${esc(u.departement||serv?.departement||'—')} / ${esc(u.service||'—')} / ${esc(u.unite)}</td><td>${u.actif?'Actif':'Inactif'}</td></tr>`);
      for(const ch of structure.chambres.filter(x=>x.unite===u.unite)){const nbLits=structure.lits.filter(x=>x.unite===u.unite&&x.chambre===ch.chambre).length;deps.push(`<tr><td>Chambre</td><td>　↳ ${esc(ch.etage||'')} / ${esc(ch.chambre)} · ${nbLits}/${esc(ch.capacite||'—')} lits</td><td>${ch.actif?'Actif':'Inactif'} · ${esc(ch.statut_operationnel||'')}</td></tr>`);
        for(const l of structure.lits.filter(x=>x.unite===u.unite&&x.chambre===ch.chambre))deps.push(`<tr><td>Lit</td><td>　　 ↳ ${esc(l.lit)}</td><td>${l.actif?'Actif':'Inactif'}</td></tr>`);}}
    for(const c of structure.civieres)deps.push(`<tr><td>Civière</td><td>${esc(c.unite||'—')} / ${esc(c.civiere)}</td><td>${c.actif?'Actif':'Inactif'}</td></tr>`);
    arbre.innerHTML=`<div class="tableau"><table class="compact"><thead><tr><th>Niveau</th><th>Rattachement et capacité calculée</th><th>État</th></tr></thead><tbody>${deps.join('')||'<tr><td colspan="3">Aucune structure configurée.</td></tr>'}</tbody></table></div>`;
  };
  const chargerType=()=>{
    const t=typeSel.value, rows=structure?.[t]||[];existSel.innerHTML=`<option value="">Nouvel élément</option>${rows.map((r,i)=>`<option value="${i}">${esc(cleLigne(t,r))}</option>`).join('')}`;
    zone.innerHTML=champs[t].map(k=>{const id=`sh-structure-${k}`;if(['actif','accessible','isolement','pression_negative','ventilation','telemetrie'].includes(k))return `<div class="champ"><label class="lbl" for="${id}">${esc(nomChamp[k])}</label><select id="${id}" data-k="${k}"><option value="">—</option><option value="oui">Oui</option><option value="non">Non</option></select></div>`;
      if(k==='statut_operationnel')return `<div class="champ"><label class="lbl" for="${id}">${esc(nomChamp[k])}</label><select id="${id}" data-k="${k}"><option value="actif">Actif</option><option value="maintenance">Maintenance</option><option value="ferme">Fermée</option></select></div>`;
      const big=k.endsWith('_json');return `<div class="champ${big?' large':''}"><label class="lbl" for="${id}">${esc(nomChamp[k]||k)}</label>${big?`<textarea id="${id}" data-k="${k}" rows="2">{}</textarea>`:`<input id="${id}" data-k="${k}" ${k==='capacite'?'type="number" min="1" max="100"':''}>`}</div>`;}).join('');
  };
  const prefill=()=>{const t=typeSel.value, i=existSel.value;if(i==='')return;const r=structure?.[t]?.[Number(i)];if(!r)return;zone.querySelectorAll('[data-k]').forEach(el=>{const k=el.dataset.k;let val=r[k];if(k==='actif'||['accessible','isolement','pression_negative','ventilation','telemetrie'].includes(k))val=val===true?'oui':val===false?'non':val??'';if(k.endsWith('_json')&&val&&typeof val==='object')val=JSON.stringify(val);el.value=val??'';});};
  typeSel.onchange=()=>{chargerType();};existSel.onchange=prefill;chargerType();
  api('GET',`/hopitaux/${h.id}/structure`).then(data=>{structure=data;renduArbre();chargerType();}).catch(e=>{toast(e.message,true);});
  form.onsubmit=async ev=>{ev.preventDefault();const t=typeSel.value, cols=types[t].split(';'), row=Object.fromEntries([...zone.querySelectorAll('[data-k]')].map(x=>[x.dataset.k,x.value]));
    const quote=x=>{const s=String(x??'');return /[;"\r\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;};const contenu=`${cols.join(';')}\n${cols.map(c=>quote(row[c])).join(';')}\n`;
    const out=$('#sh-structure-resultat',v);out.textContent='Vérification…';
    try{const check=await api('POST',`/hopitaux/${h.id}/import/verifier`,{type:t,contenu});if(check.nb_erreurs){out.textContent=check.erreurs.map(e=>`L${e.ligne} ${e.colonne||''}: ${messageImport(e)}`).join(' · ');return;}
      const total=check.resume.creer+check.resume.maj;if(!total){out.textContent='Aucun changement à enregistrer.';return;}
      const cle=check.actions.map(x=>x.cle).join(', ');if(!confirm(`Valider ${labels[t].toLowerCase()} ${cle} : ${check.resume.creer} création(s), ${check.resume.maj} mise(s) à jour ?`))return;
      await api('POST',`/hopitaux/${h.id}/import/importer`,{type:t,contenu,empreinte:check.empreinte});out.textContent='Enregistré et journalisé.';structure=await api('GET',`/hopitaux/${h.id}/structure`);renduArbre();chargerType();existSel.value='';toast('Structure mise à jour via l’import sécurisé.');
    }catch(e){out.textContent=e.message;toast(e.message,true);}
  };
}

/* ---------------- journal SH ---------------- */
/* Console des intégrations : logiciels connectés, état, simulation ou réel, erreurs, versions ; jamais de secret. */
const ETAT_INTEGRATION = { actif: 'Active', silencieux: 'Sans activité depuis 24 h', jamais_utilise: 'Jamais utilisée', erreurs: 'Erreurs (7 jours)', suspendu: 'Suspendue', desactive: 'Désactivée' };
async function vueIntegrations(v) {
  etat.envIntegrations = etat.envIntegrations || 'demo_abc';
  const d = await api('GET', `/integrations?environnement=${encodeURIComponent(etat.envIntegrations)}`);
  const ligne = (c) => `<tr><td><b>${esc(c.client || '—')}</b><div class="note">${esc(c.client_nom || '')}</div></td><td>${esc(c.nom)}</td>
    <td>${esc(c.genre === 'connecteur' ? (c.portees || []).join(', ') : c.genre === 'connect' ? 'Arrimo Connect v1' : `Webhook · ${(c.portees || []).length} événement(s)`)}</td>
    <td>${c.simule ? '<span class="badge">Simulation</span>' : '<span class="badge">Réel</span>'}</td>
    <td>${esc(ETAT_INTEGRATION[c.etat] || c.etat)}</td><td class="num">${c.messages_7j ?? '—'}</td><td class="num">${c.erreurs_7j ?? '—'}</td><td class="num">${c.doublons_7j ?? '—'}</td>
    <td class="note">${c.derniere_activite ? esc(quand(c.derniere_activite)) : '—'}</td></tr>`;
  v.innerHTML = `<div class="entete"><div><h2>Intégrations</h2><p>Logiciels connectés à l’environnement choisi : état, simulation ou réel, volumes, erreurs et doublons écartés.
    Aucune clé ni secret n’est affiché : ils sont hachés côté serveur et remis une seule fois au contact technique.</p></div>
    <label>Environnement <select id="int-env">${(d.environnements || []).map((e) => `<option value="${esc(e.code)}"${e.code === etat.envIntegrations ? ' selected' : ''}>${esc(e.nom)}</option>`).join('')}</select></label></div>
    ${d.versions ? `<p class="note">Versions d’API : ${Object.entries(d.versions).map(([k, x]) => `${esc(k)} ${esc(x)}`).join(' · ')}</p>` : ''}
    <div class="tableau"><table><thead><tr><th>Client</th><th>Connexion</th><th>Portée</th><th>Nature</th><th>État</th><th>Messages 7 j</th><th>Erreurs / abandons</th><th>Doublons / en attente</th><th>Dernière activité</th></tr></thead>
    <tbody>${(d.connexions || []).map(ligne).join('') || '<tr><td colspan="9" class="note">Aucune connexion.</td></tr>'}</tbody></table></div>
    <h3>Journal technique (50 derniers messages reçus)</h3><div class="tableau"><table><thead><tr><th>Reçu</th><th>Connecteur</th><th>Événement</th><th>Statut</th><th>Identifiant</th><th>Détail</th></tr></thead>
    <tbody>${(d.journal || []).map((j) => `<tr><td class="note">${esc(quand(j.recu_le))}</td><td>${esc(j.connecteur)}</td><td>${esc(j.evenement)}</td><td>${esc(j.statut)}</td><td class="note">${esc(j.identifiant)}</td><td class="note">${esc(j.detail)}</td></tr>`).join('') || '<tr><td colspan="6" class="note">Aucun message.</td></tr>'}</tbody></table></div>
    <h3>Envois sortants en échec ou en attente</h3><div class="tableau"><table><thead><tr><th>Créé</th><th>Webhook</th><th>Événement</th><th>Statut</th><th>Tentatives</th><th>Dernière erreur</th></tr></thead>
    <tbody>${(d.echecs_webhooks || []).map((j) => `<tr><td class="note">${esc(quand(j.cree_le))}</td><td>${esc(j.webhook)}</td><td>${esc(j.evenement)}</td><td>${esc(j.statut)}</td><td class="num">${j.tentatives}</td><td class="note">${esc(j.erreur)}</td></tr>`).join('') || '<tr><td colspan="6" class="note">Aucun.</td></tr>'}</tbody></table></div>`;
  $('#int-env').onchange = (ev) => { etat.envIntegrations = ev.target.value; afficher(); };
}
async function vueJournal(v, avant) {
  const lignes = await api('GET', `/journal${avant ? `?avant=${avant}` : ''}`);
  const html = lignes.map((j) => `<tr><td class="note">${esc(quand(j.date))}</td><td>${esc(j.utilisateur || '—')}</td><td><b>${esc(j.action)}</b></td>
    <td>${esc(j.cible || '')}${j.hopital ? `<div class="note">${esc(j.hopital)}</div>` : ''}</td><td class="note">${esc(j.detail || '')}</td></tr>`).join('');
  if (avant) { $('#journal-corps').insertAdjacentHTML('beforeend', html); } else {
    v.innerHTML = `<div class="entete"><div><h2>Journal SH</h2><p>Qui a fait quoi et quand dans la console. Ce journal ne peut être ni modifié ni effacé, même directement dans la base.</p></div></div>
      <div class="tableau"><table><thead><tr><th>Date</th><th>Qui</th><th>Action</th><th>Cible</th><th>Détail</th></tr></thead><tbody id="journal-corps">${html}</tbody></table></div><div class="plus" id="journal-plus"></div>`;
  }
  $('#journal-plus').innerHTML = lignes.length === 100 ? '<button class="btn" id="b-plus">Voir les entrées précédentes</button>' : '';
  const plus = $('#b-plus');
  if (plus) plus.onclick = () => vueJournal(v, lignes[lignes.length - 1].id).catch((e) => toast(e.message, true));
}

/* ---------------- équipe SH ---------------- */
async function vueEquipe(v) {
  const equipe = await api('GET', '/equipe');
  const invitations = await api('GET', '/invitations');
  const moi = etat.moi.utilisateur;
  v.innerHTML = `<div class="entete"><div><h2>Équipe SH</h2><p>Comptes de la console. La double authentification est obligatoire pour chacun, dès la première connexion.</p></div></div>
    <div class="deux"><div class="panneau-c"><h3>Nouveau membre</h3>
        <div class="champ"><label class="lbl" for="m-nom">Nom</label><input id="m-nom" autocomplete="off"></div>
        <div class="champ"><label class="lbl" for="m-email">Courriel</label><input id="m-email" type="email" autocomplete="off"></div>
        <div class="champ"><label class="lbl" for="m-role">Rôle</label><select id="m-role"><option value="support">Support</option><option value="commercial">Commercial</option><option value="implantation">Implantation</option><option value="formation">Formation</option><option value="finance">Finance</option><option value="administration">Administration</option></select></div>
        <button class="btn pri" id="b-membre">Envoyer l’invitation</button>
        <p class="note">La personne choisit son propre mot de passe avec un lien individuel à usage unique. Aucun mot de passe n’est affiché.</p></div>
      <div><div class="tableau"><table><thead><tr><th>Membre</th><th>Rôle et sécurité</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
      ${equipe.map((m) => `<tr><td><span class="donnee">${esc(m.nom)}</span>${presenceHTML(m.id)}${m.actif ? '' : ` <span class="badge">${m.archive_le ? 'Archivé' : 'Désactivé'}</span>`}<div class="note">${esc(m.email)}${m.fonction ? ` · ${esc(m.fonction)}` : ''}</div></td>
        <td><select data-role="${m.id}"${m.id === moi.id ? ' disabled' : ''}>${['administration', 'commercial', 'implantation', 'formation', 'support', 'finance'].map((r) => `<option value="${r}"${m.role === r ? ' selected' : ''}>${esc(LIB.role[r]||r)}</option>`).join('')}</select><div class="note">${m.totp_actif ? 'Double authentification' : 'Double authentification à activer'}</div></td>
        <td class="note">${m.derniere_connexion ? esc(quand(m.derniere_connexion)) : 'Jamais'}</td>
        <td><button class="btn" data-aide="${m.id}">Aider à se connecter</button>${m.id === moi.id ? '<span class="note">Vous</span>' : `<div class="ligne serre"><button class="btn" data-reinit="${m.id}" data-nom="${esc(m.nom)}"${m.archive_le ? ' disabled' : ''}>Récupérer la MFA</button>
          <button class="btn${m.actif ? ' dan' : ''}" data-actif="${m.id}" data-val="${!m.actif}"${m.archive_le ? ' disabled' : ''}>${m.actif ? 'Désactiver' : 'Réactiver'}</button></div>`}</td></tr>`).join('')}</tbody></table></div>
      ${invitations.length ? `<section class="panneau-c"><h3>Invitations en attente ou expirées</h3><div class="tableau"><table><thead><tr><th>Destinataire</th><th>Rôle</th><th>Expire</th><th>Action</th></tr></thead><tbody>${invitations.map((i) => `<tr><td>${esc(i.nom)}<div class="note">${esc(i.email)}</div></td><td>${esc(i.role)}</td><td class="note">${esc(quand(i.expire_le))}${new Date(i.expire_le)<new Date()?' · Expirée':''}</td><td>${i.utilisateur_id?'':`<button class="btn" data-renvoyer="${i.id}">Renvoyer l’invitation</button>`}</td></tr>`).join('')}</tbody></table></div></section>` : '<p class="note">Aucune invitation en attente.</p>'}</div></div>`;
  $('#b-membre').onclick = (ev) => agir(ev.target, async () => {
    const r = await api('POST', '/equipe', { nom: $('#m-nom').value, email: $('#m-email').value, role: $('#m-role').value });
    return r;
  }, 'Invitation envoyée.');
  v.querySelectorAll('[data-reinit]').forEach((b) => {
    b.onclick = () => modale(`Envoyer un lien à ${b.dataset.nom}`, '<p>Un lien individuel à usage unique sera envoyé. Les sessions existantes seront révoquées et la personne devra reconfigurer sa double authentification.</p>',
      [{ label: 'Annuler' }, { label: 'Envoyer', pri: true, run: async () => {
        try {
          await api('POST', `/equipe/${b.dataset.reinit}/inviter`);
          toast('Lien envoyé.'); await afficher();
          return true;
        } catch (e) { toast(e.message, true); return false; }
      } }]);
  });
  v.querySelectorAll('[data-role]').forEach((s) => { s.onchange = () => agir(s, () => api('PUT', `/equipe/${s.dataset.role}/role`, { role: s.value }), 'Rôle modifié.'); });
  v.querySelectorAll('[data-actif]').forEach((b) => { b.onclick = () => agir(b, () => api('PUT', `/equipe/${b.dataset.actif}`, { actif: b.dataset.val === 'true' }), 'Compte modifié.'); });
  v.querySelectorAll('[data-aide]').forEach(b => { b.onclick=()=>aiderConnexion(equipe.find(m=>String(m.id)===b.dataset.aide),invitations); });
  v.querySelectorAll('[data-renvoyer]').forEach(b=>{b.onclick=()=>agir(b,()=>api('POST',`/invitations/${b.dataset.renvoyer}/renvoyer`,{}),'Invitation renvoyée ; ancien lien révoqué.');});
}

/* ---------------- mon compte ---------------- */
async function vueCompte(v) {
  const u = etat.moi.utilisateur;
  v.innerHTML = `<div class="entete"><div><h2>Mon compte</h2><p><span class="donnee">${esc(u.nom)}</span> · ${esc(u.email)} · double authentification active</p></div></div>
    <form class="panneau-c compte" id="f-fuseau"><h3>Préférence de fuseau horaire</h3><p class="note">Les heures affichées dans la console suivent cette préférence; les échéances contractuelles conservent le fuseau de l’établissement.</p><div class="champ"><label class="lbl" for="m-fuseau">Fuseau IANA</label><input id="m-fuseau" maxlength="80" required value="${esc(u.fuseau_horaire||'America/Toronto')}" placeholder="America/Toronto"></div><button class="btn" type="submit">Enregistrer le fuseau</button></form>
    <form class="panneau-c compte" id="f-apparence"><h3>Apparence</h3><p class="note">Appliquée tout de suite à toutes vos pages, sur tous vos appareils. « Selon le soleil » passe en sombre entre le coucher et le lever du soleil à la position approximative de cet appareil, si vous l’autorisez; sinon la préférence du système s’applique.</p>
      <fieldset class="choix-apparence"><legend class="lbl">Mode d’affichage</legend>${[['clair','Clair'],['sombre','Sombre'],['automatique','Automatique (système)'],['soleil','Selon le soleil']].map(([c,l])=>`<label class="case"><input type="radio" name="m-apparence" value="${c}"${(u.apparence||'automatique')===c?' checked':''}> ${l}</label>`).join('')}</fieldset>
      <p class="note" id="m-apparence-lieu">${window.ArrimoApparence?.lieu()?'Position approximative enregistrée sur cet appareil.':'Aucune position enregistrée sur cet appareil.'}</p>
</form>
    <form class="panneau-c compte" id="f-mdp"><h3>Changer de mot de passe</h3>
      <div class="champ"><label class="lbl" for="m-actuel">Mot de passe actuel</label><input id="m-actuel" type="password" autocomplete="current-password"></div>
      <div class="champ"><label class="lbl" for="m-nouveau">Nouveau mot de passe</label><input id="m-nouveau" type="password" autocomplete="new-password"></div>
      <div class="champ"><label class="lbl" for="m-confirme">Confirmer</label><input id="m-confirme" type="password" autocomplete="new-password"></div>
      <p class="note">Au moins 12 caractères, avec des lettres et des chiffres. Vos autres sessions seront fermées.</p>
      <div><button class="btn pri" type="submit">Enregistrer</button></div></form>`;
  $('#f-mdp').onsubmit = (e) => {
    e.preventDefault();
    if ($('#m-nouveau').value !== $('#m-confirme').value) { toast('Les deux mots de passe sont différents.', true); return; }
    agir(null, () => api('PUT', '/moi/mot-de-passe', { actuel: $('#m-actuel').value, nouveau: $('#m-nouveau').value }), 'Mot de passe enregistré.');
  };
  v.querySelectorAll('input[name=m-apparence]').forEach(r=>{r.onchange=()=>choisirApparence(r.value);});
  $('#f-apparence').onsubmit=e=>e.preventDefault();
  $('#f-fuseau').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const r=await api('PUT','/moi/fuseau-horaire',{fuseau_horaire:$('#m-fuseau').value.trim()});u.fuseau_horaire=r.fuseau_horaire;toast('Préférence de fuseau enregistrée.');await afficher();}catch(err){toast(err.message,true);}finally{if(b.isConnected)b.disabled=false;}};
  await afficherSessions(v,u.id,false);
}

/* ---------------- démarrage ---------------- */
const jetonRecuperation = new URLSearchParams(location.hash.slice(1)).get('recuperation');
$('#b-oubli').onclick=()=>{ $('#o-message').textContent=''; montrer('#f-oubli'); };
$('#b-oubli-retour').onclick=()=>montrer('#f-connexion');
$('#f-oubli').onsubmit=async e=>{
  e.preventDefault(); const b=e.submitter; b.disabled=true;
  try { const r=await api('POST','/mot-de-passe/demander',{email:$('#o-email').value}); $('#o-message').textContent=r.message; }
  catch(err){ $('#o-message').textContent=err.message; }finally{ b.disabled=false; }
};
$('#f-recuperation').onsubmit=async e=>{
  e.preventDefault();
  if($('#r-nouveau').value!==$('#r-confirme').value){$('#r-message').textContent='Les deux mots de passe sont différents.';return;}
  const b=e.submitter;b.disabled=true;
  try{await api('POST','/mot-de-passe/reinitialiser',{jeton:jetonRecuperation,nouveau:$('#r-nouveau').value});
    $('#r-nouveau').value='';$('#r-confirme').value='';montrer('#f-connexion');toast('Mot de passe enregistré. Connectez-vous avec votre code de double authentification.');
  }catch(err){$('#r-message').textContent=err.message;}finally{b.disabled=false;}
};
function initialiserSH(){
if (jetonRecuperation) {
  etat.token=null;ecrire('sh-token',null);history.replaceState(null,'',location.pathname+location.search);montrer('#f-recuperation');
} else if (new URLSearchParams(location.hash.slice(1)).has('invitation')) {
  etat.token = null; ecrire('sh-token', null); montrer('#f-invitation');
} else if (etat.token) demarrer(); else montrer('#f-connexion');
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialiserSH,{once:true});else initialiserSH();
