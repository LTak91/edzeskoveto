/* Edzéskövető – telefonos webapp (PWA). M2: edzés képernyők.
 * Adat: Apps Script API (a Sheets marad az adattár). Minden mentés előbb helyben történik,
 * egy küldési sorba kerül (uuid-dal), és a háttérben jut el a szerverre. */
'use strict';

var APP_VERZIO = '0.2.5';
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
      S.sor.shift();
    }
    ment('sor', S.sor);
    if (S.sor.length) szinkron(); else { allapotJelzo(); frissit(); }
  }).catch(function () {
    S.szinkronban = false; allapotJelzo();
    clearTimeout(ujraproba); ujraproba = setTimeout(szinkron, 20000);
  });
}

function frissit(kenyszer) {
  if (!S.cfg.key || (S.sor.length && !kenyszer)) return Promise.resolve();
  return apiGet('het').then(function (r) {
    if (r.ok && !S.sor.length) {
      S.het = r.het; S.frissitve = Date.now(); ment('het', S.het); ment('frissitve', S.frissitve); render();
    } else if (!r.ok) { hibaUzenet(r.hiba); }
  }).catch(function () { allapotJelzo(); });
}

function hibaUzenet(h) { var el = $('#hibasav'); if (el) { el.textContent = 'Hiba: ' + h; el.hidden = false; } }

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
  var h = fejlec(n.cim, datumSzoveg(n.datum));
  h += '<div class="napok">' + l.map(function (x, i) {
    return '<button aria-pressed="' + (i === S.nap) + '" class="' + (napKesz(x) ? 'kesz' : '') + '" onclick="S.nap=' + i + ';render()">' +
      '<b>' + esc(x.cim.charAt(0)) + '</b><span>' + esc(x.datum.slice(5).replace('-', '.')) + '.</span></button>';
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
    '<button class="gomb masod" onclick="kovetkezoHet()">Következő hét indítása</button>' +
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
  var el = $('#b-ered'); if (el) el.textContent = 'Hétváltás folyamatban…';
  apiPost({ a: 'kovetkezoHet', uuid: uuid() }).then(function (r) {
    if (r.ok) { S.het = r.het; S.nap = null; ment('het', S.het); location.hash = '#/ma'; render(); }
    else if (el) el.innerHTML = '<span class="hiba">Hiba: ' + esc(r.hiba) + '</span>';
  }).catch(function (e) { if (el) el.innerHTML = '<span class="hiba">Hiba: ' + esc(e.message) + '</span>'; });
}
function nezetKesobb(cim) {
  return fejlec(cim, '') + '<div class="ures">Ez a képernyő a következő lépésben (M3) készül el.</div>';
}

// ------------------------------------------------------------------ útvonal, kirajzolás
function render() {
  var r = (location.hash || '#/ma').slice(2).split('/'), h;
  if (!S.cfg.key && r[0] !== 'beallitas') { location.hash = '#/beallitas'; return; }
  if (r[0] === 'gy') h = nezetGyakorlat(Number(r[1]), Number(r[2]));
  else if (r[0] === 'beallitas') h = nezetBeallitas();
  else if (r[0] === 'bevitel') h = nezetKesobb('Napi bevitel');
  else if (r[0] === 'haladas') h = nezetKesobb('Haladás');
  else h = nezetNap();
  var gorg = window.scrollY, ugyanaz = render.utolso === location.hash;
  $('#app').innerHTML = h; render.utolso = location.hash;
  if (ugyanaz) window.scrollTo(0, gorg); else window.scrollTo(0, 0);
  document.querySelectorAll('.nav a').forEach(function (a) {
    var k = a.getAttribute('data-nav'); a.className = (k === r[0] || (k === 'ma' && r[0] === 'gy')) ? 'akt' : ''; });
  allapotJelzo();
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
document.addEventListener('visibilitychange', function () {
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
