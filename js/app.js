import { store, initStore, sub, getOnce, write, writeMany, getPath } from './store.js';
import { defaultRules, MULTI } from './data.js';
import { initMap, mapHtml, mountMap, mapActions, uploadMap } from './map.js';

// ---------- Helfer ----------
const $ = (s, r = document) => r.querySelector(s);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const L = (o) => Object.entries(o || {}).filter(([, v]) => v && typeof v === 'object')
  .map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.o ?? 0) - (b.o ?? 0) || String(a.name || '').localeCompare(String(b.name || '')));
const num = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);
const sg = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '±0');
const norm = (s) => String(s || '').trim().toLowerCase();
const splitList = (s) => String(s || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
const time = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const d10 = () => 1 + Math.floor(Math.random() * 10);

// ---------- Zustand ----------
const S = { index: {}, cid: null, c: null, view: 'start', arg: null, form: {}, open: {}, stab: 'werte', unsub: null };
const C = () => S.c || {};
const R = () => C().rules || {};
const cp = (p) => `kampagnen/${S.cid}/${p}`;
const chars = () => L(C().chars);
const rolls = () => Object.entries(C().rolls || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => b.t - a.t);

// ---------- Spielleiter-PIN ----------
const gmKey = () => `aborea-gm-${S.cid}`;
const hasPin = () => !!C().meta?.gmPin;
function isGM() { try { return !hasPin() || localStorage.getItem(gmKey()) === C().meta.gmPin; } catch { return false; } }
async function pinHash(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${S.cid}:${pin}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Regeln & Berechnungen ----------
function bonusTable() {
  const m = {};
  for (const part of String(R().bonus || '').split(/[;,\n]/)) {
    const x = part.match(/(-?\d+)\s*[:=]\s*([+-]?\d+)/);
    if (x) m[+x[1]] = +x[2];
  }
  return m;
}
function bonus(v) {
  const t = bonusTable(); const keys = Object.keys(t).map(Number).sort((a, b) => a - b);
  if (!keys.length) return 0;
  if (t[v] != null) return t[v];
  if (v < keys[0]) return t[keys[0]];
  const max = keys[keys.length - 1];
  return t[max] + Math.floor((v - max) / 2); // über der Tabelle: +1 je 2 Punkte
}
const msList = () => splitList(R().ms).map((p) => { const [l, v] = p.split('='); return { l: l.trim(), v: num(v) }; }).filter((x) => x.l);
const levelFor = (ep) => { const lv = splitList(R().levels).map(Number); let s = 1; lv.forEach((need, i) => { if (ep >= need) s = i + 1; }); return { s, next: lv[s] }; };

function D(ch) {
  const r = R(); const race = r.races?.[ch.race] || {}; const prof = r.profs?.[ch.prof] || {};
  const lvl = Math.max(1, num(ch.level, 1));
  const av = {}, ab = {};
  for (const a of L(r.attrs)) { av[a.id] = num(ch.attr?.[a.id]) + num(race.mods?.[a.id]); ab[a.id] = bonus(av[a.id]); }
  const rows = L(ch.skills);
  const rankOf = (sid, spec) => Math.max(0, ...rows.filter((x) => x.skill === sid && (spec == null || norm(x.spec) === norm(spec))).map((x) => num(x.rank)));
  const mpRank = rankOf('magie');
  const tpCalc = (num(prof.tp) + (ab.KO || 0)) * lvl + num(race.tp);
  const mpCalc = mpRank ? mpRank * (3 + (ab[prof.mp] || 0)) : 0;
  const tpMax = ch.tpMax !== '' && ch.tpMax != null ? num(ch.tpMax) : tpCalc;
  const mpMax = ch.mpMax !== '' && ch.mpMax != null ? num(ch.mpMax) : mpCalc;
  const gear = L(ch.gear).filter((g) => g.worn);
  const body = Math.max(num(r.baseArmor, 5), ...gear.filter((g) => !g.shield).map((g) => num(g.rs)));
  const shields = gear.filter((g) => g.shield).reduce((s, g) => s + num(g.rs), 0);
  const man = gear.reduce((s, g) => s + num(g.man), 0);
  const rs = body + shields + num(race.rb) + num(prof.rb) + num(ch.rsMod);
  const bestAb = (attrs) => { const l = String(attrs || '').split(/[\/,]/).map((x) => x.trim()).filter((x) => ab[x] != null); return l.length ? Math.max(...l.map((x) => ab[x])) : 0; };
  const weapons = L(ch.weapons).map((w) => {
    const groups = splitList(String(w.group || '').replace(/\//g, ','));
    const rank = Math.max(0, ...groups.map((g) => rankOf('waffen', g)));
    const base = rank > 0 ? rank : (prof.noMalus ? 0 : num(r.unskilled, -2));
    return { ...w, rank, kb: base + bestAb(w.attr) + num(w.kbMod), trained: rank > 0 };
  });
  const main = weapons.find((w) => w.id === ch.main) || weapons[0] || null;
  const ini = (ab.GE || 0) + num(main?.ini) + num(ch.iniMod);
  const tp = ch.tp == null || ch.tp === '' ? tpMax : num(ch.tp);
  const mp = ch.mp == null || ch.mp === '' ? mpMax : num(ch.mp);
  return { race, prof, lvl, av, ab, rows, rankOf, tpCalc, mpCalc, tpMax, mpMax, tp, mp, rs, man, weapons, main, ini, bestAb };
}

// Kampfteilnehmer: Helden ziehen ihre Werte live aus dem Charakterbogen
function cbList() {
  return L(C().combat?.list).map(cbView).sort((a, b) => b.ini - a.ini || num(b.tie) - num(a.tie) || a.o - b.o);
}
function cbView(c) {
  if (c.ch) {
    const ch = C().chars?.[c.ch];
    if (!ch) return { ...c, name: '(gelöscht)', ini: 0, tp: 0, tpMax: 0, rs: 0, kb: 0, dmg: 0, pc: true, gone: true };
    const d = D(ch);
    const w = d.weapons.find((x) => x.id === c.w) || d.main;
    return { ...c, pc: true, name: ch.name || 'Held', ini: c.ini != null && c.ini !== '' ? num(c.ini) : d.ini, tp: d.tp, tpMax: d.tpMax, rs: d.rs, kb: w ? w.kb : 0, dmg: w ? num(w.dmg) : 0, wName: w?.name || 'waffenlos', tpPath: `chars/${c.ch}/tp` };
  }
  return { ...c, pc: false, ini: num(c.ini), tp: num(c.tp), tpMax: num(c.tpMax), rs: num(c.rs, 5), kb: num(c.kb), dmg: num(c.dmg), tpPath: `combat/list/${c.id}/tp` };
}
const vw = (c) => num(c.rs) + num(c.db);

// ---------- Rendern ----------
let rq = 0;
function render() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; doRender(); }); }
function doRender() {
  const app = $('#app'); const a = document.activeElement; let keep = null;
  if (a && app.contains(a) && /INPUT|TEXTAREA/.test(a.tagName) && a.type !== 'checkbox') {
    const k = a.dataset.p ? `[data-p="${CSS.escape(a.dataset.p)}"]` : a.dataset.f ? `[data-f="${CSS.escape(a.dataset.f)}"]` : a.id ? '#' + CSS.escape(a.id) : null;
    if (k) keep = { k, v: a.value, s: a.selectionStart, e: a.selectionEnd };
  }
  const y = window.scrollY;
  app.innerHTML = top() + `<main>${view()}</main>` + (S.cid && S.c ? '<button class="fab" data-a="dice" aria-label="Würfeln">🎲</button>' : '');
  if ($('#mapHost', app)) mountMap(S.view === 'sl');
  if (keep) { const el = $(keep.k, app); if (el) { el.value = keep.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.e); } catch {} } }
  window.scrollTo(0, y);
}

function top() {
  const mode = `<span class="mode ${store.mode}" title="${h(store.error)}">${store.mode === 'online' ? '● Live' : '○ Lokal'}</span>`;
  if (!S.cid) return `<header class="top"><a class="logo" href="#/">ABOREA<small>Kampagnen</small></a>${mode}</header>`;
  const name = S.index[S.cid]?.name || C().meta?.name || '…';
  const t = (v, l) => `<a class="${S.view === v ? 'on' : ''}" href="#/c/${S.cid}/${v}${v === 'sl' ? '/kampf' : ''}">${l}</a>`;
  return `<header class="top"><a class="logo" href="#/">ABOREA<small>${h(name)}</small></a>${mode}</header>
  <nav class="tabs">${t('spieler', 'Helden')}${t('karte', 'Karte')}${t('sl', (hasPin() && !isGM() ? '🔒 ' : '') + 'Spielleiter')}${t('tisch', 'Tisch')}</nav>`;
}

function view() {
  if (!S.cid) return vStart();
  if (!S.c) return '<p class="muted pad">Lade Kampagne…</p>';
  if (S.view === 'sl') return vSL();
  if (S.view === 'tisch') return vTisch();
  if (S.view === 'karte') return mapHtml(false);
  return S.arg ? vSheet(S.arg) : vChars();
}

// ---------- Bausteine ----------
const inp = (p, v, o = {}) => `<input data-p="${p}" ${o.n ? 'type="number" inputmode="decimal" data-t="n"' : ''} value="${h(v ?? '')}" ${o.ph ? `placeholder="${h(o.ph)}"` : ''} class="${o.cls || ''}" ${o.list ? `list="${o.list}"` : ''}>`;
const area = (p, v, ph = '', rows = 4) => `<textarea data-p="${p}" rows="${rows}" placeholder="${h(ph)}">${h(v ?? '')}</textarea>`;
const chk = (p, v, label) => `<label class="chk"><input type="checkbox" data-p="${p}" data-t="b" ${v ? 'checked' : ''}> ${label}</label>`;
const sel = (p, cur, opts, empty) => `<select data-p="${p}">${empty != null ? `<option value="">${h(empty)}</option>` : ''}${opts.map((o) => `<option value="${h(o.id)}" ${o.id === cur ? 'selected' : ''}>${h(o.name)}</option>`).join('')}</select>`;
const bar = (cur, max, cls = '', hide = false) => {
  const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
  return `<div class="bar ${cls} ${pct <= 25 ? 'low' : ''}"><i style="width:${pct}%"></i><span>${hide ? '' : `${cur} / ${max}`}</span></div>`;
};
const det = (key, title, body, def = false) => `<details data-d="${key}" ${(S.open[key] ?? def) ? 'open' : ''}><summary>${title}</summary><div class="dbody">${body}</div></details>`;

