'use strict';
/**
 * Cahier de stabilisation (29 nov. 2026) dans un vrai navigateur (Chromium) : tableau de répartition du CCS (sens, filtres, OG en lot,
 * enchaînement) sur ordinateur et tablette, et bandeau de préalertes de l'établissement (reçue → prise en compte). Données fictives.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { demarrerServeur } = require('./serveur-test.cjs');
const { creerPool } = require('../src/db');
const { creerApp } = require('../src/app');
const { viderBase } = require('../db/vider');
const { seed, MOT_DE_PASSE_DEMO } = require('../db/seed');
const { hacher } = require('../src/auth');

let pool; let serveur; let base; let nav; const ids = {};
const CAPTURES = path.join(__dirname, '..', 'captures', 'stabilisation'); fs.mkdirSync(CAPTURES, { recursive: true });
const jeton = async (email) => (await (await fetch(`${base}/api/connexion`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, mot_de_passe: MOT_DE_PASSE_DEMO }) })).json()).token;
const api = async (tk, methode, chemin, corps) => { const r = await fetch(`${base}/api${chemin}`, { method: methode, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: corps ? JSON.stringify(corps) : undefined }); return { statut: r.status, corps: await r.json().catch(() => null) }; };
const dans = (min) => new Date(Date.now() + min * 60000).toISOString();
const debord = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.before(async () => {
  require('./routeur-fictif.cjs').activer();
  pool = creerPool(process.env.TEST_DATABASE_URL); await viderBase(pool); await seed(pool, { silencieux: true });
  serveur = await demarrerServeur(creerApp(pool)); base = `http://127.0.0.1:${serveur.address().port}`;
  const e = (await pool.query("SELECT id, config_id FROM etablissements WHERE code = 'MB'")).rows[0]; ids.mb = e.id;
  ids.sl = (await pool.query("SELECT id FROM etablissements WHERE code = 'SL'")).rows[0].id;
  await pool.query(`UPDATE etablissements SET modules = COALESCE(modules, '{}'::jsonb) || '{"transport_planifie": true, "liaison_secours": true}' WHERE id IN ($1, $2)`, [ids.mb, ids.sl]);
  const org = async (code, profils) => (await pool.query('INSERT INTO organisations_secours (code, nom, type, profils, config_id) VALUES ($1, $1, $2, $3, $4) RETURNING id',
    [code, profils.includes('ccs') ? 'ccs' : 'ambulancier', profils, e.config_id])).rows[0].id;
  ids.amb = await org('AMB-UI', ['ambulance']); ids.ccs = await org('CCS-UI', ['ccs']);
  for (const n of ['UI-01', 'UI-02', 'UI-03']) await pool.query('INSERT INTO unites_secours (organisation_id, numero) VALUES ($1, $2)', [ids.amb, n]);
  const compte = async (email, role, o) => { const u = (await pool.query('INSERT INTO utilisateurs (email, nom, mot_de_passe_hash, role) VALUES ($1, $1, $2, $3) RETURNING id', [email, hacher(MOT_DE_PASSE_DEMO), role])).rows[0].id; await pool.query('INSERT INTO utilisateur_organisations VALUES ($1, $2)', [u, o]); };
  await compte('ccs.ui@demo.arrimo', 'repartiteur', ids.ccs); await compte('para.ui@demo.arrimo', 'paramedic', ids.amb);
  ids.tkH = await jeton('tremblay@demo.arrimo'); ids.tkC = await jeton('ccs.ui@demo.arrimo'); ids.tkP = await jeton('para.ui@demo.arrimo');
  ids.d = [];
  for (const [i, ref] of ['P-09001', 'P-09002', 'P-09003'].entries()) {
    const r = await api(ids.tkH, 'POST', '/transports-planifies', { etablissement_id: ids.mb, organisation_id: ids.amb, motif_transport: 'transfert_stable',
      destination_id: ids.sl, plage_debut: dans(20 + i * 10), plage_fin: dans(90 + i * 10), type_vehicule: 'ambulance', reference: ref });
    assert.strictEqual(r.statut, 200, JSON.stringify(r.corps)); ids.d.push(r.corps.id);
  }
  nav = await chromium.launch(process.env.ARRIMO_CHROMIUM ? { executablePath: process.env.ARRIMO_CHROMIUM } : {});
});
test.after(async () => { await nav?.close(); serveur?.close(); await pool?.end(); });

for (const [nom, vp] of [['ordinateur', { width: 1366, height: 900 }], ['tablette', { width: 820, height: 1180, isMobile: true, hasTouch: true }]]) {
  test(`CCS · ${nom} : tableau de répartition par sens, recommandations OG en lot, aucune erreur ni débordement`, { timeout: 90000 }, async () => {
    const ctx = await nav.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, locale: 'fr-CA' });
    const pg = await ctx.newPage(); const erreurs = []; pg.on('pageerror', (e) => erreurs.push(String(e)));
    await pg.addInitScript((tk) => { try { localStorage.setItem('arrimo-token', tk); localStorage.setItem('arrimo-secours-onglet', 'missions'); localStorage.setItem('arrimo-langue', 'fr'); } catch { /* */ } }, ids.tkC);
    await pg.goto(`${base}/secours.html`);
    await pg.waitForSelector('#dispatch-ccs', { timeout: 30000 });
    const txt = await pg.locator('#dispatch-ccs').innerText();
    assert.match(txt, /Entre hôpitaux/); assert.match(txt, /DT-/);
    await pg.click('[data-dsp-og]');
    await pg.waitForSelector('#dispatch-ccs [data-dsp-lot]', { timeout: 20000 });
    assert.match(await pg.locator('[data-dsp-lot]').innerText(), /Affecter les 3 recommandations OG/);
    await pg.screenshot({ path: path.join(CAPTURES, `ccs-dispatch-${nom}.png`), fullPage: true });
    assert.ok(await debord(pg) <= 0, 'aucun débordement horizontal');
    assert.deepStrictEqual(erreurs, []);
    await ctx.close();
  });
}

