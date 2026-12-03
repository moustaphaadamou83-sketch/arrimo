'use strict';
/** Audit de sécurité du 3 déc. 2026 : correctifs prouvés sans base de données. */
const test = require('node:test');
const assert = require('node:assert');
const { cellule, neutraliser } = require('../src/csv');

test('CSV : une valeur saisie ne devient jamais une formule ; les nombres restent intacts', () => {
  for (const v of ['=HYPERLINK("http://x","clic")', '+cmd', '-2+3', '@SUM(A1)', '\t=1']) assert.ok(neutraliser(v).startsWith("'"), v);
  for (const v of ['-3', '12', '-2.5', '0,75', 'Résidence', '']) assert.strictEqual(neutraliser(v), v);
  assert.strictEqual(cellule('a;b'), '"a;b"');
  assert.strictEqual(cellule('=1;2'), `"'=1;2"`);
  assert.strictEqual(cellule(null), '');
});

test('CSV : les exports réels passent par la cellule sûre (visites des prestataires)', () => {
  const sortie = require('../src/visites').csv({ lignes: [{ residence: '=cmd|"/c calc"!A1', prestataire: '@x', type_visite: 'soins', prevues: 2, faites: -1, manquees: 0, soins_rpa: 0 }] });
  const ligne = sortie.split('\r\n')[1];
  assert.ok(!/(^|;)"?[=@]/.test(ligne), ligne);
  assert.match(ligne, /;-1;/);
});
