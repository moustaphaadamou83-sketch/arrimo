'use strict';
/** db/schema.sql est rejoué à chaque installation : une contrainte redéfinie plusieurs fois doit porter partout la même liste complète,
 *  sinon une ancienne version plus courte refuse des lignes déjà valides (incident du 30 nov. 2026 : horodatages_objet_check). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('schéma rejouable : chaque contrainte redéfinie est identique partout', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8').replace(/--[^\n]*/g, '');
  const defs = new Map();
  for (const m of sql.matchAll(/ADD CONSTRAINT\s+([a-z_]+)\s+(CHECK\s*\([\s\S]*?\));/g)) {
    const corps = m[2].replace(/\s+/g, ' ').trim();
    if (!defs.has(m[1])) defs.set(m[1], new Set());
    defs.get(m[1]).add(corps);
  }
  const divergentes = [...defs].filter(([, s]) => s.size > 1).map(([n, s]) => `${n} : ${[...s].join('  ≠  ')}`);
  assert.deepStrictEqual(divergentes, []);
});