// ---------- Start ----------
function vStart() {
  const camps = L(S.index);
  return `<section class="card"><h2>Eure Kampagnen</h2>
    ${camps.length ? `<div class="list">${camps.map((c) => `<a class="item" href="#/c/${c.id}/spieler"><b>${h(c.name)}</b><span>›</span></a>`).join('')}</div>` : '<p class="muted">Noch keine Kampagne angelegt.</p>'}
  </section>
  <section class="card"><h3>Neue Kampagne</h3>
    <label>Name<input data-f="newName" value="${h(S.form.newName || '')}" placeholder="z. B. Die Trolle von Leet"></label>
    <label>Regeln übernehmen von<select data-f="copyFrom"><option value="">ABOREA-Grundregeln (Spielerheft)</option>${camps.map((c) => `<option value="${c.id}" ${S.form.copyFrom === c.id ? 'selected' : ''}>${h(c.name)} (inkl. Hausregeln)</option>`).join('')}</select></label>
    <button class="btn primary" data-a="newCamp">Kampagne anlegen</button>
  </section>
  <p class="muted small pad">${store.mode === 'online' ? 'Verbunden – alle sehen Änderungen live.' : 'Lokaler Modus: Daten liegen nur in diesem Browser. Für Live-Sync den Firebase-Zugang in <code>firebase-config.js</code> eintragen (siehe README).'} ${h(store.error)}</p>`;
}

// ---------- Spieler: Charakterliste ----------
function charCard(ch, link = true) {
  const d = D(ch);
  const inner = `<b>${h(ch.name || 'Namenlos')}</b><span class="sub">${h([d.race.name, d.prof.name, 'Stufe ' + d.lvl].filter(Boolean).join(' · '))}${ch.player ? ' · ' + h(ch.player) : ''}</span>
    ${bar(d.tp, d.tpMax, 'tp')}${d.mpMax ? bar(d.mp, d.mpMax, 'mp') : ''}`;
  return link ? `<a class="ccard" href="#/c/${S.cid}/spieler/${ch.id}">${inner}</a>` : `<div class="ccard">${inner}</div>`;
}
function vChars() {
  const list = chars();
  return `<section class="card"><div class="row between"><h2>Helden</h2><button class="btn" data-a="addChar">+ Neuer Charakter</button></div>
  ${list.length ? `<div class="grid">${list.map((c) => charCard(c)).join('')}</div>` : '<p class="muted">Noch keine Charaktere – leg deinen ersten an.</p>'}</section>`;
}

// ---------- Charakterbogen ----------
const STABS = [['werte', 'Werte'], ['fert', 'Fertigkeiten'], ['kampf', 'Kampf'], ['inv', 'Inventar'], ['alch', 'Nebenberuf'], ['magie', 'Magie'], ['story', 'Geschichte']];
function vSheet(id) {
  const ch = C().chars?.[id];
  if (!ch) return `<section class="card"><p>Charakter nicht gefunden.</p><a class="btn" href="#/c/${S.cid}/spieler">Zurück</a></section>`;
  ch.id = id;
  const d = D(ch); const P = `chars/${id}`; const r = R();
  const head = `<section class="card sheethead">
    <div class="row between"><a href="#/c/${S.cid}/spieler" class="back">‹ Helden</a><button class="btn sm" data-a="dice" data-who="${h(ch.name)}">🎲 Wurf</button></div>
    ${inp(P + '/name', ch.name, { cls: 'big', ph: 'Name' })}
    <div class="g3">
      <label>Volk${sel(P + '/race', ch.race, L(r.races), '–')}</label>
      <label>Beruf${sel(P + '/prof', ch.prof, L(r.profs), '–')}</label>
      <label>Spieler:in${inp(P + '/player', ch.player)}</label>
    </div>
    <div class="pools">
      <div class="pool"><span>Trefferpunkte</span>
        <div class="row"><button class="btn sm" data-a="adj" data-p="${P}/tp" data-d="-1" data-m="${d.tpMax}">−</button>
        <input data-p="${P}/tp" data-t="n" type="number" inputmode="numeric" value="${d.tp}" class="num big"><span class="muted">/ ${d.tpMax}</span>
        <button class="btn sm" data-a="adj" data-p="${P}/tp" data-d="1" data-m="${d.tpMax}">+</button></div>${bar(d.tp, d.tpMax, 'tp')}</div>
      <div class="pool"><span>Magiepunkte</span>
        <div class="row"><button class="btn sm" data-a="adj" data-p="${P}/mp" data-d="-1" data-m="${d.mpMax}">−</button>
        <input data-p="${P}/mp" data-t="n" type="number" inputmode="numeric" value="${d.mp}" class="num big"><span class="muted">/ ${d.mpMax}</span>
        <button class="btn sm" data-a="adj" data-p="${P}/mp" data-d="1" data-m="${d.mpMax}">+</button></div>${bar(d.mp, d.mpMax, 'mp')}</div>
    </div>
    <div class="stats"><span>INI <b>${sg(d.ini)}</b></span><span>Rüstung <b>${d.rs}</b></span><span>KB <b>${d.main ? sg(d.main.kb) : '–'}</b></span><span>Manöver Rüstung <b>${sg(d.man)}</b></span></div>
  </section>
  <nav class="stabs">${STABS.map(([k, l]) => `<button class="${S.stab === k ? 'on' : ''}" data-a="stab" data-k="${k}">${l}</button>`).join('')}</nav>`;
  const body = { werte: sWerte, fert: sFert, kampf: sKampf, inv: sInv, alch: sAlch, magie: sMagie, story: sStory }[S.stab] || sWerte;
  return head + body(ch, d, P);
}

function sWerte(ch, d, P) {
  const r = R(); const ep = num(ch.ep); const lv = levelFor(ep);
  const attrs = L(r.attrs).map((a) => `<div class="attr"><button class="aname" data-a="rollAttr" data-ch="${ch.id}" data-k="${a.id}">${h(a.short || a.name)}</button>
    ${inp(`${P}/attr/${a.id}`, ch.attr?.[a.id], { n: 1, cls: 'num' })}
    <span class="mod" title="Volksmodifikator">${num(d.race.mods?.[a.id]) ? sg(num(d.race.mods[a.id])) : ''}</span>
    <span class="val">${d.av[a.id]}</span><b class="bon">${sg(d.ab[a.id])}</b></div>`).join('');
  const perks = L(r.perks); const mine = perks.filter((p) => ch.perks?.[p.id]);
  const avail = perks.filter((p) => !ch.perks?.[p.id] && p.ok && (!p.prof || p.prof === ch.prof) && num(p.lvl) <= d.lvl);
  const later = perks.filter((p) => !ch.perks?.[p.id] && (!p.prof || p.prof === ch.prof) && (num(p.lvl) > d.lvl || !p.ok));
  return `<section class="card"><h3>Attribute</h3><p class="muted small">Kaufwert eintragen – Volk wird automatisch verrechnet. Tipp auf das Kürzel würfelt eine Attributsprobe.</p>
    <div class="attrs"><div class="attr hd"><span></span><span>Kauf</span><span>Volk</span><span>Wert</span><span>Bonus</span></div>${attrs}</div></section>
  <section class="card"><h3>Stufe & Erfahrung</h3><div class="g3">
    <label>Stufe${inp(P + '/level', ch.level ?? 1, { n: 1 })}</label>
    <label>Erfahrung (EP)${inp(P + '/ep', ch.ep, { n: 1 })}</label>
    <label>Freie Ausbildungspunkte${inp(P + '/ap', ch.ap, { n: 1 })}</label></div>
    <p class="small ${lv.s > d.lvl ? 'ok' : 'muted'}">${lv.s > d.lvl ? `⬆ Genug EP für Stufe ${lv.s}!` : lv.next ? `Nächste Stufe bei ${lv.next.toLocaleString('de-DE')} EP` : ''}</p>
    <div class="g3"><label>TP max (leer = berechnet: ${d.tpCalc})${inp(P + '/tpMax', ch.tpMax, { n: 1 })}</label>
    <label>MP max (leer = berechnet: ${d.mpCalc})${inp(P + '/mpMax', ch.mpMax, { n: 1 })}</label>
    <label>Geschlecht / Alter${inp(P + '/gender', ch.gender)}</label></div></section>
  <section class="card"><h3>Besonderheiten</h3>
    ${d.race.note ? `<p class="small"><b>${h(d.race.name)}:</b> ${h(d.race.note)}</p>` : ''}${d.prof.note ? `<p class="small"><b>${h(d.prof.name)}:</b> ${h(d.prof.note)}</p>` : ''}
    <h4>Talente & Extras</h4>
    ${mine.length ? mine.map((p) => `<div class="perk"><div><b>${h(p.name)}</b><p class="small">${h(p.desc)}</p></div><button class="ic" data-a="delPath" data-p="${P}/perks/${p.id}" title="Entfernen">✕</button></div>`).join('') : '<p class="muted small">Noch keine.</p>'}
    ${avail.length ? `<div class="row"><select data-f="perkPick"><option value="">Talent wählen…</option>${avail.map((p) => `<option value="${p.id}">${h(p.name)}${p.lvl ? ' (ab St. ' + p.lvl + ')' : ''}</option>`).join('')}</select><button class="btn sm" data-a="addPerk" data-ch="${ch.id}">Hinzufügen</button></div>` : ''}
    ${later.length ? `<p class="muted small">Später / noch nicht freigegeben: ${later.map((p) => h(p.name) + (p.lvl ? ' (St. ' + p.lvl + ')' : '')).join(', ')}</p>` : ''}
    <h4>Besondere Fertigkeiten (frei)</h4>${area(P + '/special', ch.special, 'Eigene Besonderheiten, Hausregel-Boni …', 3)}
  </section>
  <section class="card"><button class="btn danger" data-a="delChar" data-id="${ch.id}">Charakter löschen</button></section>`;
}

