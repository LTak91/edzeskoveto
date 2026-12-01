/* Edzéskövető – telefonos webapp (PWA). M2: edzés képernyők.
 * Adat: Apps Script API (a Sheets marad az adattár). Minden mentés előbb helyben történik,
 * egy küldési sorba kerül (uuid-dal), és a háttérben jut el a szerverre. */
'use strict';

var APP_VERZIO = '0.3.3';
var ALAP_URL = 'https://script.google.com/macros/s/AKfycbwyljjyCzI2JKIPfEcw_Nj36A9iBuBk8eOF5XmgMxRf4QzmRl3GUerP82hOCenmL0EX/exec';
var SULY_LEPES = 2.5;
var RPE_LISTA = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10];

// ------------------------------------------------------------------ állapot és tárolás
function tolt(k, alap) { try { var v = localStorage.getItem('ek.' + k); return v ? JSON.parse(v) : alap; } catch (e) { return alap; } }
function ment(k, v) { try { localStorage.setItem('ek.' + k, JSON.stringify(v)); } catch (e) {} }

var S = {
  cfg: tolt('cfg', { url: ALAP_URL, key: '' }),
  het: tolt('het', null),
  sor: tolt('sor', []),
  hibak: tolt('hibak', []),
  pih: tolt('pih', null),
  napi: tolt('napi', {}), ossz: tolt('ossz', null), bevNap: null,
  nap: null, akt: null, szinkronban: false, frissitve: tolt('frissitve', null), wake: null
};

// ------------------------------------------------------------------ segédek
function $(s, el) { return (el || document).querySelector(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
  return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function szam(x) { if (x === null || x === undefined || x === '') return ''; var n = Number(x);
  return isNaN(n) ? String(x) : String(Math.round(n * 100) / 100).replace('.', ','); }
function uuid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)); }
function ma() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
var NAPNEV = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
var HONAP = ['jan.', 'febr.', 'márc.', 'ápr.', 'máj.', 'jún.', 'júl.', 'aug.', 'szept.', 'okt.', 'nov.', 'dec.'];
function datumSzoveg(ymd) { if (!ymd) return ''; var d = new Date(ymd + 'T12:00:00');
  return NAPNEV[d.getDay()] + ', ' + HONAP[d.getMonth()] + ' ' + d.getDate() + '.'; }
function cimkeOsztaly(c) { c = String(c || ''); return c.indexOf('▲') === 0 ? 'up' : c.indexOf('▼') === 0 ? 'dn' : 'ta'; }
function cimkeRovid(c) { return String(c || '').replace(/\s*\(.*$/, '').trim(); }
function ikon(d) { return '<svg class="ikon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; }

// ------------------------------------------------------------------ API és szinkron
function apiGet(a, d) {
  var u = S.cfg.url + '?a=' + encodeURIComponent(a) + '&k=' + encodeURIComponent(S.cfg.key) +
    (d ? '&d=' + encodeURIComponent(JSON.stringify(d)) : '');
  return fetch(u, { redirect: 'follow' }).then(function (r) { return r.json(); });
}
function apiPost(o) {
  var b = Object.assign({ k: S.cfg.key }, o);
  return fetch(S.cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(b), redirect: 'follow' }).then(function (r) { return r.json(); });
}

function sorba(op) {
  op.uuid = uuid(); op.ido = Date.now();
  S.sor.push(op); ment('sor', S.sor);
  allapotJelzo();
  szinkron();
}

var ujraproba = null;
function szinkron() {
  if (S.szinkronban || !S.sor.length || !S.cfg.key) { allapotJelzo(); return; }
  if (!navigator.onLine) { allapotJelzo(); return; }
  S.szinkronban = true; allapotJelzo();
  var op = S.sor[0], kuld = Object.assign({}, op); delete kuld.ido;
  apiPost(kuld).then(function (r) {
    S.szinkronban = false;
    if (r && r.ok) {
      S.sor.shift();
    } else {
      // a szerver elutasította (nem hálózati hiba): félretesszük, hogy ne akassza meg a sort
      S.hibak.unshift({ ido: Date.now(), op: op, hiba: (r && r.hiba) || 'ismeretlen' });
      S.hibak = S.hibak.slice(0, 20); ment('hibak', S.hibak);
      S.sor.shift(); hibaUzenet('a szerver nem mentette (' + ((r && r.hiba) || 'ismeretlen') + ')');
    }
    ment('sor', S.sor);
    if (S.sor.length) szinkron(); else { allapotJelzo(); var ba = $('#bev-allapot'); if (ba) ba.textContent = bevAllapot(S.napi[S.bevNap]); frissit(); }
  }).catch(function () {
    S.szinkronban = false; allapotJelzo();
    clearTimeout(ujraproba); ujraproba = setTimeout(szinkron, 20000);
  });
}

function frissit(kenyszer) {
  if (!S.cfg.key || (S.sor.length && !kenyszer)) return Promise.resolve();
  return apiGet('het').then(function (r) {
    if (r.ok && !S.sor.length) {
      S.het = r.het; S.frissitve = Date.now(); ment('het', S.het); ment('frissitve', S.frissitve); if (!szerkesztes()) render();
    } else if (!r.ok) { hibaUzenet(r.hiba); }
  }).catch(function () { allapotJelzo(); });
}

function hibaUzenet(h) { S.utolsoHiba = { ido: Date.now(), szoveg: h }; hibaMutat(); }
function hibaMutat() { var el = $('#hibasav'), x = S.utolsoHiba;
  if (el && x && Date.now() - x.ido < 600000) { el.textContent = 'Hiba: ' + x.szoveg; el.hidden = false; } }
function szerkesztes() { var a = document.activeElement; return !!(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)); }