test('CCS : affectation en lot (deux appuis), puis préalertes dans le bandeau de l’hôpital destinataire ; prise en compte', { timeout: 120000 }, async () => {
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-CA' });
  const pg = await ctx.newPage(); const erreurs = []; pg.on('pageerror', (e) => erreurs.push(String(e)));
  await pg.addInitScript((tk) => { try { localStorage.setItem('arrimo-token', tk); localStorage.setItem('arrimo-secours-onglet', 'missions'); localStorage.setItem('arrimo-langue', 'fr'); } catch { /* */ } }, ids.tkC);
  await pg.goto(`${base}/secours.html`);
  await pg.waitForSelector('#dispatch-ccs [data-dsp-og]', { timeout: 30000 });
  await pg.click('[data-dsp-og]'); await pg.waitForSelector('[data-dsp-lot]');
  await pg.click('[data-dsp-lot]'); await pg.waitForSelector('[data-dsp-lot][data-arme="1"]');
  await pg.click('[data-dsp-lot]');
  for (let i = 0; i < 40; i += 1) {
    const n = (await pool.query('SELECT count(*)::int AS n FROM demandes_transport WHERE id = ANY($1) AND unite_id IS NOT NULL', [ids.d])).rows[0].n;
    if (n === 3) break; await new Promise((r) => setTimeout(r, 250));
  }
  assert.strictEqual((await pool.query('SELECT count(DISTINCT unite_id)::int AS n FROM demandes_transport WHERE id = ANY($1)', [ids.d])).rows[0].n, 3, 'trois véhicules distincts');
  assert.deepStrictEqual(erreurs, []); await ctx.close();
  // Établissement destinataire (SL) : bandeau de préalertes, reçu puis pris en compte
  const c2 = await nav.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-CA' });
  const h = await c2.newPage(); const e2 = []; h.on('pageerror', (e) => e2.push(String(e)));
  await h.addInitScript(() => { window.ARRIMO_VEILLE_MS = 1000; try { localStorage.setItem('arrimo-langue', 'fr'); localStorage.setItem('arrimo-premiers-pas', '1'); } catch { /* */ } });
  await h.goto(base); await h.fill('#c-email', 'bouchard@demo.arrimo'); await h.fill('#c-mdp', MOT_DE_PASSE_DEMO); await h.press('#c-mdp', 'Enter');
  await h.waitForSelector('body[data-pret="1"]', { timeout: 30000 });
  if (await h.locator('#b-premiers-pas-ok').isVisible().catch(() => false)) await h.click('#b-premiers-pas-ok');
  await h.waitForSelector('#pa-transport [data-pa-t-ok]', { timeout: 30000 });
  assert.match(await h.locator('#pa-transport').innerText(), /Un transport a été organisé/);
  await h.screenshot({ path: path.join(CAPTURES, 'hopital-prealertes.png') });
  const avant = await h.locator('#pa-transport [data-pa-t-ok]').count();
  await h.locator('#pa-transport [data-pa-t-ok]').first().click();
  await h.waitForFunction((n) => document.querySelectorAll('#pa-transport [data-pa-t-ok]').length < n, avant, { timeout: 15000 });
  assert.ok((await pool.query("SELECT 1 FROM prealertes_transport WHERE etablissement_id = $1 AND prise_en_compte_le IS NOT NULL", [ids.sl])).rowCount);
  assert.deepStrictEqual(e2, []); await c2.close();
});
