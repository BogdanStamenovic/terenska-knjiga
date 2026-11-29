'use strict';
// Motion (visual system v2.1): the in-app animation setting, the reduced-motion path, and the rule that an animation
// plays once for new or changed content and never replays when the same state is drawn again.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { test } = require('../lib/t');
const { loadApp, ROOT } = require('../lib/harness');

const NOW = '2026-11-11T10:00:00';
const fresh = (o = {}) => loadApp(Object.assign({ now: NOW }, o));
const APP = fs.readFileSync(path.join(ROOT, 'src', 'app.html'), 'utf8');
const CSS = APP.match(/<style>([\s\S]*?)<\/style>/)[1];
const count = (h, re) => (h.match(re) || []).length;

test('animation setting: default on, validated, chosen in the sites sheet, survives a reload, sets <html data-motion>', async () => {
  const a = await fresh();
  a.dom.document.documentElement = { lang: 'bs', dataset: {} };
  assert.strictEqual(a.run('S.motion'), 'on', 'default');
  for (const [v, want] of [['"xx"', 'on'], ['"<b>"', 'on'], ['7', 'on'], ['null', 'on'], ['"reduced"', 'reduced'], ['"on"', 'on']])
    assert.strictEqual(a.run(`checkState(Object.assign(snapshot(),{motion:${v}})).motion`), want, 'motion ' + v);
  a.run('S.ui="bs";S.active="r1";syncPack();openSites()');
  let sh = a.html('#sheet');
  assert.ok(/Animacije/.test(sh) && /data-act="fxSet" data-v="on"/.test(sh) && /data-act="fxSet" data-v="reduced"/.test(sh), 'setting in the sites sheet');
  assert.ok(/aria-checked="true" data-act="fxSet" data-v="on"/.test(sh), 'on is selected');
  a.click('fxSet', { v: 'reduced' });
  assert.strictEqual(a.run('S.motion'), 'reduced');
  assert.strictEqual(a.run('fxOn()'), false);
  assert.strictEqual(a.dom.document.documentElement.dataset.motion, 'reduced', 'CSS switch on <html>');
  sh = a.html('#sheet');
  assert.ok(/aria-checked="true" data-act="fxSet" data-v="reduced"/.test(sh), 'sheet redrawn with the new choice');
  assert.ok(/Animacije: Smanjene/.test(a.toastText()), 'toast: ' + a.toastText());
  a.click('fxSet', { v: '<img src=x>' });
  assert.strictEqual(a.run('S.motion'), 'on', 'unknown value from the page falls back to on');
  a.click('fxSet', { v: 'reduced' });
  await a.run('saveQ');
  const b = await fresh({ storage: a.storage });
  assert.strictEqual(b.run('S.motion'), 'reduced', 'kept after a reload');
  b.run('S.ui="en";openSites()');
  assert.ok(/Animations/.test(b.html('#sheet')) && /Reduced/.test(b.html('#sheet')), 'English');
});

