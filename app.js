/* Edzéskövető – telefonos webapp (PWA). M2: edzés képernyők.
 * Adat: Apps Script API (a Sheets marad az adattár). Minden mentés előbb helyben történik,
 * egy küldési sorba kerül (uuid-dal), és a háttérben jut el a szerverre. */
'use strict';

var APP_VERZIO = '0.20.1';
var ALAP_URL = 'https://script.google.com/macros/s/AKfycby60PRC1ELzNmYk8usptoyjiFCKTQV4Ft4YOM7slCall6pLzxnqIoN1OFAd4XejRxqW/exec';   // ÉLES (2026-12-10)
var SULY_LEPES = 2.5;
var RPE_LISTA = [5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
var RPE_LISTA_DL = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 10];   // deload héten a könnyebb tartomány sűrűbb

// ------------------------------------------------------------------ állapot és tárolás
function tolt(k, alap) { try { var v = localStorage.getItem('ek.' + k); return v ? JSON.parse(v) : alap; } catch (e) { return alap; } }
function ment(k, v) { try { localStorage.setItem('ek.' + k, JSON.stringify(v)); } catch (e) {} }

var S = {
  cfg: tolt('cfg', { url: ALAP_URL, key: '' }),
  het: tolt('het', null),
  sor: tolt('sor', []),
  hibak: tolt('hibak', []),
  pih: tolt('pih', null),
  napi: tolt('napi', {}), ossz: tolt('ossz', null), bevNap: null, terv: tolt('terv', null), tervNap: 0, tort: tolt('tort', null), beall: tolt('beall', null), trendek: tolt('trendek', null), ertekeles: tolt('ertekeles', null), hetNapi: tolt('hetNapi', {}), tema: tolt('tema', 'lime'),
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
      if (r.terv && !S.sor.some(function (o) { return /^(tervMentes|katalogusUj|katalogusLepes)$/.test(o.a); })) {
        r.terv._helyi = true; S.terv = r.terv; ment('terv', S.terv); betoltve.terv = Date.now();
        if (/^#\/terv/.test(location.hash) && !szerkesztes()) render(); }
    } else {
      // a szerver elutasította (nem hálózati hiba): félretesszük, hogy ne akassza meg a sort
      S.hibak.unshift({ ido: Date.now(), op: op, hiba: (r && r.hiba) || 'ismeretlen' });
      S.hibak = S.hibak.slice(0, 20); ment('hibak', S.hibak);
      S.sor.shift(); hibaUzenet('a szerver nem mentette (' + ((r && r.hiba) || 'ismeretlen') + ')');
    }
    ment('sor', S.sor);
    if (S.sor.length) szinkron(); else { allapotJelzo(); var ba = $('#bev-allapot'); if (ba) ba.textContent = bevAllapot(S.napi[S.bevNap]); var ta = $('#terv-allapot'); if (ta && S.terv) ta.innerHTML = tervAllapot(); var ca = $('#cel-allapot'); if (ca) ca.textContent = celAllapot(); var pa = $('#beall-allapot'); if (pa && S.beall) pa.textContent = beallAllapot(); frissit(); }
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
    '<span class="chip">' + esc(programSzoveg()) + '</span>' +
    (S.het.deload ? '<span class="chip dn">Deload hét</span>' : '') +
    '<span class="chip ac">' + keszDb + ' / ' + n.gyakorlatok.length + ' kész</span>' +
    (n.allapot ? '<span class="chip">' + esc(n.allapot.trim()) + '</span>' : '') + '</div></div>' +
    (S.het.deload ? '<div class="blokk"><div class="deload"><b>Deload hét – könnyített edzés</b><span>Kisebb súly, az előírt ismétlésszám marad. Az RPE-t valósan írd be, várhatóan 5–7 lesz. Ezt a hetet a progresszió nem számolja, jövő héten a korábbi súlyról folytatod.</span></div></div>' : '');
  h += '<div class="lista">' + n.gyakorlatok.map(function (g, gi) {
    var s0 = g.sorozatok[0] || { cel: {} }, kesz = gyKesz(g), most = gi === mostIdx;
    var kesziras = g.sorozatok.filter(function (s) { return s.eredmeny.ism !== null; }).length;
    var cel = (kesz ? '✓ ' : most && kesziras ? 'Folyamatban · ' : '') + g.sorozatok.length + ' × ' + szam(s0.cel.suly) + ' kg · ' + szam(s0.cel.ism) + ' ism.';
    return '<a class="kartya ' + (kesz ? 'kesz' : most ? 'most' : '') + '" href="#/gy/' + S.nap + '/' + gi + '">' +
      '<span class="sav" style="background:' + izomSzin(gyIzom(g).izom, gyIzom(g).szin) + '"></span><span class="tor"><span class="nev">' + esc(g.nev) + '</span><span class="cel num">' +
      (gyIzom(g).izom ? '<span class="izomcimke" style="color:' + izomSzin(gyIzom(g).izom, gyIzom(g).szin) + '">' + esc(gyIzom(g).izom) + '</span> · ' : '') + esc(cel) + '</span></span>' +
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
  tortenetBetolt();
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
  if (S.het.deload) h += deloadSav(g);
  if (S.prUzenet && S.prUzenet.nev === g.nev && Date.now() - S.prUzenet.ido < 120000)
    h += '<div class="prbanner"><b>Új rekord!</b><span>' + esc(S.prUzenet.szoveg) + '</span></div>';
  if (gyKesz(g)) h += gyOsszegzo(g, n, ni, gi);
  h += '<div class="sorok">' + g.sorozatok.map(function (s, si) {
    if (si === S.akt.si) return aktivKartya(g, s, si);
    var kesz = s.eredmeny.ism !== null, j = sorJel(s);
    var ert = kesz ? szam(s.eredmeny.suly === null ? s.cel.suly : s.eredmeny.suly) + ' kg × ' + szam(s.eredmeny.ism) : 'cél ' + szam(s.cel.suly) + ' kg × ' + szam(s.cel.ism);
    return '<button class="sor ' + (kesz ? 'kesz' : '') + '" onclick="S.akt.si=' + si + ';aktErtek(aktGy());render()">' +
      '<span class="jel">' + (kesz ? '✓' : si + 1) + '</span><span class="mi">' + (si + 1) + '. sorozat</span>' +
      '<span class="ert num">' + ert + (s.pr ? ' <span class="chip pr">PR</span>' : '') + '</span><span class="rpe">' + (kesz && s.eredmeny.rpe !== null ? 'RPE ' + szam(s.eredmeny.rpe) : '') + '</span>' +
      '<span class="ny ' + (j === '▲' ? 'up' : j === '▼' ? 'dn' : '') + '">' + j + '</span></button>';
  }).join('') + '</div>';
  var il = (S.het.listak && S.het.listak.info) || [];
  h += '<div class="blokk"><div class="cimke">Hogy érezted a gyakorlatot? (Infó – a következő hétre is átvisszük)</div>' +
    '<div class="chipek">' + il.map(function (x) {
      return '<button class="chip ' + (g.info === x ? 'ac' : '') + '" style="border:0;min-height:36px" onclick="info(\'' + esc(x) + '\')">' + esc(x) + '</button>';
    }).join('') + '</div></div>';
  var kovetkezo = n.gyakorlatok.findIndex(function (x, i) { return i !== gi && !gyKesz(x); });
  h += '<div class="also">' + (S.akt.si === -1
    ? (gyKesz(g) ? '' : kovetkezo >= 0 ? '<button class="gomb" onclick="location.hash=\'#/gy/' + ni + '/' + kovetkezo + '\'">Következő: ' + esc(n.gyakorlatok[kovetkezo].nev) + ' ▶</button>' : '') +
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

/** A gyakorlat súlylépcsője: a hét adataiból, ha még régi az API, a betöltött tervkatalógusból; végső esetben 2,5 kg. */
function gyLepes(g) {
  if (g && Number(g.lepes) > 0) return Number(g.lepes);
  var k = g && katalogusElem(g.nev); return k && Number(k.lepes) > 0 ? Number(k.lepes) : SULY_LEPES;
}

/** Kész gyakorlat összefoglalója: sorozatok, volumen, múlt héthez képest, PR-ek, következő gyakorlat gombja. */
function gyOsszegzo(g, n, ni, gi) {
  var su = function (x) { return x.eredmeny.suly === null ? (x.cel.suly || 0) : x.eredmeny.suly; };
  var vol = Math.round(g.sorozatok.reduce(function (a, x) { return a + su(x) * (x.eredmeny.ism || 0); }, 0));
  var celVol = Math.round(g.sorozatok.reduce(function (a, x) { return a + (x.cel.suly || 0) * (x.cel.ism || 0); }, 0));
  var mult = g.sorozatok.filter(function (x) { return x.mult; });
  var multVol = mult.length === g.sorozatok.length ? Math.round(mult.reduce(function (a, x) { return a + (x.mult.suly || 0) * (x.mult.ism || 0); }, 0)) : null;
  var legj = g.sorozatok.reduce(function (a, x) { return Math.max(a, e1rm([su(x), x.eredmeny.ism || 0])); }, 0);
  var rpek = g.sorozatok.map(function (x) { return x.eredmeny.rpe; }).filter(function (x) { return x !== null && x !== undefined; });
  var atlRpe = rpek.length ? Math.round(rpek.reduce(function (a, x) { return a + x; }, 0) / rpek.length * 10) / 10 : null;
  var prek = g.sorozatok.filter(function (x) { return x.pr; }).length;
  var kov = n.gyakorlatok.findIndex(function (x, i) { return i > gi && !gyKesz(x); });
  if (kov < 0) kov = n.gyakorlatok.findIndex(function (x, i) { return i !== gi && !gyKesz(x); });
  var dv = multVol !== null ? vol - multVol : null;
  return '<div class="osszegzo"><div class="osz-fej"><b>Gyakorlat kész</b>' + (prek ? '<span class="chip pr">' + prek + ' PR</span>' : '') + '</div>' +
    '<div class="osz-sorok num">' + g.sorozatok.map(function (x, i) { return '<span>' + (i + 1) + '. ' + szam(su(x)) + ' × ' + szam(x.eredmeny.ism) +
      (x.eredmeny.rpe !== null && x.eredmeny.rpe !== undefined ? ' <i>@' + szam(x.eredmeny.rpe) + '</i>' : '') + '</span>'; }).join('') + '</div>' +
    '<div class="osz-csempek">' +
      '<div><span class="halv">Volumen</span><b class="num">' + vol.toLocaleString('hu-HU') + ' kg</b><span class="halv">cél ' + celVol.toLocaleString('hu-HU') + '</span></div>' +
      '<div><span class="halv">Múlt héthez</span><b class="num ' + (dv > 0 ? 'upt' : dv < 0 ? 'dnt' : '') + '">' + (dv === null ? '–' : (dv > 0 ? '+' : dv < 0 ? '−' : '') + Math.abs(dv).toLocaleString('hu-HU') + ' kg') + '</b>' +
        '<span class="halv">' + (multVol === null ? 'nincs adat' : 'volumen') + '</span></div>' +
      '<div><span class="halv">Becsült 1RM</span><b class="num">' + szam(legj) + ' kg</b><span class="halv">' + (atlRpe !== null ? 'átl. RPE ' + szam(atlRpe) : '') + '</span></div></div>' +
    (kov >= 0 ? '<button class="gomb" onclick="location.hash=\'#/gy/' + ni + '/' + kov + '\'">Következő gyakorlat: ' + esc(n.gyakorlatok[kov].nev) + ' ▶</button>'
      : '<div class="halv" style="text-align:center">A nap összes gyakorlata kész. Zárd le az edzést a nap oldalán.</div><button class="gomb" onclick="location.hash=\'#/ma\'">Vissza a naphoz</button>') +
    '</div>';
}

/** Deload héten a gyakorlat tetején: mennyivel könnyebb a cél a múlt heti munkasúlynál, és mit kell tartani. */
function deloadSav(g) {
  var s0 = g.sorozatok[0] || {}, c = s0.cel || {}, mu = g.sorozatok.map(function (x) { return x.mult && x.mult.suly; }).filter(function (x) { return x > 0; });
  var ms = mu.length ? Math.max.apply(null, mu) : null, pct = ms && c.suly ? Math.round((1 - c.suly / ms) * 100) : null;
  return '<div class="blokk"><div class="deload"><b>Deload: ' + szam(c.suly) + ' kg × ' + szam(c.ism) + '</b><span>' +
    (ms ? 'Múlt héten ' + szam(ms) + ' kg' + (pct > 0 ? ', most ' + pct + '%-kal könnyebb' : '') + '. ' : '') +
    'Tartsd az előírt ' + szam(c.ism) + ' ismétlést, és írd be a valós RPE-t (5–7 a jó). A progresszió ezt a hetet nem számolja.</span></div></div>';
}
function aktivKartya(g, s, si) {
  var m = s.mult;
  return '<div class="aktiv"><div class="aktiv-fej"><b>' + (si + 1) + '. sorozat</b>' +
    (m ? '<span class="mult num">múlt: ' + szam(m.suly) + ' × ' + szam(m.ism) + (m.rpe !== null && m.rpe !== undefined ? ' · ' + szam(m.rpe) : '') + '</span>' : '') +
    '<span class="num">cél: ' + szam(s.cel.suly) + ' kg × ' + szam(s.cel.ism) + ' · RPE ' + szam(s.cel.rpe) + (S.het && S.het.deload ? ' <span class="chip dn" style="min-height:20px;font-size:11px">deload</span>' : '') + '</span></div>' +
    '<div class="leptetok">' +
    lepteto('Súly (kg) · ±' + szam(gyLepes(g)), 'suly', S.akt.suly, gyLepes(g)) + lepteto('Ismétlés', 'ism', S.akt.ism, 1) + '</div>' +
    prTipp(g) + tarcsaPanel(g) +
    '<div><div class="cimke" style="margin-top:0">RPE – mennyire volt nehéz? (10 = nem ment volna több)</div>' +
    '<div class="szeg rpek">' + (S.het && S.het.deload ? RPE_LISTA_DL : RPE_LISTA).map(function (r) {
      return '<button aria-pressed="' + (Number(S.akt.rpe) === r) + '" onclick="S.akt.rpe=' + r + ';render()">' + szam(r) + '</button>';
    }).join('') + '</div></div></div>';
}


// ------------------------------------------------------------------ E4: tárcsakalkulátor (a telefonon tárolt beállításokkal)
var TARCSA_OSSZES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5];
var TARCSA_SZIN = { 25: '#D9534F', 20: '#4A7FD4', 15: '#E8C14A', 10: '#5BAE6A', 5: '#E6E8EA', 2.5: '#C0504D', 1.25: '#A9B0B6', 0.5: '#7D858C' };
function tarcsaCfg() { return S.tarcsa || (S.tarcsa = tolt('tarcsa', { rud: 20, tarcsak: [25, 20, 15, 10, 5, 2.5, 1.25], gyRud: {} })); }
function tarcsaSzamit(suly, rud, tarcsak) {
  var oldal = (suly - rud) / 2, l = [], t = tarcsak.slice().sort(function (a, b) { return b - a; });
  if (oldal < 0) return { hiba: 'kisebb, mint a rúd (' + szam(rud) + ' kg)' };
  var mar = Math.round(oldal * 100) / 100;
  t.forEach(function (x) { while (mar + 1e-9 >= x) { l.push(x); mar = Math.round((mar - x) * 100) / 100; } });
  return { oldal: l, maradek: mar, kirakott: rud + 2 * l.reduce(function (a, x) { return a + x; }, 0) };
}
function tarcsaPanel(g) {
  var c = tarcsaCfg(), rud = c.gyRud[g.nev] !== undefined ? c.gyRud[g.nev] : c.rud;
  if (!S.tarcsaNyit) return '<button class="chip" style="align-self:flex-start;margin-top:-4px" onclick="S.tarcsaNyit=true;render()">Tárcsák ›</button>';
  var suly = Number(S.akt.suly) || 0, e = tarcsaSzamit(suly, rud, c.tarcsak);
  var h = '<div class="doboz2" style="flex-direction:column;align-items:stretch;gap:8px"><div style="display:flex;justify-content:space-between;align-items:center">' +
    '<b>Tárcsák oldalanként</b><button class="chip" onclick="S.tarcsaNyit=false;render()">bezár</button></div>' +
    '<div class="szeg" style="grid-template-columns:repeat(4,minmax(0,1fr))">' + [20, 15, 10, 0].map(function (x) {
      return '<button aria-pressed="' + (rud === x) + '" onclick="tarcsaRud(\'' + esc(g.nev).replace(/&#39;/g, '') + '\',' + x + ')">' + (x ? 'rúd ' + x : 'nincs rúd') + '</button>'; }).join('') + '</div>';
  if (e.hiba) return h + '<div class="halv">' + szam(suly) + ' kg ' + e.hiba + '</div></div>';
  h += '<div class="tarcsasor"><i class="rudveg"></i>' + e.oldal.map(function (x) {
      return '<i style="height:' + (22 + Math.min(x, 25) * 2.6) + 'px;background:' + (TARCSA_SZIN[x] || '#999') + '" title="' + szam(x) + ' kg"></i>'; }).join('') + '<i class="rudvege"></i></div>' +
    '<div class="num" style="text-align:center;font-size:16px"><b>' + (e.oldal.length ? e.oldal.map(szam).join(' + ') : 'csak a rúd') + '</b>' +
    (e.oldal.length ? ' <span class="halv">kg / oldal</span>' : '') + '</div>';
  if (e.maradek > 0) h += '<div class="halv" style="text-align:center"><span class="hiba">Pontosan nem rakható ki</span> – legközelebbi: ' + szam(e.kirakott) + ' kg (hiányzik ' + szam(e.maradek * 2) + ' kg)</div>';
  return h + '</div>';
}
function tarcsaRud(nev, x) { var c = tarcsaCfg(); c.gyRud[nev] = x; ment('tarcsa', c); render(); }
function tarcsaBeallitas() {
  var c = tarcsaCfg();
  return '<div class="blokk"><div class="cimke">Tárcsakalkulátor – ezen a telefonon</div><div class="doboz">' +
    '<div class="mezo"><label for="t-rud">Alap rúdsúly (kg)</label><input id="t-rud" class="num" inputmode="decimal" value="' + szam(c.rud) + '" onchange="tarcsaRudAlap(this.value)"></div>' +
    '<div class="cimke" style="margin-top:4px">Elérhető tárcsák (párban)</div><div class="szeg" style="grid-template-columns:repeat(4,minmax(0,1fr))">' +
    TARCSA_OSSZES.map(function (x) { return '<button aria-pressed="' + (c.tarcsak.indexOf(x) >= 0) + '" onclick="tarcsaValt(' + x + ')">' + szam(x) + '</button>'; }).join('') + '</div>' +
    '<div class="halv" style="margin-top:6px">Edzés közben a súlyléptető alatt a „Tárcsák” gomb mutatja a kirakást; a rudat gyakorlatonként megjegyzi.</div></div></div>';
}
function tarcsaRudAlap(v) { var n = Number(String(v).replace(',', '.')); if (isNaN(n) || n < 0) { hibaUzenet('nem szám: ' + v); return; } var c = tarcsaCfg(); c.rud = n; ment('tarcsa', c); }
function tarcsaValt(x) { var c = tarcsaCfg(), i = c.tarcsak.indexOf(x); if (i >= 0) c.tarcsak.splice(i, 1); else c.tarcsak.push(x); ment('tarcsa', c); render(); }

function lepteto(fel, k, v, lep) {
  return '<div class="lepteto"><label for="l-' + k + '">' + fel + '</label><div>' +
    '<button aria-label="' + fel + ' csökkentése" onclick="lep(\'' + k + '\',' + (-lep) + ')">−</button>' +
    '<input id="l-' + k + '" class="num" inputmode="decimal" value="' + esc(szam(v)) + '" onchange="beir(\'' + k + '\',this.value)">' +
    '<button aria-label="' + fel + ' növelése" onclick="lep(\'' + k + '\',' + lep + ')">+</button></div></div>';
}
function lep(k, d) { var v = Number(S.akt[k]) || 0; S.akt[k] = Math.max(0, Math.round((v + d) * 100) / 100); render(); }
function beir(k, v) { var n = Number(String(v).replace(',', '.')); if (!isNaN(n)) S.akt[k] = n; if (k === 'suly' && S.tarcsaNyit) setTimeout(function () { if (!szerkesztes()) render(); }, 0); }


// ------------------------------------------------------------------ programhét X/Y
function programSzoveg() {
  var p = S.het && S.het.program;
  if (p && p.het) return 'Programhét ' + p.het + '/' + p.hossz;
  return String((S.het && S.het.fejlec) || '').split('·')[0].trim();
}
function programSav() {
  var p = S.het && S.het.program; if (!p || !p.het || !p.hossz) return '';
  var szaz = Math.min(100, Math.round(p.het / p.hossz * 100)), hatra = p.hossz - p.het;
  return '<div class="blokk"><div class="doboz"><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Programhét ' + p.het + ' / ' + p.hossz + '</b>' +
    '<span class="halv">' + (hatra > 0 ? 'még ' + hatra + ' hét' : hatra === 0 ? 'utolsó hét' : (-hatra) + ' héttel túl') + (p.veg ? ' · vége: ' + rovidDatum(p.veg) : '') + '</span></div>' +
    '<div class="progsav" style="margin-top:8px"><i style="width:' + szaz + '%"></i></div></div></div>';
}

// ------------------------------------------------------------------ E5: PR-jelzés edzés közben
/** Eddigi rekordok egy gyakorlatra: Napló (S.tort) + a futó hét már beírt sorozatai (kivéve a most rögzítettet). */
function prEddig(g, kiveve) {
  var maxS = 0, maxE = 0, db = 0, t = tortGyak(g.nev);
  if (t) t.edzesek.forEach(function (e) { if (S.het && e.d >= S.het.het) return; db++; e.s.forEach(function (x) { if (x[1] > 0) { maxS = Math.max(maxS, x[0]); maxE = Math.max(maxE, e1rm(x)); } }); });
  napok().forEach(function (n) { n.gyakorlatok.forEach(function (y) { if (y.nev !== g.nev) return; y.sorozatok.forEach(function (x) {
    if (x === kiveve || x.eredmeny.ism === null || !(x.eredmeny.ism > 0)) return;
    var su = x.eredmeny.suly === null ? x.cel.suly : x.eredmeny.suly; maxS = Math.max(maxS, su || 0); maxE = Math.max(maxE, e1rm([su || 0, x.eredmeny.ism]));
  }); }); });
  return { suly: maxS, e1rm: maxE, van: db > 0 };
}
function prVizsgal(g, suly, ism, kiveve) {
  var e = prEddig(g, kiveve); if (!e.van || !(ism > 0) || !(suly > 0)) return null;
  if (suly > e.suly) return { tipus: 'suly', eddig: e.suly };
  var be = e1rm([suly, ism]); if (be > e.e1rm + 0.05) return { tipus: 'e1rm', eddig: e.e1rm, most: be };
  return null;
}
function prTipp(g) {
  if (!S.tort) return '';
  var e = prEddig(g, g.sorozatok[S.akt.si]); if (!e.van) return '';
  var p = prVizsgal(g, Number(S.akt.suly), Number(S.akt.ism), g.sorozatok[S.akt.si]);
  return '<div class="halv" style="margin-top:-4px">' + (p ? '<span class="chip pr">PR, ha megvan</span> ' : '') + 'eddigi max: ' + szam(e.suly) + ' kg · becsült 1RM ' + szam(e.e1rm) + ' kg</div>';
}

// ------------------------------------------------------------------ E5: pihenő hangjelzés (Web Audio, ezen a telefonon állítható)
var hangCtx = null;
document.addEventListener('touchend', function () { if (!hangCtx || hangCtx.state !== 'running') hangInit(); }, { passive: true });   // bármely érintés feloldja
function hangCfg() { return S.hang || (S.hang = tolt('hang', { be: true, elo: true })); }
function hangInit() {   // felhasználói érintésre kell feloldani (iOS)
  try { if (!hangCtx) hangCtx = new (window.AudioContext || window.webkitAudioContext)(); if (hangCtx.state === 'suspended') hangCtx.resume(); } catch (x) { hangCtx = null; }
}
function sipol(frek, hossz, mikor) {
  if (!hangCtx) return;
  var o = hangCtx.createOscillator(), g = hangCtx.createGain(), t = hangCtx.currentTime + (mikor || 0);
  o.type = 'sine'; o.frequency.value = frek; o.connect(g); g.connect(hangCtx.destination);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + hossz);
  o.start(t); o.stop(t + hossz + 0.02);
}
function hangVege() { if (!hangCfg().be) return; hangInit(); sipol(880, 0.18, 0); sipol(880, 0.18, 0.28); sipol(1320, 0.35, 0.56); }
function hangElo() { if (!hangCfg().be || !hangCfg().elo) return; hangInit(); sipol(660, 0.12, 0); }
/** Telefonos színtéma: lime (eredeti) vagy acélkék (az asztali dashboard színvilága). Asztali nézetben mindig acélkék. */
function temaAlkalmaz() {
  var acel = S.tema === 'acel' || asztali(); document.body.classList.toggle('tema-acel', S.tema === 'acel');
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', acel ? '#101A26' : '#0E1114');
}
function temaAllit(t) { S.tema = t; ment('tema', t); temaAlkalmaz(); render(); }
function temaBeallitas() {
  return '<div class="blokk"><div class="cimke">Téma – ezen az eszközön</div><div class="doboz" style="display:flex;flex-direction:column;gap:10px">' +
    '<div class="szeg" style="grid-template-columns:1fr 1fr"><button aria-pressed="' + (S.tema !== 'acel') + '" onclick="temaAllit(\'lime\')">Lime</button>' +
    '<button aria-pressed="' + (S.tema === 'acel') + '" onclick="temaAllit(\'acel\')">Acélkék</button></div>' +
    '<div class="halv">Az acélkék a böngészős dashboard színvilága (üveghatású panelek, hegyes háttér). Asztali nézetben mindig ez látszik.</div></div></div>';
}
function hangBeallitas() {
  var c = hangCfg();
  return '<div class="blokk"><div class="cimke">Pihenő hangjelzés – ezen a telefonon</div><div class="doboz" style="display:flex;flex-direction:column;gap:10px">' +
    '<div class="szeg" style="grid-template-columns:1fr 1fr"><button aria-pressed="' + c.be + '" onclick="hangAllit(\'be\',true)">Hang be</button><button aria-pressed="' + !c.be + '" onclick="hangAllit(\'be\',false)">Hang ki</button></div>' +
    '<div class="szeg" style="grid-template-columns:1fr 1fr"><button aria-pressed="' + c.elo + '" onclick="hangAllit(\'elo\',true)">10 mp előjelzés</button><button aria-pressed="' + !c.elo + '" onclick="hangAllit(\'elo\',false)">Csak a végén</button></div>' +
    '<button class="gomb halk" onclick="hangInit();hangVege()">Hang kipróbálása</button>' +
    '<div class="halv">Akkor szól, ha az app előtérben van. A némító kapcsoló bekapcsolt állásában az iPhone elnémíthatja.</div></div></div>';
}
function hangAllit(k, v) { var c = hangCfg(); c[k] = v; ment('hang', c); render(); }

// ------------------------------------------------------------------ műveletek
function sorozatKesz() {
  var n = napok()[S.akt.ni], g = n.gyakorlatok[S.akt.gi], si = S.akt.si, s = g.sorozatok[si];
  var inp = $('#l-suly'); if (inp) beir('suly', inp.value);
  inp = $('#l-ism'); if (inp) beir('ism', inp.value);
  hangInit();
  var pr = prVizsgal(g, Number(S.akt.suly), Number(S.akt.ism), s);
  s.eredmeny = { suly: S.akt.suly, ism: S.akt.ism, rpe: S.akt.rpe };
  s.pr = pr ? pr.tipus : ''; s.ido = ma();
  S.prUzenet = pr ? { nev: g.nev, szoveg: pr.tipus === 'suly' ? 'Új súlyrekord: ' + szam(S.akt.suly) + ' kg × ' + szam(S.akt.ism) + ' (eddig ' + szam(pr.eddig) + ' kg)'
    : 'Új becsült 1RM rekord: ' + szam(pr.most) + ' kg (eddig ' + szam(pr.eddig) + ' kg)', ido: Date.now() } : null;
  if (pr && hangCfg().be) { sipol(1046, 0.15, 0); sipol(1318, 0.15, 0.15); sipol(1568, 0.3, 0.3); }
  ment('het', S.het);
  sorba({ a: 'sorozat', datum: n.datum, gyakorlat: g.nev, s: s.s, suly: S.akt.suly, ism: S.akt.ism, rpe: S.akt.rpe });
  var kov = g.sorozatok.findIndex(function (x) { return x.eredmeny.ism === null; });
  S.akt.si = kov;
  if (kov >= 0) { aktErtek(g); pihenoIndit(pihenoMp(g), (kov + 1) + '. sorozat jön', kovInfo(g, kov, S.akt.suly)); }
  else { S.pih = null; ment('pih', null); pihenoRajz(); window.scrollTo(0, 0); }   // a gyakorlat kész: nincs pihenő, összefoglaló jön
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
/** A következő sorozat adatai a pihenő-réteghez: gyakorlat, hányadik sorozat, súly, ismétlés-tartomány, cél RPE. */
function kovInfo(g, si, suly) {
  var c = (g.sorozatok[si] || {}).cel || {}, iz = gyIzom(g);
  return { nev: g.nev, si: si + 1, db: g.sorozatok.length, suly: suly !== null && suly !== undefined ? suly : c.suly,
    tart: g.tartomany || '', ism: c.ism, rpe: c.rpe, szin: izomSzin(iz.izom, iz.szin) };
}
function pihenoIndit(mp, fel, kov) { S.pih = { veg: Date.now() + mp * 1000, ossz: mp * 1000, fel: fel, kov: kov || null }; ment('pih', S.pih); pihenoRajz(); }
function pihenoPlusz(mp) { if (!S.pih) return; S.pih.veg += mp * 1000; S.pih.ossz = Math.max(S.pih.ossz || 0, S.pih.veg - Date.now()); ment('pih', S.pih); }
function pihenoZar() { S.pih = null; ment('pih', null); pihenoRajz(); }
function pihenoRajz() {
  var el = $('#piheno'); clearInterval(pihTimer);
  document.body.classList.toggle('pihen', !!S.pih);
  if (!S.pih) { el.hidden = true; el.innerHTML = ''; return; }
  var R = 96, K = 2 * Math.PI * R;
  var tick = function () {
    if (!S.pih) return;
    var m = Math.round((S.pih.veg - Date.now()) / 1000), vege = m <= 0, a = Math.abs(m);
    var ossz = S.pih.ossz || 120000, hatra = Math.max(0, S.pih.veg - Date.now()), arany = vege ? 0 : Math.min(1, hatra / ossz);
    var k = S.pih.kov;
    el.className = 'piheno' + (vege ? ' vege' : '');
    el.innerHTML = '<div class="pih-kozep">' +
      '<div class="pih-fel">Pihenő</div>' +
      '<div class="pih-gyuru"><svg viewBox="0 0 220 220" aria-hidden="true"><circle cx="110" cy="110" r="' + R + '" class="pih-hatter"/>' +
      '<circle cx="110" cy="110" r="' + R + '" class="pih-iv" stroke-dasharray="' + K.toFixed(1) + '" stroke-dashoffset="' + (K * (1 - arany)).toFixed(1) + '"/></svg>' +
      '<div class="pih-ido num" role="timer" aria-live="off">' + (vege ? '+' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0') + '</div></div>' +
      (k ? '<div class="pih-kov"><div class="halv">Következő' + (k.si ? ' · ' + k.si + '/' + k.db + '. sorozat' : '') + '</div>' +
        '<div class="pih-nev"><i class="potty" style="background:' + k.szin + '"></i>' + esc(k.nev) + '</div>' +
        '<div class="pih-cel num"><b>' + (k.suly !== null && k.suly !== undefined ? szam(k.suly) + ' kg' : '–') + '</b> × <b>' + esc(String(k.tart || '').split('·')[0].trim() || (k.ism ? String(k.ism) : '–')) + '</b> ism.</div>' +
        '<div class="pih-sorcel num">Cél ebben a sorozatban: <b>' + (k.ism ? szam(k.ism) + ' ism.' : '–') + '</b>' + (k.rpe ? ' · <b>RPE ' + szam(k.rpe) + '</b>' : '') + '</div></div>'
        : '<div class="pih-kov"><div class="pih-nev">' + esc(S.pih.fel) + '</div></div>') +
      '<div class="pih-gombok">' + (vege ? '<button class="gomb" onclick="pihenoZar()">Mehet</button>'
        : '<button class="gomb masod" onclick="pihenoPlusz(30)">+30 mp</button><button class="gomb masod" onclick="pihenoZar()">Kihagyom</button>') + '</div></div>';
    if (!vege && m <= 10 && m > 0 && !S.pih.elojelzett) { S.pih.elojelzett = true; hangElo(); }
    if (vege) {   // vége: hang, a réteg bezárul, a következő sorozat nyitva az Edzés fülön
      if (!S.pih.jelzett) { hangVege(); if (navigator.vibrate) navigator.vibrate([200, 100, 200]); }
      var k2 = S.pih.kov; S.pih = null; ment('pih', null); clearInterval(pihTimer);
      el.hidden = true; el.innerHTML = ''; document.body.classList.remove('pihen');
      if (S.akt && S.akt.si >= 0 && !/^#\/gy\//.test(location.hash)) location.hash = '#/gy/' + S.akt.ni + '/' + S.akt.gi;
      else render();
      return;
    }
  };
  el.hidden = false; tick(); pihTimer = setInterval(tick, 250);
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
  h += temaBeallitas() + programBeallitasok() + hangBeallitas() + tarcsaBeallitas() + savBeallitas() + hetMuveletek();
  return h;
}
/** Másik táblára (pl. TESZT → éles) váltáskor a helyi gyorsítótár és az el nem küldött mentések törlődnek,
 *  hogy a régi tábla adata ne kerülhessen át az újba. A telefonos beállítások (tárcsa, hang, sáv) megmaradnak. */
function helyiAdatTorles() {
  ['sor', 'hibak', 'het', 'napi', 'ossz', 'terv', 'tort', 'beall', 'trendek', 'ertekeles', 'frissitve', 'pih'].forEach(function (k) {
    try { localStorage.removeItem('ek.' + k); } catch (e) {} });
  S.sor = []; S.hibak = []; S.het = null; S.napi = {}; S.ossz = null; S.terv = null; S.tort = null; S.beall = null;
  S.trendek = null; S.ertekeles = null; S.pih = null; S.nap = null; S.bevNap = null; S.akt = null; S.celSzerk = null; S.utolsoHiba = null;
  betoltve = {};
}
function beallitasMent() {
  var uj = { url: $('#b-url').value.trim(), key: $('#b-key').value.trim() };
  if (S.cfg && S.cfg.url && S.cfg.key && (uj.url !== S.cfg.url || uj.key !== S.cfg.key)) {   // első kulcsmegadáskor nincs mit törölni
    if (!confirm('Másik táblára váltasz. A telefonon tárolt adatok' + (S.sor.length ? ' és ' + S.sor.length + ' el nem küldött mentés' : '') +
      ' törlődnek, majd az új táblából töltődik be minden. Folytatod?')) return;
    helyiAdatTorles();
  }
  S.cfg = uj; ment('cfg', S.cfg);
  var el = $('#b-ered'); el.textContent = 'Kapcsolódás…';
  apiGet('ping').then(function (r) {
    el.innerHTML = r.ok ? 'Kapcsolat rendben: <b>' + esc(r.tabla) + '</b> (script ' + esc(r.script) + ', API ' + esc(r.api) + (r.teszt ? ', TESZT mód' : '') + ')'
      : '<span class="hiba">Hiba: ' + esc(r.hiba) + '</span>';
    if (r.ok) frissit(true);
  }).catch(function (e) { el.innerHTML = '<span class="hiba">Nem érhető el: ' + esc(e.message) + '</span>'; });
}

// ------------------------------------------------------------------ E2: program beállításai, hétműveletek
/** A táblából jövő megjegyzések pontosítása az appra (a tábla szövege a Napi bevitel lap Cél sorára utal). */
var BEALL_MEGJ = {
  CEL_CH: 'A következő negyedév első hetének kiinduló célja. Az aktuális heti célt a Haladás fül „Kalória és makrócél” részében állítod (lent a gomb).',
  CEL_FEH: 'Lásd a szénhidrátnál: ez a következő negyedév kiinduló célja.', CEL_ZSIR: 'Lásd a szénhidrátnál: ez a következő negyedév kiinduló célja.',
  CEL_KCAL: 'A fenti három makróból számolva.' };
function makroSzerkeszt() { location.hash = '#/haladas'; setTimeout(function () { var el = $('#kaloria-blokk'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 350); }
var BEALL_CSOPORT = [
  ['Progresszió', ['RPE_HATAR', 'RPE_DUPLA', 'CSOKK_ARANY']],
  ['Deload', ['PROGRAM_KEZDET', 'DELOAD_GYAK', 'DELOAD_ARANY']],
  ['Heti kalóriajavaslat', ['HATAR_LASSU', 'HATAR_GYORS', 'KCAL_LEPES']],
  ['Táplálkozás és aktivitás', ['CEL_LEPES', 'CEL_CH', 'CEL_FEH', 'CEL_ZSIR', 'CEL_KCAL', 'F_CH', 'F_FEH', 'F_ZSIR']],
  ['Egyéb', ['NAP_ELTOLAS', 'ARCHIV_MASOLAT']]];

function beallBetolt(kenyszer) {
  if (!S.cfg.key || beallBetolt.fut || (!kenyszer && Date.now() - (betoltve.beall || 0) < 60000)) return;
  if (S.sor.some(function (o) { return o.a === 'beallitasIr'; })) return;
  beallBetolt.fut = true; betoltve.beall = Date.now();
  apiGet('beallitasok').then(function (r) {
    beallBetolt.fut = false;
    if (r.ok) { S.beall = r.beallitasok; ment('beall', S.beall); if ((asztNezet() || /^#\/beallitas/.test(location.hash)) && !szerkesztes()) render(); }
  }).catch(function () { beallBetolt.fut = false; });
}
function programBeallitasok() {
  beallBetolt();
  if (!S.beall) return '<div class="blokk"><div class="cimke">Program beállításai</div><div class="doboz halv">Betöltés…</div></div>';
  var idx = {}; S.beall.forEach(function (b) { idx[b.kulcs] = b; });
  return '<div class="blokk"><div class="cimke">Program beállításai – automatikusan mentődik</div>' + BEALL_CSOPORT.map(function (cs) {
    var elemek = cs[1].filter(function (k) { return idx[k]; });
    if (!elemek.length) return '';
    return '<div class="doboz" style="margin-bottom:10px"><b>' + cs[0] + '</b>' + elemek.map(function (k) {
      var b = idx[k], id = 'p-' + k, v = b.ertek, mezo;
      if (b.csakOlvas) mezo = '<div class="num" style="padding:10px 0"><b>' + esc(b.tipus === 'szam' ? szam(v) : v) + '</b> <span class="halv">(' + esc(b.csakOlvas) + ')</span></div>';
      else if (b.tipus === 'igennem') mezo = '<div class="szeg" style="grid-template-columns:1fr 1fr">' + ['IGEN', 'NEM'].map(function (x) {
          return '<button aria-pressed="' + (String(v).toUpperCase() === x) + '" onclick="beallIr(\'' + k + '\',\'' + x + '\')">' + x + '</button>'; }).join('') + '</div>';
      else if (b.tipus === 'datum') mezo = '<input id="' + id + '" type="date" value="' + esc(v) + '" onchange="beallIr(\'' + k + '\',this.value)">';
      else if (b.tipus === 'arany') mezo = '<div style="display:flex;align-items:center;gap:8px"><input id="' + id + '" class="num" inputmode="decimal" value="' + szam(Math.round(Number(v) * 1000) / 10) + '" onchange="beallIr(\'' + k + '\',Number(String(this.value).replace(\',\',\'.\'))/100)"><span class="halv">%</span></div>';
      else mezo = '<input id="' + id + '" class="num" inputmode="decimal" value="' + esc(szam(v)) + '" onchange="beallIr(\'' + k + '\',this.value)">';
      var megj = BEALL_MEGJ[k] || b.megj;
      return '<div class="mezo" style="margin-top:10px"><label for="' + id + '">' + esc(b.nev) + '</label>' + mezo + (megj ? '<div class="halv" style="margin-top:4px">' + esc(megj) + '</div>' : '') + '</div>';
    }).join('') + (cs[0] === 'Táplálkozás és aktivitás' ? '<button class="gomb masod" style="margin-top:12px" onclick="makroSzerkeszt()">A heti makrócél szerkesztése ›</button>' +
      '<div class="halv" style="margin-top:4px">Az aktuális hét célja és a heti kalóriajavaslat a Haladás fül „Kalória és makrócél” részében van.</div>' : '') + '</div>';
  }).join('') + '<div class="halv" id="beall-allapot" style="text-align:center">' + beallAllapot() + '</div></div>';
}
function beallAllapot() { return S.sor.some(function (o) { return o.a === 'beallitasIr'; }) ? 'Mentve a telefonon, küldésre vár…' : S.beallMentve ? 'Mentve ✓' : ''; }
function beallIr(k, v) {
  var b = (S.beall || []).filter(function (x) { return x.kulcs === k; })[0]; if (!b) return;
  if (b.tipus === 'szam' || b.tipus === 'arany') { var x = Number(String(v).replace(',', '.')); if (isNaN(x)) { hibaUzenet('nem szám: ' + v); return; } v = x; }
  if (String(b.ertek) === String(v)) return;
  b.ertek = v; S.beallMentve = true; ment('beall', S.beall);
  S.sor = S.sor.filter(function (o, i) { return !(o.a === 'beallitasIr' && o.kulcs === k) || (i === 0 && S.szinkronban); });
  sorba({ a: 'beallitasIr', kulcs: k, ertek: v });
  if (!szerkesztes()) render(); else { var el = $('#beall-allapot'); if (el) el.textContent = beallAllapot(); }
}
function hetMuveletek() {
  return '<div class="blokk"><div class="cimke">A hét műveletei</div><div class="doboz" style="display:flex;flex-direction:column;gap:10px">' +
    '<button class="gomb masod" onclick="hetMuvelet(\'ujraszamolas\')">Aktuális hét újraszámolása</button>' +
    '<div class="halv">A Terv és a beállítások mostani állapotával újraépíti a hetet. A már beírt eredmények, nehézség és állapot megmaradnak (kivéve a tervből törölt gyakorlatokét).</div>' +
    '<button class="gomb halk" onclick="hetMuvelet(\'visszavonas\')">Utolsó hétváltás visszavonása</button>' +
    '<div class="halv">Visszaállítja az előző hetet a lezárás előtti állapotra; a Naplóból és az értékelésből törli a lezáráskor beírt sorokat.</div>' +
    '<button class="gomb halk" onclick="hetMuvelet(\'negyedevLap\')">Következő negyedév napi lapja most</button>' +
    '<div class="halv">Hétváltáskor magától elkészül, ha 2 héten belül új negyedév kezdődik; ezzel előre is létrehozhatod.</div>' +
    '<div id="m-ered" class="doboz" hidden></div></div></div>';
}
function hetMuvelet(a) {
  if (S.sor.length) { alert('Előbb várd meg, amíg minden mentés elküldődik (' + S.sor.length + ' vár).'); return; }
  var k = a === 'negyedevLap' ? 'Létrehozod a következő negyedév napi lapját? (pár másodperc)' : a === 'ujraszamolas' ? 'Újraszámolod az aktuális hetet a mostani tervvel? (kb. fél perc)'
    : 'Visszavonod az utolsó hétváltást? Az előző hét visszaáll, a lezáráskor a Naplóba írt sorai törlődnek. (kb. fél perc)';
  if (!confirm(k)) return;
  var el = $('#m-ered'); el.hidden = false; el.textContent = 'Folyamatban… (kb. fél perc)';
  apiPost({ a: a, uuid: uuid() }).then(function (r) {
    if (!r.ok) { el.innerHTML = '<span class="hiba">Hiba: ' + esc(r.hiba) + '</span>'; return; }
    if (a === 'negyedevLap') { var lp = (r.eredmeny || {}).lap; el.innerHTML = lp ? 'Elkészült: <b>' + esc(lp) + '</b>' : 'A következő negyedév lapja már megvan.'; return; }
    S.het = r.het; S.nap = null; S.ossz = null; betoltve = {}; ment('het', S.het); ment('ossz', null);
    var e = r.eredmeny || {};
    el.innerHTML = a === 'ujraszamolas' ? 'Kész. Visszaírt eredmények: <b>' + (e.visszairt || 0) + '</b>' +
        (e.elveszett && e.elveszett.length ? '<br><span class="hiba">Nem került vissza (már nincs a tervben): ' + esc(e.elveszett.join(', ')) + '</span>' : '')
      : 'Kész. Visszaállítva: <b>' + esc(rovidDatum(e.het)) + '</b> hete.';
  }).catch(function (x) { el.innerHTML = '<span class="hiba">Hiba: ' + esc(x.message) + '</span>'; });
}

function kovetkezoHet() {
  betoltve.tort = 0; betoltve.trendek = 0; betoltve.ertekeles = 0;
  if (S.sor.length) { alert('Előbb várd meg, amíg minden mentés elküldődik (' + S.sor.length + ' vár).'); return; }
  if (!confirm('Lezárod a hetet, és elindítod a következőt? (kb. fél perc)')) return;
  var el = $('#h-ered'); if (el) { el.hidden = false; el.textContent = 'Hétváltás folyamatban… (kb. fél perc)'; }
  apiPost({ a: 'kovetkezoHet', uuid: uuid() }).then(function (r) {
    if (r.ok) { S.het = r.het; S.nap = null; S.ossz = null; S.bevNap = null; ment('het', S.het); ment('ossz', null);
      if (r.ujNegyedevLap) S.utolsoHiba = null, alert('Elkészült a következő negyedév napi lapja: ' + r.ujNegyedevLap);
      location.hash = '#/ma'; render(); }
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
  h += '<div class="doboz2"><div class="gyuru" style="background:conic-gradient(var(--ac) 0 ' + szaz(kcal, celKcal) + '%, var(--s2) 0 100%)"><div><b class="num">' + (kcal === null ? '–' : kcal) + '</b><span>/ ' + kcalKerek(celKcal) + ' kcal</span></div></div>' +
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

// ------------------------------------------------------------------ edzésterv szerkesztése (Terv lap)
var HETNAP = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];
var tervIdozito = null;

function tervBetolt(kenyszer) {
  if (!S.cfg.key || tervBetolt.fut || (!kenyszer && Date.now() - (betoltve.terv || 0) < 60000)) return;
  if (S.sor.some(function (o) { return /^(tervMentes|katalogusUj|katalogusLepes)$/.test(o.a); })) return;   // helyi módosítás vár
  tervBetolt.fut = true; betoltve.terv = Date.now();
  apiGet('terv').then(function (r) {
    tervBetolt.fut = false;
    if (r.ok) { S.terv = r.terv; ment('terv', S.terv); if ((asztNezet() || /^#\/terv/.test(location.hash)) && !szerkesztes()) render(); }
    else hibaUzenet(r.hiba);
  }).catch(function () { tervBetolt.fut = false; });
}

function katalogusElem(nev) { return ((S.terv && S.terv.katalogus) || []).filter(function (k) { return k.nev === nev; })[0] || null; }
function izomSzin(izom, szin) {
  if (szin && /^#[0-9a-f]{6}$/i.test(szin)) return szin;
  var sz = S.terv && S.terv.izomSzinek; if (sz && sz[izom]) return sz[izom];
  var m = { 'Mell': '#8FC27A', 'Hát': '#7FB8F0', 'Váll': '#A99BE0', 'Hátsó váll': '#C9BFEA', 'Bicepsz': '#F0B37F', 'Tricepsz': '#E8CF6A',
    'Láb': '#E89A9A', 'Comb': '#E89A9A', 'Farizom': '#F0A6C8', 'Has': '#7FD6C8', 'Vádli': '#B9C77F' };
  return m[izom] || '#3A424C';
}
function tervSor(g) {
  return (g.sorozat || '–') + ' × ' + (g.min || '–') + '–' + (g.max || '–') + ' · RPE ' + szam(g.rpe) +
    (g.kezdo !== null && g.kezdo !== undefined && g.kezdo !== '' ? ' · ' + szam(g.kezdo) + ' kg' : '');
}
function tervAllapot() {
  if (S.terv && S.terv._ures) return '<span class="hiba">Egy edzésnapon még nincs gyakorlat: addig nem mentődik.</span>';
  if (S.sor.some(function (o) { return /^(tervMentes|katalogusUj|katalogusLepes)$/.test(o.a); })) return 'Mentve a telefonon, küldésre vár…';
  return S.terv && S.terv._helyi ? 'Mentve ✓' : 'A módosítások automatikusan mentődnek.';
}

/** A teljes tervet sorba teszi (a még el nem küldött korábbi terv-mentést kicseréli). */
function tervMent() {
  clearTimeout(tervIdozito);
  tervIdozito = setTimeout(function () {
    var t = S.terv; t._helyi = true;
    t._ures = t.napok.some(function (n) { return !n.gyakorlatok.length; });
    ment('terv', t);
    if (t._ures) { var a = $('#terv-allapot'); if (a) a.innerHTML = tervAllapot(); return; }
    S.sor = S.sor.filter(function (o, i) { return o.a !== 'tervMentes' || (i === 0 && S.szinkronban); });
    sorba({ a: 'tervMentes', napok: t.napok.map(function (n) { return { nev: n.nev, gyakorlatok: n.gyakorlatok.map(function (g) {
      return { nev: g.nev, sorozat: g.sorozat, min: g.min, max: g.max, rpe: g.rpe, kezdo: g.kezdo, piheno: g.piheno, megj: g.megj }; }) }; }),
      eltolas: tervEltolasKuld(t) });
    var el = $('#terv-allapot'); if (el) el.innerHTML = tervAllapot();
  }, 600);
}

function tervEltolasKuld(t) {
  var e = (t.eltolas || []).slice(0, t.napok.length);
  return e.length === t.napok.length && e.every(function (x, i) { return x >= 0 && x <= 6 && (!i || x > e[i - 1]); }) ? e : undefined;
}

function nezetTerv() {
  tervBetolt();
  var t = S.terv, h = fejlec('Edzésterv', 'A változás a következő hétváltástól érvényes');
  if (!t) return h + '<div class="ures">Betöltés…</div>';
  var ni = Math.min(S.tervNap || 0, t.napok.length - 1); if (ni < 0) ni = 0; S.tervNap = ni;
  var uj = t.napok.length < t.korlat.napMax;
  h += '<div class="napok" style="grid-template-columns:repeat(' + (t.napok.length + (uj ? 1 : 0)) + ',minmax(0,1fr))">' +
    t.napok.map(function (n, i) {
      var e = t.eltolas && t.eltolas[i] !== undefined ? HETNAP[t.eltolas[i]] : '';
      return '<button aria-pressed="' + (i === ni) + '" onclick="S.tervNap=' + i + ';render()"><b>' + esc(n.nev.split(/\s*[–-]\s*/)[0]) + '</b><span>' + e + '</span></button>';
    }).join('') + (uj ? '<button onclick="location.hash=\'#/terv/nap/uj\'"><b>+</b><span>új nap</span></button>' : '') + '</div>';
  var n = t.napok[ni];
  if (!n) return h + '<div class="ures">Nincs edzésnap.</div>';
  h += '<div class="blokk" style="display:flex;align-items:center;gap:8px;margin-top:6px"><div style="flex:1;min-width:0"><b>' + esc(n.nev) + '</b>' +
    '<div class="halv">' + (t.eltolas && t.eltolas[ni] !== undefined ? NAPNEV[(t.eltolas[ni] + 1) % 7] : '') + ' · ' + n.gyakorlatok.length + ' gyakorlat</div></div>' +
    '<button class="chip" onclick="location.hash=\'#/terv/nap/' + ni + '\'">Nap beállítása</button></div>';
  h += '<div class="lista">' + n.gyakorlatok.map(function (g, gi) {
    var k = katalogusElem(g.nev) || {};
    return '<div class="kartya" style="padding-right:6px"><span class="sav" style="background:' + izomSzin(k.izom) + '"></span>' +
      '<button class="tor tiszta" onclick="location.hash=\'#/terv/g/' + ni + '/' + gi + '\'"><span class="nev">' + esc(g.nev) + '</span>' +
      '<span class="cel">' + esc(tervSor(g)) + (k.izom ? ' · ' + esc(k.izom) : '') + '</span></button>' +
      '<div class="sorrend"><button aria-label="Feljebb" ' + (gi ? '' : 'disabled ') + 'onclick="tervMozgat(' + ni + ',' + gi + ',-1)">' + ikon('M18 15l-6-6-6 6') + '</button>' +
      '<button aria-label="Lejjebb" ' + (gi < n.gyakorlatok.length - 1 ? '' : 'disabled ') + 'onclick="tervMozgat(' + ni + ',' + gi + ',1)">' + ikon('M6 9l6 6 6-6') + '</button></div></div>';
  }).join('') + '</div>';
  h += '<div class="also"><button class="gomb masod" onclick="location.hash=\'#/terv/g/' + ni + '/uj\'">+ Gyakorlat hozzáadása</button>' +
    '<div class="halv" id="terv-allapot" style="text-align:center">' + tervAllapot() + '</div></div>';
  return h;
}

function tervMozgat(ni, gi, d) {
  var l = S.terv.napok[ni].gyakorlatok, j = gi + d; if (j < 0 || j >= l.length) return;
  var x = l[gi]; l[gi] = l[j]; l[j] = x; tervMent(); render();
}

// --- gyakorlat szerkesztése
function nezetTervGyak(ni, gi) {
  var t = S.terv; if (!t || !t.napok[ni]) { location.hash = '#/terv'; return ''; }
  var n = t.napok[ni], uj = gi === 'uj';
  if (uj && (!S.tervUj || S.tervUj.ni !== ni)) S.tervUj = { ni: ni, g: { nev: '', sorozat: 3, min: 8, max: 12, rpe: 8, kezdo: null, piheno: '', megj: '' } };
  var g = uj ? S.tervUj.g : n.gyakorlatok[gi]; if (!g) { location.hash = '#/terv'; return ''; }
  var K = t.korlat, cel = uj ? 'S.tervUj.g' : 'S.terv.napok[' + ni + '].gyakorlatok[' + gi + ']';
  var h = fejlec(uj ? 'Új gyakorlat' : g.nev, n.nev, '#/terv');
  var csop = {}; t.katalogus.forEach(function (k) { (csop[k.izom || 'Egyéb'] = csop[k.izom || 'Egyéb'] || []).push(k.nev); });
  h += '<div class="blokk" style="margin-top:8px"><div class="mezo"><label for="t-nev">Gyakorlat</label><select id="t-nev" onchange="tervGyakValt(\'' + cel + '\',this.value,' + uj + ')">' +
    '<option value="">– válassz –</option>' + Object.keys(csop).sort().map(function (iz) {
      return '<optgroup label="' + esc(iz) + '">' + csop[iz].sort().map(function (x) { return '<option' + (x === g.nev ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</optgroup>';
    }).join('') + '<option value="__uj">+ Új gyakorlat a katalógusba…</option></select></div>';
  if (S.katUj) {
    h += '<div class="doboz" style="margin-bottom:14px"><div class="mezo"><label for="k-nev">Új gyakorlat neve</label><input id="k-nev" value="' + esc(S.katUj.nev) + '" oninput="S.katUj.nev=this.value"></div>' +
      '<div class="mezo"><label for="k-izom">Izomcsoport</label><select id="k-izom" onchange="S.katUj.izom=this.value">' +
      t.izomcsoportok.map(function (x) { return '<option' + (x === S.katUj.izom ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></div>' +
      '<div class="mezo"><label for="k-eszkoz">Eszköz</label><input id="k-eszkoz" value="' + esc(S.katUj.eszkoz) + '" placeholder="pl. Kábel, Gép, Rúd" oninput="S.katUj.eszkoz=this.value"></div>' +
      '<div class="mezo"><label for="k-lepes">Súlylépcső (kg)</label><input id="k-lepes" inputmode="decimal" value="' + esc(szam(S.katUj.lepes)) + '" oninput="S.katUj.lepes=this.value"></div>' +
      '<button class="gomb halk" onclick="katalogusFelvesz(\'' + cel + '\')">Felvétel a katalógusba</button></div>';
  }
  h += '<div class="leptetok">' + tLep('Sorozat', cel, 'sorozat', g.sorozat, 1, K.sorozatMin, K.sorozatMax) + tLep('Cél RPE', cel, 'rpe', g.rpe, 0.5, K.rpeMin, K.rpeMax) +
    tLep('Ism. min', cel, 'min', g.min, 1, K.ismMin, K.ismMax) + tLep('Ism. max', cel, 'max', g.max, 1, K.ismMin, K.ismMax) + '</div>';
  var kat = g.nev ? katalogusElem(g.nev) : null;
  if (kat) {
    var lp = Number(kat.lepes) || 2.5;
    h += '<div class="cimke">Súlylépcső – emeléskor ennyivel nő a súly (minden napon közös)</div>' +
      '<div class="szeg" style="grid-template-columns:repeat(6,minmax(0,1fr))">' + [1, 1.25, 2, 2.5, 5].map(function (x) {
        return '<button aria-pressed="' + (lp === x) + '" onclick="katLepes(celObj(\'' + cel + '\').nev,' + x + ')">' + szam(x) + '</button>'; }).join('') +
      '<input class="num" inputmode="decimal" aria-label="Egyéb súlylépcső (kg)" value="' + ([1, 1.25, 2, 2.5, 5].indexOf(lp) < 0 ? esc(szam(lp)) : '') + '" placeholder="más" ' +
      'style="min-width:0;border-radius:12px;border:1px solid var(--s2);background:var(--s1);text-align:center" onchange="katLepes(celObj(\'' + cel + '\').nev,this.value)"></div>';
  }
  h += '<div class="mezo" style="margin-top:14px"><label for="t-kezdo">Kezdősúly (kg) – üresen hagyva az előzményekből számol</label>' +
    '<input id="t-kezdo" inputmode="decimal" value="' + esc(szam(g.kezdo)) + '" placeholder="–" onchange="tervMezo(\'' + cel + '\',\'kezdo\',this.value,' + uj + ')"></div>' +
    '<div class="mezo"><label for="t-piheno">Pihenő</label><input id="t-piheno" value="' + esc(g.piheno) + '" placeholder="pl. 2–3 perc" onchange="tervMezo(\'' + cel + '\',\'piheno\',this.value,' + uj + ')"></div>' +
    '<div class="mezo"><label for="t-megj">Megjegyzés</label><input id="t-megj" value="' + esc(g.megj) + '" placeholder="pl. szuperszett" onchange="tervMezo(\'' + cel + '\',\'megj\',this.value,' + uj + ')"></div></div>';
  h += '<div class="also">' + (uj ? '<button class="gomb" ' + (g.nev ? '' : 'disabled ') + 'onclick="tervUjHozzaad()">Hozzáadás a naphoz</button>'
      : '<button class="gomb" onclick="location.hash=\'#/terv\'">Kész</button><button class="gomb halk" onclick="tervGyakTorol(' + ni + ',' + gi + ')">Gyakorlat törlése a tervből</button>') +
    (uj ? '' : '<div class="halv" id="terv-allapot" style="text-align:center">' + tervAllapot() + '</div>') + '</div>';
  return h;
}
function tLep(fel, cel, k, v, lep, min, max) {
  return '<div class="lepteto"><label>' + fel + '</label><div>' +
    '<button aria-label="' + fel + ' csökkentése" onclick="tervLep(\'' + cel + '\',\'' + k + '\',' + (-lep) + ',' + min + ',' + max + ')">−</button>' +
    '<input class="num" readonly value="' + esc(szam(v)) + '" aria-label="' + fel + '">' +
    '<button aria-label="' + fel + ' növelése" onclick="tervLep(\'' + cel + '\',\'' + k + '\',' + lep + ',' + min + ',' + max + ')">+</button></div></div>';
}
function celObj(cel) { return Function('return ' + cel)(); }   // csak a saját, belső útvonal-kifejezéseinkre
function tervLep(cel, k, d, min, max) {
  var g = celObj(cel), v = Math.min(max, Math.max(min, Math.round(((Number(g[k]) || 0) + d) * 2) / 2));
  g[k] = v;
  if (k === 'min' && g.max < v) g.max = v;
  if (k === 'max' && g.min > v) g.min = v;
  if (cel.indexOf('S.terv.') === 0) tervMent();
  render();
}
function tervMezo(cel, k, v, uj) {
  var g = celObj(cel);
  if (k === 'kezdo') { var t = String(v).replace(/\s/g, '').replace(',', '.'); v = t === '' ? null : Number(t); if (v !== null && isNaN(v)) { hibaUzenet('nem szám: ' + t); return; } }
  else v = String(v).trim();
  if (g[k] === v) return;
  g[k] = v; if (!uj) tervMent();
}
function tervGyakValt(cel, v, uj) {
  if (v === '__uj') { S.katUj = { nev: '', izom: S.terv.izomcsoportok[0] || '', eszkoz: '', lepes: 2.5 }; render(); return; }
  S.katUj = null; celObj(cel).nev = v; if (!uj) tervMent(); render();
}
function katLepes(nev, v) {
  var l = Number(String(v).replace(/\s/g, '').replace(',', '.')), k = katalogusElem(nev);
  if (!k) return;
  if (!(l > 0 && l <= 50)) { hibaUzenet('hibás súlylépcső: ' + v); return; }
  if (Number(k.lepes) === l) return;
  k.lepes = l; S.terv._helyi = true; ment('terv', S.terv);
  napok().forEach(function (n) { n.gyakorlatok.forEach(function (g) { if (g.nev === nev) g.lepes = l; }); }); if (S.het) ment('het', S.het);
  S.sor = S.sor.filter(function (o, i) { return !(o.a === 'katalogusLepes' && o.nev === nev) || (i === 0 && S.szinkronban); });
  sorba({ a: 'katalogusLepes', nev: nev, lepes: l });
  if (!szerkesztes()) render();
}
function katalogusFelvesz(cel) {
  var k = S.katUj, nev = String(k.nev || '').trim(); if (!nev) { hibaUzenet('add meg a gyakorlat nevét'); return; }
  var lepes = Number(String(k.lepes).replace(',', '.')) || 2.5;
  if (!katalogusElem(nev)) S.terv.katalogus.push({ nev: nev, izom: k.izom, eszkoz: k.eszkoz, lepes: lepes });
  sorba({ a: 'katalogusUj', nev: nev, izom: k.izom, eszkoz: k.eszkoz, lepes: lepes });
  S.katUj = null; celObj(cel).nev = nev; if (cel.indexOf('S.terv.') === 0) tervMent(); ment('terv', S.terv); render();
}
function tervUjHozzaad() {
  var u = S.tervUj; if (!u || !u.g.nev) return;
  S.terv.napok[u.ni].gyakorlatok.push(u.g); S.tervUj = null; S.katUj = null; tervMent(); location.hash = '#/terv';
}
function tervGyakTorol(ni, gi) {
  var n = S.terv.napok[ni];
  if (!confirm('Törlöd a(z) „' + n.gyakorlatok[gi].nev + '” gyakorlatot a(z) ' + n.nev + ' napból? (Az előzmények a Naplóban megmaradnak.)')) return;
  n.gyakorlatok.splice(gi, 1); tervMent(); location.hash = '#/terv';
}

// --- edzésnap beállítása (név, hét napja), új nap, törlés
function nezetTervNap(ni) {
  var t = S.terv; if (!t) { location.hash = '#/terv'; return ''; }
  var uj = ni === 'uj';
  if (uj && !S.napUj) S.napUj = { nev: '', nap: tervSzabadNap(t.napok.length) };
  var n = uj ? null : t.napok[ni]; if (!uj && !n) { location.hash = '#/terv'; return ''; }
  var nev = uj ? S.napUj.nev : n.nev, akt = uj ? S.napUj.nap : (t.eltolas || [])[ni];
  var h = fejlec(uj ? 'Új edzésnap' : 'Nap beállítása', uj ? '' : n.nev, '#/terv');
  h += '<div class="blokk" style="margin-top:8px"><div class="mezo"><label for="d-nev">Név</label><input id="d-nev" value="' + esc(nev) + '" placeholder="pl. E – Láb (volumen)" ' +
    (uj ? 'oninput="S.napUj.nev=this.value"' : 'onchange="tervNapNev(' + ni + ',this.value)"') + '></div>' +
    (uj ? '' : '<div class="halv" style="margin:-6px 0 14px">Átnevezéskor a korábbi hetek összevetése a régi névvel marad a Naplóban.</div>') +
    '<div class="cimke">A hét melyik napján</div><div class="szeg" style="grid-template-columns:repeat(7,minmax(0,1fr))">' +
    HETNAP.map(function (x, i) {
      var foglalt = (t.eltolas || []).some(function (e, j) { return e === i && (uj || j !== ni) && j < t.napok.length; });
      return '<button aria-pressed="' + (akt === i) + '" ' + (foglalt ? 'disabled ' : '') + 'onclick="tervNapHet(\'' + ni + '\',' + i + ')">' + x + '</button>';
    }).join('') + '</div></div>';
  h += '<div class="also">' + (uj ? '<button class="gomb" onclick="tervUjNap()">Létrehozás</button>'
      : '<button class="gomb" onclick="location.hash=\'#/terv\'">Kész</button>' +
        (t.napok.length > 1 ? '<button class="gomb halk" onclick="tervNapTorol(' + ni + ')">Edzésnap törlése</button>' : '') +
        '<div class="halv" id="terv-allapot" style="text-align:center">' + tervAllapot() + '</div>') + '</div>';
  return h;
}
function tervSzabadNap(db) {   // javaslat: a legutolsó edzésnap utáni második nap (pihenőnappal), különben az első szabad
  var f = (S.terv.eltolas || []).slice(0, db), m = Math.max.apply(null, f.concat([-2])), i;
  for (i = m + 2; i < 7; i++) if (f.indexOf(i) < 0) return i;
  for (i = m + 1; i < 7; i++) if (f.indexOf(i) < 0) return i;
  for (i = 0; i < 7; i++) if (f.indexOf(i) < 0) return i;
  return 6;
}
/** A napok sorrendje a hét napjai szerint (a táblázat A,B,C,D… sorrendben rendeli a napokat a NAP_ELTOLAS értékeihez). */
function tervRendez() {
  var t = S.terv, p = t.napok.map(function (n, i) { return { n: n, e: t.eltolas[i] }; });
  p.sort(function (a, b) { return a.e - b.e; });
  t.napok = p.map(function (x) { return x.n; }); t.eltolas = p.map(function (x) { return x.e; });
}
function tervNapHet(ni, i) {
  if (ni === 'uj') { S.napUj.nap = i; render(); return; }
  ni = Number(ni); var t = S.terv, n = t.napok[ni]; t.eltolas = (t.eltolas || []).slice(0, t.napok.length); t.eltolas[ni] = i;
  tervRendez(); S.tervNap = t.napok.indexOf(n); tervMent(); location.hash = '#/terv/nap/' + S.tervNap;
}
function tervNapNev(ni, v) {
  v = String(v).trim(); var t = S.terv;
  if (!v) { hibaUzenet('a név nem lehet üres'); return; }
  if (t.napok.some(function (n, i) { return i !== ni && n.nev === v; })) { hibaUzenet('már van ilyen nevű nap'); return; }
  t.napok[ni].nev = v; tervMent();
}
function tervUjNap() {
  var t = S.terv, u = S.napUj, nev = String(u.nev || '').trim();
  if (!nev) { hibaUzenet('add meg a nap nevét'); return; }
  if (t.napok.some(function (n) { return n.nev === nev; })) { hibaUzenet('már van ilyen nevű nap'); return; }
  var n = { nev: nev, gyakorlatok: [] };
  t.eltolas = (t.eltolas || []).slice(0, t.napok.length); t.napok.push(n); t.eltolas.push(u.nap);
  tervRendez(); S.tervNap = t.napok.indexOf(n); S.napUj = null; tervMent(); location.hash = '#/terv/g/' + S.tervNap + '/uj';
}
function tervNapTorol(ni) {
  var t = S.terv; if (!confirm('Törlöd a(z) „' + t.napok[ni].nev + '” edzésnapot a tervből? (Az előzmények a Naplóban megmaradnak.)')) return;
  t.napok.splice(ni, 1); t.eltolas = (t.eltolas || []).slice(0, t.napok.length + 1); t.eltolas.splice(ni, 1);
  S.tervNap = 0; tervMent(); location.hash = '#/terv';
}

// ------------------------------------------------------------------ M3: haladás (heti összegzés)
function osszBetolt() {
  if (!S.cfg.key || osszBetolt.fut || Date.now() - (betoltve.ossz || 0) < 60000) return;
  osszBetolt.fut = true; betoltve.ossz = Date.now();
  apiGet('osszegzes').then(function (r) {
    osszBetolt.fut = false;
    if (r.ok) { S.ossz = r.osszegzes; ment('ossz', S.ossz);
      if (!S.sor.some(function (o) { return o.a === 'cel'; })) S.celSzerk = null;
      if ((asztNezet() || /^#\/(haladas|heti)/.test(location.hash)) && !szerkesztes()) render(); }
    else hibaUzenet(r.hiba);
  }).catch(function () { osszBetolt.fut = false; });
}

// ------------------------------------------------------------------ fejlődés gyakorlatonként, PR-ek (Napló)
var PR_GYAK = [['Fekvenyomás', /^fekvenyom/], ['Ferdepados nyomás', /^ferde\s*pados/], ['Guggolás', /^guggol/], ['Felhúzás', /^felhúz/]];

function tortenetBetolt(kenyszer) {
  if (!S.cfg.key || tortenetBetolt.fut || (!kenyszer && Date.now() - (betoltve.tort || 0) < 300000 && S.tort)) return;
  tortenetBetolt.fut = true; betoltve.tort = Date.now();
  apiGet('tortenet').then(function (r) {
    tortenetBetolt.fut = false;
    if (r.ok) { S.tort = r.tortenet; ment('tort', S.tort); if (asztNezet() || /^#\/(haladas|fejlodes|heti)/.test(location.hash) || (asztali() && /^#\/(ma|gy)/.test(location.hash) && !szerkesztes())) render(); }
  }).catch(function () { tortenetBetolt.fut = false; });
}
function e1rm(s) { return s[1] > 0 ? Math.round(s[0] * (1 + s[1] / 30) * 10) / 10 : 0; }   // Epley, mint a Napló K oszlopa
function edzesMutato(e) {
  var top = e.s.reduce(function (a, s) { return s[0] > a[0] || (s[0] === a[0] && s[1] > a[1]) ? s : a; }, [0, 0, null]);
  return { suly: top[0], top: top, e1rm: Math.max.apply(null, e.s.map(e1rm)), vol: Math.round(e.s.reduce(function (a, s) { return a + s[0] * s[1]; }, 0)) };
}
/** PR: a legnagyobb 1 ismétléses súly; ha nincs ilyen, a legnagyobb emelt súly (azonos súlynál a több ismétlés). */
function prSzamit(g) {
  var egy = null, max = null;
  (g ? g.edzesek : []).forEach(function (e) { e.s.forEach(function (s) {
    if (!(s[0] > 0)) return;
    if (s[1] === 1 && (!egy || s[0] > egy.s[0])) egy = { s: s, d: e.d };
    if (!max || s[0] > max.s[0] || (s[0] === max.s[0] && s[1] > max.s[1])) max = { s: s, d: e.d };
  }); });
  return egy ? { tipus: 1, s: egy.s, d: egy.d } : max ? { tipus: 0, s: max.s, d: max.d } : null;
}
/** Napló (S.tort) + a futó hét már rögzített sorozatai (a Naplóba csak hétváltáskor kerülnek be). */
function tortLista() {
  if (!S.tort) return null;
  var l = S.tort.map(function (g) { return { nev: g.nev, edzesek: g.edzesek.slice() }; }), idx = {};
  l.forEach(function (g, i) { idx[g.nev] = i; });
  if (S.het) napok().forEach(function (n) { n.gyakorlatok.forEach(function (g) {
    var s = g.sorozatok.filter(function (x) { return x.eredmeny.ism !== null && x.eredmeny.ism > 0; }).map(function (x) {
      return [x.eredmeny.suly === null ? (x.cel.suly || 0) : x.eredmeny.suly, x.eredmeny.ism, x.eredmeny.rpe]; });
    if (!s.length) return;
    var rogz = g.sorozatok.map(function (x) { return x.ido || ''; }).sort().pop();
    var d = tenyDatum(n) || rogz || n.datum || S.het.het;   // tényleges nap: Bevitelben megadott edzésfajta → rögzítés napja → terv szerinti nap
    if (!(g.nev in idx)) { idx[g.nev] = l.length; l.push({ nev: g.nev, edzesek: [] }); }
    var ed = l[idx[g.nev]].edzesek;
    if (ed.some(function (e) { return e.d === d; })) return;   // már a Naplóban van
    ed.push({ d: d, dl: !!S.het.deload, s: s, most: true });
    ed.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
  }); });
  return l;
}
function tortGyak(nev) { return (tortLista() || []).filter(function (g) { return g.nev === nev; })[0] || null; }
function rovidDatum(d) { return d ? d.slice(2).replace(/-/g, '.') + '.' : ''; }

function prBlokk() {
  if (!S.tort) return '<div class="blokk"><div class="cimke">Rekordok (PR)</div><div class="doboz halv">Betöltés…</div></div>';
  return '<div class="blokk"><div class="cimke">Rekordok (PR) – 1 ismétléses legnagyobb súly</div></div><div class="csempek" style="padding-top:0">' +
    PR_GYAK.map(function (p) {
      var g = (tortLista() || []).filter(function (x) { return p[1].test(x.nev.toLowerCase().trim()); })[0], pr = prSzamit(g);
      return '<button class="csempe gombreset" ' + (g ? 'onclick="location.hash=\'#/fejlodes/' + encodeURIComponent(g.nev) + '\'"' : 'disabled') + '>' +
        '<span class="halv">' + esc(p[0]) + '</span><b class="num">' + (pr ? szam(pr.s[0]) + ' kg' : '–') + '</b>' +
        (pr ? '<span class="chip ' + (pr.tipus ? 'ac' : 'ta') + '">' + (pr.tipus ? '1 ism.' : '× ' + szam(pr.s[1]) + ' ism. (nincs 1 ism.)') + '</span><span class="halv">' + rovidDatum(pr.d) + '</span>'
            : '<span class="halv">nincs adat</span>') + '</button>';
    }).join('') + '</div>';
}

function gyakorlatLista() {
  if (!S.tort || !S.tort.length) return '';
  var tervben = []; napok().forEach(function (n) { n.gyakorlatok.forEach(function (g) { if (tervben.indexOf(g.nev) < 0) tervben.push(g.nev); }); });
  var l = tortLista().slice().sort(function (a, b) {
    var ia = tervben.indexOf(a.nev), ib = tervben.indexOf(b.nev);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.nev.localeCompare(b.nev, 'hu'); });
  return '<div class="blokk"><div class="cimke">Gyakorlatok fejlődése – koppints a részletekhez</div><div class="lista" style="padding:0">' + l.map(function (g) {
    var e = g.edzesek.filter(function (x) { return !x.dl; }), ut = e[e.length - 1], m = ut ? edzesMutato(ut) : null;
    var reg = e.filter(function (x) { return ut && x.d <= datumPlusz(ut.d, -28); }).pop(), mr = reg ? edzesMutato(reg) : null;
    var k = m && mr ? Math.round((m.e1rm - mr.e1rm) * 10) / 10 : null;
    var gi0 = gyIzom({ nev: g.nev });
    return '<button class="kartya gombreset" onclick="location.hash=\'#/fejlodes/' + encodeURIComponent(g.nev) + '\'"><span class="sav" style="background:' + izomSzin(gi0.izom, gi0.szin) + '"></span>' +
      '<span class="tor"><span class="nev">' + esc(g.nev) + (tervben.indexOf(g.nev) < 0 ? ' <span class="halv">(nincs a tervben)</span>' : '') + '</span>' +
      '<span class="cel">' + (m ? 'utolsó: ' + szam(m.top[0]) + ' × ' + szam(m.top[1]) + ' · ' + rovidDatum(ut.d) : 'nincs adat') + ' · ' + g.edzesek.length + ' edzés</span></span>' +
      (k === null ? '' : '<span class="chip ' + (k > 0 ? 'up' : k < 0 ? 'dn' : 'ta') + '" style="flex:none">' + (k > 0 ? '▲ ' : k < 0 ? '▼ ' : '= ') + szam(Math.abs(k)) + ' kg</span>') + '</button>';
  }).join('') + '</div><div class="halv" style="margin-top:6px">A nyíl: becsült 1RM változása az utolsó edzés és a legalább 4 héttel korábbi között.</div></div>';
}
function datumPlusz(d, n) { var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); }

var FEJL_MUT = [['suly', 'Legnagyobb súly', 'kg'], ['e1rm', 'Becsült 1RM', 'kg'], ['vol', 'Volumen', 'kg × ism.']];
function nezetFejlodes(nev) {
  tortenetBetolt();
  var h = fejlec(nev, 'Fejlődés', '#/haladas'), g = tortGyak(nev);
  if (!S.tort) return h + '<div class="ures">Betöltés…</div>';
  if (!g || !g.edzesek.length) return h + '<div class="ures">Ehhez a gyakorlathoz még nincs adat a Naplóban.</div>';
  var ed = g.edzesek, pr = prSzamit(g), m = ed.map(edzesMutato), mk = S.fejlMut || 'suly';
  var nemDl = m.filter(function (x, i) { return !ed[i].dl; }), elso = nemDl[0], ut = nemDl[nemDl.length - 1];
  var leg1 = Math.max.apply(null, m.map(function (x) { return x.e1rm; }));
  h += '<div class="csempek">' +
    '<div class="csempe"><span class="halv">PR</span><b class="num">' + (pr ? szam(pr.s[0]) + ' kg' : '–') + '</b>' + (pr ? '<span class="chip ' + (pr.tipus ? 'ac' : 'ta') + '">' + (pr.tipus ? '1 ism.' : '× ' + szam(pr.s[1]) + ' ism.') + '</span><span class="halv">' + rovidDatum(pr.d) + '</span>' : '') + '</div>' +
    '<div class="csempe"><span class="halv">Legjobb becsült 1RM</span><b class="num">' + szam(leg1) + ' kg</b><span class="halv">súly × (1 + ism./30)</span></div>' +
    '<div class="csempe"><span class="halv">Edzések</span><b class="num">' + ed.length + '</b><span class="halv">' + rovidDatum(ed[0].d) + ' óta</span></div>' +
    '<div class="csempe"><span class="halv">Változás (1RM)</span><b class="num">' + (elso && ut ? (ut.e1rm >= elso.e1rm ? '+' : '−') + szam(Math.abs(Math.round((ut.e1rm - elso.e1rm) * 10) / 10)) + ' kg' : '–') + '</b>' +
      '<span class="halv">első → utolsó edzés</span></div></div>';
  h += '<div class="blokk"><div class="szeg" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:10px">' + FEJL_MUT.map(function (x) {
      return '<button aria-pressed="' + (x[0] === mk) + '" onclick="S.fejlMut=\'' + x[0] + '\';render()">' + x[1] + '</button>'; }).join('') + '</div>' +
    '<div class="doboz" style="padding:12px 8px 8px">' + fejlGrafikon(ed, m, mk) + '</div></div>';
  h += '<div class="blokk"><div class="cimke">Edzések (legújabb elöl)</div><div class="doboz" style="display:flex;flex-direction:column;gap:10px">' +
    ed.map(function (e, i) { return { e: e, m: m[i] }; }).reverse().map(function (x) {
      return '<div><div style="display:flex;justify-content:space-between;gap:8px"><b class="num">' + rovidDatum(x.e.d) + (x.e.dl ? ' <span class="chip ta">deload</span>' : '') + (x.e.most ? ' <span class="chip ac">e heti</span>' : '') + '</b>' +
        '<span class="halv num">' + x.m.vol.toLocaleString('hu-HU') + ' kg · 1RM ' + szam(x.m.e1rm) + '</span></div>' +
        '<div class="num" style="font-size:14px;color:#C9D0D6">' + x.e.s.map(function (s) { return szam(s[0]) + '×' + szam(s[1]) + (s[2] !== null && s[2] !== undefined ? ' @' + szam(s[2]) : ''); }).join(' · ') + '</div></div>';
    }).join('') + '</div></div>';
  return h;
}

/** Egysoros vonaldiagram (egy mutató, egy tengely), koppintásra kiírja a pont értékét. A deload edzések üres karikák. */
function fejlGrafikon(ed, m, mk) {
  var W = 340, H = 180, L = 36, R = 10, T = 12, B = 26, egys = FEJL_MUT.filter(function (x) { return x[0] === mk; })[0][2];
  var v = m.map(function (x) { return x[mk]; }), vn = v.filter(function (q, j) { return !ed[j].dl; }); if (!vn.length) vn = v;
  var mn = Math.min.apply(null, vn), mx = Math.max.apply(null, vn);
  v.forEach(function (q) { if (q < mn) mn = q; });
  if (mx === mn) { mx += 1; mn = Math.max(0, mn - 1); }
  var pad = (mx - mn) * 0.1; mn = Math.max(0, mn - pad); mx += pad;
  var x = function (i) { return ed.length === 1 ? L + (W - L - R) / 2 : L + i * (W - L - R) / (ed.length - 1); };
  var y = function (val) { return T + (1 - (val - mn) / (mx - mn)) * (H - T - B); };
  var g = '', i, tick = [mn, (mn + mx) / 2, mx];
  tick.forEach(function (t) { g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="#232931" stroke-width="1"/>' +
    '<text x="' + (L - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end" fill="#9AA3AB" font-size="10">' + Math.round(t).toLocaleString('hu-HU') + '</text>'; });
  var cimkek = ed.length <= 6 ? ed.map(function (e, j) { return j; }) : [0, Math.round((ed.length - 1) / 2), ed.length - 1];
  cimkek.forEach(function (j) { g += '<text x="' + x(j) + '" y="' + (H - 8) + '" text-anchor="' + (j === 0 && ed.length > 1 ? 'start' : j === ed.length - 1 && ed.length > 1 ? 'end' : 'middle') + '" fill="#9AA3AB" font-size="10">' + rovidDatum(ed[j].d).slice(3) + '</text>'; });
  var p = '', elso = true; for (i = 0; i < ed.length; i++) { if (ed[i].dl) continue; p += (elso ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(v[i]).toFixed(1); elso = false; }   // a deload pontok nincsenek a vonalban
  g += '<path d="' + p + '" fill="none" stroke="#C6F35C" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
  for (i = 0; i < ed.length; i++) {
    g += '<circle cx="' + x(i) + '" cy="' + y(v[i]) + '" r="4" fill="' + (ed[i].dl ? '#171B20' : '#C6F35C') + '" stroke="' + (ed[i].dl ? '#C6F35C' : '#171B20') + '" stroke-width="2"/>' +
      '<rect x="' + (x(i) - 12) + '" y="' + T + '" width="24" height="' + (H - T - B) + '" fill="transparent" onclick="fejlPont(' + i + ')"/>';
  }
  var sel = S.fejlPont !== undefined && S.fejlPont < ed.length ? S.fejlPont : ed.length - 1;
  g += '<line x1="' + x(sel) + '" x2="' + x(sel) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#9AA3AB" stroke-width="1" stroke-dasharray="3 3" pointer-events="none"/>';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(FEJL_MUT.filter(function (q) { return q[0] === mk; })[0][1]) + ' edzésenként">' + g + '</svg>' +
    '<div class="num" style="text-align:center;font-size:14px;padding-top:4px">' + rovidDatum(ed[sel].d) + ': <b>' + szam(v[sel]) + ' ' + egys + '</b>' +
    ' <span class="halv">(' + ed[sel].s.map(function (s) { return szam(s[0]) + '×' + szam(s[1]); }).join(', ') + ')</span></div>';
}
function fejlPont(i) { S.fejlPont = i; render(); }


// ------------------------------------------------------------------ E1: heti kalóriajavaslat és makrócél
function kcalKerek(x) { var n = Number(x); return x === null || x === undefined || x === '' || isNaN(n) || !n ? '–' : String(Math.round(n)); }
function celKcalSzamit(c, t) { t = t || { ch: 4.1, feh: 4.1, zsir: 9.1 }; return Math.round((c.ch || 0) * t.ch + (c.feh || 0) * t.feh + (c.zsir || 0) * t.zsir); }
function kaloriaBlokk(o) {
  var k = o.kaloria, c = o.cel, t = o.tenyezok;
  if (!k && !c) return '';
  var h = '<div class="blokk" id="kaloria-blokk"><div class="cimke">Kalória és makrócél</div><div class="doboz" style="display:flex;flex-direction:column;gap:12px">';
  if (k) {
    var cl = k.javaslat === null ? 'ta' : k.javaslat < 0 ? 'dn' : k.javaslat > 0 ? 'up' : 'ac';
    var szoveg = k.javaslat === null ? 'nincs elég mérés' : k.javaslat === 0 ? 'tartsd' : (k.javaslat > 0 ? '+' : '−') + Math.abs(k.javaslat) + ' kcal';
    h += '<div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><b>Heti javaslat</b><div class="halv">' +
      (k.delta === null ? 'két lezárt hét átlagsúlya kell hozzá' : 'súlyváltozás ' + (k.delta > 0 ? '+' : '') + szam(k.delta) + ' kg (' + rovidDatum(k.elozo).slice(3) + ' → ' + rovidDatum(k.het).slice(3) + ')') +
      '</div><div class="halv">határok: ' + szam(k.hatarGyors) + ' és ' + szam(k.hatarLassu) + ' kg/hét között tartsd</div></div>' +
      '<span class="chip ' + cl + '" style="font-size:15px">' + szoveg + '</span></div>';
    if (k.javaslat && c) {
      var dg = Math.round(k.javaslat / (t ? t.ch : 4.1));
      h += '<button class="gomb masod" onclick="celJavaslat(' + dg + ')">Alkalmazás: szénhidrát ' + (dg > 0 ? '+' : '−') + Math.abs(dg) + ' g</button>';
    }
  }
  if (c) {
    var szerk = S.celSzerk && S.celSzerk.het === o.het ? S.celSzerk : (S.celSzerk = { het: o.het, ch: c.ch, feh: c.feh, zsir: c.zsir });
    h += '<div><div style="display:flex;justify-content:space-between;align-items:baseline"><b>Napi makrócél</b><span class="num"><b>' + celKcalSzamit(szerk, t) + '</b> <span class="halv">kcal</span></span></div>' +
      '<div class="halv" style="margin-bottom:8px">ettől a héttől (' + rovidDatum(o.het).slice(3) + ') a negyedév végéig</div>' +
      '<div style="display:flex;flex-direction:column;gap:8px">' +
      [['ch', 'Szénhidrát'], ['feh', 'Fehérje'], ['zsir', 'Zsír']].map(function (m) {
        return '<div class="makrosor"><span>' + m[1] + ' <span class="halv">g</span></span>' +
          '<button aria-label="' + m[1] + ' csökkentése" onclick="celLep(\'' + m[0] + '\',-5)">−</button>' +
          '<input class="num" inputmode="numeric" value="' + szam(szerk[m[0]]) + '" onchange="celIr(\'' + m[0] + '\',this.value)" aria-label="' + m[1] + ' (g)">' +
          '<button aria-label="' + m[1] + ' növelése" onclick="celLep(\'' + m[0] + '\',5)">+</button></div>';
      }).join('') + '</div><div class="halv" id="cel-allapot" style="text-align:center;margin-top:6px">' + celAllapot() + '</div></div>';
  }
  return h + '</div></div>';
}
function celAllapot() {
  if (S.sor.some(function (o) { return o.a === 'cel'; })) return 'Mentve a telefonon, küldésre vár…';
  return S.celSzerk && S.celSzerk._mentve ? 'Mentve ✓' : 'A módosítás automatikusan mentődik.';
}
var celIdozito = null;
function celMent() {
  var c = S.celSzerk; c._mentve = true;
  if (S.ossz && S.ossz.cel) { S.ossz.cel.ch = c.ch; S.ossz.cel.feh = c.feh; S.ossz.cel.zsir = c.zsir; S.ossz.cel.kcal = celKcalSzamit(c, S.ossz.tenyezok); ment('ossz', S.ossz); }
  Object.keys(S.napi).forEach(function (d) { var n = S.napi[d]; if (d >= c.het && n && n.cel) { n.cel.ch = c.ch; n.cel.feh = c.feh; n.cel.zsir = c.zsir; n.cel.kcal = celKcalSzamit(c, n.tenyezok); } });
  ment('napi', S.napi);
  clearTimeout(celIdozito);
  celIdozito = setTimeout(function () {
    S.sor = S.sor.filter(function (o, i) { return o.a !== 'cel' || (i === 0 && S.szinkronban); });
    sorba({ a: 'cel', datum: c.het, ch: c.ch, feh: c.feh, zsir: c.zsir });
    var el = $('#cel-allapot'); if (el) el.textContent = celAllapot();
  }, 800);
}
function celLep(k, d) { var c = S.celSzerk; c[k] = Math.max(0, Math.round((Number(c[k]) || 0) + d)); celMent(); render(); }
function celIr(k, v) { var x = Number(String(v).replace(',', '.')); if (isNaN(x) || x < 0) { hibaUzenet('nem szám: ' + v); return; } S.celSzerk[k] = Math.round(x); celMent(); if (!szerkesztes()) render(); }
function celJavaslat(dg) { var c = S.celSzerk; if (!c) return; c.ch = Math.max(0, Math.round(c.ch + dg)); celMent(); render(); }

// ------------------------------------------------------------------ E3: hosszú távú trendek, gyakorlat-értékelés
function e3Linkek() {
  return '<div class="blokk"><button class="doboz gombreset" style="width:100%;display:flex;align-items:center;gap:12px" onclick="location.hash=\'#/heti\'"><span style="flex:1;text-align:left"><b>Heti jelentés és naptár</b><div class="halv">rekordok, edzések hétről hétre, hőtérkép ›</div></span></button></div>' +
    '<div class="blokk" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
    '<button class="doboz gombreset" onclick="location.hash=\'#/trendek\'"><b>Hosszú távú trendek</b><div class="halv">súly, kalória, lépés, volumen ›</div></button>' +
    '<button class="doboz gombreset" onclick="location.hash=\'#/ertekeles\'"><b>Gyakorlat-értékelések</b><div class="halv">Infó értékelések összesítve ›</div></button></div>';
}
function e3Betolt(a, kulcs, kenyszer) {
  if (!S.cfg.key || e3Betolt[kulcs] || (!kenyszer && Date.now() - (betoltve[kulcs] || 0) < 300000 && S[kulcs])) return;
  e3Betolt[kulcs] = true; betoltve[kulcs] = Date.now();
  apiGet(a).then(function (r) {
    e3Betolt[kulcs] = false;
    if (r.ok) { S[kulcs] = r[a]; ment(kulcs, S[kulcs]); if (asztNezet() || location.hash.indexOf('#/' + a) === 0) render(); } else hibaUzenet(r.hiba);
  }).catch(function () { e3Betolt[kulcs] = false; });
}

var TREND_MUT = [['suly', 'Testsúly', 'kg', 2], ['kcal', 'Kalória', 'kcal', 0], ['lepes', 'Lépés', 'lépés', 0], ['vol', 'Volumen', 'kg × ism.', 0], ['edzes', 'Edzésnap', 'nap', 0]];
function nezetTrendek() {
  e3Betolt('trendek', 'trendek');
  var h = fejlec('Hosszú távú trendek', 'Heti átlagok', '#/haladas');
  if (!S.trendek) return h + '<div class="ures">Betöltés…</div>';
  var tav = S.trendTav || 12, mk = S.trendMut || 'suly', m = TREND_MUT.filter(function (x) { return x[0] === mk; })[0];
  var l = tav ? S.trendek.slice(-tav) : S.trendek.slice();
  h += '<div class="blokk"><div class="szeg" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:8px">' + [[12, '12 hét'], [26, '26 hét'], [0, 'Összes']].map(function (x) {
      return '<button aria-pressed="' + (x[0] === tav) + '" onclick="S.trendTav=' + x[0] + ';S.trendPont=undefined;render()">' + x[1] + '</button>'; }).join('') + '</div>' +
    '<div class="szeg" style="grid-template-columns:repeat(5,minmax(0,1fr));margin-bottom:10px">' + TREND_MUT.map(function (x) {
      return '<button aria-pressed="' + (x[0] === mk) + '" onclick="S.trendMut=\'' + x[0] + '\';S.trendPont=undefined;render()" style="font-size:12px;padding:0 2px">' + x[1] + '</button>'; }).join('') + '</div>';
  var pont = l.map(function (x, i) { return { i: i, d: x.het, v: x[mk], dl: x.deload }; }).filter(function (p) { return p.v !== null && p.v !== undefined && !(mk !== 'suly' && mk !== 'kcal' && mk !== 'lepes' ? false : false); });
  if (mk === 'vol' || mk === 'edzes') pont = pont.filter(function (p) { return p.v > 0; });
  h += '<div class="doboz" style="padding:12px 8px 8px">' + (pont.length ? trendGrafikon(pont, m) : '<div class="halv" style="text-align:center;padding:20px">Ebben az időszakban nincs adat.</div>') + '</div>';
  if (pont.length >= 2) {
    var elso = pont[0].v, ut = pont[pont.length - 1].v, d = Math.round((ut - elso) * Math.pow(10, m[3])) / Math.pow(10, m[3]);
    h += '<div class="halv" style="text-align:center;margin-top:6px">Változás az időszakban: <b class="num" style="color:var(--tx)">' + (d > 0 ? '+' : d < 0 ? '−' : '') + szam(Math.abs(d)) + ' ' + m[2] + '</b>' +
      ' (' + rovidDatum(pont[0].d).slice(3) + ' → ' + rovidDatum(pont[pont.length - 1].d).slice(3) + ')</div>';
  }
  h += '</div><div class="blokk"><div class="cimke">Hetek (legújabb elöl)</div><div class="doboz" style="padding:8px 10px;overflow-x:auto">' +
    '<table class="trendtabla num"><tr><th>Hét</th><th>Súly</th><th>Δ</th><th>kcal</th><th>Lépés</th><th>Edzés</th><th>Volumen</th></tr>' +
    l.map(function (x, i) { var e = i ? l[i - 1] : null, ds = e && e.suly !== null && x.suly !== null ? Math.round((x.suly - e.suly) * 100) / 100 : null; return { x: x, ds: ds }; }).reverse().map(function (o) {
      var x = o.x;
      return '<tr><td>' + rovidDatum(x.het).slice(3) + (x.deload ? ' <span class="halv">dl</span>' : '') + '</td><td>' + (x.suly === null ? '–' : szam(x.suly)) + '</td>' +
        '<td class="' + (o.ds === null ? '' : o.ds < 0 ? 'dnt' : o.ds > 0 ? 'upt' : '') + '">' + (o.ds === null ? '' : (o.ds > 0 ? '+' : '') + szam(o.ds)) + '</td>' +
        '<td>' + kcalKerek(x.kcal) + '</td><td>' + (x.lepes ? Math.round(x.lepes / 100) / 10 + 'e' : '–') + '</td><td>' + (x.edzes || '–') + '</td><td>' + (x.vol ? Math.round(x.vol / 100) / 10 + 'k' : '–') + '</td></tr>';
    }).join('') + '</table></div><div class="halv" style="margin-top:6px">Lépés ezerben (e), volumen ezer kg×ism.-ben (k); dl = deload hét.</div></div>';
  return h;
}
/** Egy mutató vonaldiagramja (egy tengely), koppintásra kiírja a hét értékét. */
function trendGrafikon(p, m) {
  var W = 340, H = 180, L = 40, R = 10, T = 12, B = 26;
  var v = p.map(function (q) { return q.v; }), mn = Math.min.apply(null, v), mx = Math.max.apply(null, v);
  if (mx === mn) { mx += 1; mn = Math.max(0, mn - 1); }
  var pad = (mx - mn) * 0.12; mn = Math.max(0, mn - pad); mx += pad;
  var x = function (i) { return p.length === 1 ? L + (W - L - R) / 2 : L + i * (W - L - R) / (p.length - 1); };
  var y = function (val) { return T + (1 - (val - mn) / (mx - mn)) * (H - T - B); };
  var g = '', fmt = function (t) { return m[3] ? szam(Math.round(t * 10) / 10) : Math.round(t).toLocaleString('hu-HU'); };
  [mn, (mn + mx) / 2, mx].forEach(function (t) { g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="#232931"/>' +
    '<text x="' + (L - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end" fill="#9AA3AB" font-size="10">' + fmt(t) + '</text>'; });
  var ck = p.length <= 6 ? p.map(function (q, j) { return j; }) : [0, Math.round((p.length - 1) / 2), p.length - 1];
  ck.forEach(function (j) { g += '<text x="' + x(j) + '" y="' + (H - 8) + '" text-anchor="' + (p.length > 1 && j === 0 ? 'start' : p.length > 1 && j === p.length - 1 ? 'end' : 'middle') + '" fill="#9AA3AB" font-size="10">' + rovidDatum(p[j].d).slice(3) + '</text>'; });
  var d = ''; p.forEach(function (q, j) { d += (j ? 'L' : 'M') + x(j).toFixed(1) + ' ' + y(q.v).toFixed(1); });
  g += '<path d="' + d + '" fill="none" stroke="#C6F35C" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>';
  p.forEach(function (q, j) {
    g += '<circle cx="' + x(j) + '" cy="' + y(q.v) + '" r="' + (p.length > 30 ? 2.5 : 4) + '" fill="' + (q.dl ? '#171B20' : '#C6F35C') + '" stroke="' + (q.dl ? '#C6F35C' : '#171B20') + '" stroke-width="2"/>' +
      '<rect x="' + (x(j) - Math.max(6, (W - L - R) / p.length / 2)) + '" y="' + T + '" width="' + Math.max(12, (W - L - R) / p.length) + '" height="' + (H - T - B) + '" fill="transparent" onclick="S.trendPont=' + j + ';render()"/>';
  });
  var sel = S.trendPont !== undefined && S.trendPont < p.length ? S.trendPont : p.length - 1;
  g += '<line x1="' + x(sel) + '" x2="' + x(sel) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#9AA3AB" stroke-dasharray="3 3" pointer-events="none"/>';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(m[1]) + ' hetente">' + g + '</svg>' +
    '<div class="num" style="text-align:center;font-size:14px;padding-top:4px">' + rovidDatum(p[sel].d).slice(3) + ' hete: <b>' + fmt(p[sel].v) + ' ' + m[2] + '</b>' + (p[sel].dl ? ' <span class="halv">(deload)</span>' : '') + '</div>';
}

function nezetErtekeles() {
  e3Betolt('ertekeles', 'ertekeles');
  var h = fejlec('Gyakorlat-értékelések', 'Infó értékelések hetenként összesítve', '#/haladas');
  var e = S.ertekeles; if (!e) return h + '<div class="ures">Betöltés…</div>';
  var sz = S.ertSzuro || 'mind';
  var l = e.gyakorlatok.filter(function (g) { return sz === 'mind' || (sz === 'terv' && g.tervben) || (sz === 'rossz' && g.osszkep === 'inkább rossz'); });
  l.sort(function (a, b) { return (b.tervben - a.tervben) || a.nev.localeCompare(b.nev, 'hu'); });
  h += '<div class="szeg" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:8px 0 10px">' + [['mind', 'Mind'], ['terv', 'Tervben'], ['rossz', 'Inkább rossz']].map(function (x) {
    return '<button aria-pressed="' + (x[0] === sz) + '" onclick="S.ertSzuro=\'' + x[0] + '\';render()">' + x[1] + '</button>'; }).join('') + '</div>';
  var szin = function (x) { return e.poz.indexOf(x) >= 0 ? 'up' : e.neg.indexOf(x) >= 0 ? 'dn' : 'ta'; };
  h += '<div class="lista">' + (l.length ? l.map(function (g) {
    var ok = g.osszkep === 'inkább jó' ? 'up' : g.osszkep === 'inkább rossz' ? 'dn' : 'ta';
    var db = e.lista.filter(function (x) { return g.cnt[x]; });
    var osszes = db.reduce(function (s, x) { return s + g.cnt[x]; }, 0);
    return '<div class="doboz"><div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1;min-width:0"><b>' + esc(g.nev) + '</b>' +
      '<div class="halv">' + (g.tervben ? 'tervben' : 'nincs a tervben') + ' · ' + g.db + ' értékelt hét' + (g.ut ? ' · utolsó: ' + esc(g.ut) + ' (' + rovidDatum(g.utHet).slice(3) + ')' : '') + '</div>' +
      (g.most ? '<div class="halv">e heti Infó: <b style="color:var(--tx)">' + esc(g.most) + '</b></div>' : '') + '</div>' +
      '<span class="chip ' + ok + '" style="flex:none">' + esc(g.osszkep) + '</span></div>' +
      (osszes ? '<div class="ertsav">' + db.map(function (x) { return '<i class="' + szin(x) + '" style="flex:' + g.cnt[x] + '"></i>'; }).join('') + '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">' + db.map(function (x) { return '<span class="chip ' + szin(x) + '">' + esc(x) + ' ' + g.cnt[x] + '</span>'; }).join('') + '</div>' : '') + '</div>';
  }).join('') : '<div class="ures">Nincs ilyen gyakorlat.</div>') + '</div>';
  h += '<div class="halv" style="padding:6px 4px 12px">Összkép: jó gyakorlat + kedvenc szemben a nehéz a teremben + fájdalom + rossz gép értékelésekkel (mint a táblázat összesítője). Az értékelések hétváltáskor kerülnek a naplóba.</div>';
  return h;
}


// ------------------------------------------------------------------ E6: izomcsoportok
/** Egy gyakorlat izomcsoportja és színe: a heti adatból (Api 2.5), különben a betöltött tervkatalógusból. */
function gyIzom(g) {
  if (g && g.izom) return { izom: g.izom, szin: g.szin };
  var k = g && katalogusElem(g.nev); if (k) return { izom: k.izom, szin: k.szin };
  var x = null; napok().some(function (n) { return n.gyakorlatok.some(function (y) { if (y.nev === g.nev && y.izom) { x = y; return true; } }); });
  return x ? { izom: x.izom, szin: x.szin } : { izom: '', szin: '' };
}
function savCfg() { return S.sorSav || (S.sorSav = tolt('sorSav', { min: 10, max: 20 })); }
function izomSorozatok() {
  var cs = {};
  napok().forEach(function (n) { n.gyakorlatok.forEach(function (g) {
    var iz = gyIzom(g), k = iz.izom || 'Egyéb', o = cs[k] || (cs[k] = { izom: k, szin: izomSzin(iz.izom, iz.szin), terv: 0, kesz: 0, gy: {} });
    var t = g.sorozatok.length, d = g.sorozatok.filter(function (s) { return s.eredmeny.ism !== null && s.eredmeny.ism > 0; }).length;
    o.terv += t; o.kesz += d;
    var e = o.gy[g.nev] || (o.gy[g.nev] = { terv: 0, kesz: 0 }); e.terv += t; e.kesz += d;
  }); });
  return Object.keys(cs).map(function (k) { return cs[k]; }).sort(function (a, b) { return b.terv - a.terv; });
}
function izomBlokk() {
  if (!S.het || !napok().length) return '';
  var l = izomSorozatok(), c = savCfg(); if (!l.length) return '';
  var skala = Math.max(c.max + 5, Math.max.apply(null, l.map(function (x) { return x.terv; })));
  var px = function (v) { return Math.min(100, v / skala * 100); };
  return '<div class="blokk"><div class="cimke">Heti sorozatszám izomcsoportonként – ajánlott ' + c.min + '–' + c.max + '</div><div class="doboz" style="display:flex;flex-direction:column;gap:10px">' +
    izomTerkep(230) + izomJelmagy() +
    l.map(function (x) {
      var allapot = x.terv < c.min ? 'keves' : x.terv > c.max ? 'sok' : 'jo', nyit = S.izomNyit === x.izom;
      return '<button class="gombreset izomsor" onclick="S.izomNyit=' + (nyit ? 'null' : '\'' + esc(x.izom) + '\'') + ';render()">' +
        '<div style="display:flex;align-items:center;gap:8px"><i class="potty" style="background:' + x.szin + '"></i><b style="flex:1">' + esc(x.izom) + '</b>' +
        '<span class="num"><b>' + x.kesz + '</b> <span class="halv">/ ' + x.terv + ' sor.</span></span>' +
        '<span class="chip ' + (allapot === 'jo' ? 'up' : allapot === 'sok' ? 'dn' : 'ta') + '">' + (allapot === 'jo' ? 'sávban' : allapot === 'sok' ? 'sok' : 'kevés') + '</span></div>' +
        '<div class="izomsav"><span class="ajanlott" style="left:' + px(c.min) + '%;width:' + (px(c.max) - px(c.min)) + '%"></span>' +
        '<span class="terv" style="width:' + px(x.terv) + '%;background:' + x.szin + '"></span><span class="kesz" style="width:' + px(x.kesz) + '%;background:' + x.szin + '"></span></div>' +
        (nyit ? '<div class="halv" style="margin-top:6px;display:flex;flex-direction:column;gap:2px">' + Object.keys(x.gy).map(function (n) {
          return '<span>' + esc(n) + ': ' + x.gy[n].kesz + ' / ' + x.gy[n].terv + '</span>'; }).join('') + '</div>' : '') + '</button>';
    }).join('') + '<div class="halv">Halvány sáv: tervezett, telt sáv: elvégzett; a keret az ajánlott tartomány. Koppints a gyakorlatokért.</div></div></div>';
}
function savBeallitas() {
  var c = savCfg();
  return '<div class="blokk"><div class="cimke">Heti sorozatszám – ajánlott sáv (ezen a telefonon)</div><div class="doboz" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
    '<div class="mezo" style="margin:0"><label for="sv-min">Minimum</label><input id="sv-min" class="num" inputmode="numeric" value="' + c.min + '" onchange="savAllit(\'min\',this.value)"></div>' +
    '<div class="mezo" style="margin:0"><label for="sv-max">Maximum</label><input id="sv-max" class="num" inputmode="numeric" value="' + c.max + '" onchange="savAllit(\'max\',this.value)"></div></div></div>';
}
function savAllit(k, v) { var n = Math.round(Number(v)), c = savCfg(); if (!(n >= 0 && n <= 60)) { hibaUzenet('0–60 közötti szám'); return; } c[k] = n; if (c.min > c.max) { var t = c.min; c.min = c.max; c.max = t; } ment('sorSav', c); if (!szerkesztes()) render(); }

function nezetHaladas() {
  osszBetolt(); tortenetBetolt();
  var o = S.ossz, h = fejlec('Heti összegzés', S.het ? programSzoveg() + ' · ' + (S.het.het || '').slice(5).replace('-', '.') + '. hét' : '');
  h += programSav();
  if (!o) return h + '<div class="ures">Betöltés…</div>';
  var tr = o.trend || [], most = tr[tr.length - 1] || {}, elozo = tr[tr.length - 2] || {};
  var kul = function (a, b, egys, jobbLe) { if (a === null || b === null || a === undefined || b === undefined) return '<span class="halv">nincs összevetés</span>';
    var k = Math.round((a - b) * 10) / 10, jo = jobbLe ? k < 0 : k > 0, cl = k === 0 ? 'ta' : jo ? 'up' : 'dn';
    return '<span class="chip ' + cl + '">' + (k < 0 ? '▼ ' : k > 0 ? '▲ ' : '= ') + szam(Math.abs(k)) + egys + ' az előző héthez</span>'; };
  var vm = o.volumen || {}, vsz = vm.elozo ? Math.round((vm.most / vm.elozo - 1) * 100) : null;
  h += '<div class="csempek">' +
    '<div class="csempe"><span class="halv">Testsúly átlag</span><b class="num">' + (most.suly === null || most.suly === undefined ? '–' : szam(most.suly) + ' kg') + '</b>' + kul(most.suly, elozo.suly, ' kg', true) + '</div>' +
    '<div class="csempe"><span class="halv">Kalória átlag</span><b class="num">' + (most.kcal ? Math.round(most.kcal) : '–') + '</b><span class="halv">cél ' + kcalKerek((o.cel && o.cel.kcal) || o.celKcal) + ' kcal</span></div>' +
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
  h += e3Linkek();
  h += izomBlokk();
  h += kaloriaBlokk(o);
  h += prBlokk();
  h += '<div class="blokk"><div class="cimke">Napok összesítője (kg × ism.: tény / cél)</div><div class="doboz" style="display:flex;flex-direction:column;gap:6px">' +
    (o.napiOsszesitok || []).map(function (x) { var q = x.o || {};
      return '<div style="display:flex;gap:8px;align-items:center"><span style="flex:1">' + esc(x.cim) + '</span><span class="num">' + (q.tenyKg || '–') + ' / ' + (q.celKg || '–') + '</span>' +
        '<span class="ny ' + (q.jel === '▲' ? 'up' : q.jel === '▼' ? 'dn' : '') + '" style="width:16px;font-weight:700">' + esc(q.jel || '') + '</span></div>'; }).join('') + '</div></div>';
  h += '<div class="blokk"><div class="cimke">E heti változások (a kód döntései a hét elején)</div><div class="doboz" style="display:flex;flex-direction:column;gap:6px">' +
    (o.valtozasok || []).map(function (v) { return '<div style="display:flex;gap:8px;align-items:center" onclick="location.hash=\'#/fejlodes/' + encodeURIComponent(v.nev) + '\'"><span style="flex:1;text-decoration:underline;text-decoration-color:#3A424C">' + esc(v.nev) + '</span><span class="chip ' + cimkeOsztaly(v.cimke) + '">' + esc(cimkeRovid(v.cimke)) + '</span></div>'; }).join('') + '</div></div>';
  h += gyakorlatLista();
  h += '<div class="also"><div id="h-ered" class="doboz" hidden></div><button class="gomb" onclick="kovetkezoHet()">Következő hét indítása</button>' +
    '<div class="halv" style="text-align:center">Lezárja a hetet: az eredmények a Naplóba kerülnek, és a kód kiszámolja a jövő heti célokat.</div></div>';
  return h;
}

// ------------------------------------------------------------------ útvonal, kirajzolás
// ------------------------------------------------------------------ ASZTALI DASHBOARD (D1: keret, Áttekintés, Program és naptár)
var ASZT_MQ = window.matchMedia ? window.matchMedia('(min-width: 1100px)') : null;
function asztali() { return !!(ASZT_MQ && ASZT_MQ.matches); }
function asztNezet() { return asztali() && (/^#\/(attekintes|program|haladas|heti)/.test(location.hash) || !location.hash); }
if (ASZT_MQ) { var mqv = function () { document.body.classList.toggle('asztali', asztali()); render(); };
  if (ASZT_MQ.addEventListener) ASZT_MQ.addEventListener('change', mqv); else if (ASZT_MQ.addListener) ASZT_MQ.addListener(mqv); }

function datumStr(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function datumBol(s) { return new Date(s + 'T12:00:00'); }
function hetfoje(s) { var d = datumBol(s), w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return datumStr(d); }
function honapNap(s) { var d = datumBol(s); return (d.getMonth() + 1) + '.' + String(d.getDate()).padStart(2, '0') + '.'; }

function hetNapiBetolt(hetfo, kenyszer) {
  var k = 'hn:' + hetfo;
  if (!S.cfg.key || hetNapiBetolt[k] || (!kenyszer && Date.now() - (betoltve[k] || 0) < 120000 && S.hetNapi && S.hetNapi[hetfo])) return;
  hetNapiBetolt[k] = true; betoltve[k] = Date.now();
  apiGet('hetNapi', { datum: hetfo }).then(function (r) {
    hetNapiBetolt[k] = false;
    if (r.ok) { S.hetNapi = S.hetNapi || {}; S.hetNapi[hetfo] = r.hetNapi; ment('hetNapi', S.hetNapi); if (asztNezet()) render(); }
  }).catch(function () { hetNapiBetolt[k] = false; });
}

/** Program: hét, hossz, kezdet, vég (Api 2.3+), deload-gyakoriság a Beállításokból. */
function programAdat() {
  var p = (S.het && S.het.program) || {}, gyak = 6;
  (S.beall || []).forEach(function (b) { if (b.kulcs === 'DELOAD_GYAK' && Number(b.ertek) > 0) gyak = Number(b.ertek); });
  return { het: p.het || null, hossz: p.hossz || 12, kezdet: p.kezdet || '', veg: p.veg || '', gyak: gyak };
}
function deloadE(het, gyak) { return gyak > 0 && het > 0 && het % gyak === 0; }

function apanel(cim, jobb, belso, stilus) {
  return '<section class="apanel" style="' + (stilus || '') + '"><div class="apanel-fej"><h2>' + esc(cim) + '</h2>' + (jobb || '') + '</div>' + belso + '</section>';
}
function afej(kis, fo, halvany, gomb) {
  return '<header class="afej"><div style="flex:1 1 420px;min-width:0"><div class="halv">' + esc(kis) + '</div>' +
    '<h1>' + esc(fo) + (halvany ? ' <span class="afej-h">' + esc(halvany) + '</span>' : '') + '</h1></div>' + (gomb || '') +
    '<button id="szinkron" class="szinkron" onclick="szinkron();frissit(true)" aria-label="Szinkron állapota"></button></header>' +
    '<div id="hibasav" class="halv hiba" hidden></div>';
}
function aProgramSav(pa, kicsi) {
  var h = '<div class="psav" style="grid-template-columns:repeat(' + pa.hossz + ',minmax(0,1fr))">';
  for (var i = 1; i <= pa.hossz; i++) {
    var dl = deloadE(i, pa.gyak), most = i === pa.het, kesz = pa.het && i < pa.het, d = '';
    if (pa.kezdet) { var x = datumBol(pa.kezdet); x.setDate(x.getDate() + 7 * (i - 1)); d = honapNap(datumStr(x)); }
    h += '<div class="psav-het' + (dl ? ' dl' : '') + (kesz ? ' kesz' : '') + (most ? ' most' : '') + '" title="' + i + '. hét' + (d ? ' · ' + d : '') + (dl ? ' · deload' : '') + '">' +
      '<i></i><span class="num">' + i + '</span>' + (kicsi ? '' : '<small class="num">' + d + '</small>') + '</div>';
  }
  return h + '</div><div class="psav-jel halv"><span><i class="kesz"></i> lezárt hét</span><span><i class="most"></i> mostani hét</span><span><i class="dl"></i> deload</span>' +
    (pa.veg ? '<span>vége: ' + esc(pa.veg.replace(/-/g, '.')) + '.</span>' : '') + '</div>';
}
function vonal(ertekek, w, h, pad) {
  var v = ertekek.filter(function (x) { return x !== null && x !== undefined; }); if (v.length < 2) return '';
  var mn = Math.min.apply(null, v), mx = Math.max.apply(null, v); if (mx === mn) { mx += 1; mn -= 1; }
  var n = ertekek.length, p = '', elso = true;
  ertekek.forEach(function (x, i) { if (x === null || x === undefined) return;
    var xx = pad + i * (w - 2 * pad) / Math.max(1, n - 1), yy = pad + (1 - (x - mn) / (mx - mn)) * (h - 2 * pad);
    p += (elso ? 'M' : 'L') + xx.toFixed(1) + ' ' + yy.toFixed(1); elso = false; });
  return p;
}

// --- izomtérkép: régiók → izomcsoport-nevek (Katalógus) mintái
var TEST_REGIOK = [
  ['vall', /váll/], ['mell', /mell/], ['bicepsz', /bicepsz|alkar|kar$/], ['tricepsz', /tricepsz/], ['has', /has|törzs/],
  ['comb', /comb(?!.*hátsó)|láb|quad/], ['combhatso', /hátsó|hamstring/], ['far', /far/], ['vadli', /vádli/], ['hat', /hát(?!só)|lat/]];
function regioSorozat() {
  var m = {}; TEST_REGIOK.forEach(function (r) { m[r[0]] = 0; });
  izomSorozatok().forEach(function (x) { var n = String(x.izom || '').toLowerCase();
    TEST_REGIOK.some(function (r) { if (r[1].test(n)) { m[r[0]] += x.terv; return true; } }); });
  return m;
}
function izomSzinSav(t) { var c = savCfg(); return !t ? '#2C3847' : t < c.min ? '#4C6684' : t <= (c.min + c.max) / 2 ? '#7FA6CB' : t <= c.max ? '#BFDBF3' : '#F2A68A'; }
var TEST_IZOM = { chest: 'mell', deltoids: 'vall', biceps: 'bicepsz', forearm: 'bicepsz', triceps: 'tricepsz', abs: 'has', obliques: 'has', quadriceps: 'comb', adductors: 'comb',
  calves: 'vadli', trapezius: 'hat', 'upper-back': 'hat', 'lower-back': 'hat', gluteal: 'far', hamstring: 'combhatso' };
var TEST_NEV = { mell: 'Mell', vall: 'Váll', bicepsz: 'Bicepsz / alkar', tricepsz: 'Tricepsz', has: 'Has', comb: 'Comb (elülső)', combhatso: 'Comb (hátsó)', far: 'Farizom', vadli: 'Vádli', hat: 'Hát' };
/** Anatómiai izomtérkép elölről és hátulról; az izmok a heti tervezett sorozatszám szerint színeződnek (az ajánlott sávhoz mérve). */
function izomTerkep(mag) {
  if (typeof TEST_ADAT === 'undefined') return '';
  var r = regioSorozat(), h = mag || 270, w = Math.round(h / 2);
  var rajz = function (lista, oldal) {
    return lista.map(function (x) { var k = TEST_IZOM[x.s];
      return '<path d="' + x.d + '" fill="' + (k ? izomSzinSav(r[k]) : '#1A2431') + '"' + (k ? '><title>' + TEST_NEV[k] + ': ' + r[k] + ' sorozat</title></path>' : '/>'); }).join('') +
      '<path d="' + TEST_ADAT.korvonal[oldal] + '" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.2" vector-effect="non-scaling-stroke"/>';
  };
  var svg = function (lista, oldal, vb, felirat) {
    return '<figure class="testab"><svg viewBox="' + vb + '" width="' + w + '" height="' + h + '" role="img" aria-label="Izomtérkép ' + felirat + '">' +
      '<g stroke="#0F1822" stroke-width="1.4" vector-effect="non-scaling-stroke" stroke-linejoin="round">' + rajz(lista, oldal) + '</g></svg><figcaption>' + felirat + '</figcaption></figure>';
  };
  return '<div class="testter">' + svg(TEST_ADAT.elo, 'elo', '0 0 724 1448', 'elöl') + svg(TEST_ADAT.hatso, 'hatso', '724 0 724 1448', 'hátul') + '</div>';
}
function izomJelmagy() {
  var c = savCfg();
  return '<div class="hojel" style="justify-content:center"><i style="background:#2C3847"></i><span>nincs</span><i style="background:#4C6684"></i><span>' + c.min + ' alatt</span><i style="background:#7FA6CB"></i><i style="background:#BFDBF3"></i><span>sávban</span><i style="background:#F2A68A"></i><span>' + c.max + ' felett</span></div>';
}

function nezetAttekintes() {
  osszBetolt(); tortenetBetolt(); beallBetolt(); e3Betolt('trendek', 'trendek');
  var het = S.het, o = S.ossz, pa = programAdat(), mai = ma(), hf = hetfoje(mai);
  hetNapiBetolt(hf);
  if (!het) return afej('Áttekintés', 'Betöltés…') + '<div class="ures">Betöltés…</div>';
  var np = napok(), kesz = np.filter(function (n) { return n.gyakorlatok.length && n.gyakorlatok.every(gyKesz); }).length;
  var k = o && o.kaloria, mondat = !k || k.javaslat === null ? '' : k.javaslat === 0 ? 'A súly a tervezett ütemben változik.' :
    k.javaslat < 0 ? 'A fogyás lassult: −' + Math.abs(k.javaslat) + ' kcal javasolt.' : 'Túl gyors a fogyás: +' + k.javaslat + ' kcal javasolt.';
  var dd = datumBol(mai);
  var h = afej('Áttekintés · ' + NAPNEV[dd.getDay()] + ', ' + honapNap(mai) + (pa.het ? ' · programhét ' + pa.het + ' / ' + pa.hossz : ''),
    'A hét ' + kesz + ' / ' + np.length + ' edzése kész.', mondat, '<a class="agomb" href="#/ma">Mai edzés ▶</a>');
  // mutatók
  var tr = (o && o.trend) || [], most = tr[4] || {}, elozo = tr[3] || {}, cel = (o && o.cel) || {};
  var hn = S.hetNapi && S.hetNapi[hf], vol = o && o.volumen;
  var kpi = function (nev, ertek, al, szin) { return '<div class="akpi"><span class="halv">' + esc(nev) + '</span><b class="num">' + esc(ertek) + '</b><span style="color:' + (szin || 'var(--mu)') + '">' + esc(al) + '</span></div>'; };
  var ds = most.suly !== null && most.suly !== undefined && elozo.suly ? Math.round((most.suly - elozo.suly) * 10) / 10 : null;
  h += '<div class="akpik">' +
    kpi('Testsúly (heti átlag)', most.suly ? szam(most.suly) + ' kg' : '–', ds === null ? 'nincs előző heti adat' : (ds <= 0 ? '▼ ' : '▲ ') + szam(Math.abs(ds)) + ' kg az előző héthez', ds !== null && ds <= 0 ? 'var(--up)' : 'var(--mu)') +
    kpi('Kalória (átlag)', most.kcal ? kcalKerek(most.kcal) : '–', 'cél ' + kcalKerek(cel.kcal) + ' kcal') +
    kpi('Edzések', kesz + ' / ' + np.length, np.map(function (n) { return n.cim.split(/\s*[–-]\s*/)[0] + (n.gyakorlatok.every(gyKesz) ? ' ✓' : ''); }).join(' · ')) +
    kpi('Heti volumen', vol ? Math.round(vol.most).toLocaleString('hu-HU') + ' kg' : '–', vol && vol.elozo ? 'előző hét ' + Math.round(vol.elozo).toLocaleString('hu-HU') + ' kg' : '') +
    kpi('Lépés (átlag)', most.lepes ? Math.round(most.lepes).toLocaleString('hu-HU') : '–', cel.lepes ? 'cél ' + Number(cel.lepes).toLocaleString('hu-HU') : '') + '</div>';
  // program + napok
  var napKartya = np.map(function (n, ni) {
    var db = n.gyakorlatok.length, kk = n.gyakorlatok.filter(gyKesz).length, td = tenyDatum(n);
    var all = db && kk === db ? 'kész' + (td ? ' · ' + rovidDatum(td).slice(3) : '') : kk ? 'folyamatban · ' + kk + ' / ' + db : (n.allapot || 'tervezett');
    return '<a class="anap' + (kk && kk < db ? ' akt' : '') + '" href="#/ma" onclick="S.nap=' + ni + '"><div style="display:flex;align-items:center;gap:8px"><b style="font-size:18px">' +
      esc(n.cim.split(/\s*[–-]\s*/)[0]) + '</b><span class="halv" style="flex:1;font-size:12px">' + esc(n.cim.split(/\s*[–-]\s*/).slice(1).join(' – ')) + '</span></div>' +
      '<span style="font-size:12px;color:' + (db && kk === db ? 'var(--up)' : kk ? 'var(--ac)' : 'var(--mu)') + '">' + esc(all) + '</span>' +
      '<div class="progsav"><i style="width:' + (db ? Math.round(kk / db * 100) : 0) + '%"></i></div></a>';
  }).join('');
  var g = '<div class="agrid3">';
  g += apanel('A program · ' + pa.hossz + ' hét', '<a href="#/program" style="font-size:13px">Naptár ›</a>',
    aProgramSav(pa, true) + '<div class="agrid4">' + napKartya + '</div>', 'grid-column:span 2');
  // testsúly 12 hét
  var tw = (S.trendek || []).slice(-12).map(function (x) { return x.suly; });
  if (tw.filter(function (x) { return x; }).length < 2) tw = tr.map(function (x) { return x.suly; });
  var tv = tw.filter(function (x) { return x; }), tvalt = tv.length > 1 ? Math.round((tv[tv.length - 1] - tv[0]) * 10) / 10 : null;
  g += apanel('Testsúly', '<span class="halv" style="font-size:12px">' + tw.length + ' hét · heti átlag</span>',
    '<b class="num" style="font-size:30px;font-weight:600">' + (tv.length ? szam(tv[tv.length - 1]) : '–') + ' <small class="halv" style="font-size:14px">kg</small></b>' +
    '<svg viewBox="0 0 300 110" width="100%" role="img" aria-label="Testsúly heti átlaga"><path d="' + vonal(tw, 300, 110, 8) + '" fill="none" stroke="#A9CBEA" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/></svg>' +
    '<div class="halv" style="font-size:12px">' + (tvalt === null ? '' : 'Változás: <b style="color:' + (tvalt <= 0 ? 'var(--up)' : 'var(--dn)') + '">' + (tvalt > 0 ? '+' : '') + szam(tvalt) + ' kg</b>') + '</div>');
  // fő gyakorlatok 1RM
  var tl = tortLista() || [];
  var fo = PR_GYAK.map(function (p) {
    var t = tl.filter(function (x) { return p[1].test(x.nev.toLowerCase().trim()); })[0];
    if (!t) return '<div class="a1rm"><div><b>' + esc(p[0]) + '</b><div class="halv" style="font-size:11px">nincs adat</div></div><span></span><span></span></div>';
    var ed = t.edzesek.filter(function (e) { return !e.dl; }).slice(-10), v = ed.map(function (e) { return edzesMutato(e).e1rm; }), pr = prSzamit(t);
    var d = v.length > 1 ? Math.round((v[v.length - 1] - v[0]) * 10) / 10 : null;
    return '<a class="a1rm" href="#/fejlodes/' + encodeURIComponent(t.nev) + '"><div><b>' + esc(p[0]) + '</b><div class="halv" style="font-size:11px">' +
      (pr ? 'PR ' + szam(pr.s[0]) + ' kg' + (pr.tipus ? ' · 1 ism.' : ' × ' + szam(pr.s[1])) : '') + '</div></div>' +
      '<svg viewBox="0 0 400 36" width="100%" height="36" preserveAspectRatio="none" aria-hidden="true"><path d="' + vonal(v, 400, 36, 4) + '" fill="none" stroke="#A9CBEA" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>' +
      '<div style="text-align:right"><b class="num" style="font-size:18px">' + (v.length ? szam(v[v.length - 1]) + ' kg' : '–') + '</b><div class="num" style="font-size:11px;color:' + (d > 0 ? 'var(--up)' : 'var(--mu)') + '">' +
      (d === null ? '' : (d > 0 ? '+' : '') + szam(d) + ' kg') + '</div></div></a>';
  }).join('');
  g += apanel('Fő gyakorlatok · becsült 1RM', '<a href="#/haladas" style="font-size:13px">Fejlődés ›</a>', fo, 'grid-column:span 2');
  g += apanel('Rekordok', '<span class="halv" style="font-size:12px">1 ismétléses max.</span>', PR_GYAK.map(function (p) {
    var t = tl.filter(function (x) { return p[1].test(x.nev.toLowerCase().trim()); })[0], pr = prSzamit(t);
    return '<div class="apr"><span style="flex:1">' + esc(p[0]) + '</span><span class="halv" style="font-size:11px">' + (pr ? (pr.tipus ? '1 ism.' : '× ' + szam(pr.s[1]) + ' ism.') + ' · ' + rovidDatum(pr.d).slice(3) : '') +
      '</span><b class="num">' + (pr ? szam(pr.s[0]) + ' kg' : '–') + '</b></div>'; }).join(''));
  // izomtérkép
  var c = savCfg(), il = izomSorozatok();
  g += apanel('Heti sorozatszám izomcsoportonként', '<span class="halv" style="font-size:12px">tervezett · ajánlott ' + c.min + '–' + c.max + '</span>',
    '<div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center"><div>' + izomTerkep() + izomJelmagy() + '</div>' + '<div style="flex:1 1 240px;display:flex;flex-direction:column;gap:8px">' +
    il.map(function (x) { var al = x.terv < c.min ? ['kevés', 'var(--dn)'] : x.terv > c.max ? ['sok', 'var(--dn)'] : ['sávban', 'var(--up)'];
      return '<div style="display:flex;align-items:center;gap:10px;font-size:13px"><i style="width:12px;height:12px;border-radius:4px;background:' + izomSzinSav(x.terv) + '"></i><span style="flex:1">' + esc(x.izom) +
        '</span><span class="num halv"><b style="color:var(--tx)">' + x.kesz + '</b> / ' + x.terv + '</span><span style="font-size:11px;min-width:50px;text-align:right;color:' + al[1] + '">' + al[0] + '</span></div>'; }).join('') +
    '</div></div>', 'grid-column:span 2');
  // táplálkozás
  var nap = hn && hn.napok.filter(function (x) { return x.datum === mai; })[0], hc = (hn && hn.cel) || cel, t = (o && o.tenyezok) || { ch: 4.1, feh: 4.1, zsir: 9.1 };
  var kc = nap ? Math.round((nap.ch || 0) * t.ch + (nap.feh || 0) * t.feh + (nap.zsir || 0) * t.zsir) : 0, ck = hc.kcal || 1, K = 314;
  var mk = function (nev, v, cl, szin) { return '<div><div style="display:flex;justify-content:space-between"><span>' + nev + '</span><span class="num"><b>' + (v === null || v === undefined ? '–' : v) + '</b> / ' + (cl || '–') + ' g</span></div>' +
    '<div class="progsav" style="height:5px;margin-top:3px"><i style="width:' + Math.min(100, Math.round((v || 0) / (cl || 1) * 100)) + '%;background:' + szin + '"></i></div></div>'; };
  var oszl = '', sor = 0, lanc = true;
  (hn ? hn.napok : []).slice().forEach(function (x) { var ok = x.feh !== null && hc.feh && x.feh >= hc.feh, ures = x.feh === null;
    oszl += '<div class="afeh"><i style="height:' + (ures ? 4 : Math.max(6, Math.min(52, Math.round(x.feh / (hc.feh || 1) * 52)))) + 'px;background:' + (ok ? 'var(--up)' : 'rgba(255,255,255,0.18)') + '"></i><span>' + NAPNEV[datumBol(x.datum).getDay()].slice(0, 2) + '</span></div>'; });
  (hn ? hn.napok.filter(function (x) { return x.datum <= mai && x.feh !== null; }) : []).reverse().forEach(function (x) { if (lanc && x.feh >= hc.feh) sor++; else lanc = false; });
  g += apanel('Táplálkozás · ma', '<a href="#/bevitel" style="font-size:13px">Bevitel ›</a>',
    '<div style="display:flex;align-items:center;gap:14px"><div style="position:relative;width:110px;height:110px;flex:none"><svg viewBox="0 0 120 120" width="110" height="110" aria-hidden="true" style="transform:rotate(-90deg)">' +
    '<circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="10"/><circle cx="60" cy="60" r="50" fill="none" stroke="#A9CBEA" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + K + '" stroke-dashoffset="' + (K * (1 - Math.min(1, kc / ck))).toFixed(1) + '"/></svg>' +
    '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center"><b class="num" style="font-size:20px">' + kcalKerek(kc) + '</b><span class="halv" style="font-size:10px">/ ' + kcalKerek(hc.kcal) + ' kcal</span></div></div>' +
    '<div style="flex:1;display:flex;flex-direction:column;gap:8px;font-size:12px">' + mk('Fehérje', nap && nap.feh, hc.feh, 'var(--up)') + mk('Szénhidrát', nap && nap.ch, hc.ch, '#E8CF8A') + mk('Zsír', nap && nap.zsir, hc.zsir, 'var(--dn)') + '</div></div>' +
    '<div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between;font-size:12px"><span class="halv">Fehérjecél a héten</span><b>' +
    (sor ? sor + ' napos sorozat' : 'nincs sorozat') + '</b></div><div class="afehek">' + (oszl || '<span class="halv" style="font-size:12px">Betöltés…</span>') + '</div></div>');
  return h + g + '</div>';
}

function nezetProgram() {
  beallBetolt(); tortenetBetolt(); tervBetolt();
  var pa = programAdat(), mai = ma();
  var ho = S.progHo || mai.slice(0, 7), ev = Number(ho.slice(0, 4)), hn = Number(ho.slice(5, 7));
  var kezdHet = pa.kezdet ? hetfoje(pa.kezdet) : null;
  var progHet = function (s) { return kezdHet ? Math.floor((datumBol(hetfoje(s)) - datumBol(kezdHet)) / (7 * 86400000)) + 1 : null; };
  // edzésnapok a naplóból (+ futó hét): dátum → [napnév betű]
  var volt = {}; (tortLista() || []).forEach(function (g) { g.edzesek.forEach(function (e) { volt[e.d] = volt[e.d] || {}; volt[e.d].kesz = true; if (e.dl) volt[e.d].dl = true; }); });
  var fd = (S.het && S.het.fajtaDatum) || {}; Object.keys(fd).forEach(function (f) { var d = fd[f]; volt[d] = volt[d] || {}; volt[d].betu = f.split(/\s*[–-]\s*/)[0]; });
  var elt = (S.terv && S.terv.eltolas) || [0, 1, 3, 4], tn = (S.terv && S.terv.napok) || napok().map(function (n) { return { nev: n.cim, gyakorlatok: n.gyakorlatok }; });
  var tervBetu = {}; elt.forEach(function (e, i) { if (i < (tn.length || 4)) tervBetu[e] = tn[i] ? tn[i].nev.split(/\s*[–-]\s*/)[0] : 'ABCD'.charAt(i); });
  var elsoNap = new Date(ev, hn - 1, 1), kezd = new Date(elsoNap); kezd.setDate(1 - ((elsoNap.getDay() + 6) % 7));
  var sorok = '', osszKesz = 0, osszTerv = 0;
  for (var w = 0; w < 6; w++) {
    var hd = new Date(kezd); hd.setDate(kezd.getDate() + w * 7); if (w > 3 && hd.getMonth() !== hn - 1) break;
    var hs = datumStr(hd), ph = progHet(hs), dl = ph && deloadE(ph, pa.gyak), benn = ph && ph >= 1 && ph <= pa.hossz;
    sorok += '<div class="anaptar-sor"><div class="anaptar-het" style="color:' + (ph === pa.het ? 'var(--tx)' : dl ? 'var(--dn)' : 'var(--mu)') + '"><b class="num">' + (benn ? ph + '.' : '') + '</b><span>' + (benn && dl ? 'deload' : '') + '</span></div>';
    for (var j = 0; j < 7; j++) {
      var d = new Date(hd); d.setDate(hd.getDate() + j); var s = datumStr(d), ebben = d.getMonth() === hn - 1, v = volt[s], tb = tervBetu[j];
      var mult = s < mai, maNap = s === mai, cimke = '', al = '', cls = '';
      if (v && v.kesz) { cimke = v.betu || tb || 'edzés'; al = v.dl ? 'deload' : 'kész'; cls = 'kesz'; }
      else if (tb && benn) { cimke = tb; al = mult ? 'kihagyva' : maNap ? 'ma' : 'tervezett'; cls = mult ? 'kihagy' : 'terv'; }
      if (ebben && benn && tb) { osszTerv += s <= mai ? 1 : 0; }
      if (ebben && v && v.kesz) osszKesz++;
      sorok += '<div class="anaptar-nap' + (ebben ? '' : ' mas') + (maNap ? ' ma' : '') + '"><span class="num">' + d.getDate() + '</span>' +
        (cimke && ebben ? '<b class="anaptar-chip ' + cls + '">' + esc(cimke) + '</b><small>' + esc(al) + '</small>' : '') + '</div>';
    }
    sorok += '</div>';
  }
  var HO = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
  var elozo = function (x) { var y = new Date(ev, hn - 1 + x, 1); return datumStr(y).slice(0, 7); };
  var hatra = pa.het ? pa.hossz - pa.het : null, kovHet = pa.het ? pa.het + 1 : null;
  var fo = !pa.het ? 'A program adatai betöltés alatt.' : hatra < 0 ? 'A program véget ért.' : 'A ' + kovHet + '. hét hétfőn kezdődik.';
  var hal = hatra === null || hatra < 0 ? '' : hatra === 0 ? 'Ez az utolsó hét.' : hatra === 1 ? 'Utána már csak egy hét van hátra.' : 'Utána még ' + (hatra - 1) + ' hét, aztán új program.';
  var pont = function (x) { return x ? x.replace(/-/g, '.') + '.' : ''; };
  var h = afej('Program és naptár' + (pa.kezdet ? ' · ' + pont(pa.kezdet) + ' – ' + pont(pa.veg) : ''), fo, hal);
  // következő napok
  var kov = [], x0 = datumBol(mai);
  for (var i = 0; i < 8 && kov.length < 5; i++) { var dx = new Date(x0); dx.setDate(x0.getDate() + i); var sx = datumStr(dx), wd = (dx.getDay() + 6) % 7, tbx = tervBetu[wd];
    if (!tbx || (volt[sx] && volt[sx].kesz && sx < mai)) continue;
    var tnx = tn.filter(function (n) { return n.nev.split(/\s*[–-]\s*/)[0] === tbx; })[0], phx = progHet(sx);
    kov.push('<div class="akov"><div style="width:48px;text-align:center"><b class="num" style="font-size:18px">' + dx.getDate() + '</b><div class="halv" style="font-size:10px">' + NAPNEV[dx.getDay()].slice(0, 4) + '</div></div>' +
      '<div style="flex:1;min-width:0"><b style="font-size:13px">' + esc(tnx ? tnx.nev : tbx) + '</b><div class="halv" style="font-size:11px">' + (tnx ? tnx.gyakorlatok.length + ' gyakorlat' : '') + (phx ? ' · ' + phx + '. hét' + (deloadE(phx, pa.gyak) ? ' (deload)' : '') : '') + '</div></div></div>'); }
  h += '<div class="agrid1">' + apanel('A program · ' + pa.hossz + ' hét, ' + pa.gyak + ' hetente deload', '', aProgramSav(pa, false)) + '</div>';
  h += '<div class="aketoszlop"><div style="flex:3 1 620px;min-width:0">' + apanel(ev + '. ' + HO[hn - 1],
    '<div style="display:flex;gap:6px"><button class="anyil" aria-label="Előző hónap" onclick="S.progHo=\'' + elozo(-1) + '\';render()">‹</button><button class="anyil" aria-label="Mai hónap" onclick="S.progHo=null;render()">ma</button><button class="anyil" aria-label="Következő hónap" onclick="S.progHo=\'' + elozo(1) + '\';render()">›</button></div>',
    '<div class="anaptar-sor anaptar-fej"><span>hét</span><span>H</span><span>K</span><span>Sze</span><span>Cs</span><span>P</span><span>Szo</span><span>V</span></div>' + sorok +
    '<div class="psav-jel halv"><span><i class="kesz"></i> kész</span><span><i class="kihagy"></i> kihagyva</span><span><i class="terv"></i> tervezett</span><span>A betű az edzésnapot jelöli; a tervezett napok a Terv napbeosztásából jönnek.</span></div>') + '</div>' +
    '<div style="flex:1 1 300px;max-width:380px;display:flex;flex-direction:column;gap:14px">' +
    apanel('A következő napok', '', kov.join('') || '<div class="halv">Nincs tervezett edzés.</div>') +
    apanel('Ebben a hónapban', '', '<div class="agrid2"><div><span class="halv" style="font-size:12px">Edzésnap</span><div class="num" style="font-size:22px;font-weight:600">' + osszKesz + '</div></div>' +
      '<div><span class="halv" style="font-size:12px">Tervezett eddig</span><div class="num" style="font-size:22px;font-weight:600">' + osszTerv + '</div></div></div>') +
    '</div></div>';
  return h;
}

// ------------------------------------------------------------------ ASZTALI: Haladás és trendek (D2)
/** Széles vonaldiagram egy tengellyel; a deload pontok üres karikák, a vonalban nincsenek benne; koppintásra kiírja a pontot. */
function aGrafikon(cimkek, ertekek, dl, egys, kijelolt, kattFv) {
  var W = 760, H = 230, L = 46, R = 12, T = 14, B = 28;
  var v = ertekek.filter(function (x) { return x !== null && x !== undefined; }); if (!v.length) return '<div class="halv" style="padding:30px;text-align:center">Nincs adat.</div>';
  var mn = Math.min.apply(null, v), mx = Math.max.apply(null, v); if (mx === mn) { mx += 1; mn = Math.max(0, mn - 1); }
  var pad = (mx - mn) * 0.12; mn = Math.max(0, mn - pad); mx += pad;
  var n = ertekek.length, x = function (i) { return n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1); }, y = function (q) { return T + (1 - (q - mn) / (mx - mn)) * (H - T - B); };
  var fmt = function (q) { return q >= 1000 ? Math.round(q).toLocaleString('hu-HU') : szam(Math.round(q * 10) / 10); };
  var g = '';
  [mn, (mn + mx) / 2, mx].forEach(function (t) { g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="rgba(255,255,255,0.08)"/><text x="' + (L - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end" fill="#A9B4C0" font-size="11">' + fmt(t) + '</text>'; });
  var lab = n <= 8 ? cimkek.map(function (c, i) { return i; }) : [0, Math.round((n - 1) / 3), Math.round(2 * (n - 1) / 3), n - 1];
  lab.forEach(function (i) { g += '<text x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="' + (n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle') + '" fill="#A9B4C0" font-size="11">' + esc(cimkek[i]) + '</text>'; });
  var p = '', elso = true; ertekek.forEach(function (q, i) { if (q === null || q === undefined || (dl && dl[i])) return; p += (elso ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(q).toFixed(1); elso = false; });
  g += '<path d="' + p + '" fill="none" stroke="#A9CBEA" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
  var sel = kijelolt !== undefined && kijelolt !== null && kijelolt < n ? kijelolt : n - 1;
  ertekek.forEach(function (q, i) { if (q === null || q === undefined) return; var d = dl && dl[i];
    g += '<circle cx="' + x(i) + '" cy="' + y(q) + '" r="' + (n > 40 ? 2.5 : 4) + '" fill="' + (d ? '#16202E' : '#E6EEF6') + '" stroke="' + (d ? '#A9CBEA' : '#16202E') + '" stroke-width="2"/>' +
      (kattFv ? '<rect x="' + (x(i) - Math.max(6, (W - L - R) / n / 2)) + '" y="' + T + '" width="' + Math.max(12, (W - L - R) / n) + '" height="' + (H - T - B) + '" fill="transparent" style="cursor:pointer" onclick="' + kattFv + '(' + i + ')"/>' : ''); });
  if (ertekek[sel] !== null && ertekek[sel] !== undefined) g += '<line x1="' + x(sel) + '" x2="' + x(sel) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="#A9B4C0" stroke-dasharray="3 3" pointer-events="none"/>';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Grafikon">' + g + '</svg>' +
    '<div class="num" style="text-align:center;font-size:14px">' + esc(cimkek[sel] || '') + ': <b>' + (ertekek[sel] === null || ertekek[sel] === undefined ? '–' : fmt(ertekek[sel]) + ' ' + egys) + '</b>' + (dl && dl[sel] ? ' <span class="halv">(deload)</span>' : '') + '</div>';
}

function nezetHaladasAszt() {
  osszBetolt(); tortenetBetolt(); e3Betolt('trendek', 'trendek'); e3Betolt('ertekeles', 'ertekeles');
  var o = S.ossz, tav = S.trendTav === undefined ? 12 : S.trendTav, tr = S.trendek ? (tav ? S.trendek.slice(-tav) : S.trendek.slice()) : [];
  var tl = tortLista() || [];
  // főcím: a legtöbbet fejlődött fő gyakorlat a kiválasztott időtávon + testsúlyváltozás
  var hatar = tr.length ? tr[0].het : '0000';
  var legjobb = null;
  tl.forEach(function (g) { var ed = g.edzesek.filter(function (e) { return !e.dl && e.d >= hatar; }); if (ed.length < 2) return;
    var d = edzesMutato(ed[ed.length - 1]).e1rm - edzesMutato(ed[0]).e1rm; if (!legjobb || d > legjobb.d) legjobb = { nev: g.nev, d: Math.round(d * 10) / 10 }; });
  var sv = tr.map(function (x) { return x.suly; }).filter(function (x) { return x; }), ds = sv.length > 1 ? Math.round((sv[sv.length - 1] - sv[0]) * 10) / 10 : null;
  var hetek = tr.length;
  var fo = legjobb && legjobb.d > 0 ? legjobb.nev + ' +' + szam(legjobb.d) + ' kg (becsült 1RM) ' + hetek + ' hét alatt.' : 'Haladás és trendek';
  var hal = ds === null ? '' : 'Közben ' + (ds > 0 ? '+' : ds < 0 ? '−' : '') + szam(Math.abs(ds)) + ' kg testsúly.';
  var h = afej('Haladás és trendek · Napló, napi bevitel és értékelések alapján', fo, hal,
    '<div class="aszeg">' + [[12, '12 hét'], [26, '26 hét'], [0, 'Összes']].map(function (x) {
      return '<button aria-pressed="' + (x[0] === tav) + '" onclick="S.trendTav=' + x[0] + ';S.trendPont=undefined;render()">' + x[1] + '</button>'; }).join('') + '</div>');
  // trendcsempék
  var csempe = function (nev, mk, egys, jo) {
    var v = tr.map(function (x) { return x[mk]; }), vv = v.filter(function (x) { return x !== null && x !== undefined && x !== 0; });
    var ut = vv.length ? vv[vv.length - 1] : null, d = vv.length > 1 ? vv[vv.length - 1] - vv[0] : null;
    var fmt = function (q) { return q === null ? '–' : q >= 1000 ? Math.round(q).toLocaleString('hu-HU') : szam(Math.round(q * 10) / 10); };
    var szin = d === null || d === 0 ? 'var(--mu)' : (d > 0) === jo ? 'var(--up)' : 'var(--dn)';
    return '<div class="akpi"><div style="display:flex;justify-content:space-between;gap:6px"><span class="halv">' + nev + '</span><span class="num" style="color:' + szin + '">' +
      (d === null ? '' : (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d)) + ' ' + egys) + '</span></div><b class="num">' + fmt(ut) + ' <small class="halv" style="font-size:13px;font-weight:400">' + egys + '</small></b>' +
      '<svg viewBox="0 0 200 46" width="100%" height="46" preserveAspectRatio="none" aria-hidden="true"><path d="' + vonal(v.map(function (q) { return q || null; }), 200, 46, 4) + '" fill="none" stroke="#A9CBEA" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg></div>';
  };
  h += '<div class="akpik" style="grid-template-columns:repeat(4,minmax(0,1fr))">' + csempe('Testsúly (heti átlag)', 'suly', 'kg', false) + csempe('Kalória (heti átlag)', 'kcal', 'kcal', false) +
    csempe('Heti volumen', 'vol', 'kg', true) + csempe('Lépés (heti átlag)', 'lepes', '', true) + '</div>';
  // gyakorlatlista + részletek
  var tervben = []; napok().forEach(function (n) { n.gyakorlatok.forEach(function (g) { if (tervben.indexOf(g.nev) < 0) tervben.push(g.nev); }); });
  var lista = tl.slice().sort(function (a, b) { var ia = tervben.indexOf(a.nev), ib = tervben.indexOf(b.nev); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.nev.localeCompare(b.nev, 'hu'); });
  var valaszt = S.hGyak && tortGyak(S.hGyak) ? S.hGyak : (lista[0] && lista[0].nev);
  var bal = lista.map(function (g) {
    var e = g.edzesek.filter(function (x) { return !x.dl; }), ut = e[e.length - 1], m = ut ? edzesMutato(ut) : null;
    var reg = e.filter(function (x) { return ut && x.d <= datumPlusz(ut.d, -28); }).pop(), mr = reg ? edzesMutato(reg) : null, k = m && mr ? Math.round((m.e1rm - mr.e1rm) * 10) / 10 : null;
    var iz = gyIzom({ nev: g.nev });
    return '<button class="agyak' + (g.nev === valaszt ? ' akt' : '') + '" onclick="S.hGyak=\'' + esc(g.nev).replace(/&#39;/g, '') + '\';S.fejlPont=undefined;render()"><i style="background:' + izomSzin(iz.izom, iz.szin) + '"></i>' +
      '<span style="flex:1;min-width:0;text-align:left"><b>' + esc(g.nev) + '</b><small class="num">' + (m ? 'utolsó ' + szam(m.top[0]) + ' × ' + szam(m.top[1]) + ' · ' + rovidDatum(ut.d).slice(3) : 'nincs adat') + '</small></span>' +
      (k === null ? '' : '<span class="chip ' + (k > 0 ? 'up' : 'ta') + '">' + (k > 0 ? '▲ ' : k < 0 ? '▼ ' : '= ') + szam(Math.abs(k)) + ' kg</span>') + '</button>';
  }).join('');
  var jobb = '<div class="halv">Válassz gyakorlatot.</div>', g = valaszt && tortGyak(valaszt);
  if (g && g.edzesek.length) {
    var ed = g.edzesek, m = ed.map(edzesMutato), mk = S.fejlMut || 'suly', mut = FEJL_MUT.filter(function (x) { return x[0] === mk; })[0], pr = prSzamit(g);
    var nd = m.filter(function (x, i) { return !ed[i].dl; }), leg1 = Math.max.apply(null, m.map(function (x) { return x.e1rm; })), iz = gyIzom({ nev: g.nev });
    var valt = nd.length > 1 ? Math.round((nd[nd.length - 1].e1rm - nd[0].e1rm) * 10) / 10 : null;
    var cs = function (cim, ertek, al, szin) { return '<div class="akpi" style="padding:14px"><span class="halv">' + cim + '</span><b class="num" style="font-size:22px;' + (szin ? 'color:' + szin : '') + '">' + ertek + '</b><span class="halv" style="font-size:11px">' + al + '</span></div>'; };
    jobb = '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px"><i style="width:12px;height:12px;border-radius:50%;background:' + izomSzin(iz.izom, iz.szin) + '"></i><h2 style="margin:0;font-size:22px">' + esc(g.nev) + '</h2>' +
      '<span style="flex:1"></span><div class="aszeg">' + FEJL_MUT.map(function (x) { return '<button aria-pressed="' + (x[0] === mk) + '" onclick="S.fejlMut=\'' + x[0] + '\';render()">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="agrid4">' + cs('PR', pr ? szam(pr.s[0]) + ' kg' : '–', pr ? (pr.tipus ? '1 ism.' : '× ' + szam(pr.s[1]) + ' ism.') + ' · ' + rovidDatum(pr.d).slice(3) : '') +
      cs('Legjobb becsült 1RM', szam(leg1) + ' kg', 'súly × (1 + ism./30)') + cs('Edzések', String(ed.length), rovidDatum(ed[0].d) + ' óta') +
      cs('Változás (1RM)', valt === null ? '–' : (valt > 0 ? '+' : valt < 0 ? '−' : '') + szam(Math.abs(valt)) + ' kg', 'első → utolsó edzés', valt > 0 ? 'var(--up)' : '') + '</div>' +
      apanel(mut[1] + ' edzésenként', '<span class="halv" style="font-size:12px">üres karika: deload</span>',
        aGrafikon(ed.map(function (e) { return rovidDatum(e.d).slice(3); }), m.map(function (x) { return x[mk]; }), ed.map(function (e) { return e.dl; }), mut[2], S.fejlPont, 'fejlPont')) +
      apanel('Edzések (legújabb elöl)', '', '<div class="aedzesek">' + ed.map(function (e, i) { return { e: e, m: m[i] }; }).reverse().map(function (x) {
        return '<div class="aedz"><b class="num">' + rovidDatum(x.e.d).slice(3) + (x.e.dl ? ' <span class="chip ta">deload</span>' : '') + (x.e.most ? ' <span class="chip ac">e heti</span>' : '') + '</b>' +
          '<span class="num" style="flex:1">' + x.e.s.map(function (s) { return szam(s[0]) + '×' + szam(s[1]) + (s[2] !== null && s[2] !== undefined ? ' @' + szam(s[2]) : ''); }).join(' · ') + '</span>' +
          '<span class="halv num">' + x.m.vol.toLocaleString('hu-HU') + ' kg · 1RM ' + szam(x.m.e1rm) + '</span></div>'; }).join('') + '</div>');
  }
  h += '<div class="aketoszlop"><div style="flex:1 1 300px;max-width:380px;min-width:0">' + apanel('Gyakorlatok', '<span class="halv" style="font-size:12px">becsült 1RM, 4 hét</span>', '<div class="agyakok">' + (bal || '<div class="halv">Betöltés…</div>') + '</div>') +
    '</div><div style="flex:3 1 560px;min-width:0;display:flex;flex-direction:column;gap:14px">' + jobb + '</div></div>';
  // értékelések + napok összesítője + kalória
  var e = S.ertekeles, sz = S.ertSzuro || 'mind', ert = '<div class="halv">Betöltés…</div>';
  if (e) {
    var el = e.gyakorlatok.filter(function (q) { return sz === 'mind' || (sz === 'terv' && q.tervben) || (sz === 'rossz' && q.osszkep === 'inkább rossz'); })
      .sort(function (a, b) { return (b.tervben - a.tervben) || a.nev.localeCompare(b.nev, 'hu'); });
    var szin = function (x) { return e.poz.indexOf(x) >= 0 ? '#9FD8B0' : e.neg.indexOf(x) >= 0 ? '#F2A68A' : '#4A5768'; };
    ert = '<div class="agrid3" style="gap:12px">' + el.map(function (q) {
      var ok = q.osszkep === 'inkább jó' ? 'up' : q.osszkep === 'inkább rossz' ? 'dn' : 'ta', db = e.lista.filter(function (x) { return q.cnt[x]; });
      return '<div class="aert"><div style="display:flex;gap:8px;align-items:flex-start"><b style="flex:1;font-size:14px">' + esc(q.nev) + '</b><span class="chip ' + ok + '">' + esc(q.osszkep) + '</span></div>' +
        '<span class="halv" style="font-size:12px">' + (q.tervben ? 'tervben' : 'nincs a tervben') + ' · ' + q.db + ' értékelt hét' + (q.ut ? ' · utolsó: ' + esc(q.ut) : '') + '</span>' +
        (db.length ? '<div class="ertsav">' + db.map(function (x) { return '<i style="flex:' + q.cnt[x] + ';background:' + szin(x) + '" title="' + esc(x) + ': ' + q.cnt[x] + '"></i>'; }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  h += '<div class="aketoszlop"><div style="flex:2 1 560px;min-width:0">' + apanel('Gyakorlat-értékelések',
    '<div class="aszeg">' + [['mind', 'Mind'], ['terv', 'Tervben'], ['rossz', 'Inkább rossz']].map(function (x) { return '<button aria-pressed="' + (x[0] === sz) + '" onclick="S.ertSzuro=\'' + x[0] + '\';render()">' + x[1] + '</button>'; }).join('') + '</div>', ert) + '</div>' +
    '<div style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:14px">' +
    apanel('Napok összesítője', '<span class="halv" style="font-size:12px">kg × ism.: tény / cél</span>', (o && o.napiOsszesitok || []).map(function (x) {
      var q = x.o || {}, t = Number(String(q.tenyKg || 0).replace(/\s/g, '')) || 0, c = Number(String(q.celKg || 0).replace(/\s/g, '')) || 0;
      return '<div style="display:flex;flex-direction:column;gap:4px"><div style="display:flex;justify-content:space-between;font-size:13px"><b>' + esc(x.cim) + '</b><span class="num"><b>' + (q.tenyKg || '–') + '</b> <span class="halv">/ ' + (q.celKg || '–') + '</span> ' +
        '<span style="color:' + (q.jel === '▲' ? 'var(--up)' : q.jel === '▼' ? 'var(--dn)' : 'var(--mu)') + '">' + esc(q.jel || '') + '</span></span></div><div class="progsav"><i style="width:' + (c ? Math.min(100, Math.round(t / c * 100)) : 0) + '%"></i></div></div>'; }).join('') || '<div class="halv">Nincs adat.</div>') +
    (o ? kaloriaBlokk(o).replace('<div class="blokk" id="kaloria-blokk">', '<div class="apanel-k" id="kaloria-blokk">') : '') +
    '<div class="apanel"><div id="h-ered" class="doboz" hidden></div><button class="gomb" onclick="kovetkezoHet()">Következő hét indítása</button><div class="halv" style="font-size:12px;text-align:center">Lezárja a hetet: az eredmények a Naplóba kerülnek, és a kód kiszámolja a jövő heti célokat.</div></div>' +
    '</div></div>';
  return h;
}

/** Asztali nézet: az ikonos oldalsáv mellett a lap tetején kiírja, melyik menüben vagyunk (aloldalnál: Menü › aloldal). */
var HELY_AL = { fejlodes: 'Gyakorlat fejlődése', trendek: 'Hosszú távú trendek', ertekeles: 'Gyakorlat-értékelések', gy: 'Edzés folyamatban' };
function helyJelzo(ut) {
  var a = document.querySelector('.oldalmenu a.akt'); if (!a) return;
  var al = HELY_AL[ut] || (ut === 'terv' && location.hash.split('/').length > 2 ? 'Szerkesztés' : '');
  var d = document.createElement('div'); d.className = 'ahely';
  d.innerHTML = a.querySelector('svg').outerHTML + '<b>' + esc(a.getAttribute('title')) + '</b>' + (al ? '<span>›</span><span>' + esc(al) + '</span>' : '');
  var app = $('#app'); app.insertBefore(d, app.firstChild);
}
// ------------------------------------------------------------------ HETI ZÁRÓJELENTÉS + ÉVES HŐTÉRKÉP (E7)
/** Az edzésnapok a Naplóból (+ futó hét): { 'YYYY-MM-DD': { vol, gy:[{nev, top, dl}] } } */
function edzesNapok() {
  var m = {};
  (tortLista() || []).forEach(function (g) { g.edzesek.forEach(function (e) {
    var x = m[e.d] || (m[e.d] = { vol: 0, gy: [], dl: false }), mu = edzesMutato(e);
    x.vol += mu.vol; x.dl = x.dl || !!e.dl; x.gy.push({ nev: g.nev, top: mu.top, e1rm: mu.e1rm });
  }); });
  return m;
}
/** Rekordok egy héten: a hét előtti legjobbhoz képest új súlyrekord vagy új becsült 1RM csúcs (deload nélkül). */
function hetRekordjai(het) {
  var veg = datumPlusz(het, 7), l = [];
  (tortLista() || []).forEach(function (g) {
    var elotte = g.edzesek.filter(function (e) { return e.d < het; }), benne = g.edzesek.filter(function (e) { return e.d >= het && e.d < veg && !e.dl; });
    if (!benne.length || !elotte.length) return;
    var maxS = Math.max.apply(null, elotte.map(function (e) { return edzesMutato(e).suly; })), max1 = Math.max.apply(null, elotte.map(function (e) { return edzesMutato(e).e1rm; }));
    var m = benne.map(edzesMutato), bs = Math.max.apply(null, m.map(function (x) { return x.suly; })), b1 = Math.max.apply(null, m.map(function (x) { return x.e1rm; }));
    var top = m.filter(function (x) { return x.e1rm === b1; })[0].top;
    if (bs > maxS) l.push({ nev: g.nev, tipus: 'Súlyrekord', szoveg: szam(top[0]) + ' × ' + szam(top[1]), elony: '+' + szam(Math.round((bs - maxS) * 10) / 10) + ' kg' });
    else if (b1 > max1) l.push({ nev: g.nev, tipus: 'Új 1RM csúcs', szoveg: szam(top[0]) + ' × ' + szam(top[1]) + ' → ' + szam(b1) + ' kg', elony: '+' + szam(Math.round((b1 - max1) * 10) / 10) + ' kg' });
  });
  return l;
}
function hoSzin(v, mx) { if (!v) return 'var(--s2)'; var q = Math.min(1, v / (mx || 1)); return q < 0.25 ? '#3B5470' : q < 0.5 ? '#557A9F' : q < 0.75 ? '#7FA6CB' : '#BFDBF3'; }
function hoterkep(napok, kijeloltHet, nagy) {
  var datok = Object.keys(napok).sort(), ma = datumStr(new Date());
  var pk = programAdat().kezdet, kezd = datok[0] || pk || ma; if (pk && /^\d{4}-\d\d-\d\d$/.test(pk) && pk < kezd) kezd = pk;
  kezd = hetfoje(kezd);
  var hetek = []; for (var h = kezd; h <= hetfoje(ma); h = datumPlusz(h, 7)) hetek.push(h);
  var mx = Math.max.apply(null, datok.map(function (d) { return napok[d].vol; }).concat([1]));
  var pa = programAdat(), kh = (/^\d{4}-\d\d-\d\d$/.test(pa.kezdet) ? hetfoje(pa.kezdet) : null);
  var cel = nagy ? 24 : 15, gap = nagy ? 4 : 3, bal = 22, fent = 18, W = bal + hetek.length * (cel + gap), H = fent + 7 * (cel + gap);
  var g = '', utHo = -1, utX = -99;
  ['H', '', 'Sz', '', 'P', '', 'V'].forEach(function (b, i) { if (b) g += '<text x="0" y="' + (fent + i * (cel + gap) + 11) + '" fill="#A9B4C0" font-size="10">' + b + '</text>'; });
  hetek.forEach(function (het, i) {
    var x = bal + i * (cel + gap), ho = datumBol(het).getMonth(), ph = kh ? Math.floor((datumBol(het) - datumBol(kh)) / 604800000) + 1 : null, dl = ph && deloadE(ph, pa.gyak);
    if (ho !== utHo && x - utX >= 34) { utX = x; g += '<text x="' + x + '" y="11" fill="#A9B4C0" font-size="10">' + ['jan', 'feb', 'márc', 'ápr', 'máj', 'jún', 'júl', 'aug', 'szept', 'okt', 'nov', 'dec'][ho] + '</text>'; }
    utHo = ho;
    if (het === kijeloltHet) g += '<rect x="' + (x - 2) + '" y="' + (fent - 2) + '" width="' + (cel + 4) + '" height="' + (7 * (cel + gap) + 1) + '" rx="5" fill="none" stroke="#E6EEF6" stroke-width="1.5"/>';
    for (var n = 0; n < 7; n++) {
      var d = datumPlusz(het, n); if (d > ma) continue;
      var v = napok[d], y = fent + n * (cel + gap), cim = honapNap(d) + ' ' + NAPNEV[datumBol(d).getDay()] + (v ? ' · ' + v.gy.length + ' gyakorlat, ' + v.vol.toLocaleString('hu-HU') + ' kg' : ' · pihenő');
      g += '<rect x="' + x + '" y="' + y + '" width="' + cel + '" height="' + cel + '" rx="3.5" fill="' + hoSzin(v && v.vol, mx) + '"' + (dl && !v ? ' stroke="#B98A7A" stroke-opacity="0.5"' : '') +
        ' style="cursor:pointer" onclick="S.hetiHet=\'' + het + '\';render()"><title>' + esc(cim) + '</title></rect>';
      if (d === ma) g += '<circle cx="' + (x + cel / 2) + '" cy="' + (y + cel / 2) + '" r="' + (nagy ? 3 : 2.2) + '" fill="#0F1A26" pointer-events="none"/>';
    }
  });
  var jel = '<div class="hojel"><span>kevesebb</span>' + ['var(--s2)', '#3B5470', '#557A9F', '#7FA6CB', '#BFDBF3'].map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') +
    '<span>több volumen</span><span style="margin-left:10px"><i style="background:var(--s2);outline:1px solid rgba(185,138,122,0.6)"></i> deload hét</span></div>';
  return '<div class="hoterkep"><svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Edzésnapok hőtérképe">' + g + '</svg></div>' + jel;
}
function nezetHeti() {
  tortenetBetolt(); e3Betolt('trendek', 'trendek'); osszBetolt();
  var asz = asztali(), tr = S.trendek || [], napok = edzesNapok(), maHet = hetfoje(datumStr(new Date()));
  var hetek = tr.map(function (x) { return x.het; }); if (hetek.indexOf(maHet) < 0) hetek.push(maHet);
  var het = S.hetiHet && S.hetiHet <= maHet ? S.hetiHet : maHet; if (hetek.indexOf(het) < 0) { hetek.push(het); hetek.sort(); }
  var i = hetek.indexOf(het), sor = tr.filter(function (x) { return x.het === het; })[0] || {}, elo = tr.filter(function (x) { return x.het === datumPlusz(het, -7); })[0] || {};
  var futo = het === maHet, o = futo ? S.ossz : null;
  // a futó hét: élő adatok a heti összegzésből
  if (futo && o) { var t = (o.trend || []).slice(-1)[0] || {}; sor = { het: het, suly: t.suly, kcal: t.kcal, lepes: t.lepes, edzes: o.edzesKesz, vol: (o.volumen || {}).most, deload: S.het && S.het.deload }; }
  var nl = []; for (var n = 0; n < 7; n++) { var d = datumPlusz(het, n); if (napok[d]) nl.push({ d: d, x: napok[d] }); }
  var rek = hetRekordjai(het), pa = programAdat(), kh = (/^\d{4}-\d\d-\d\d$/.test(pa.kezdet) ? hetfoje(pa.kezdet) : null), ph = kh ? Math.floor((datumBol(het) - datumBol(kh)) / 604800000) + 1 : null;
  var dl = sor.deload || (ph && deloadE(ph, pa.gyak));
  var kul = function (a, b, tiz, jobbLe, egys) { if (a === null || a === undefined || b === null || b === undefined || !b) return '<span class="halv">–</span>';
    var k = Math.round((a - b) * tiz) / tiz, cl = k === 0 ? 'ta' : (jobbLe ? k < 0 : k > 0) ? 'up' : 'dn';
    return '<span class="chip ' + cl + '">' + (k > 0 ? '+' : k < 0 ? '−' : '±') + (Math.abs(k) >= 1000 ? Math.round(Math.abs(k)).toLocaleString('hu-HU') : szam(Math.abs(k))) + (egys || '') + '</span>'; };
  var szamF = function (v, tiz) { return v === null || v === undefined || v === '' ? '–' : v >= 1000 ? Math.round(v).toLocaleString('hu-HU') : szam(Math.round(v * tiz) / tiz); };
  var cim = honapNap(het) + ' – ' + honapNap(datumPlusz(het, 6)) + (ph && ph >= 1 ? ' · programhét ' + ph : '') + (dl ? ' · deload' : '') + (futo ? ' · folyamatban' : '');
  var ed = Math.max(sor.edzes || 0, nl.length), fo = ed + ' edzés' + (rek.length ? ', ' + rek.length + ' rekord' : '') + '.';
  var ds = sor.suly && elo.suly ? Math.round((sor.suly - elo.suly) * 10) / 10 : null;
  var hal = ds === null ? '' : 'Testsúly ' + (ds > 0 ? '+' : ds < 0 ? '−' : '±') + szam(Math.abs(ds)) + ' kg.';
  var lapoz = '<div class="hlapoz"><button class="gomb halk" ' + (i <= 0 ? 'disabled' : '') + ' onclick="S.hetiHet=\'' + (hetek[i - 1] || '') + '\';render()" aria-label="Előző hét">‹</button>' +
    '<span class="num">' + honapNap(het) + '</span><button class="gomb halk" ' + (i >= hetek.length - 1 ? 'disabled' : '') + ' onclick="S.hetiHet=\'' + (hetek[i + 1] || '') + '\';render()" aria-label="Következő hét">›</button></div>';
  var csempe = function (c, v, al) { return '<div class="' + (asz ? 'akpi' : 'csempe') + '"><span class="halv">' + c + '</span><b class="num">' + v + '</b>' + al + '</div>'; };
  var cs = '<div class="' + (asz ? 'akpik' : 'csempek') + '"' + (asz ? ' style="grid-template-columns:repeat(5,minmax(0,1fr))"' : '') + '>' +
    csempe('Edzések', String(ed) + (futo && o ? ' / ' + o.edzesOssz : ''), futo ? '<span class="halv">a hét folyamatban</span>' : kul(ed, elo.edzes, 1, false, '')) +
    csempe('Volumen (kg × ism.)', szamF(sor.vol, 1), futo ? '<span class="halv">előző hét: ' + szamF(elo.vol, 1) + '</span>' : kul(sor.vol, elo.vol, 1, false, '')) +
    csempe('Testsúly átlag', szamF(sor.suly, 10) + (sor.suly ? ' kg' : ''), kul(sor.suly, elo.suly, 10, true, ' kg')) +
    csempe('Kalória átlag', szamF(sor.kcal, 1), kul(sor.kcal, elo.kcal, 1, true, '')) +
    (asz ? csempe('Lépés átlag', szamF(sor.lepes, 1), kul(sor.lepes, elo.lepes, 1, false, '')) : '') + '</div>';
  var rekH = rek.length ? rek.map(function (r) { return '<div class="hrek"><span class="chip up">' + r.tipus + '</span><b style="flex:1">' + esc(r.nev) + '</b><span class="num">' + r.szoveg + '</span><span class="num halv">' + r.elony + '</span></div>'; }).join('')
    : '<div class="halv">' + (dl ? 'Deload hét – rekord nem várható.' : 'Ezen a héten nem dőlt rekord.') + '</div>';
  var edH = nl.length ? nl.map(function (q) { return '<div class="hnap"><div><b>' + NAPNEV[datumBol(q.d).getDay()] + '</b><span class="halv num"> ' + honapNap(q.d) + '</span>' + (q.x.dl ? ' <span class="chip ta">deload</span>' : '') +
      '<span class="halv num" style="float:right">' + q.x.vol.toLocaleString('hu-HU') + ' kg</span></div><div class="halv num" style="font-size:13px">' +
      q.x.gy.map(function (g) { return esc(g.nev) + ' ' + szam(g.top[0]) + '×' + szam(g.top[1]); }).join(' · ') + '</div></div>'; }).join('') : '<div class="halv">Ezen a héten nincs rögzített edzés.</div>';
  var valt = futo && o && (o.valtozasok || []).length ? (o.valtozasok || []).map(function (v) { return '<div style="display:flex;gap:8px;align-items:center"><span style="flex:1">' + esc(v.nev) + '</span><span class="chip ' + cimkeOsztaly(v.cimke) + '">' + esc(cimkeRovid(v.cimke)) + '</span></div>'; }).join('') : '';
  var osszNap = Object.keys(napok), osszVol = osszNap.reduce(function (a, d) { return a + napok[d].vol; }, 0);
  var rekOssz = 0; hetek.forEach(function (h) { rekOssz += hetRekordjai(h).length; });
  var evOssz = '<div class="hossz"><div><b class="num">' + osszNap.length + '</b><span class="halv">edzésnap</span></div><div><b class="num">' + Math.round(osszVol / 1000).toLocaleString('hu-HU') + ' t</b><span class="halv">megmozgatott súly</span></div>' +
    '<div><b class="num">' + rekOssz + '</b><span class="halv">rekord</span></div><div><b class="num">' + hetek.length + '</b><span class="halv">hét</span></div></div>';
  var hot = hoterkep(napok, het, asz);
  if (!S.tort) return (asz ? afej('Heti jelentés', 'Betöltés…', '', '') : fejlec('Heti jelentés', '', '#/haladas')) + '<div class="ures">Betöltés…</div>';
  if (asz) {
    var h = afej('Heti jelentés · ' + cim, fo, hal, lapoz);
    h += cs;
    h += '<div class="aketoszlop"><div style="flex:2 1 560px;min-width:0;display:flex;flex-direction:column;gap:14px">' +
      apanel('Edzésnapok · hőtérkép', '<span class="halv" style="font-size:12px">kattints egy napra a hét megnyitásához</span>', hot + evOssz) +
      apanel('A hét edzései', '', edH) + '</div><div style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:14px">' +
      apanel('Rekordok a héten', '', rekH) + (valt ? apanel('E heti változások', '<span class="halv" style="font-size:12px">a kód döntései a hét elején</span>', valt) : '') + '</div></div>';
    return h;
  }
  var m = fejlec('Heti jelentés', cim, '#/haladas');
  m += '<div class="blokk">' + lapoz + '<div class="doboz" style="margin-top:10px"><b style="font-size:20px">' + fo + '</b> <span class="halv">' + hal + '</span></div></div>';
  m += cs;
  m += '<div class="blokk"><div class="cimke">Rekordok a héten</div><div class="doboz" style="display:flex;flex-direction:column;gap:8px">' + rekH + '</div></div>';
  m += '<div class="blokk"><div class="cimke">A hét edzései</div><div class="doboz" style="display:flex;flex-direction:column;gap:10px">' + edH + '</div></div>';
  if (valt) m += '<div class="blokk"><div class="cimke">E heti változások</div><div class="doboz" style="display:flex;flex-direction:column;gap:6px">' + valt + '</div></div>';
  m += '<div class="blokk"><div class="cimke">Edzésnapok · hőtérkép (koppints egy napra)</div><div class="doboz">' + hot + evOssz + '</div></div>';
  return m;
}

// ------------------------------------------------------------------ ASZTALI: Edzés, Napi bevitel, Edzésterv (D3)
/** Edzés: bal oszlop a nap (gyakorlatok, nehézség, lezárás), középen a kiválasztott gyakorlat rögzítése, jobbra az előzmények. */
function nezetEdzesAszt(ni, gi) {
  var bal = nezetNap(), l = napok();
  if (!l.length) return bal;
  var n = l[S.nap];
  if (!(ni === S.nap && n.gyakorlatok[gi])) { gi = n.gyakorlatok.findIndex(function (g) { return !gyKesz(g); }); if (gi < 0) gi = 0; ni = S.nap; }
  var g = n.gyakorlatok[gi];
  if (!g) return bal;
  bal = bal.replace('href="#/gy/' + ni + '/' + gi + '"', 'href="#/gy/' + ni + '/' + gi + '" aria-current="true" data-kiv="1"');
  var kozep = nezetGyakorlat(ni, gi).replace(/<header class="fej">[\s\S]*?<\/header>/, '<div class="aedz-fej"><span class="halv">' + (gi + 1) + '. gyakorlat / ' + n.gyakorlatok.length + '</span><h2>' + esc(g.nev) + '</h2></div>')
    .replace('<button class="gomb halk" onclick="location.hash=\'#/ma\'">Vissza a naphoz</button>', '');
  // előzmények: utolsó edzések + múlt heti sorozatok
  var tg = tortGyak(g.nev), ed = tg ? tg.edzesek.slice(-8).reverse() : [], pr = tg ? prSzamit(tg) : null;
  var m = tg ? tg.edzesek.filter(function (e) { return !e.dl; }).map(edzesMutato) : [];
  var jobb = apanel('Előzmények', '<a href="#/fejlodes/' + encodeURIComponent(g.nev) + '" style="font-size:13px">Fejlődés ›</a>',
    (pr ? '<div class="agrid2" style="gap:10px"><div class="akpi" style="padding:12px"><span class="halv">PR</span><b class="num" style="font-size:20px">' + szam(pr.s[0]) + ' kg</b><span class="halv" style="font-size:11px">' + (pr.tipus ? '1 ism.' : '× ' + szam(pr.s[1])) + ' · ' + rovidDatum(pr.d).slice(3) + '</span></div>' +
      '<div class="akpi" style="padding:12px"><span class="halv">Becsült 1RM</span><b class="num" style="font-size:20px">' + (m.length ? szam(m[m.length - 1].e1rm) : '–') + ' kg</b><span class="halv" style="font-size:11px">utolsó edzés</span></div></div>' : '') +
    (m.length > 1 ? '<svg viewBox="0 0 300 60" width="100%" height="60" preserveAspectRatio="none" aria-label="Becsült 1RM alakulása"><path d="' + vonal(m.map(function (x) { return x.e1rm; }), 300, 60, 6) + '" fill="none" stroke="#A9CBEA" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>' : '') +
    (ed.length ? '<div class="aedzesek" style="max-height:none">' + ed.map(function (e) {
      return '<div class="aedz"><b class="num" style="min-width:64px">' + rovidDatum(e.d).slice(3) + (e.dl ? ' <span class="chip ta">dl</span>' : '') + '</b><span class="num" style="flex:1">' +
        e.s.map(function (s) { return szam(s[0]) + '×' + szam(s[1]) + (s[2] !== null && s[2] !== undefined ? ' @' + szam(s[2]) : ''); }).join(' · ') + '</span></div>'; }).join('') + '</div>'
      : '<div class="halv">Még nincs korábbi edzés ezzel a gyakorlattal.</div>'));
  return '<div class="aedzes"><div class="aedz-bal">' + bal + '</div><div class="aedz-kozep apanel">' + kozep + '</div><div class="aedz-jobb">' + jobb + '</div></div>';
}

/** Napi bevitel: bal oldalt a napi űrlap, jobbra a hét táblázata (soronként egy nap, kattintásra az a nap nyílik meg). */
function nezetBevitelAszt() {
  var urlap = nezetBevitel(), d = S.bevNap, hf = hetfoYmd(d), sorok = [], osz = { ch: [], feh: [], zsir: [], kcal: [], suly: [], lepes: [] }, cel = null;
  for (var i = 0; i < 7; i++) {
    var x = napEltol(hf, i); napBetolt(x);
    var n = S.napi[x] || null, t = (n && n.tenyezok) || { ch: 4.1, feh: 4.1, zsir: 9.1 };
    var kcal = n && (n.ch || n.feh || n.zsir) ? Math.round((n.ch || 0) * t.ch + (n.feh || 0) * t.feh + (n.zsir || 0) * t.zsir) : null;
    if (n && n.cel && !cel) cel = n.cel;
    if (n) { ['ch', 'feh', 'zsir', 'suly', 'lepes'].forEach(function (k) { if (n[k] !== null && n[k] !== undefined && n[k] !== '') osz[k].push(Number(n[k])); }); if (kcal) osz.kcal.push(kcal); }
    sorok.push({ d: x, n: n, kcal: kcal });
  }
  var f = function (v, egys) { return v === null || v === undefined || v === '' ? '<span class="halv">–</span>' : (Number(v) >= 1000 ? Math.round(v).toLocaleString('hu-HU') : szam(v)) + (egys || ''); };
  var cella = function (v, c) { if (v === null || v === undefined || v === '' || !c) return f(v); var q = v / c; return '<span class="' + (q > 1.08 ? 'dnt' : q < 0.9 ? 'halv' : '') + '">' + f(v) + '</span>'; };
  var tabla = '<table class="abev num"><thead><tr><th>Nap</th><th>Fajta</th><th>CH</th><th>Feh.</th><th>Zsír</th><th>kcal</th><th>Súly</th><th>Lépés</th></tr></thead><tbody>' +
    sorok.map(function (s) { var n = s.n || {};
      return '<tr class="' + (s.d === d ? 'akt' : '') + (s.d > ma() ? ' jovo' : '') + '" onclick="S.bevNap=\'' + s.d + '\';render()"><td><b>' + NAPNEV[datumBol(s.d).getDay()].slice(0, 3) + '</b> <span class="halv">' + honapNap(s.d) + '</span></td>' +
        '<td>' + (n.fajta ? esc(String(n.fajta).split(/\s*[–-]\s*/)[0]) : '<span class="halv">–</span>') + '</td>' +
        '<td>' + cella(n.ch, cel && cel.ch) + '</td><td>' + cella(n.feh, cel && cel.feh) + '</td><td>' + cella(n.zsir, cel && cel.zsir) + '</td><td><b>' + cella(s.kcal, cel && cel.kcal) + '</b></td>' +
        '<td>' + f(n.suly) + '</td><td>' + f(n.lepes) + '</td></tr>'; }).join('') + '</tbody><tfoot>' +
    '<tr><td colspan="2">Átlag</td>' + ['ch', 'feh', 'zsir', 'kcal', 'suly', 'lepes'].map(function (k) { var a = osz[k]; return '<td>' + (a.length ? f(Math.round(a.reduce(function (p, q) { return p + q; }, 0) / a.length * (k === 'suly' ? 10 : 1)) / (k === 'suly' ? 10 : 1)) : '–') + '</td>'; }).join('') + '</tr>' +
    (cel ? '<tr class="halv"><td colspan="2">Napi cél</td><td>' + f(cel.ch) + '</td><td>' + f(cel.feh) + '</td><td>' + f(cel.zsir) + '</td><td>' + f(cel.kcal) + '</td><td></td><td></td></tr>' : '') + '</tfoot></table>';
  var lap = '<div class="hlapoz"><button class="gomb halk" onclick="S.bevNap=napEltol(\'' + hf + '\',-7);render()" aria-label="Előző hét">‹</button><span class="num">' + honapNap(hf) + ' – ' + honapNap(napEltol(hf, 6)) + '</span>' +
    '<button class="gomb halk" onclick="S.bevNap=napEltol(\'' + hf + '\',7);render()" aria-label="Következő hét">›</button></div>';
  return '<div class="abevitel"><div class="abev-bal apanel">' + urlap + '</div><div class="abev-jobb">' +
    apanel('A hét', lap, tabla + '<div class="halv" style="font-size:12px">Kattints egy napra a szerkesztéshez. Pirossal: a cél 8%-ánál többel felette, halványan: 10%-nál többel alatta.</div>') + '</div></div>';
}

/** Edzésterv: minden edzésnap egy oszlop, a gyakorlatok áthúzhatók napon belül és napok között; szerkesztés jobb oldali panelen. */
var tervHuz = null;
function tervAthuz(nj, gj) {
  if (!tervHuz || !S.terv) return; var t = S.terv, f = t.napok[tervHuz.ni].gyakorlatok, g = f[tervHuz.gi];
  if (!g) return; f.splice(tervHuz.gi, 1);
  var c = t.napok[nj].gyakorlatok; if (tervHuz.ni === nj && gj > tervHuz.gi) gj--; c.splice(Math.max(0, Math.min(gj, c.length)), 0, g);
  tervHuz = null; tervMent(); render();
}
function nezetTervAszt(szerk) {
  tervBetolt();
  var t = S.terv, h = afej('Edzésterv · a változás a következő hétváltástól érvényes · a gyakorlatok áthúzhatók napon belül és napok között', 'Edzésterv', t ? t.napok.length + ' edzésnap' : '');
  if (!t) return h + '<div class="ures">Betöltés…</div>';
  var uj = t.napok.length < t.korlat.napMax;
  h += '<div class="atervek' + (szerk ? ' szerk' : '') + '"><div class="atervoszl">' + t.napok.map(function (n, ni) {
    var izmok = {}; n.gyakorlatok.forEach(function (g) { var k = katalogusElem(g.nev) || {}; if (k.izom) izmok[k.izom] = (izmok[k.izom] || 0) + (Number(g.sorozat) || 0); });
    return '<div class="aterv apanel" ondragover="event.preventDefault()" ondrop="tervAthuz(' + ni + ',' + n.gyakorlatok.length + ')">' +
      '<div class="apanel-fej"><div><h2>' + esc(n.nev) + '</h2><span class="halv" style="font-size:12px">' + (t.eltolas && t.eltolas[ni] !== undefined ? NAPNEV[(t.eltolas[ni] + 1) % 7] + ' · ' : '') + n.gyakorlatok.length + ' gyakorlat</span></div>' +
      '<a href="#/terv/nap/' + ni + '" style="font-size:12px">Beállítás</a></div>' +
      '<div class="ataglist">' + Object.keys(izmok).map(function (k) { return '<span class="chip" style="font-size:11px;min-height:22px;padding:0 8px"><i style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:' + izomSzin(k) + '"></i>' + esc(k) + ' ' + izmok[k] + '</span>'; }).join('') + '</div>' +
      n.gyakorlatok.map(function (g, gi) { var k = katalogusElem(g.nev) || {};
        return '<div class="atgy" draggable="true" ondragstart="tervHuz={ni:' + ni + ',gi:' + gi + '};this.classList.add(\'huz\')" ondragend="this.classList.remove(\'huz\')" ondragover="event.preventDefault();this.classList.add(\'fole\')" ondragleave="this.classList.remove(\'fole\')" ondrop="event.stopPropagation();tervAthuz(' + ni + ',' + gi + ')" onclick="location.hash=\'#/terv/g/' + ni + '/' + gi + '\'">' +
          '<span class="sav" style="background:' + izomSzin(k.izom) + '"></span><span style="flex:1;min-width:0"><b>' + esc(g.nev) + '</b><small class="num">' + esc(tervSor(g)) + '</small></span><span class="fogo" aria-hidden="true">⋮⋮</span></div>'; }).join('') +
      '<button class="gomb halk" style="min-height:40px;font-size:13px" onclick="location.hash=\'#/terv/g/' + ni + '/uj\'">+ Gyakorlat</button></div>';
  }).join('') + (uj ? '<button class="aterv-uj" onclick="location.hash=\'#/terv/nap/uj\'"><b>+</b><span>új edzésnap</span></button>' : '') + '</div>' +
    (szerk ? '<div class="atszerk apanel">' + szerk.replace(/<button id="szinkron"[^>]*><\/button>/, '').replace('<div id="hibasav" class="halv hiba" hidden></div>', '').replace(/<button class="vissza"[^>]*onclick="location.hash='#\/terv'"[^>]*>[\s\S]*?<\/button>/, '<a class="vissza" href="#/terv" aria-label="Bezárás">✕</a>') + '</div>' : '') + '</div>' +
    '<div class="halv" id="terv-allapot" style="text-align:center">' + tervAllapot() + '</div>';
  return h;
}

function render() {
  var asz = asztali(); document.body.classList.toggle('asztali', asz); temaAlkalmaz();
  var r = (location.hash || (asz ? '#/attekintes' : '#/ma')).slice(2).split('/'), h;
  if (!S.cfg.key && r[0] !== 'beallitas') { location.hash = '#/beallitas'; return; }
  if (r[0] === 'attekintes') h = asz ? nezetAttekintes() : nezetNap();
  else if (r[0] === 'program') h = asz ? nezetProgram() : nezetNap();
  else if (r[0] === 'gy') h = asz ? nezetEdzesAszt(Number(r[1]), Number(r[2])) : nezetGyakorlat(Number(r[1]), Number(r[2]));
  else if (r[0] === 'ma' && asz) h = nezetEdzesAszt(-1, -1);
  else if (r[0] === 'beallitas') h = nezetBeallitas();
  else if (r[0] === 'bevitel') h = asz ? nezetBevitelAszt() : nezetBevitel();
  else if (r[0] === 'haladas') h = asz ? nezetHaladasAszt() : nezetHaladas();
  else if (r[0] === 'heti') h = nezetHeti();
  else if (r[0] === 'trendek') h = nezetTrendek();
  else if (r[0] === 'ertekeles') h = nezetErtekeles();
  else if (r[0] === 'fejlodes') h = nezetFejlodes(decodeURIComponent(r.slice(1).join('/')));
  else if (r[0] === 'terv' && asz) h = nezetTervAszt(!S.terv ? null : r[1] === 'g' ? nezetTervGyak(Number(r[2]), r[3] === 'uj' ? 'uj' : Number(r[3])) : r[1] === 'nap' ? nezetTervNap(r[2] === 'uj' ? 'uj' : Number(r[2])) : null);
  else if (r[0] === 'terv') h = r[1] === 'g' ? nezetTervGyak(Number(r[2]), r[3] === 'uj' ? 'uj' : Number(r[3]))
    : r[1] === 'nap' ? nezetTervNap(r[2] === 'uj' ? 'uj' : Number(r[2])) : nezetTerv();
  else h = nezetNap();
  var gorg = window.scrollY, ugyanaz = render.utolso === location.hash;
  $('#app').innerHTML = h; render.utolso = location.hash;
  if (ugyanaz) window.scrollTo(0, gorg); else window.scrollTo(0, 0);
  document.querySelectorAll('.nav a, .oldalmenu a').forEach(function (a) {
    var k = a.getAttribute('data-nav'); a.className = (k === r[0] || (k === 'ma' && r[0] === 'gy') || (k === 'haladas' && /^(fejlodes|trendek|ertekeles)$/.test(r[0]) && !asz) || (k === 'haladas' && asz && /^(fejlodes|trendek|ertekeles)$/.test(r[0])) || (k === 'attekintes' && !location.hash && asz)) ? 'akt' : ''; });
  if (asz) helyJelzo(r[0]);
  allapotJelzo(); hibaMutat();
  ebrenTart(r[0] === 'gy');
}

function ebrenTart(kell) {
  if (!('wakeLock' in navigator)) return;
  if (kell && !S.wake) navigator.wakeLock.request('screen').then(function (w) { S.wake = w; w.addEventListener('release', function () { S.wake = null; }); }).catch(function () {});
  if (!kell && S.wake) { S.wake.release(); S.wake = null; }
}

window.addEventListener('hashchange', function () { if (!/^#\/gy\//.test(location.hash)) S.akt = null;
  if (!/^#\/fejlodes\//.test(location.hash)) S.fejlPont = undefined;
  if (!/^#\/terv\/g\//.test(location.hash)) { S.katUj = null; S.tervUj = null; } if (!/^#\/terv\/nap\/uj/.test(location.hash)) S.napUj = null; render(); });
window.addEventListener('online', function () { szinkron(); });
window.addEventListener('offline', allapotJelzo);
var nyitottNap = ma();
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden' && hangCtx) { try { hangCtx.close(); } catch (x) {} hangCtx = null; }   // iOS: háttér után a régi AudioContext néma marad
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