function sFert(ch, d, P) {
  const r = R(); const costs = d.prof.costs || {};
  const skills = L(r.skills); const rows = d.rows;
  const specList = (sid) => sid === 'waffen' ? 'dl-groups' : sid === 'spruch' ? 'dl-spells' : sid === 'wissen' ? 'dl-know' : '';
  const out = skills.map((s) => {
    const mine = rows.filter((x) => x.skill === s.id);
    const lines = mine.map((x) => {
      const best = d.bestAb(s.attr);
      return `<div class="skill"><div class="sn">${s.multi ? inp(`${P}/skills/${x.id}/spec`, x.spec, { ph: MULTI[s.id] || 'Spezialisierung', list: specList(s.id) }) : `<b>${h(s.name)}</b>`}</div>
        <label class="rk">Rang${inp(`${P}/skills/${x.id}/rank`, x.rank, { n: 1, cls: 'num' })}</label>
        <span class="tot">${s.attr ? sg(num(x.rank) + best) : ''}</span>
        <button class="ic" data-a="rollSkill" data-ch="${ch.id}" data-row="${x.id}" title="Manöver würfeln">🎲</button>
        ${s.multi || mine.length > 1 ? `<button class="ic" data-a="delPath" data-p="${P}/skills/${x.id}">✕</button>` : ''}</div>`;
    }).join('');
    const meta = `<span class="muted small">${s.attr ? h(s.attr) + ' · ' : ''}Kosten ${h(costs[s.id] || '–')}</span>`;
    if (!s.multi && mine.length === 1) {
      const x = mine[0];
      return `<div class="sgroup"><div class="skill"><div class="sn"><b>${h(s.name)}</b>${meta}</div>
        <label class="rk">Rang${inp(`${P}/skills/${x.id}/rank`, x.rank, { n: 1, cls: 'num' })}</label>
        <span class="tot">${s.attr ? sg(num(x.rank) + d.bestAb(s.attr)) : ''}</span>
        ${s.attr ? `<button class="ic" data-a="rollSkill" data-ch="${ch.id}" data-row="${x.id}" title="Manöver würfeln">🎲</button>` : '<span class="ic"></span>'}</div></div>`;
    }
    return `<div class="sgroup"><div class="sgh"><div class="sn"><b>${h(s.name)}</b>${meta}</div>
      <button class="btn sm" data-a="addSkill" data-ch="${ch.id}" data-k="${s.id}">+ ${h(MULTI[s.id] || s.name)}</button></div>${lines}</div>`;
  }).join('');
  return `<section class="card"><h3>Fertigkeiten</h3><p class="muted small">Rang = Bonus. Gesamt zeigt Rang + bestes passendes Attribut – beim Würfeln kannst du das Attribut wechseln, wie es die Spielleitung ansagt. Kosten gelten für deinen Beruf (x/y = zweimal pro Stufe lernbar).</p>${out}
  <datalist id="dl-groups">${splitList(r.groups).map((x) => `<option value="${h(x)}">`).join('')}</datalist>
  <datalist id="dl-spells">${splitList(r.spells).map((x) => `<option value="${h(x)}">`).join('')}</datalist>
  <datalist id="dl-know">${splitList(r.knowledge).map((x) => `<option value="${h(x)}">`).join('')}</datalist>
  ${d.prof.spells ? `<p class="small muted">Spruchlisten für ${h(d.prof.name)}: ${h(d.prof.spells)}</p>` : ''}</section>`;
}

function sKampf(ch, d, P) {
  const r = R();
  const ws = d.weapons.map((w) => `<div class="item-card ${d.main?.id === w.id ? 'main' : ''}">
    <div class="row between">${inp(`${P}/weapons/${w.id}/name`, w.name, { cls: 'grow b', ph: 'Waffe' })}
      <button class="ic" data-a="attackFrom" data-ch="${ch.id}" data-w="${w.id}" title="Angriff würfeln">⚔️</button>
      <button class="ic" data-a="delPath" data-p="${P}/weapons/${w.id}">✕</button></div>
    <div class="g4">
      <label>Gruppe${inp(`${P}/weapons/${w.id}/group`, w.group, { list: 'dl-groups' })}</label>
      <label>Attribut${inp(`${P}/weapons/${w.id}/attr`, w.attr, { ph: 'ST/GE' })}</label>
      <label>Schaden${inp(`${P}/weapons/${w.id}/dmg`, w.dmg, { n: 1 })}</label>
      <label>INI${inp(`${P}/weapons/${w.id}/ini`, w.ini, { n: 1 })}</label>
      <label>Mind. ST${inp(`${P}/weapons/${w.id}/minSt`, w.minSt)}</label>
      <label>KG${inp(`${P}/weapons/${w.id}/kg`, w.kg, { n: 1 })}</label>
      <label>KB-Mod.${inp(`${P}/weapons/${w.id}/kbMod`, w.kbMod, { n: 1 })}</label>
      <label>Besonderes${inp(`${P}/weapons/${w.id}/note`, w.note)}</label>
    </div>
    <div class="row between small"><span>KB <b>${sg(w.kb)}</b> ${w.trained ? `(Rang ${w.rank})` : '<span class="fail">ungeübt</span>'}</span>
      ${d.main?.id === w.id ? '<span class="ok">Hauptwaffe</span>' : `<button class="btn sm" data-a="setMain" data-ch="${ch.id}" data-w="${w.id}">Als Hauptwaffe</button>`}</div></div>`).join('');
  const gear = L(ch.gear).map((g) => `<div class="irow">
    ${chk(`${P}/gear/${g.id}/worn`, g.worn, '')}${inp(`${P}/gear/${g.id}/name`, g.name, { cls: 'grow', ph: 'Rüstung / Ausrüstung' })}
    <label>Rüstung${inp(`${P}/gear/${g.id}/rs`, g.rs, { n: 1, cls: 'num' })}</label>
    <label>Manöver${inp(`${P}/gear/${g.id}/man`, g.man, { n: 1, cls: 'num' })}</label>
    <label>KG${inp(`${P}/gear/${g.id}/kg`, g.kg, { n: 1, cls: 'num' })}</label>
    ${chk(`${P}/gear/${g.id}/shield`, g.shield, 'Schild')}
    <button class="ic" data-a="delPath" data-p="${P}/gear/${g.id}">✕</button></div>`).join('');
  return `<section class="card"><div class="row between"><h3>Waffen</h3>
    <div class="row"><select data-f="wPick"><option value="">aus Waffenliste…</option>${L(r.weapons).map((w) => `<option value="${w.id}">${h(w.name)}</option>`).join('')}</select>
    <button class="btn sm" data-a="addWeapon" data-ch="${ch.id}">+ Waffe</button></div></div>
    ${ws || '<p class="muted small">Noch keine Waffe.</p>'}
    <datalist id="dl-groups">${splitList(r.groups).map((x) => `<option value="${h(x)}">`).join('')}</datalist></section>
  <section class="card"><div class="row between"><h3>Rüstung & Ausrüstung</h3>
    <div class="row"><select data-f="aPick"><option value="">aus Rüstungsliste…</option>${L(r.armors).map((a) => `<option value="${a.id}">${h(a.name)}</option>`).join('')}</select>
    <button class="btn sm" data-a="addGear" data-ch="${ch.id}">+</button></div></div>
    <p class="muted small">Haken = wird getragen. Ohne Rüstung zählt ${num(r.baseArmor, 5)}. Volk/Beruf-Boni werden automatisch addiert.</p>
    ${gear}
    <div class="g3"><label>Rüstung-Mod. (Magie, Größe…)${inp(P + '/rsMod', ch.rsMod, { n: 1 })}</label><label>INI-Mod.${inp(P + '/iniMod', ch.iniMod, { n: 1 })}</label></div>
    <p class="stats"><span>Rüstung gesamt <b>${d.rs}</b></span><span>INI <b>${sg(d.ini)}</b></span></p></section>`;
}

function sInv(ch, d, P) {
  const items = L(ch.consum);
  const kg = items.reduce((s, i) => s + num(i.kg) * Math.max(1, num(i.qty, 1)), 0)
    + L(ch.weapons).reduce((s, w) => s + num(w.kg), 0) + L(ch.gear).reduce((s, g) => s + num(g.kg), 0);
  return `<section class="card"><h3>Vermögen & Vorräte</h3><div class="g4">
    <label>Gold${inp(P + '/money/g', ch.money?.g, { n: 1 })}</label><label>Silber${inp(P + '/money/s', ch.money?.s, { n: 1 })}</label>
    <label>Kupfer${inp(P + '/money/k', ch.money?.k, { n: 1 })}</label><label>Wasser (Liter)${inp(P + '/water', ch.water, { n: 1 })}</label>
    <label>Rationen${inp(P + '/rations', ch.rations, { n: 1 })}</label></div></section>
  <section class="card"><div class="row between"><h3>Verbrauchsgüter & Gegenstände</h3><button class="btn sm" data-a="addRow" data-p="${P}/consum">+</button></div>
    ${items.map((i) => `<div class="irow">${inp(`${P}/consum/${i.id}/name`, i.name, { cls: 'grow', ph: 'Gegenstand' })}
      <label>Menge${inp(`${P}/consum/${i.id}/qty`, i.qty, { n: 1, cls: 'num' })}</label><label>KG${inp(`${P}/consum/${i.id}/kg`, i.kg, { n: 1, cls: 'num' })}</label>
      <label>Wert${inp(`${P}/consum/${i.id}/val`, i.val, { cls: 'num' })}</label>${inp(`${P}/consum/${i.id}/note`, i.note, { ph: 'Besonderes', cls: 'grow' })}
      <button class="ic" data-a="delPath" data-p="${P}/consum/${i.id}">✕</button></div>`).join('') || '<p class="muted small">Leer.</p>'}
    <p class="small muted">Gesamtgewicht inkl. Waffen & Ausrüstung: <b>${Math.round(kg * 10) / 10} kg</b></p></section>
  <section class="card"><h3>Weiteres</h3>${area(P + '/invNote', ch.invNote, 'Alles, was sonst nirgends passt …')}</section>`;
}