function allapotJelzo() {
  var el = $('#szinkron'); if (!el) return;
  var n = S.sor.length, off = !navigator.onLine;
  el.innerHTML = '<span class="pont ' + (off ? 'off' : n ? 'var' : '') + '"></span>' +
    (off ? 'offline' + (n ? ' · ' + n : '') : n ? (S.szinkronban ? 'küldés… ' : 'vár: ') + n : 'mentve');
}

// ------------------------------------------------------------------ adatlekérdezők a hét JSON-ból
function napok() { return (S.het && S.het.napok) || []; }
function gyKesz(g) { return g.sorozatok.every(function (s) { return s.eredmeny.ism !== null && s.eredmeny.ism !== undefined; }); }
function gyElkezdve(g) { return g.sorozatok.some(function (s) { return s.eredmeny.ism !== null && s.eredmeny.ism !== undefined; }); }
function napKesz(n) { return n.gyakorlatok.length && n.gyakorlatok.every(gyKesz); }
function alapNap() {
  var l = napok(), t = ma(), i;
  for (i = 0; i < l.length; i++) if (l[i].datum === t) return i;
  for (i = 0; i < l.length; i++) if (l[i].datum >= t && !napKesz(l[i])) return i;
  for (i = 0; i < l.length; i++) if (!napKesz(l[i])) return i;
  return 0;
}
function pihenoMp(g) {
  var m = String(g.tartomany || '').match(/(\d+)\s*[–-]/), min = m ? Number(m[1]) : 8;
  return min <= 6 ? 180 : min <= 10 ? 120 : 90;
}
function sorJel(s) {
  var e = s.eredmeny, c = s.cel; if (e.ism === null || e.ism === undefined) return '';
  var w = e.suly === null ? c.suly : e.suly;
  if ((c.suly && w < c.suly) || e.ism < c.ism) return '▼';
  if ((c.suly && w > c.suly) || e.ism > c.ism) return '▲';
  return '=';
}

// ------------------------------------------------------------------ nézetek
function fejlec(cim, al, vissza) {
  return '<header class="fej"><div class="fej-sor">' +
    (vissza ? '<button class="vissza" aria-label="Vissza" onclick="location.hash=\'' + vissza + '\'">' + ikon('M15 18l-6-6 6-6') + '</button>' : '') +
    '<div style="flex:1;min-width:0"><div class="halv">' + esc(al || '') + '</div><h1>' + esc(cim) + '</h1></div>' +
    '<button id="szinkron" class="szinkron" onclick="szinkron();frissit(true)" aria-label="Szinkron állapota"></button>' +
    '</div><div id="hibasav" class="halv hiba" hidden></div></header>';
}

function nezetNap() {
  var l = napok();
  if (!l.length) return fejlec('Edzés', '') + '<div class="ures">Még nincs betöltött hét.<br><br>' +
    '<button class="gomb halk" onclick="frissit(true)">Betöltés</button></div>';
  if (S.nap === null || S.nap >= l.length) S.nap = alapNap();
  var n = l[S.nap];
  var keszDb = n.gyakorlatok.filter(gyKesz).length, mostIdx = n.gyakorlatok.findIndex(function (g) { return !gyKesz(g); });
  var h = fejlec(n.cim, tenyDatum(n) ? datumSzoveg(tenyDatum(n)) : 'még nincs napi bevitelhez rendelve');
  h += '<div class="napok">' + l.map(function (x, i) {
    return '<button aria-pressed="' + (i === S.nap) + '" class="' + (napKesz(x) ? 'kesz' : '') + '" onclick="S.nap=' + i + ';render()">' +
      '<b>' + esc(x.cim.charAt(0)) + '</b><span>' + (tenyDatum(x) ? esc(tenyDatum(x).slice(5).replace('-', '.')) + '.' : '–') + '</span></button>';
  }).join('') + '</div>';
  h += '<div class="blokk" style="margin-top:8px"><div class="chipek">' +
    '<span class="chip">' + esc(String(S.het.fejlec || '').split('·')[0].trim()) + '</span>' +
    (S.het.deload ? '<span class="chip dn">Deload hét</span>' : '') +
    '<span class="chip ac">' + keszDb + ' / ' + n.gyakorlatok.length + ' kész</span>' +
    (n.allapot ? '<span class="chip">' + esc(n.allapot.trim()) + '</span>' : '') + '</div></div>';
  h += '<div class="lista">' + n.gyakorlatok.map(function (g, gi) {
    var s0 = g.sorozatok[0] || { cel: {} }, kesz = gyKesz(g), most = gi === mostIdx;
    var kesziras = g.sorozatok.filter(function (s) { return s.eredmeny.ism !== null; }).length;
    var cel = (kesz ? '✓ ' : most && kesziras ? 'Folyamatban · ' : '') + g.sorozatok.length + ' × ' + szam(s0.cel.suly) + ' kg · ' + szam(s0.cel.ism) + ' ism.';
    return '<a class="kartya ' + (kesz ? 'kesz' : most ? 'most' : '') + '" href="#/gy/' + S.nap + '/' + gi + '">' +
      '<span class="sav"></span><span class="tor"><span class="nev">' + esc(g.nev) + '</span><span class="cel num">' + esc(cel) + '</span></span>' +
      (g.cimke ? '<span class="chip ' + cimkeOsztaly(g.cimke) + '">' + esc(cimkeRovid(g.cimke)) + '</span>' : '') + '</a>';
  }).join('') + '</div>';
  var nl = (S.het.listak && S.het.listak.nehezseg) || ['nagyon könnyű', 'könnyű', 'közepes', 'nehéz', 'nagyon nehéz'];
  h += '<div class="blokk"><div class="cimke">Edzés nehézsége (a jövő heti terv ebből is számol)</div>' +
    '<div class="szeg" style="grid-template-columns:repeat(5,minmax(0,1fr))">' + nl.map(function (x) {
      return '<button aria-pressed="' + (n.nehezseg === x) + '" onclick="nehezseg(\'' + esc(x) + '\')">' + esc(x).replace(' ', '<br>') + '</button>';
    }).join('') + '</div></div>';
  h += '<div class="also">' + (n.allapot.indexOf('Elvégezve') === 0
    ? '<button class="gomb halk" onclick="allapot(\'\')">Edzés lezárva · visszanyitás</button>'
    : '<button class="gomb masod" onclick="allapot(\'Elvégezve\')">Edzés lezárása</button>' +
      '<button class="gomb halk" onclick="allapot(\'Kihagyás \')">Ma kihagyom</button>') + '</div>';
  return h;
}

