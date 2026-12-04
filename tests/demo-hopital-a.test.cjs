'use strict';
/** Patients fictifs de l'Hôpital A pour la démonstration (4 déc. 2026) : démo seulement, aucune donnée clinique. */
const test = require('node:test');
const assert = require('node:assert');
test('Hôpital A : refusé hors démonstration', async () => {
  const avant = process.env.ARRIMO_ENV; process.env.ARRIMO_ENV = 'recette';
  try { await assert.rejects(require('../db/demo-hopital-a').preparerHopitalA({}), /démonstration/); } finally { process.env.ARRIMO_ENV = avant; }
});
test('Hôpital A : identités fictives, orientations et besoins valides, aucun diagnostic', () => {
  const { NSA, URGENCE } = require('../db/demo-hopital-a');
  const codes = ['marchette', 'fauteuil', 'leve_personne', 'unite_securisee', 'oxygene', 'soins_particuliers'];
  assert.strictEqual(NSA.length, 4); assert.strictEqual(URGENCE.length, 6);
  for (const p of NSA) assert.ok(p.besoins.codes.every((c) => codes.includes(c)), p.nom);
  const texte = JSON.stringify({ NSA, URGENCE });
  assert.doesNotMatch(texte, /diagnos|pathologie|symptôme|maladie|douleur|fracture|cancer|démence/i);
});