function sAlch(ch, d, P) {
  const crafts = L(R().crafts); const craft = R().crafts?.[ch.craft];
  const cats = [...splitList(craft?.cats || 'Material, Werkzeug, Fertige Stücke'), 'Sonstiges'];
  const items = L(ch.alch);
  const known = new Set(cats);
  items.forEach((i) => { if (i.cat && !known.has(i.cat)) { cats.splice(cats.length - 1, 0, i.cat); known.add(i.cat); } });
  const groups = cats.map((cat, ci) => {
    const list = items.filter((i) => (i.cat || 'Sonstiges') === cat);
    return det(`craft-${cat}`, `${h(cat)} <span class="muted">(${list.length})</span>`,
      list.map((i) => `<div class="irow">${inp(`${P}/alch/${i.id}/name`, i.name, { cls: 'grow', ph: cat })}
        <label>Menge${inp(`${P}/alch/${i.id}/qty`, i.qty, { n: 1, cls: 'num' })}</label><label>KG${inp(`${P}/alch/${i.id}/kg`, i.kg, { n: 1, cls: 'num' })}</label>
        <label>Wert${inp(`${P}/alch/${i.id}/val`, i.val, { cls: 'num' })}</label><button class="ic" data-a="delPath" data-p="${P}/alch/${i.id}">✕</button></div>`).join('')
      + `<button class="btn sm" data-a="addRow" data-p="${P}/alch" data-cat="${h(cat)}">+ ${h(cat)}</button>`, ci === 0);
  }).join('');
  const recs = L(ch.recipes).map((x) => `<div class="item-card"><div class="row between">${inp(`${P}/recipes/${x.id}/name`, x.name, { cls: 'grow b', ph: 'Rezept / Bauplan' })}
    <label>Manöver${inp(`${P}/recipes/${x.id}/man`, x.man, { cls: 'num' })}</label><button class="ic" data-a="delPath" data-p="${P}/recipes/${x.id}">✕</button></div>
    ${area(`${P}/recipes/${x.id}/ing`, x.ing, 'Material – eine Zeile pro Zutat, z. B. 2× Wolfsleder (1 kg)', 3)}${area(`${P}/recipes/${x.id}/desc`, x.desc, 'Wirkung / Herstellung', 2)}</div>`).join('');
  return `<section class="card"><h3>Nebenberuf</h3><p class="muted small">Unabhängig von der Klasse – z. B. Alchemist, Lederer, Schmied. Die Liste pflegt die Spielleitung unter Regeln.</p>
    <div class="g3"><label>Nebenberuf${sel(P + '/craft', ch.craft, crafts, '– keiner –')}</label>
    <label>Stufe / Rang${inp(P + '/craftLvl', ch.craftLvl, { n: 1 })}</label>
    <label>Lehrmeister / Gilde${inp(P + '/craftMaster', ch.craftMaster)}</label></div>
    ${area(P + '/craftNote', ch.craftNote, 'Fähigkeiten, Boni, was du schon herstellen kannst …', 2)}</section>
  <section class="card"><h3>${h(craft ? craft.name + ' – Material & Vorrat' : 'Material & Vorrat')}</h3>${groups}</section>
  <section class="card"><div class="row between"><h3>Rezepte & Baupläne</h3><button class="btn sm" data-a="addRow" data-p="${P}/recipes">+ Neu</button></div>${recs || '<p class="muted small">Noch keine.</p>'}</section>`;
}

function sMagie(ch, d, P) {
  const arts = L(ch.magic);
  return `<section class="card"><div class="row between"><h3>Magie & Upgrades</h3><button class="btn sm" data-a="addRow" data-p="${P}/magic">+ Art der Magie</button></div>
    <p class="muted small">Wie euer Bogen „Fertigkeiten und Magie“: pro Magieart Stufen 1–10 mit Beschreibung, Upgrade und Upgradekosten.</p>
    ${arts.map((a) => det(`mag-${a.id}`, `${h(a.name || 'Neue Magieart')}`,
      `<div class="row">${inp(`${P}/magic/${a.id}/name`, a.name, { cls: 'grow b', ph: 'Art der Magie, z. B. Wilde Magie', list: 'dl-spells' })}<button class="ic" data-a="delPath" data-p="${P}/magic/${a.id}">✕</button></div>
      ${Array.from({ length: 10 }, (_, i) => i + 1).map((s) => { const x = a.lv?.[s] || {}; const q = `${P}/magic/${a.id}/lv/${s}`;
        return `<div class="mrow"><span class="lvl">${s}</span>${area(q + '/desc', x.desc, 'Zauber / Beschreibung (Stufe/MP ' + s + ')', 2)}
        <div class="g2">${inp(q + '/up', x.up, { ph: 'Upgrade' })}${inp(q + '/cost', x.cost, { ph: 'Upgradekosten' })}</div>
        ${x.desc ? `<button class="btn sm" data-a="castSpell" data-ch="${ch.id}" data-mp="${s}" data-name="${h(String(x.desc).split('\n')[0].slice(0, 40))}">✨ wirken (${s} MP)</button>` : ''}</div>`; }).join('')}`, true)).join('') || '<p class="muted small">Noch keine Magie.</p>'}
    <datalist id="dl-spells">${splitList(R().spells).map((x) => `<option value="${h(x)}">`).join('')}</datalist></section>`;
}

function sStory(ch, d, P) {
  return `<section class="card"><h3>Aussehen</h3>${area(P + '/look', ch.look, 'Größe, Haare, Augen, Narben, Auftreten …', 3)}</section>
  <section class="card"><h3>Hintergrund & Geschichte</h3>${area(P + '/story', ch.story, 'Woher kommt dein Charakter? Was treibt ihn an?', 8)}</section>
  <section class="card"><h3>Notizen & Kontakte</h3>${area(P + '/notes', ch.notes, 'Hinweise, Spuren, NSCs, Schulden …', 6)}</section>`;
}

// ---------- Spielleiter ----------
const SLTABS = [['kampf', '⚔️ Kampf'], ['karte', '🗺 Karte'], ['chars', 'Helden'], ['regeln', 'Regeln'], ['wuerfe', 'Würfe'], ['daten', 'Daten']];
function vSL() {
  if (!isGM()) return `<section class="card lock"><h2>🔒 Spielleiter</h2><p class="muted">Dieser Bereich ist für die Spielleitung.</p>
    <label>PIN<input id="gmPin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN"></label>
    <button class="btn primary" data-a="gmUnlock">Entsperren</button></section>`;
  const t = S.arg || 'kampf';
  const pinBar = hasPin() ? `<div class="row end"><button class="btn sm" data-a="gmLock">🔒 Sperren</button></div>`
    : `<section class="card warn"><b>Noch keine Spielleiter-PIN.</b> <span class="small muted">Ohne PIN können Spieler hier alles sehen (Karte, versteckte Gegner, Marker).</span>
      <div class="row"><input id="gmNewPin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Neue PIN"><button class="btn primary" data-a="gmSetPin">PIN festlegen</button></div></section>`;
  const body = { kampf: slKampf, karte: () => mapHtml(true), chars: slChars, regeln: slRegeln, wuerfe: slWuerfe, daten: slDaten }[t] || slKampf;
  return `${pinBar}<nav class="stabs">${SLTABS.map(([k, l]) => `<a class="${t === k ? 'on' : ''}" href="#/c/${S.cid}/sl/${k}">${l}</a>`).join('')}</nav>${body()}`;
}

function slChars() {
  return `<section class="card"><div class="row between"><h2>Alle Helden</h2><button class="btn" data-a="addChar">+ Neuer Charakter</button></div>
  <div class="grid">${chars().map((c) => charCard(c)).join('') || '<p class="muted">Keine.</p>'}</div></section>`;
}