test('reduced motion (in-app setting or the OS): no entrance, pop or pulse classes are written, toasts hide at once', async () => {
  for (const how of ['setting', 'os']) {
    const a = await fresh();
    if (how === 'setting') a.run('S.motion="reduced"'); else a.ctx.matchMedia = q => ({ matches: /reduce/.test(q) });
    assert.strictEqual(a.run('fxOn()'), false, how);
    a.run('S.active="r1";syncPack();go("danas")');
    a.run('logAdd(site(),{e:"Test unos"});renderDanas()');
    // a station becomes done and the next one "now"
    a.run('chkOf(site(),today(),"open").z="";renderDanas();chkOf(site(),today(),"open").z="07:13";renderDanas()');
    const h = a.html('#v-danas');
    assert.ok(/Test unos/.test(h));
    assert.strictEqual(count(h, /fx-(in|done|now|ring|enable)\b/g), 0, how + ': motion classes on Danas');
    a.run('brOf(site(),today()).st="d";delete brOf(site(),today()).top.b01;openBrief()');
    a.click('x', { dr: 'top', id: 'b01' });
    assert.ok(a.run('!!brOf(site(),today()).top.b01'), 'toggle still works');
    assert.strictEqual(count(a.html('#sheet'), /fx-pop/g), 0, how + ': toggle pop');
    assert.strictEqual(a.run('fxNum("k1",1)+fxNum("k1",2)+FX.q.length').endsWith('0'), true, how + ': no count-up queued');
    a.run('toast("x")'); a.flushTimers();
    assert.strictEqual(a.el('#toast').hidden, true, how + ': toast hidden at once');
  }
  // the CSS turns every animation and transition off for both switches (pseudo-elements included)
  assert.ok(/@media \(prefers-reduced-motion: reduce\)\{\*,\*::before,\*::after\{animation:none!important;transition:none!important\}/.test(CSS), 'OS rule');
  assert.ok(/:root\[data-motion="reduced"\] \*,:root\[data-motion="reduced"\] \*::before,:root\[data-motion="reduced"\] \*::after\{animation:none!important;transition:none!important\}/.test(CSS), 'setting rule');
});

test('animations play once for new or changed content and never replay when the same state is drawn again', async () => {
  const a = await fresh();
  a.run('S.ui="bs";S.active="r1";syncPack();go("danas")');
  a.run('renderDanas()');
  assert.strictEqual(count(a.html('#v-danas'), /fx-(in|done|now|enable)\b/g), 0, 'a plain re-render shows nothing new');
  // new log entry: exactly that row slides in, once
  a.run('logAdd(site(),{e:"Novi zapis za test"});renderDanas()');
  let h = a.html('#v-danas');
  assert.strictEqual(count(h, /fx-in\b/g), 1, 'one new row');
  assert.ok(/<li class="[^"]*fx-in"><span class="tm">[^<]*<\/span><span class="ev">Novi zapis za test</.test(h), 'it is the new row');
  a.run('renderDanas()');
  assert.strictEqual(count(a.html('#v-danas'), /fx-in\b/g), 0, 'not replayed on re-render');
  // day line: a station that becomes done pops once; the station that becomes "now" pulses once
  a.run('chkOf(site(),today(),"open").z="";renderDanas()');
  h = a.html('#v-danas');
  assert.ok(/<li class="now fx-now" aria-current="step"><button class="dl-b" type="button" data-dr="chk" data-k="open"/.test(h), 'reopened: Otvaranje is now and pulses');
  a.run('renderDanas()');
  assert.strictEqual(count(a.html('#v-danas'), /fx-now|fx-done/g), 0, 'no replay');
  a.run('chkOf(site(),today(),"open").z="07:13";renderDanas()');
  h = a.html('#v-danas');
  assert.strictEqual(count(h, /fx-done/g), 1, 'Otvaranje done again: one pop');
  assert.ok(/<li class="done fx-done"><button class="dl-b" type="button" data-dr="chk" data-k="open"/.test(h));
  assert.ok(/<li class="now fx-now"/.test(h), 'Rad is now again and pulses');
  a.run('renderDanas()');
  assert.strictEqual(count(a.html('#v-danas'), /fx-now|fx-done/g), 0, 'no replay');
  // toggle: only the one the user just switched on pops, once; switching it off pops nothing
  a.run('brOf(site(),today()).st="d";delete brOf(site(),today()).top.b01;openBrief()');
  a.click('x', { dr: 'top', id: 'b01' });
  let sh = a.html('#sheet');
  assert.strictEqual(count(sh, /fx-pop/g), 1, 'one pop');
  assert.ok(/<button class="tgl on fx-pop" type="button" data-dr="top" data-id="b01"/.test(sh), 'on the tapped toggle');
  a.run('openBrief()');
  assert.strictEqual(count(a.html('#sheet'), /fx-pop/g), 0, 'not on a re-render');
  a.click('x', { dr: 'top', id: 'b01' });
  assert.strictEqual(count(a.html('#sheet'), /fx-pop/g), 0, 'switching off');
  // key figures: final value in the markup; a count is queued only when the value changed
  a.run('FX.q.length=0');
  assert.ok(/>12</.test(a.run('fxNum("t:a",12)')) && a.run('FX.q.length') === 0, 'first draw');
  a.run('fxNum("t:a",12)');
  assert.strictEqual(a.run('FX.q.length'), 0, 'same value');
  assert.ok(/>15</.test(a.run('fxNum("t:a",15)')), 'final value written');
  assert.strictEqual(a.run('FX.q.length'), 1, 'changed value counts');
  // segmented control: the thumb slides only when the choice changed
  assert.ok(!/fx-from/.test(a.run('roleBar(site())')), 'same role');
  a.run('qa(site()).role="czrs"');
  assert.ok(/seg-th fx-from" style="--i:1;--n:2;--f:0"/.test(a.run('roleBar(site())')), 'role changed: slides from 0 to 1');
  assert.ok(!/fx-from/.test(a.run('roleBar(site())')), 'no replay');
});

test('first open of Danas: cards stagger in once per session; any later render drops it', async () => {
  const a = await fresh();
  const v = a.el('#v-danas');
  assert.ok(v.classList.contains('fx-stagger'), 'first open');
  assert.ok(a.timers.some(t => t.ms === 700), 'cleared after the entrance');
  a.run('renderDanas()');
  assert.ok(!v.classList.contains('fx-stagger'), 'a re-render inside the entrance window ends it at once');
  a.run('go("mapa");go("danas")');
  assert.ok(!v.classList.contains('fx-stagger'), 'not again in this session');
  const b = await fresh({ hash: '#mapa' });
  assert.ok(!b.el('#v-danas').classList.contains('fx-stagger'), 'Danas not opened yet');
  b.run('go("danas")');
  assert.ok(b.el('#v-danas').classList.contains('fx-stagger'), 'first time Danas is opened');
});

test('motion CSS: composite-friendly properties only, no transition:all, every animation has its keyframes, UI timings <= 320 ms', () => {
  assert.ok(!/transition:\s*all\b/.test(CSS), 'transition:all');
  const trans = [...CSS.matchAll(/transition:([^;}]+)/g)].map(m => m[1]);
  const layout = trans.filter(t => /(^|,)\s*(width|height|top|left|right|bottom|margin|padding|max-height)\b/.test(t));
  assert.deepStrictEqual(layout, [], 'transitions of layout properties');
  const keyframes = new Set([...CSS.matchAll(/@keyframes ([\w-]+)/g)].map(m => m[1]));
  const used = new Set([...CSS.matchAll(/animation:([\w-]+)/g)].map(m => m[1]).filter(n => n !== 'none'));
  const missing = [...used].filter(n => !keyframes.has(n));
  assert.deepStrictEqual(missing, [], 'animations without keyframes');
  const tok = Object.fromEntries([...CSS.match(/:root\{([\s\S]*?)\}/)[1].matchAll(/--(d-\d):(\d+)ms/g)].map(m => [m[1], +m[2]]));
  assert.ok(Object.keys(tok).length === 4 && Math.max(...Object.values(tok)) <= 320 && Math.min(...Object.values(tok)) >= 120, 'duration tokens ' + JSON.stringify(tok));
  // literal durations in transitions stay inside the budget too
  const lit = trans.flatMap(t => [...t.matchAll(/(\d*\.?\d+)(ms|s)\b/g)].map(m => (m[2] === 's' ? +m[1] * 1000 : +m[1]))).filter(ms => ms > 320);
  assert.deepStrictEqual(lit, [], 'transition durations over 320 ms');
  // GSAP / Motion are not used (offline app, CSP by script hash): CSS and the Web Animations API only
  assert.ok(!/gsap|framer-motion|motion\.dev|<script src=/i.test(APP), 'no animation library');
});

test('sheet close: the state is closed at once (focus returns), the backdrop is its own layer, the title bar is the drag handle', async () => {
  const a = await fresh();
  a.run('openSync()');
  assert.strictEqual(a.el('#scrim').hidden, false);
  a.run('closeSheet()');
  assert.strictEqual(a.el('#scrim').hidden, true, 'closed in the same tick (the exit is a detached copy)');
  assert.ok(/<div class="scrim" id="scrim" hidden><div class="scrim-bg" aria-hidden="true"><\/div><div class="sheet"/.test(APP), 'backdrop layer');
  assert.ok(/\.sheet-h\{[^}]*touch-action:none/.test(CSS), 'drag area does not scroll');
  // a tap on the backdrop still closes the sheet
  a.run('openSync()');
  const bg = a.dom.makeEl('.scrim-bg'); bg.classList.add('scrim-bg'); bg.closest = () => null;
  a.dom.listeners.click.forEach(fn => fn({ target: bg }));
  assert.strictEqual(a.el('#scrim').hidden, true, 'backdrop tap closes');
});