function nezetGyakorlat(ni, gi) {
  var n = napok()[ni], g = n && n.gyakorlatok[gi];
  if (!g) { location.hash = '#/ma'; return ''; }
  if (!S.akt || S.akt.ni !== ni || S.akt.gi !== gi) {
    var i0 = g.sorozatok.findIndex(function (s) { return s.eredmeny.ism === null; });
    S.akt = { ni: ni, gi: gi, si: i0 < 0 ? -1 : i0 };
    aktErtek(g);
  }
  var h = fejlec(g.nev, n.cim.split('–')[0].trim() + ' · ' + (gi + 1) + '. gyakorlat / ' + n.gyakorlatok.length, '#/ma');
  h += '<div class="blokk"><div class="chipek">' +
    (g.cimke ? '<span class="chip ' + cimkeOsztaly(g.cimke) + '">' + esc(g.cimke) + '</span>' : '') +
    '<span class="chip">' + esc(g.tartomany || '') + ' · ' + g.sorozatok.length + ' sorozat</span>' +
    '<span class="chip">pihenő ' + (pihenoMp(g) / 60).toString().replace('.', ',') + ' perc</span></div></div>';
  h += '<div class="sorok">' + g.sorozatok.map(function (s, si) {
    if (si === S.akt.si) return aktivKartya(g, s, si);
    var kesz = s.eredmeny.ism !== null, j = sorJel(s);
    var ert = kesz ? szam(s.eredmeny.suly === null ? s.cel.suly : s.eredmeny.suly) + ' kg × ' + szam(s.eredmeny.ism) : 'cél ' + szam(s.cel.suly) + ' kg × ' + szam(s.cel.ism);
    return '<button class="sor ' + (kesz ? 'kesz' : '') + '" onclick="S.akt.si=' + si + ';aktErtek(aktGy());render()">' +
      '<span class="jel">' + (kesz ? '✓' : si + 1) + '</span><span class="mi">' + (si + 1) + '. sorozat</span>' +
      '<span class="ert num">' + ert + '</span><span class="rpe">' + (kesz && s.eredmeny.rpe !== null ? 'RPE ' + szam(s.eredmeny.rpe) : '') + '</span>' +
      '<span class="ny ' + (j === '▲' ? 'up' : j === '▼' ? 'dn' : '') + '">' + j + '</span></button>';
  }).join('') + '</div>';
  var il = (S.het.listak && S.het.listak.info) || [];
  h += '<div class="blokk"><div class="cimke">Hogy érezted a gyakorlatot? (Infó – a következő hétre is átvisszük)</div>' +
    '<div class="chipek">' + il.map(function (x) {
      return '<button class="chip ' + (g.info === x ? 'ac' : '') + '" style="border:0;min-height:36px" onclick="info(\'' + esc(x) + '\')">' + esc(x) + '</button>';
    }).join('') + '</div></div>';
  var kovetkezo = n.gyakorlatok.findIndex(function (x, i) { return i !== gi && !gyKesz(x); });
  h += '<div class="also">' + (S.akt.si === -1
    ? (kovetkezo >= 0 ? '<button class="gomb" onclick="location.hash=\'#/gy/' + ni + '/' + kovetkezo + '\'">Következő: ' + esc(n.gyakorlatok[kovetkezo].nev) + ' ▶</button>' : '') +
      '<button class="gomb halk" onclick="location.hash=\'#/ma\'">Vissza a naphoz</button>'
    : '<button class="gomb" onclick="sorozatKesz()">Sorozat kész</button>') + '</div>';
  return h;
}

function aktGy() { var n = napok()[S.akt.ni]; return n && n.gyakorlatok[S.akt.gi]; }
function aktErtek(g) {
  var si = S.akt.si; if (si < 0) return;
  var s = g.sorozatok[si], e = s.eredmeny, elozo = si > 0 ? g.sorozatok[si - 1].eredmeny : null;
  if (e.ism !== null) { S.akt.suly = e.suly === null ? s.cel.suly : e.suly; S.akt.ism = e.ism; S.akt.rpe = e.rpe === null ? s.cel.rpe : e.rpe; }
  else if (elozo && elozo.ism !== null) { S.akt.suly = elozo.suly === null ? s.cel.suly : elozo.suly; S.akt.ism = s.cel.ism; S.akt.rpe = s.cel.rpe; }
  else { S.akt.suly = s.cel.suly; S.akt.ism = s.cel.ism; S.akt.rpe = s.cel.rpe; }
}