function slKampf() {
  const cb = C().combat || {}; const list = cbList(); const turn = cb.turn; const round = num(cb.round);
  const cards = list.map((c) => {
    const sh = c.tpPath;
    return `<div class="cb ${c.id === turn && round ? 'turn' : ''} ${c.out ? 'out' : ''} ${c.pc ? 'pc' : 'foe'}">
      <div class="cbtop">
        <label class="ini" title="Initiative">INI<input data-p="combat/list/${c.id}/ini" data-t="n" type="number" inputmode="numeric" value="${h(C().combat.list[c.id]?.ini ?? '')}" placeholder="${c.ini}"></label>
        ${c.pc ? `<b class="nm">${h(c.name)}</b>` : `<input class="nm" data-p="combat/list/${c.id}/name" value="${h(c.name)}">`}
        <button class="ic" data-a="attack" data-id="${c.id}" title="Angriff">⚔️</button>
        <button class="ic" data-a="dice" data-who="${h(c.name)}" data-combat="1" title="Manöver">🎲</button>
        <button class="ic" data-a="toggleOut" data-id="${c.id}" title="Kampfunfähig">💀</button>
        <button class="ic" data-a="delPath" data-p="combat/list/${c.id}" title="Entfernen">✕</button>
      </div>
      ${bar(c.tp, c.tpMax, 'tp')}
      <div class="row hp">
        <button class="btn sm" data-a="hp" data-id="${c.id}" data-s="-1">− Schaden</button>
        <input type="number" inputmode="numeric" class="num" data-f="amt-${c.id}" value="${h(S.form['amt-' + c.id] || '')}" placeholder="0">
        <button class="btn sm" data-a="hp" data-id="${c.id}" data-s="1">+ Heilen</button>
        <span class="small">TP</span><input data-p="${sh}" data-t="n" type="number" inputmode="numeric" value="${c.tp}" class="num">
      </div>
      <div class="cbstats small">
        ${c.pc ? `<span>KB ${sg(c.kb)} (${h(c.wName)})</span><span>Schaden ${sg(c.dmg)}</span><span>Rüstung ${c.rs}</span>`
          : `<label>KB<input class="num" data-p="combat/list/${c.id}/kb" data-t="n" type="number" value="${c.kb}"></label>
             <label>Schaden<input class="num" data-p="combat/list/${c.id}/dmg" data-t="n" type="number" value="${c.dmg}"></label>
             <label>Rüstung<input class="num" data-p="combat/list/${c.id}/rs" data-t="n" type="number" value="${c.rs}"></label>
             <label>TP max<input class="num" data-p="combat/list/${c.id}/tpMax" data-t="n" type="number" value="${c.tpMax}"></label>`}
        <label title="Defensivbonus dieser Runde">DB<input class="num" data-p="combat/list/${c.id}/db" data-t="n" type="number" value="${num(c.db)}"></label>
        <span class="vw">VW <b>${vw(c)}</b></span>
      </div>
      <input class="grow small" data-p="combat/list/${c.id}/cond" value="${h(c.cond || '')}" placeholder="Zustände / Notiz (z. B. blutet 2, geblendet bis Rd. 4)">
    </div>`;
  }).join('');
  const f = S.form;
  const log = rolls().filter((r) => r.combat).slice(0, 15);
  const cur = list.find((x) => x.id === turn);
  return `<section class="card"><div class="row between"><h2>Kampf${round ? ` · Runde ${round}` : ''}</h2>
    <div class="row">${round ? `<button class="btn primary" data-a="next">Nächster ▶</button>` : `<button class="btn primary" data-a="startCb" ${list.length ? '' : 'disabled'}>Kampf starten</button>`}</div></div>
    ${round && cur ? `<p class="turnline">Am Zug: <b>${h(cur.name)}</b></p>` : ''}
    <div class="row wrap"><button class="btn sm" data-a="addHeroes">+ Alle Helden</button>
    ${round ? '<button class="btn sm" data-a="resetDb">DB zurücksetzen</button>' : ''}
    <button class="btn sm danger" data-a="endCb">Kampf beenden</button></div>
    <p class="muted small">Reihenfolge nach INI (Helden: GE-Bonus + Waffe, automatisch – überschreibbar). Gleichstand: ⇅ würfelt aus. VW = Rüstung + DB.</p>
    ${list.some((a, i) => list[i + 1] && list[i + 1].ini === a.ini) ? '<button class="btn sm" data-a="tieBreak">⇅ Gleichstände auswürfeln</button>' : ''}
  </section>
  ${det('foeform', '➕ Gegner hinzufügen', `<div class="g3">
    <label>Name<input data-f="foeName" value="${h(f.foeName || '')}" placeholder="Troll" list="dl-foes"></label>
    <label>Anzahl<input data-f="foeN" type="number" inputmode="numeric" value="${h(f.foeN || 1)}"></label>
    <label>TP<input data-f="foeTp" type="number" inputmode="numeric" value="${h(f.foeTp || '')}"></label>
    <label>Rüstung (VW-Basis)<input data-f="foeRs" type="number" inputmode="numeric" value="${h(f.foeRs || 5)}"></label>
    <label>KB (Angriffsbonus)<input data-f="foeKb" type="number" inputmode="numeric" value="${h(f.foeKb || '')}"></label>
    <label>Schaden (Waffe)<input data-f="foeDmg" type="number" inputmode="numeric" value="${h(f.foeDmg || '')}"></label>
    <label>INI<input data-f="foeIni" type="number" inputmode="numeric" value="${h(f.foeIni || 0)}"></label>
  </div><button class="btn primary" data-a="addFoes">Hinzufügen</button>
  <datalist id="dl-foes">${[...new Set(L(C().foeTpl).map((x) => x.name))].map((n) => `<option value="${h(n)}">`).join('')}</datalist>
  <p class="muted small">Gleiche Gegner werden durchnummeriert (Troll 1, Troll 2 …). Werte werden als Vorlage gemerkt.</p>`, !list.length)}
  <div class="cblist">${cards || '<p class="muted pad">Noch niemand im Kampf.</p>'}</div>
  <section class="card"><div class="row between"><h3>Kampflog</h3><button class="btn sm" data-a="dice" data-combat="1">+ Wurf eintragen</button></div>${rollsHtml(log)}</section>`;
}

function slWuerfe() {
  return `<section class="card"><div class="row between"><h2>Würfelprotokoll</h2><div class="row"><button class="btn sm" data-a="dice">+ Wurf</button><button class="btn sm danger" data-a="clearLog">Leeren</button></div></div>
  <p class="muted small">Tippe einen Wurf an, um ihn zu korrigieren.</p>${rollsHtml(rolls().slice(0, 200))}</section>`;
}

// Regel-Editor
function slRegeln() {
  const r = R(); const RP = 'rules';
  const attrsOpt = L(r.attrs).map((a) => ({ id: a.id, name: a.short || a.name }));
  const profsOpt = L(r.profs);
  const list = (key, title, rowFn, addLabel = '+ Neu', def = false) => det('rules-' + key, `${title} <span class="muted">(${L(r[key]).length})</span>`,
    L(r[key]).map((x) => `<div class="item-card">${rowFn(x, `${RP}/${key}/${x.id}`)}<div class="row end"><button class="btn sm danger" data-a="delPath" data-p="${RP}/${key}/${x.id}">Löschen</button></div></div>`).join('')
    + `<button class="btn" data-a="addRule" data-k="${key}">${addLabel}</button>`, def);
  return `<section class="card"><h2>Regeln & Hausregeln</h2><p class="muted small">Alles hier gilt nur für diese Kampagne. Änderungen wirken sofort auf alle Charakterbögen.</p>
  ${det('rules-gen', 'Grundlagen', `
    <label>Attributsbonus-Tabelle (Wert=Bonus)<input data-p="${RP}/bonus" value="${h(r.bonus)}"></label>
    <label>Manöverschwierigkeiten (Name=MS)<input data-p="${RP}/ms" value="${h(r.ms)}"></label>
    <label>EP je Stufe (ab Stufe 1)${area(RP + '/levels', r.levels, '', 2)}</label>
    <div class="g3"><label>Rüstung ohne Rüstung${inp(RP + '/baseArmor', r.baseArmor, { n: 1 })}</label>
    <label>Malus ungeübte Waffe${inp(RP + '/unskilled', r.unskilled, { n: 1 })}</label>
    <label>&nbsp;${chk(RP + '/openDie', r.openDie, 'W10 offen (10 = nochmal)')}</label></div>
    <label>Waffengruppen${area(RP + '/groups', r.groups, '', 2)}</label>
    <label>Spruchlisten / Magiearten${area(RP + '/spells', r.spells, '', 2)}</label>
    <label>Wissensgebiete${area(RP + '/knowledge', r.knowledge, '', 2)}</label>`)}
  ${list('attrs', 'Attribute', (x, p) => `<div class="g2"><label>Name${inp(p + '/name', x.name)}</label><label>Kürzel${inp(p + '/short', x.short)}</label></div>`)}
  ${list('races', 'Völker', (x, p) => `<label>Name${inp(p + '/name', x.name, { cls: 'b' })}</label>
    <div class="g5">${attrsOpt.map((a) => `<label>${h(a.name)}${inp(`${p}/mods/${a.id}`, x.mods?.[a.id], { n: 1 })}</label>`).join('')}</div>
    <div class="g3"><label>Berufe${inp(p + '/profs', x.profs)}</label><label>+TP (einmalig)${inp(p + '/tp', x.tp, { n: 1 })}</label><label>Rüstungsbonus${inp(p + '/rb', x.rb, { n: 1 })}</label></div>
    <label>Besonderes${area(p + '/note', x.note, '', 2)}</label>`)}
  ${list('profs', 'Berufe & Berufs-Ausbau', (x, p) => `<label>Name${inp(p + '/name', x.name, { cls: 'b' })}</label>
    <div class="g3"><label>TP pro Stufe (Basis)${inp(p + '/tp', x.tp, { n: 1 })}</label>
    <label>MP-Attribut${sel(p + '/mp', x.mp, attrsOpt, '–')}</label><label>Rüstungsbonus${inp(p + '/rb', x.rb, { n: 1 })}</label></div>
    ${chk(p + '/noMalus', x.noMalus, 'Kein Malus mit ungeübten Waffen')}
    <label>Spruchlisten${inp(p + '/spells', x.spells)}</label>
    <label>Besonderheiten${area(p + '/note', x.note, '', 2)}</label>
    <p class="small muted">Fertigkeitskosten</p><div class="g4">${L(r.skills).map((s) => `<label>${h(s.name)}${inp(`${p}/costs/${s.id}`, x.costs?.[s.id])}</label>`).join('')}</div>`)}
  ${list('perks', 'Talente, Extras & Gadgets', (x, p) => `<div class="g2"><label>Name${inp(p + '/name', x.name, { cls: 'b' })}</label><label>Nur für Beruf${sel(p + '/prof', x.prof, profsOpt, 'alle Berufe')}</label></div>
    <label>Wirkung${area(p + '/desc', x.desc, 'Was kann es? Wie oft? Kosten?', 2)}</label>
    <div class="g2"><label>ab Stufe${inp(p + '/lvl', x.lvl, { n: 1 })}</label><label>&nbsp;${chk(p + '/ok', x.ok, 'freigegeben')}</label></div>`, '+ Neues Talent', true)}
  ${list('crafts', 'Nebenberufe (Handwerk)', (x, p) => `<label>Name${inp(p + '/name', x.name, { cls: 'b' })}</label>
    <label>Material-Kategorien (mit Komma)${inp(p + '/cats', x.cats, { ph: 'Material, Werkzeug, Fertige Stücke' })}</label>
    <label>Beschreibung / Hausregeln${area(p + '/note', x.note, 'Was kann man herstellen? Welche Fertigkeit, welche MS?', 2)}</label>`, '+ Neuer Nebenberuf')}
  ${list('skills', 'Fertigkeiten', (x, p) => `<div class="g3"><label>Name${inp(p + '/name', x.name)}</label><label>Attribute${inp(p + '/attr', x.attr, { ph: 'ST/GE' })}</label><label>&nbsp;${chk(p + '/multi', x.multi, 'mehrfach (Spezialisierung)')}</label></div>`)}
  ${list('weapons', 'Waffenliste', (x, p) => `<div class="g4"><label>Name${inp(p + '/name', x.name)}</label><label>Gruppe(n)${inp(p + '/group', x.group)}</label>
    <label>Schaden${inp(p + '/dmg', x.dmg, { n: 1 })}</label><label>Attribut${inp(p + '/attr', x.attr)}</label><label>INI${inp(p + '/ini', x.ini, { n: 1 })}</label>
    <label>Mind. ST${inp(p + '/minSt', x.minSt)}</label><label>KG${inp(p + '/kg', x.kg, { n: 1 })}</label><label>Preis${inp(p + '/price', x.price)}</label></div>`)}
  ${list('armors', 'Rüstungsliste', (x, p) => `<div class="g4"><label>Name${inp(p + '/name', x.name)}</label><label>Rüstung${inp(p + '/rs', x.rs, { n: 1 })}</label>
    <label>Manöver${inp(p + '/man', x.man, { n: 1 })}</label><label>Mind. ST${inp(p + '/minSt', x.minSt)}</label><label>Preis${inp(p + '/price', x.price)}</label><label>&nbsp;${chk(p + '/shield', x.shield, 'Schild')}</label></div>`)}
  </section>`;
}

