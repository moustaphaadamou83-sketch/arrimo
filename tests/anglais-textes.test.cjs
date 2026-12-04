'use strict';
/** Textes enregistrés en anglais et disponibilité par chambre (4 déc. 2026). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const te = require('../src/textes-en');

test('Textes enregistrés : détails, étapes, postes, zones et types passent en anglais', () => {
  const cas = {
    'Retour reçu (CO-00009)': 'Return received (CO-00009)',
    'Départ préparé vers Hôpital B — Mont-Clair ; identité vérifiée': 'Departure prepared to Hôpital B — Mont-Clair; identity verified',
    'Assigné à la demande d’admission n° 144 (externe)': 'Assigned to admission request no. 144 (external)',
    'Motif : Transfert vers l’urgence demandé par l’équipe': 'Reason: Transfer to the ER requested by the team',
    'Coordonnatrice des lits': 'Bed coordinator', 'Aile B': 'Wing B', 'Étage 2': 'Floor 2', 'Tout l’hôpital': 'Whole hospital',
    'Nettoyage confirmé': 'Cleaning confirmed', 'Départ du patient': 'Patient departure', 'Médecine': 'Medicine',
  };
  for (const [fr, en] of Object.entries(cas)) assert.strictEqual(te.traduireTexte(fr), en, fr);
  // Un texte saisi par une personne reste tel quel ; les noms d'unité propres aussi
  assert.strictEqual(te.traduireTexte('Merci, j’apporterai des vêtements.'), 'Merci, j’apporterai des vêtements.');
  assert.strictEqual(te.traduireTexte('Unité des Lilas'), 'Unité des Lilas');
});

test('Réponse traduite : copie seulement (le cache français reste intact), clés limitées', () => {
  const fr = { lignes: [{ detail: 'Nettoyage confirmé', type: 'ressource en santé mentale', nom: 'Médecine', action: 'Changement d’état' }] };
  const avant = JSON.stringify(fr);
  const en = te.traduireReponse(fr, 'en');
  assert.strictEqual(JSON.stringify(fr), avant);
  assert.strictEqual(en.lignes[0].detail, 'Cleaning confirmed');
  assert.strictEqual(en.lignes[0].type, 'mental health resource');
  assert.strictEqual(en.lignes[0].nom, 'Médecine', 'les noms ne sont pas traduits');
  assert.strictEqual(en.lignes[0].action, 'Changement d’état', 'l’action reste la clé française (libellé traduit par l’interface)');
  assert.strictEqual(te.traduireReponse(fr, 'fr'), fr);
});

test('Administration et structure : valeurs enregistrées renvoyées telles quelles (formulaires pré-remplis)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');
  assert.match(src, /traduireReponse\(r, 'en'\)/);
  assert.match(src, /!\/\^\\\/\(admin\|structure\)/);
});

test('Disponibilité par chambre : lits libres, chambres entièrement ou partiellement libres', () => {
  const s = { window: {}, document: { documentElement: { lang: 'fr' } } };
  vm.createContext(s); vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/dispo-chambres.js'), 'utf8'), s);
  const lits = [
    { code: '101A', etat: 'libre', unite: 'U1', chambre: '101', confirme: true }, { code: '101B', etat: 'libre', unite: 'U1', chambre: '101' },
    { code: '102A', etat: 'libre', unite: 'U1', chambre: '102' }, { code: '102B', etat: 'occupe', unite: 'U1', chambre: '102' },
    { code: '103', etat: 'occupe', unite: 'U1', chambre: '103' }, { code: '104', etat: 'nettoyage', unite: 'U2', chambre: '104' },
    { code: '101', etat: 'libre', unite: 'U2', chambre: '101' },
  ];
  const r = s.window.ArrimoDispoChambres.calculer(lits);
  assert.strictEqual(r.libres, 4);
  assert.strictEqual(r.confirmes, 1);
  assert.strictEqual(r.entieres.length, 2, 'U1-101 et U2-101 (même numéro, unités différentes)');
  assert.strictEqual(r.partielles.length, 1);
  assert.strictEqual(r.partielles[0].libres.map((l) => l.code).join(','), '102A');
  assert.strictEqual(r.preparation, 1);
  const html = s.window.ArrimoDispoChambres.html(lits);
  assert.match(html, /chambres entièrement libres/);
  assert.match(html, /1 lit\(s\) libre\(s\) sur 2/);
  s.document.documentElement.lang = 'en';
  assert.match(s.window.ArrimoDispoChambres.html(lits), /fully free rooms/);
});

test('Confirmation : une seule règle (durée réglée par établissement) dans tous les compteurs, plus aucune fenêtre fixe de 24 h', () => {
  const { confirmeeSql } = require('../src/confirmation-validite');
  assert.match(confirmeeSql('l'), /confirmation_lit_validite_min/);
  for (const f of ['chrono-regional', 'places-chsld', 'destinations', 'chsld', 'og-territoire']) {
    const src = fs.readFileSync(path.join(__dirname, `../src/${f}.js`), 'utf8');
    assert.doesNotMatch(src, /disponibilite_confirmee_le >= now\(\) - interval '24 hours'/, f);
    assert.doesNotMatch(src, /disponibilite_confirmee_le\)\.getTime\(\) <= 86400000/, f);
  }
});