function aktivKartya(g, s, si) {
  var m = s.mult;
  return '<div class="aktiv"><div class="aktiv-fej"><b>' + (si + 1) + '. sorozat</b>' +
    (m ? '<span class="mult num">múlt: ' + szam(m.suly) + ' × ' + szam(m.ism) + (m.rpe !== null && m.rpe !== undefined ? ' · ' + szam(m.rpe) : '') + '</span>' : '') +
    '<span class="num">cél: ' + szam(s.cel.suly) + ' kg × ' + szam(s.cel.ism) + ' · RPE ' + szam(s.cel.rpe) + '</span></div>' +
    '<div class="leptetok">' +
    lepteto('Súly (kg)', 'suly', S.akt.suly, SULY_LEPES) + lepteto('Ismétlés', 'ism', S.akt.ism, 1) + '</div>' +
    '<div><div class="cimke" style="margin-top:0">RPE – mennyire volt nehéz? (10 = nem ment volna több)</div>' +
    '<div class="szeg rpek">' + RPE_LISTA.map(function (r) {
      return '<button aria-pressed="' + (Number(S.akt.rpe) === r) + '" onclick="S.akt.rpe=' + r + ';render()">' + szam(r) + '</button>';
    }).join('') + '</div></div></div>';
}

function lepteto(fel, k, v, lep) {
  return '<div class="lepteto"><label for="l-' + k + '">' + fel + '</label><div>' +
    '<button aria-label="' + fel + ' csökkentése" onclick="lep(\'' + k + '\',' + (-lep) + ')">−</button>' +
    '<input id="l-' + k + '" class="num" inputmode="decimal" value="' + esc(szam(v)) + '" onchange="beir(\'' + k + '\',this.value)">' +
    '<button aria-label="' + fel + ' növelése" onclick="lep(\'' + k + '\',' + lep + ')">+</button></div></div>';
}
function lep(k, d) { var v = Number(S.akt[k]) || 0; S.akt[k] = Math.max(0, Math.round((v + d) * 100) / 100); render(); }
function beir(k, v) { var n = Number(String(v).replace(',', '.')); if (!isNaN(n)) S.akt[k] = n; }

// ------------------------------------------------------------------ műveletek
function sorozatKesz() {
  var n = napok()[S.akt.ni], g = n.gyakorlatok[S.akt.gi], si = S.akt.si, s = g.sorozatok[si];
  var inp = $('#l-suly'); if (inp) beir('suly', inp.value);
  inp = $('#l-ism'); if (inp) beir('ism', inp.value);
  s.eredmeny = { suly: S.akt.suly, ism: S.akt.ism, rpe: S.akt.rpe };
  ment('het', S.het);
  sorba({ a: 'sorozat', datum: n.datum, gyakorlat: g.nev, s: s.s, suly: S.akt.suly, ism: S.akt.ism, rpe: S.akt.rpe });
  var kov = g.sorozatok.findIndex(function (x) { return x.eredmeny.ism === null; });
  S.akt.si = kov;
  if (kov >= 0) { aktErtek(g); pihenoIndit(pihenoMp(g), (kov + 1) + '. sorozat jön'); }
  else { var kg = n.gyakorlatok.findIndex(function (x) { return !gyKesz(x); });
    if (kg >= 0) pihenoIndit(pihenoMp(g), 'Következő: ' + n.gyakorlatok[kg].nev); }
  render();
}

function info(ert) {
  var n = napok()[S.akt.ni], g = n.gyakorlatok[S.akt.gi], uj = g.info === ert ? '' : ert;
  napok().forEach(function (x) { x.gyakorlatok.forEach(function (y) { if (y.nev === g.nev) y.info = uj; }); });
  ment('het', S.het);
  sorba({ a: 'info', gyakorlat: g.nev, ertek: uj });
  render();
}
function nehezseg(ert) {
  var n = napok()[S.nap], uj = n.nehezseg === ert ? '' : ert;
  n.nehezseg = uj; ment('het', S.het);
  sorba({ a: 'nehezseg', datum: n.datum, ertek: uj });
  render();
}
function allapot(ert) {
  var n = napok()[S.nap]; n.allapot = ert; ment('het', S.het);
  sorba({ a: 'allapot', datum: n.datum, ertek: ert });
  render();
}