function slDaten() {
  return `<section class="card"><h2>Kampagne</h2>
    <label>Name<input data-abs="index/${S.cid}/name" value="${h(S.index[S.cid]?.name || '')}"></label>
    <div class="row wrap"><button class="btn" data-a="export">⬇ Backup herunterladen</button>
    <label class="btn">⬆ Backup einspielen<input type="file" id="importFile" accept=".json,application/json" hidden></label></div>
    <p class="muted small">Backup = komplette Kampagne als JSON-Datei (Helden, Regeln, Kampf, Würfe). Einspielen ersetzt die aktuelle Kampagne.</p></section>
  <section class="card"><h3>Spielleiter-PIN</h3><div class="row wrap"><input id="gmNewPin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Neue PIN" style="max-width:180px">
    <button class="btn" data-a="gmSetPin">${hasPin() ? 'PIN ändern' : 'PIN festlegen'}</button>${hasPin() ? '<button class="btn danger" data-a="gmClearPin">PIN entfernen</button>' : ''}</div>
    <p class="muted small">Sperrt den Spielleiter-Bereich auf allen Geräten. Auf deinem Gerät bleibt er entsperrt, bis du „Sperren“ drückst.</p></section>
  <section class="card"><h3>Gefahrenzone</h3><div class="row wrap">
    <button class="btn danger" data-a="resetRules">Regeln auf ABOREA-Grundregeln zurücksetzen</button>
    <button class="btn danger" data-a="delCamp">Kampagne löschen</button></div></section>`;
}

// ---------- Welt & Tisch ----------
function vTisch() {
  const cb = C().combat || {}; const list = cbList(); const round = num(cb.round);
  const cur = list.find((x) => x.id === cb.turn);
  return `<section class="card tisch">${round ? `<h2>Runde ${round}</h2><p class="turnline big">Am Zug: <b>${h(cur?.name || '–')}</b></p>
    <ol class="order">${list.map((c) => `<li class="${c.id === cb.turn ? 'turn' : ''} ${c.out ? 'out' : ''}"><span class="ini">${c.ini}</span><b>${h(c.name)}</b>${bar(c.tp, c.tpMax, c.pc ? 'tp' : 'foe', !c.pc)}${c.cond ? `<span class="small muted">${h(c.cond)}</span>` : ''}</li>`).join('')}</ol>`
    : '<h2>Gerade kein Kampf</h2><p class="muted">Sobald die Spielleitung einen Kampf startet, erscheint hier die Reihenfolge – live.</p>'}</section>
  <section class="card"><h3>Die Gruppe</h3><div class="grid">${chars().map((c) => charCard(c)).join('') || '<p class="muted">Noch keine Helden.</p>'}</div></section>
  <section class="card"><h3>Letzte Würfe</h3>${rollsHtml(rolls().slice(0, 12))}</section>
  <section class="card muted small">NSC-Log und Monsterbuch folgen als Nächstes.</section>`;
}

// ---------- Würfe ----------
function rollsHtml(list) {
  if (!isGM()) list = list.filter((r) => !r.secret);
  if (!list.length) return '<p class="muted small">Noch keine Würfe.</p>';
  return `<div class="rolls">${list.map((r) => {
    const cls = /Erfolg|Treffer/.test(r.res || '') ? 'ok' : /Fehl|daneben|Miss/.test(r.res || '') ? 'fail' : '';
    return `<button class="roll" data-a="editRoll" data-id="${r.id}"><span class="tm">${time(r.t)}</span>
      <span class="who"><b>${h(r.who || '?')}</b> ${h(r.label || '')}${r.tgt ? ' → ' + h(r.tgt) : ''}</span>
      <span class="det">Wurf ${h(r.dice || r.eyes)} ${sg(num(r.mod))}${r.target != null && r.target !== '' ? ` gegen ${r.kind === 'atk' ? 'VW' : 'MS'} ${r.target}` : ''}${r.dmg ? ` · ${r.dmg} Schaden` : ''}${r.manual ? ' · manuell' : ''}${r.edited ? ' · bearbeitet' : ''}${r.secret ? ' · 🙈 verdeckt' : ''}</span>
      <span class="tot ${cls}">${r.total}${r.res ? `<small>${h(r.res)}</small>` : ''}</span></button>`;
  }).join('')}</div>`;
}

function rollOpen() { const a = []; let x; do { x = d10(); a.push(x); } while (R().openDie !== false && x === 10 && a.length < 10); return a; }
function parseDice(s) { return String(s || '').split(/[^0-9]+/).filter(Boolean).map(Number); }