// ------------------------------------------------------------------ pihenőidő
var pihTimer = null;
function pihenoIndit(mp, fel) { S.pih = { veg: Date.now() + mp * 1000, fel: fel }; ment('pih', S.pih); pihenoRajz(); }
function pihenoRajz() {
  var el = $('#piheno'); clearInterval(pihTimer);
  document.body.classList.toggle('pihen', !!S.pih);
  if (!S.pih) { el.hidden = true; return; }
  var tick = function () {
    var m = Math.round((S.pih.veg - Date.now()) / 1000), vege = m <= 0, a = Math.abs(m);
    el.className = 'piheno' + (vege ? ' vege' : '');
    el.innerHTML = '<span class="ido num">' + (vege ? '+' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0') + '</span>' +
      '<span class="fel">' + (vege ? 'Mehet! ' : 'Pihenő · ') + esc(S.pih.fel) + '</span>' +
      (vege ? '' : '<button onclick="S.pih.veg+=30000;ment(\'pih\',S.pih)">+30</button>') +
      '<button onclick="S.pih=null;ment(\'pih\',null);pihenoRajz()">' + (vege ? 'OK' : 'Kihagy') + '</button>';
    if (vege && !S.pih.jelzett) { S.pih.jelzett = true; if (navigator.vibrate) navigator.vibrate([200, 100, 200]); }
    if (m < -300) { S.pih = null; ment('pih', null); el.hidden = true; document.body.classList.remove('pihen'); clearInterval(pihTimer); }
  };
  el.hidden = false; tick(); pihTimer = setInterval(tick, 1000);
}

// ------------------------------------------------------------------ beállítás, M3 helyőrzők
function nezetBeallitas() {
  var h = fejlec('Beállítás', 'Edzéskövető app ' + APP_VERZIO);
  h += '<div class="blokk"><div class="mezo"><label for="b-url">API címe (webalkalmazás URL)</label>' +
    '<input id="b-url" value="' + esc(S.cfg.url) + '" autocapitalize="off" autocorrect="off"></div>' +
    '<div class="mezo"><label for="b-key">Kulcs</label><input id="b-key" value="' + esc(S.cfg.key) + '" autocapitalize="off" autocorrect="off" spellcheck="false"></div>' +
    '<button class="gomb" onclick="beallitasMent()">Mentés és kapcsolatpróba</button>' +
    '<div id="b-ered" class="doboz" style="margin-top:12px">' + (S.cfg.key ? 'Kulcs beállítva.' : 'Add meg a kulcsot az első használathoz.') + '</div>' +
    '<div class="cimke">Szinkron</div><div class="doboz">Küldésre vár: <b>' + S.sor.length + '</b>' +
    (S.frissitve ? '<br>Utolsó frissítés: ' + new Date(S.frissitve).toLocaleString('hu-HU') : '') +
    (S.hibak.length ? '<br><br><span class="hiba">Elutasított mentések (' + S.hibak.length + '):</span><br>' + S.hibak.slice(0, 5).map(function (x) {
      return esc(new Date(x.ido).toLocaleString('hu-HU') + ' · ' + x.op.a + ' · ' + x.hiba); }).join('<br>') : '') + '</div>' +
    '<div class="also" style="padding-left:0;padding-right:0"><button class="gomb halk" onclick="szinkron();frissit(true)">Szinkron és frissítés most</button>' +
    (S.hibak.length ? '<button class="gomb halk" onclick="S.hibak=[];ment(\'hibak\',[]);render()">Hibalista törlése</button>' : '') +
    '</div></div>';
  return h;
}
function beallitasMent() {
  S.cfg = { url: $('#b-url').value.trim(), key: $('#b-key').value.trim() }; ment('cfg', S.cfg);
  var el = $('#b-ered'); el.textContent = 'Kapcsolódás…';
  apiGet('ping').then(function (r) {
    el.innerHTML = r.ok ? 'Kapcsolat rendben: <b>' + esc(r.tabla) + '</b> (script ' + esc(r.script) + ', API ' + esc(r.api) + (r.teszt ? ', TESZT mód' : '') + ')'
      : '<span class="hiba">Hiba: ' + esc(r.hiba) + '</span>';
    if (r.ok) frissit(true);
  }).catch(function (e) { el.innerHTML = '<span class="hiba">Nem érhető el: ' + esc(e.message) + '</span>'; });
}
function kovetkezoHet() {
  if (S.sor.length) { alert('Előbb várd meg, amíg minden mentés elküldődik (' + S.sor.length + ' vár).'); return; }
  if (!confirm('Lezárod a hetet, és elindítod a következőt? (kb. fél perc)')) return;
  var el = $('#h-ered'); if (el) { el.hidden = false; el.textContent = 'Hétváltás folyamatban… (kb. fél perc)'; }
  apiPost({ a: 'kovetkezoHet', uuid: uuid() }).then(function (r) {
    if (r.ok) { S.het = r.het; S.nap = null; S.ossz = null; S.bevNap = null; ment('het', S.het); ment('ossz', null); location.hash = '#/ma'; render(); }
    else if (el) el.innerHTML = '<span class="hiba">Hiba: ' + esc(r.hiba) + '</span>';
  }).catch(function (e) { if (el) el.innerHTML = '<span class="hiba">Hiba: ' + esc(e.message) + '</span>'; });
}
// ------------------------------------------------------------------ M3: napi bevitel
function napEltol(d, n) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
function hetfoYmd(d) { var x = new Date(d + 'T12:00:00'), w = (x.getDay() + 6) % 7; return napEltol(d, -w); }
function atlag(l) { return l.length ? l.reduce(function (s, x) { return s + x; }, 0) / l.length : null; }

var betoltve = {};
function napBetolt(d) {
  if (!S.cfg.key || napBetolt.fut === d || Date.now() - (betoltve['n' + d] || 0) < 60000) return;
  napBetolt.fut = d; betoltve['n' + d] = Date.now();
  apiGet('nap', { datum: d }).then(function (r) {
    napBetolt.fut = null;
    if (r.ok) { var helyi = S.napi[d] && S.napi[d]._helyi && S.sor.length; if (!helyi) { S.napi[d] = r.nap; ment('napi', S.napi); }
      if (/^#\/bevitel/.test(location.hash) && !szerkesztes()) render(); }
    else hibaUzenet(r.hiba);
  }).catch(function () { napBetolt.fut = null; });
}

/** Alapnap: ma, ha a mai nap a betöltött edzéshétbe esik; különben (pl. tesztben egy jövőbeli hét) a hét első napja. */
function bevitelAlapNap() {
  var t = ma(), h = S.het && S.het.het;
  if (!h || (t >= h && t <= napEltol(h, 6))) return t;
  return napEltol(h, (new Date(t + 'T12:00:00').getDay() + 6) % 7);   // teszthéten: a mai hét napja
}

function nezetBevitel() {
  var d = S.bevNap || (S.bevNap = bevitelAlapNap()), n = S.napi[d];
  napBetolt(d);
  var h = '<header class="fej"><div class="fej-sor">' +
    '<button class="vissza" aria-label="Előző nap" onclick="S.bevNap=napEltol(\'' + d + '\',-1);render()">' + ikon('M15 18l-6-6 6-6') + '</button>' +
    '<div style="flex:1;text-align:center"><div class="halv">' + (d === ma() ? 'Ma' : '&nbsp;') + '</div><h1 style="font-size:20px">' + esc(datumSzoveg(d)) + '</h1></div>' +
    '<button class="vissza" aria-label="Következő nap" onclick="S.bevNap=napEltol(\'' + d + '\',1);render()">' + ikon('M9 18l6-6-6-6') + '</button>' +
    '</div><div class="fej-sor" style="justify-content:flex-end"><button id="szinkron" class="szinkron" onclick="szinkron();frissit(true)"></button></div>' +
    '<div id="hibasav" class="halv hiba" hidden></div></header>';
  if (!n) return h + '<div class="ures">Betöltés…</div>';
  var t = n.tenyezok || { ch: 4.1, feh: 4.1, zsir: 9.1 }, c = n.cel || {};
  var kcal = (n.ch || n.feh || n.zsir) ? Math.round((n.ch || 0) * t.ch + (n.feh || 0) * t.feh + (n.zsir || 0) * t.zsir) : null;
  var celKcal = c.kcal || Math.round((c.ch || 0) * t.ch + (c.feh || 0) * t.feh + (c.zsir || 0) * t.zsir);
  // testsúly-eltérések: heti átlag (előző hét) és a hét eleje óta
  var hf = hetfoYmd(d), ehf = napEltol(hf, -7), sl = (n.sulyok || []).filter(function (x) { return x[0] !== d; });
  if (n.suly !== null && n.suly !== undefined) sl.push([d, n.suly]);
  var elozo = atlag(sl.filter(function (x) { return x[0] >= ehf && x[0] < hf; }).map(function (x) { return x[1]; }));
  var ehet = sl.filter(function (x) { return x[0] >= hf && x[0] <= d; }).sort();
  var dSuly = function (v, mihez) { if (v === null || mihez === null || mihez === undefined) return '';
    var k = Math.round((v - mihez) * 10) / 10, cl = k < 0 ? 'up' : k > 0 ? 'dn' : 'ta';
    return '<span class="chip ' + cl + '">' + (k < 0 ? '▼ ' : k > 0 ? '▲ ' : '= ') + szam(Math.abs(k)) + ' ' + mihez + '</span>'; };
  var szaz = function (v, cel) { return cel ? Math.min(100, Math.round((v || 0) / cel * 100)) : 0; };
  var mezo = function (id, fel, v, mod, egys, cel, szin) {
    return '<div class="makro"><div class="makro-fej"><label for="' + id + '">' + fel + '</label><span class="num">' + (cel ? '/ ' + szam(cel) + ' ' + egys : egys) + '</span></div>' +
      '<input id="' + id + '" class="num" inputmode="' + mod + '" onchange="napiMezo(\'' + d + '\',\'' + id.slice(2) + '\',this)" value="' + esc(szam(v)) + '" placeholder="–">' +
      (cel ? '<div class="savh"><div style="width:' + szaz(v, cel) + '%;background:' + szin + '"></div></div>' : '') + '</div>';
  };
  h += '<div class="lista">';
  h += '<div class="doboz2"><div style="flex:1"><label for="n-suly" class="halv">Testsúly (reggel)</label>' +
    '<div style="display:flex;align-items:baseline;gap:6px"><input id="n-suly" class="nagyszam num" inputmode="decimal" onchange="napiMezo(\'' + d + '\',\'suly\',this)" value="' + esc(szam(n.suly)) + '" placeholder="–"><span class="halv">kg</span></div></div>' +
    '<div class="chipek" style="flex-direction:column;align-items:flex-end">' +
    (n.suly !== null && n.suly !== undefined ? dSuly(n.suly, elozo === null ? null : Math.round(elozo * 10) / 10).replace(/ ([\d,.]+)<\/span>$/, ' a múlt heti átlaghoz</span>') +
      (ehet.length > 1 ? dSuly(n.suly, ehet[0][1]).replace(/ ([\d,.]+)<\/span>$/, ' a hét eleje óta</span>') : '') : '') + '</div></div>';
  h += '<div class="doboz2"><div class="gyuru" style="background:conic-gradient(var(--ac) 0 ' + szaz(kcal, celKcal) + '%, var(--s2) 0 100%)"><div><b class="num">' + (kcal === null ? '–' : kcal) + '</b><span>/ ' + (celKcal || '–') + ' kcal</span></div></div>' +
    '<div style="flex:1;display:flex;flex-direction:column;gap:8px">' +
    mezo('n-ch', 'Szénhidrát', n.ch, 'numeric', 'g', c.ch, '#F0B37F') + mezo('n-feh', 'Fehérje', n.feh, 'numeric', 'g', c.feh, '#7FB8F0') +
    mezo('n-zsir', 'Zsír', n.zsir, 'numeric', 'g', c.zsir, '#D7A6F0') + '</div></div>';
  h += '<div class="doboz2" style="flex-direction:column;align-items:stretch">' + mezo('n-lepes', 'Lépésszám', n.lepes, 'numeric', 'lépés', c.lepes, 'var(--ac)') + '</div>';
  h += '<div class="doboz2" style="flex-direction:column;align-items:stretch;gap:10px">' +
    '<div class="mezo" style="margin:0"><label for="n-fajta">Edzés fajta</label><select id="n-fajta" onchange="napiMezo(\'' + d + '\',\'fajta\',this)"><option value=""></option>' +
    (n.fajtak || []).map(function (f) { var v = n.fajta || '';
      return '<option' + (f === v ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('') + '</select></div>' +
    '<div class="mezo" style="margin:0"><label for="n-cardio">Cardio</label><input id="n-cardio" onchange="napiMezo(\'' + d + '\',\'cardio\',this)" value="' + esc(n.cardio) + '" placeholder="pl. 30 perc séta"></div>' +
    '<div class="mezo" style="margin:0"><label for="n-info">Megjegyzés</label><input id="n-info" onchange="napiMezo(\'' + d + '\',\'info\',this)" value="' + esc(n.info) + '" placeholder="pl. rosszul aludtam"></div></div>';
  h += '</div><div class="halv" id="bev-allapot" style="text-align:center;padding:4px 0 12px">' + bevAllapot(n) + '</div>';
  return h;
}

function tenyDatum(n) { return (S.het && S.het.fajtaDatum && S.het.fajtaDatum[n.cim]) || ''; }
function edzesNap(d) { return napok().filter(function (x) { return x.datum === d; })[0] || null; }

function bevAllapot(n) {
  if (!n || !n._helyi) return 'A módosítások automatikusan mentődnek.';
  return S.sor.some(function (o) { return o.a === 'napi'; }) ? 'Mentve a telefonon, küldésre vár…' : 'Mentve ✓';
}

/** Automatikus mentés: egy mező módosításakor (mező elhagyása / választás) csak az a mező megy a szerverre. */
function napiMezo(d, k, el) {
  var n = S.napi[d] || (S.napi[d] = {}), t = el.value.trim(), v;
  if (['suly', 'ch', 'feh', 'zsir', 'lepes'].indexOf(k) >= 0) {
    t = t.replace(/\s/g, '').replace(',', '.'); v = t === '' ? null : Number(t);
    if (v !== null && isNaN(v)) { hibaUzenet('nem szám: ' + el.value); return; }
  } else v = t;
  var regi = n[k] === undefined ? (typeof v === 'number' || v === null ? null : '') : n[k];
  if (regi === v) return;
  n[k] = v; n._helyi = true; ment('napi', S.napi);
  if (k === 'fajta' && S.het) { var fd = S.het.fajtaDatum || (S.het.fajtaDatum = {});
    Object.keys(fd).forEach(function (x) { if (fd[x] === d) delete fd[x]; });
    if (v && napok().some(function (x) { return x.cim === v; })) fd[v] = d;
    ment('het', S.het); }
  var op = { a: 'napi', datum: d }; op[k] = v; sorba(op);
  // ne rajzoljuk újra, ha közben a következő mezőbe lépett (elveszne a fókusz)
  setTimeout(function () { if (!szerkesztes()) render(); else { var s = $('#bev-allapot'); if (s) s.textContent = bevAllapot(n); } }, 0);
}

// ------------------------------------------------------------------ M3: haladás (heti összegzés)
function osszBetolt() {
  if (!S.cfg.key || osszBetolt.fut || Date.now() - (betoltve.ossz || 0) < 60000) return;
  osszBetolt.fut = true; betoltve.ossz = Date.now();
  apiGet('osszegzes').then(function (r) {
    osszBetolt.fut = false;
    if (r.ok) { S.ossz = r.osszegzes; ment('ossz', S.ossz); if (/^#\/haladas/.test(location.hash)) render(); }
    else hibaUzenet(r.hiba);
  }).catch(function () { osszBetolt.fut = false; });
}

function nezetHaladas() {
  osszBetolt();
  var o = S.ossz, h = fejlec('Heti összegzés', S.het ? String(S.het.fejlec || '').split('·')[0].trim() + ' · ' + (S.het.het || '').slice(5).replace('-', '.') + '. hét' : '');
  if (!o) return h + '<div class="ures">Betöltés…</div>';
  var tr = o.trend || [], most = tr[tr.length - 1] || {}, elozo = tr[tr.length - 2] || {};
  var kul = function (a, b, egys, jobbLe) { if (a === null || b === null || a === undefined || b === undefined) return '<span class="halv">nincs összevetés</span>';
    var k = Math.round((a - b) * 10) / 10, jo = jobbLe ? k < 0 : k > 0, cl = k === 0 ? 'ta' : jo ? 'up' : 'dn';
    return '<span class="chip ' + cl + '">' + (k < 0 ? '▼ ' : k > 0 ? '▲ ' : '= ') + szam(Math.abs(k)) + egys + ' az előző héthez</span>'; };
  var vm = o.volumen || {}, vsz = vm.elozo ? Math.round((vm.most / vm.elozo - 1) * 100) : null;
  h += '<div class="csempek">' +
    '<div class="csempe"><span class="halv">Testsúly átlag</span><b class="num">' + (most.suly === null || most.suly === undefined ? '–' : szam(most.suly) + ' kg') + '</b>' + kul(most.suly, elozo.suly, ' kg', true) + '</div>' +
    '<div class="csempe"><span class="halv">Kalória átlag</span><b class="num">' + (most.kcal ? Math.round(most.kcal) : '–') + '</b><span class="halv">cél ' + (o.celKcal || '–') + ' kcal</span></div>' +
    '<div class="csempe"><span class="halv">Edzések</span><b class="num">' + o.edzesKesz + ' / ' + o.edzesOssz + '</b><span class="halv">ezen a héten</span></div>' +
    '<div class="csempe"><span class="halv">Volumen (kg × ism.)</span><b class="num">' + (vm.most ? vm.most.toLocaleString('hu-HU') : '–') + '</b>' +
      (vsz === null ? '<span class="halv">előző hét: –</span>' : '<span class="chip ' + (vsz >= 0 ? 'up' : 'dn') + '">' + (vsz >= 0 ? '▲ ' : '▼ ') + Math.abs(vsz) + '% az előző héthez</span>') + '</div></div>';
  var sl = tr.filter(function (x) { return x.suly !== null && x.suly !== undefined; }).map(function (x) { return x.suly; });
  var mn = Math.min.apply(null, sl), mx = Math.max.apply(null, sl);
  h += '<div class="blokk"><div class="doboz"><div style="display:flex;justify-content:space-between;margin-bottom:10px"><b>Testsúly – 5 hét</b><span class="halv">heti átlag</span></div>' +
    '<div class="oszlopok">' + tr.map(function (x, i) {
      var v = x.suly, mag = v === null || v === undefined ? 0 : (mx === mn ? 60 : 20 + (v - mn) / (mx - mn) * 60);
      return '<div><span class="' + (i === tr.length - 1 ? 'ac' : 'halv') + '">' + (v === null || v === undefined ? '–' : szam(v)) + '</span><i style="height:' + mag + 'px" class="' + (i === tr.length - 1 ? 'ak' : '') + '"></i><span class="halv">' + x.het.slice(5).replace('-', '.') + '.</span></div>';
    }).join('') + '</div></div></div>';
  h += '<div class="blokk"><div class="cimke">Napok összesítője (kg × ism.: tény / cél)</div><div class="doboz" style="display:flex;flex-direction:column;gap:6px">' +
    (o.napiOsszesitok || []).map(function (x) { var q = x.o || {};
      return '<div style="display:flex;gap:8px;align-items:center"><span style="flex:1">' + esc(x.cim) + '</span><span class="num">' + (q.tenyKg || '–') + ' / ' + (q.celKg || '–') + '</span>' +
        '<span class="ny ' + (q.jel === '▲' ? 'up' : q.jel === '▼' ? 'dn' : '') + '" style="width:16px;font-weight:700">' + esc(q.jel || '') + '</span></div>'; }).join('') + '</div></div>';
  h += '<div class="blokk"><div class="cimke">E heti változások (a kód döntései a hét elején)</div><div class="doboz" style="display:flex;flex-direction:column;gap:6px">' +
    (o.valtozasok || []).map(function (v) { return '<div style="display:flex;gap:8px;align-items:center"><span style="flex:1">' + esc(v.nev) + '</span><span class="chip ' + cimkeOsztaly(v.cimke) + '">' + esc(cimkeRovid(v.cimke)) + '</span></div>'; }).join('') + '</div></div>';
  h += '<div class="also"><div id="h-ered" class="doboz" hidden></div><button class="gomb" onclick="kovetkezoHet()">Következő hét indítása</button>' +
    '<div class="halv" style="text-align:center">Lezárja a hetet: az eredmények a Naplóba kerülnek, és a kód kiszámolja a jövő heti célokat.</div></div>';
  return h;
}

// ------------------------------------------------------------------ útvonal, kirajzolás
function render() {
  var r = (location.hash || '#/ma').slice(2).split('/'), h;
  if (!S.cfg.key && r[0] !== 'beallitas') { location.hash = '#/beallitas'; return; }
  if (r[0] === 'gy') h = nezetGyakorlat(Number(r[1]), Number(r[2]));
  else if (r[0] === 'beallitas') h = nezetBeallitas();
  else if (r[0] === 'bevitel') h = nezetBevitel();
  else if (r[0] === 'haladas') h = nezetHaladas();
  else h = nezetNap();
  var gorg = window.scrollY, ugyanaz = render.utolso === location.hash;
  $('#app').innerHTML = h; render.utolso = location.hash;
  if (ugyanaz) window.scrollTo(0, gorg); else window.scrollTo(0, 0);
  document.querySelectorAll('.nav a').forEach(function (a) {
    var k = a.getAttribute('data-nav'); a.className = (k === r[0] || (k === 'ma' && r[0] === 'gy')) ? 'akt' : ''; });
  allapotJelzo(); hibaMutat();
  ebrenTart(r[0] === 'gy');
}

function ebrenTart(kell) {
  if (!('wakeLock' in navigator)) return;
  if (kell && !S.wake) navigator.wakeLock.request('screen').then(function (w) { S.wake = w; w.addEventListener('release', function () { S.wake = null; }); }).catch(function () {});
  if (!kell && S.wake) { S.wake.release(); S.wake = null; }
}

window.addEventListener('hashchange', function () { if (!/^#\/gy\//.test(location.hash)) S.akt = null; render(); });
window.addEventListener('online', function () { szinkron(); });
window.addEventListener('offline', allapotJelzo);
var nyitottNap = ma();
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden' && szerkesztes()) document.activeElement.blur();   // háttérbe tételkor is mentsen
  if (document.visibilityState === 'visible' && nyitottNap !== ma()) { nyitottNap = ma(); S.bevNap = null; S.nap = null; render(); }
  if (document.visibilityState === 'visible') { szinkron(); frissit(); pihenoRajz(); if (/^#\/gy\//.test(location.hash)) ebrenTart(true); }
});

// dupla koppintás: ne nagyítson / ne mozdítsa el a képernyőt (iOS)
var utolsoErintes = 0;
document.addEventListener('touchend', function (e) {
  var most = Date.now();
  if (most - utolsoErintes < 350 && e.target.closest('button, a, .chip')) { e.preventDefault(); e.target.click(); }
  utolsoErintes = most;
}, { passive: false });
document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
render();
pihenoRajz();
szinkron();
frissit();