function modal(inner) {
  closeModal();
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet" role="dialog">${inner}</div>`;
  m.addEventListener('click', (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m); document.body.classList.add('noscroll');
  return m;
}
function closeModal() { $('.modal')?.remove(); document.body.classList.remove('noscroll'); }

// Manöver / freier Wurf – automatisch würfeln ODER eigenes Würfelergebnis eintippen
function openRoll(pre = {}, rid = null) {
  const old = rid ? C().rolls?.[rid] : null;
  if (old && old.kind === 'atk') return openAttack({}, rid);
  const r = old ? { ...old } : { who: pre.who || '', label: pre.label || '', mod: pre.mod ?? '', target: pre.target ?? '', combat: !!pre.combat, dice: '', secret: null };
  const names = [...new Set([...chars().map((c) => c.name), 'Spielleitung', ...cbList().map((c) => c.name)].filter(Boolean))];
  const ab = pre.ab || null; // {rank, ab:{ST:..}, def:'GE'}
  const m = modal(`<h3>${rid ? 'Wurf bearbeiten' : 'Wurf / Manöver'}</h3>
    <div class="g2"><label>Wer<input id="rWho" list="rNames" value="${h(r.who)}"></label><label>Wofür<input id="rLabel" value="${h(r.label)}" placeholder="z. B. Schloss öffnen (List)"></label></div>
    <datalist id="rNames">${names.map((n) => `<option value="${h(n)}">`).join('')}</datalist>
    ${ab ? `<div class="chips" id="rAttr">${Object.entries(ab.ab).map(([k, v]) => `<button type="button" class="chip ${k === ab.def ? 'on' : ''}" data-k="${k}">${k} ${sg(v)}</button>`).join('')}</div><p class="muted small">Rang ${ab.rank} + Attributsbonus (Spielleitung sagt an, welches)</p>` : ''}
    <div class="g2"><label>Bonus gesamt<input id="rMod" type="number" inputmode="numeric" value="${h(r.mod)}" placeholder="0"></label>
    <label>MS (Zielwert)<input id="rTarget" type="number" inputmode="numeric" value="${h(r.target ?? '')}" placeholder="optional"></label></div>
    <div class="chips">${msList().map((x) => `<button type="button" class="chip ms" data-v="${x.v}">${h(x.l)} ${x.v}</button>`).join('')}</div>
    <label>Gewürfelt (W10) – eintippen, offene Würfe mit + (z. B. 10+4)<input id="rDice" inputmode="numeric" value="${h(r.dice || '')}" placeholder="z. B. 7"></label>
    <button type="button" class="btn big" id="rAuto">🎲 Automatisch würfeln</button>
    <div class="result" id="rRes"></div>
    <label class="chk"><input type="checkbox" id="rCombat" ${r.combat ? 'checked' : ''}> Im Kampflog zeigen</label>
    <label class="chk"><input type="checkbox" id="rSecret" ${r.secret ?? (S.view === 'sl') ? 'checked' : ''}> 🙈 Verdeckt – nur die Spielleitung sieht das Ergebnis</label>
    <div class="row end">${rid ? '<button class="btn danger" id="rDel">Löschen</button>' : ''}<button class="btn" id="rCancel">Abbrechen</button><button class="btn primary" id="rSave">Speichern</button></div>`);
  const g = (i) => $('#' + i, m);
  let auto = old ? !old.manual : false;
  const calc = () => {
    const ds = parseDice(g('rDice').value);
    if (!ds.length) { g('rRes').innerHTML = '<span class="muted">Würfelergebnis eintippen oder automatisch würfeln.</span>'; return null; }
    const eyes = ds.reduce((a, b) => a + b, 0); const mod = num(g('rMod').value); const tot = eyes + mod; const t = g('rTarget').value;
    const fumble = ds[0] === 1; const open = ds.length > 1;
    const res = fumble ? 'Fehlschlag (1)' : t === '' ? '' : tot >= num(t) ? 'Erfolg' : 'Misserfolg';
    g('rRes').innerHTML = `<span class="det">${ds.join(' + ')}${open ? ' (offen!)' : ''} ${sg(mod)} =</span> <b class="tot ${/Erfolg/.test(res) ? 'ok' : res ? 'fail' : ''}">${tot}</b> <span class="${/Erfolg/.test(res) ? 'ok' : 'fail'}">${res}</span>`;
    return { ds, eyes, mod, tot, res };
  };
  if (ab) {
    const setA = (k) => { m.querySelectorAll('#rAttr .chip').forEach((c) => c.classList.toggle('on', c.dataset.k === k)); g('rMod').value = ab.rank + (ab.ab[k] || 0); calc(); };
    m.querySelectorAll('#rAttr .chip').forEach((c) => c.addEventListener('click', () => setA(c.dataset.k)));
    if (!old) setA(ab.def);
  }
  m.querySelectorAll('.chip.ms').forEach((c) => c.addEventListener('click', () => { g('rTarget').value = c.dataset.v; calc(); }));
  g('rDice').addEventListener('input', () => { auto = false; calc(); });
  ['rMod', 'rTarget'].forEach((i) => g(i).addEventListener('input', calc));
  g('rAuto').addEventListener('click', () => { g('rDice').value = rollOpen().join('+'); auto = true; calc(); g('rAuto').classList.remove('pop'); void g('rAuto').offsetWidth; g('rAuto').classList.add('pop'); });
  g('rCancel').onclick = closeModal;
  if (rid) g('rDel').onclick = () => { write(cp('rolls/' + rid), null); closeModal(); };
  g('rSave').onclick = () => {
    const c = calc(); if (!c) return toast('Bitte Würfelergebnis eintragen');
    const id = rid || uid();
    write(cp('rolls/' + id), { t: old?.t || Date.now(), kind: 'man', who: g('rWho').value.trim(), label: g('rLabel').value.trim(), dice: c.ds.join('+'), eyes: c.eyes, mod: c.mod, total: c.tot,
      target: g('rTarget').value === '' ? null : num(g('rTarget').value), res: c.res, manual: !auto, edited: !!rid, combat: g('rCombat').checked, secret: g('rSecret').checked });
    closeModal(); toast(`${c.tot}${c.res ? ' – ' + c.res : ''}`);
  };
  calc();
}

// Angriff: Angriffswert = W10 + Offensivbonus; Treffer wenn > VW; Schaden = AW − VW + Waffenschaden (mind. 1)
function openAttack(pre = {}, rid = null) {
  const old = rid ? C().rolls?.[rid] : null;
  const list = cbList();
  const inCombat = list.length > 0;
  let att = pre.att ? list.find((c) => c.id === pre.att) : null;
  const a = old || {};
  const defKb = att ? att.kb : num(pre.kb); const defDmg = att ? att.dmg : num(pre.dmg);
  const targets = list.filter((c) => !att || c.id !== att.id);
  const m = modal(`<h3>${rid ? 'Angriff bearbeiten' : 'Angriff'}</h3>
    <div class="g2"><label>Angreifer<input id="aWho" value="${h(old ? a.who : att?.name || pre.who || '')}"></label>
    <label>Ziel${inCombat ? `<select id="aTgt"><option value="">– frei –</option>${targets.map((c) => `<option value="${c.id}" ${old?.tgtId === c.id ? 'selected' : ''}>${h(c.name)} (VW ${vw(c)})</option>`).join('')}</select>` : `<input id="aTgtName" value="${h(a.tgt || '')}">`}</label></div>
    <div class="g4"><label>KB<input id="aKb" type="number" inputmode="numeric" value="${old ? num(a.kb) : defKb}"></label>
    <label title="Teil des KB für die Verteidigung">davon DB<input id="aDb" type="number" inputmode="numeric" value="${old ? num(a.db) : num(att?.db)}"></label>
    <label>Malus (Reichw. …)<input id="aMal" type="number" inputmode="numeric" value="${old ? num(a.mal) : 0}"></label>
    <label>Waffenschaden<input id="aDmg" type="number" inputmode="numeric" value="${old ? num(a.wdmg) : defDmg}"></label></div>
    <label>VW des Ziels<input id="aVw" type="number" inputmode="numeric" value="${old ? num(a.target) : ''}" placeholder="Rüstung + DB"></label>
    <label>Gewürfelt (W10) – eintippen, offene Würfe mit +<input id="aDice" inputmode="numeric" value="${h(a.dice || '')}" placeholder="z. B. 7"></label>
    <button type="button" class="btn big" id="aAuto">🎲 Automatisch würfeln</button>
    <div class="result" id="aRes"></div>
    ${old?.applied ? `<label class="chk"><input type="checkbox" id="aDelta" checked> Differenz zum alten Schaden (${old.dmg}) beim Ziel verrechnen</label>` : ''}
    <div class="row end">${rid ? '<button class="btn danger" id="aDel">Löschen</button>' : ''}<button class="btn" id="aCancel">Abbrechen</button>
      <button class="btn" id="aSave">Nur speichern</button>${rid ? '' : '<button class="btn primary" id="aApply">Speichern + Schaden</button>'}</div>`);
  const g = (i) => $('#' + i, m);
  let auto = old ? !old.manual : false;
  const tgt = () => (inCombat ? list.find((c) => c.id === g('aTgt').value) : null);
  const syncVw = () => { const t = tgt(); if (t) g('aVw').value = vw(t); };
  if (inCombat) { g('aTgt').addEventListener('change', () => { syncVw(); calc(); }); if (!old && targets.length === 1) { g('aTgt').value = targets[0].id; } if (!old) syncVw(); }
  const calc = () => {
    const ds = parseDice(g('aDice').value); const ob = num(g('aKb').value) - num(g('aDb').value) - num(g('aMal').value);
    if (!ds.length) { g('aRes').innerHTML = `<span class="muted">Offensivbonus ${sg(ob)} – jetzt würfeln oder eintippen.</span>`; return null; }
    const eyes = ds.reduce((x, y) => x + y, 0); const aw = eyes + ob; const v = g('aVw').value === '' ? null : num(g('aVw').value);
    const fumble = ds[0] === 1;
    let res = '', dmg = 0;
    if (fumble) res = 'Fehlschlag (1)';
    else if (v != null) { if (aw > v) { res = 'Treffer'; dmg = Math.max(1, aw - v + num(g('aDmg').value)); } else res = 'daneben'; }
    g('aRes').innerHTML = `<span class="det">AW = ${ds.join(' + ')} ${sg(ob)} =</span> <b class="tot ${res === 'Treffer' ? 'ok' : res ? 'fail' : ''}">${aw}</b>
      ${v != null ? `<span>gegen VW ${v}:</span> <b class="${res === 'Treffer' ? 'ok' : 'fail'}">${res}${dmg ? ` – ${dmg} Schaden` : ''}</b>` : '<span class="muted">VW eintragen für Treffer & Schaden</span>'}`;
    return { ds, eyes, ob, aw, v, res, dmg };
  };
  g('aDice').addEventListener('input', () => { auto = false; calc(); });
  ['aKb', 'aDb', 'aMal', 'aDmg', 'aVw'].forEach((i) => g(i).addEventListener('input', calc));
  g('aAuto').addEventListener('click', () => { g('aDice').value = rollOpen().join('+'); auto = true; calc(); });
  g('aCancel').onclick = closeModal;
  if (rid) g('aDel').onclick = () => { write(cp('rolls/' + rid), null); closeModal(); };
  const save = (apply) => {
    const c = calc(); if (!c) return toast('Bitte Würfelergebnis eintragen');
    const t = tgt(); const id = rid || uid(); const up = {};
    const tName = inCombat ? (t?.name || '') : g('aTgtName').value.trim();
    let applied = old?.applied || false;
    if (apply && t && c.dmg) { up[cp(t.tpPath)] = Math.max(-99, t.tp - c.dmg); applied = true; if (!t.pc && t.tp - c.dmg <= 0) up[cp(`combat/list/${t.id}/out`)] = true; }
    if (old?.applied && $('#aDelta', m)?.checked) {
      const t2 = list.find((x) => x.id === old.tgtId);
      if (t2) up[cp(t2.tpPath)] = t2.tp - (c.dmg - num(old.dmg));
      applied = !!c.dmg;
    }
    if (att && !old) up[cp(`combat/list/${att.id}/db`)] = num(g('aDb').value);
    up[cp('rolls/' + id)] = { t: old?.t || Date.now(), kind: 'atk', who: g('aWho').value.trim(), label: 'Angriff', tgt: tName, tgtId: t?.id || null,
      dice: c.ds.join('+'), eyes: c.eyes, mod: c.ob, total: c.aw, target: c.v, kb: num(g('aKb').value), db: num(g('aDb').value), mal: num(g('aMal').value), wdmg: num(g('aDmg').value),
      res: c.res, dmg: c.dmg, applied, manual: !auto, edited: !!rid, combat: true };
    writeMany(up); closeModal();
    toast(c.res === 'Treffer' ? `Treffer! ${c.dmg} Schaden${apply && t ? ' bei ' + t.name : ''}` : c.res || `AW ${c.aw}`);
  };
  g('aSave').onclick = () => save(false);
  if (!rid) g('aApply').onclick = () => save(true);
  calc();
}

// ---------- Aktionen ----------
const A = {
  async newCamp() {
    const name = (S.form.newName || '').trim() || 'Neue Kampagne';
    const cid = uid();
    let rules = defaultRules();
    if (S.form.copyFrom) { const other = await getOnce(`kampagnen/${S.form.copyFrom}/rules`); if (other) rules = other; }
    await writeMany({ [`index/${cid}`]: { name, o: Date.now() }, [`kampagnen/${cid}`]: { meta: { name, created: Date.now() }, rules } });
    S.form.newName = ''; location.hash = `#/c/${cid}/spieler`;
  },
  addChar() {
    const id = uid(); const skills = {};
    L(R().skills).filter((s) => !s.multi).forEach((s, i) => { skills[uid() + i] = { skill: s.id, rank: 0, o: s.o ?? i }; });
    skills[uid() + 'w'] = { skill: 'waffen', spec: '', rank: 0, o: 50 };
    write(cp('chars/' + id), { name: 'Neuer Held', level: 1, o: Date.now(), attr: { ST: 5, GE: 5, KO: 5, IN: 5, CH: 5 }, skills });
    S.stab = 'werte'; location.hash = `#/c/${S.cid}/spieler/${id}`;
  },
  delChar({ id }) { if (confirm('Charakter wirklich löschen?')) { write(cp('chars/' + id), null); location.hash = `#/c/${S.cid}/spieler`; } },
  stab({ k }) { S.stab = k; render(); },
  adj({ p, d, m }) {
    const [, chId, key] = p.split('/'); const dd = D(C().chars[chId]);
    let v = (key === 'tp' ? dd.tp : dd.mp) + num(d); if (num(d) > 0 && num(m) > 0) v = Math.min(v, num(m));
    write(cp(p), v);
  },
  delPath({ p }) { write(cp(p), null); },
  addRow({ p, cat }) { write(cp(`${p}/${uid()}`), { o: Date.now(), ...(cat ? { cat } : {}) }); },
  addSkill({ ch, k }) { write(cp(`chars/${ch}/skills/${uid()}`), { skill: k, rank: 0, spec: '', o: Date.now() }); },
  addPerk({ ch }) { if (!S.form.perkPick) return toast('Erst ein Talent wählen'); write(cp(`chars/${ch}/perks/${S.form.perkPick}`), true); S.form.perkPick = ''; },
  addWeapon({ ch }) {
    const t = R().weapons?.[S.form.wPick]; const id = uid();
    const w = t ? { name: t.name, group: t.group, attr: t.attr, dmg: t.dmg, ini: t.ini, minSt: t.minSt, kg: t.kg } : { name: '', attr: 'ST/GE', dmg: 0, ini: 0 };
    write(cp(`chars/${ch}/weapons/${id}`), { ...w, o: Date.now() }); S.form.wPick = '';
  },
  addGear({ ch }) {
    const t = R().armors?.[S.form.aPick];
    write(cp(`chars/${ch}/gear/${uid()}`), t ? { name: t.name, rs: t.rs, man: t.man, shield: !!t.shield, worn: true, o: Date.now() } : { name: '', o: Date.now() }); S.form.aPick = '';
  },
  setMain({ ch, w }) { write(cp(`chars/${ch}/main`), w); },
  rollAttr({ ch, k }) {
    const c = C().chars[ch]; const d = D(c); const a = R().attrs?.[k];
    openRoll({ who: c.name, label: `${a?.name || k}-Probe`, mod: d.ab[k] });
  },
  rollSkill({ ch, row }) {
    const c = C().chars[ch]; const d = D(c); const x = c.skills?.[row]; const s = R().skills?.[x.skill] || {};
    const allowed = String(s.attr || '').split('/').map((y) => y.trim()).filter((y) => d.ab[y] != null);
    const def = (allowed.length ? allowed : Object.keys(d.ab)).reduce((b, k) => (b == null || d.ab[k] > d.ab[b] ? k : b), null);
    openRoll({ who: c.name, label: s.name + (x.spec ? ` (${x.spec})` : ''), ab: { rank: num(x.rank), ab: d.ab, def } });
  },
  attackFrom({ ch, w }) {
    const c = C().chars[ch]; const d = D(c); const wp = d.weapons.find((x) => x.id === w);
    const cbe = L(C().combat?.list).find((x) => x.ch === ch);
    if (cbe) return openAttack({ att: cbe.id });
    openAttack({ who: c.name, kb: wp?.kb, dmg: wp?.dmg });
  },
  castSpell({ ch, mp, name }) {
    const c = C().chars[ch]; const d = D(c);
    if (d.mp < num(mp)) return toast('Nicht genug Magiepunkte');
    write(cp(`chars/${ch}/mp`), d.mp - num(mp)); toast(`${name}: −${mp} MP`);
  },
  dice({ who, combat }) { openRoll({ who: who || '', combat: !!combat }); },
  editRoll({ id }) { openRoll({}, id); },
  clearLog() { if (confirm('Alle Würfe löschen?')) write(cp('rolls'), null); },
  // Kampf
  addHeroes() {
    const inList = new Set(L(C().combat?.list).map((x) => x.ch)); const up = {};
    chars().filter((c) => !inList.has(c.id)).forEach((c, i) => { up[cp(`combat/list/${uid()}${i}`)] = { ch: c.id, o: Date.now() + i }; });
    if (!Object.keys(up).length) return toast('Alle Helden sind schon dabei');
    writeMany(up);
  },
  addFoes() {
    const f = S.form; const name = (f.foeName || 'Gegner').trim(); const n = Math.max(1, Math.min(30, num(f.foeN, 1)));
    const existing = L(C().combat?.list).filter((x) => !x.ch && String(x.name).startsWith(name)).length;
    const up = {};
    for (let i = 0; i < n; i++) {
      up[cp(`combat/list/${uid()}${i}`)] = { name: n > 1 || existing ? `${name} ${existing + i + 1}` : name, tp: num(f.foeTp), tpMax: num(f.foeTp), rs: num(f.foeRs, 5), kb: num(f.foeKb), dmg: num(f.foeDmg), ini: num(f.foeIni), o: Date.now() + i };
    }
    const tplId = 'k' + norm(name).replace(/[^a-z0-9]/g, '');
    up[cp(`foeTpl/${tplId}`)] = { name, tp: num(f.foeTp), rs: num(f.foeRs, 5), kb: num(f.foeKb), dmg: num(f.foeDmg), ini: num(f.foeIni) };
    writeMany(up); S.form.foeN = 1; toast(`${n}× ${name} im Kampf`);
  },
  startCb() { const l = cbList().filter((c) => !c.out); if (!l.length) return; writeMany({ [cp('combat/round')]: 1, [cp('combat/turn')]: l[0].id }); },
  next() {
    const cb = C().combat || {}; const l = cbList().filter((c) => !c.out); if (!l.length) return;
    const i = l.findIndex((c) => c.id === cb.turn);
    if (i === -1 || i === l.length - 1) {
      const up = { [cp('combat/round')]: num(cb.round, 1) + 1, [cp('combat/turn')]: l[0].id };
      L(cb.list).forEach((c) => { if (num(c.db)) up[cp(`combat/list/${c.id}/db`)] = 0; });
      writeMany(up); toast(`Runde ${num(cb.round, 1) + 1}`);
    } else write(cp('combat/turn'), l[i + 1].id);
  },
  resetDb() { const up = {}; L(C().combat?.list).forEach((c) => { up[cp(`combat/list/${c.id}/db`)] = 0; }); writeMany(up); },
  tieBreak() { const up = {}; L(C().combat?.list).forEach((c) => { up[cp(`combat/list/${c.id}/tie`)] = d10(); }); writeMany(up); toast('Gleichstände ausgewürfelt'); },
  endCb() {
    if (!confirm('Kampf beenden? Gegner werden entfernt, Helden-TP bleiben erhalten.')) return;
    write(cp('combat'), null);
  },
  toggleOut({ id }) { const c = C().combat?.list?.[id]; write(cp(`combat/list/${id}/out`), !c?.out); },
  hp({ id, s }) {
    const amt = num(S.form['amt-' + id]); if (!amt) return toast('Erst eine Zahl eintragen');
    const c = cbView({ id, ...C().combat.list[id] }); let v = c.tp + num(s) * amt;
    if (num(s) > 0 && c.tpMax) v = Math.min(v, c.tpMax);
    const up = { [cp(c.tpPath)]: v };
    if (!c.pc && v <= 0) up[cp(`combat/list/${id}/out`)] = true;
    if (!c.pc && v > 0 && c.out) up[cp(`combat/list/${id}/out`)] = false;
    writeMany(up); S.form['amt-' + id] = ''; render();
  },
  attack({ id }) { openAttack({ att: id }); },
  // Regeln & Daten
  addRule({ k }) {
    const base = { name: 'Neu', o: Date.now() };
    if (k === 'perks') Object.assign(base, { name: 'Neues Talent', ok: false, lvl: 1 });
    write(cp(`rules/${k}/${uid()}`), base);
  },
  export() {
    const blob = new Blob([JSON.stringify({ name: S.index[S.cid]?.name, data: C() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `aborea-${(S.index[S.cid]?.name || 'kampagne').replace(/[^\wäöüÄÖÜß-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  resetRules() { if (confirm('Alle Regeländerungen dieser Kampagne verwerfen?')) write(cp('rules'), defaultRules()); },
  delCamp() {
    if (!confirm('Kampagne mit allen Helden endgültig löschen?')) return;
    writeMany({ [`index/${S.cid}`]: null, [`kampagnen/${S.cid}`]: null }); location.hash = '#/';
  },
};

// ---------- Ereignisse ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]'); if (!el || el.closest('.modal')) return;
  e.preventDefault();
  const fn = A[el.dataset.a]; if (fn) fn(el.dataset, el);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'importFile') return importFile(el);
  if (el.id === 'mapUpload') { const f = el.files?.[0]; el.value = ''; if (f) uploadMap(f).then(render).catch((er) => toast('Bild nicht lesbar: ' + er.message)); return; }
  if (el.closest('.modal')) return;
  const path = el.dataset.p ? cp(el.dataset.p) : el.dataset.abs;
  if (!path) return;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.dataset.t === 'n' && el.type !== 'checkbox') v = v === '' ? null : num(v);
  write(path, v);
});
document.addEventListener('input', (e) => { const el = e.target; if (el.dataset.f) S.form[el.dataset.f] = el.value; });
document.addEventListener('toggle', (e) => { const d = e.target; if (d.dataset?.d) S.open[d.dataset.d] = d.open; }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); if (e.key === 'Enter' && e.target.id === 'gmPin') A.gmUnlock(); });
window.addEventListener('store-error', (e) => toast('Speichern fehlgeschlagen: ' + e.detail));

function importFile(el) {
  const f = el.files?.[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const j = JSON.parse(rd.result); const data = j.data || j;
      if (!data.rules) throw new Error('Keine Kampagnen-Datei');
      if (!confirm('Aktuelle Kampagne durch das Backup ersetzen?')) return;
      writeMany({ [`kampagnen/${S.cid}`]: data }); toast('Backup eingespielt');
    } catch (err) { toast('Datei nicht lesbar: ' + err.message); }
  };
  rd.readAsText(f); el.value = '';
}

let tt;
function toast(msg) {
  let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2600);
}

Object.assign(A, mapActions, {
  async gmUnlock() {
    const v = $('#gmPin')?.value || ''; if (!v) return;
    const hsh = await pinHash(v);
    if (hsh === C().meta?.gmPin) { localStorage.setItem(gmKey(), hsh); render(); } else { toast('Falsche PIN'); $('#gmPin').value = ''; }
  },
  gmLock() { localStorage.removeItem(gmKey()); location.hash = `#/c/${S.cid}/spieler`; },
  async gmSetPin() {
    const v = ($('#gmNewPin')?.value || '').trim(); if (v.length < 4) return toast('Mindestens 4 Zeichen');
    const hsh = await pinHash(v); localStorage.setItem(gmKey(), hsh); write(cp('meta/gmPin'), hsh); toast('PIN gespeichert');
  },
  gmClearPin() { if (confirm('PIN entfernen? Dann kann jeder den Spielleiter-Bereich öffnen.')) write(cp('meta/gmPin'), null); },
});
initMap({ C, cp, write, writeMany, chars, toast, modal, closeModal, h, uid, rerender: render });

// ---------- Router ----------
function openCampaign(cid) {
  S.unsub?.(); S.cid = cid; S.c = null;
  S.unsub = sub('kampagnen/' + cid, (v) => { S.c = v || {}; render(); });
}
function route() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  if (p[0] === 'c' && p[1]) {
    if (S.cid !== p[1]) openCampaign(p[1]);
    S.view = p[2] || 'spieler'; S.arg = p[3] || null;
  } else { S.unsub?.(); S.unsub = null; S.cid = null; S.c = null; S.view = 'start'; S.arg = null; }
  closeModal(); render(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

(async function init() {
  await initStore();
  sub('index', (v) => { S.index = v || {}; render(); });
  route();
})();
