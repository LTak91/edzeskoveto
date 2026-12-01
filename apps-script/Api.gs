// EDZÉSKÖVETŐ – webapp API (Api.gs) v1.3 (2026-12-01) – fajtaDatum: melyik edzést melyik napon rögzítetted a napi bevitelben
// A Code.gs mellé, külön fájlként kerül ugyanabba az Apps Script projektbe.
// Telepítés: 1) apiBeallitas futtatása (kulcs), 2) Telepítés > Új telepítés > Webalkalmazás,
//            végrehajtás: én, hozzáférés: bárki. A webalkalmazás URL-je kell az apphoz.
// Hívás: GET ?a=muvelet&k=KULCS[&d=JSON] vagy POST (text/plain) {"a":"muvelet","k":"KULCS",...}.
// Minden válasz JSON: {ok:true, ...} vagy {ok:false, hiba:"..."}.

var API_VERZIO = '1.3';
var NEHEZSEG_LISTA = ['nagyon könnyű', 'könnyű', 'közepes', 'nehéz', 'nagyon nehéz'];

// ---------------------------------------------------------------- belépési pontok

function doGet(e) {
  var p = (e && e.parameter) || {};
  var d = {};
  if (p.d) { try { d = JSON.parse(p.d); } catch (x) { return valasz_({ ok: false, hiba: 'hibás d paraméter' }); } }
  d.a = p.a || d.a; d.k = p.k || d.k;
  return valasz_(feldolgoz_(d));
}

function doPost(e) {
  var d = {};
  try { d = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) {
    return valasz_({ ok: false, hiba: 'hibás JSON' });
  }
  return valasz_(feldolgoz_(d));
}

function valasz_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Egyszer futtatandó a szerkesztőből: titkos kulcs létrehozása (ha még nincs) és kiírása. */
function apiBeallitas() {
  var pr = PropertiesService.getScriptProperties();
  var k = pr.getProperty('API_KULCS');
  if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 24); pr.setProperty('API_KULCS', k); }
  var ss = SpreadsheetApp.getActive();
  pr.setProperty('SS_ID', ss.getId());
  Logger.log('API kulcs: ' + k);   // a Végrehajtási naplóban látszik (felugró ablak nincs: az blokkolná a futást)
  return k;
}

/** Csak a tesztmásolatban: a generátor engedélyezése. */
function apiTesztMod() {
  PropertiesService.getScriptProperties().setProperty('TESZT', 'IGEN');
  Logger.log('Tesztmód bekapcsolva (adatgenerátor engedélyezve).');
}

function feldolgoz_(d) {
  var pr = PropertiesService.getScriptProperties();
  var kulcs = pr.getProperty('API_KULCS');
  if (!kulcs || d.k !== kulcs) return { ok: false, hiba: 'jogosulatlan' };
  try {
    var ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(pr.getProperty('SS_ID'));
    var teszt = pr.getProperty('TESZT') === 'IGEN';
    switch (d.a) {
      case 'ping': return { ok: true, api: API_VERZIO, script: typeof VERZIO !== 'undefined' ? VERZIO : '',
        teszt: teszt, tabla: ss.getName() };
      case 'het': return { ok: true, het: hetJson_(ss) };
      case 'nap': return { ok: true, nap: napJson_(ss, d.datum) };
      case 'osszegzes': return { ok: true, osszegzes: osszegzesJson_(ss) };
      case 'sorozat': return irasZarral_(ss, d, irSorozat_);
      case 'info': return irasZarral_(ss, d, irInfo_);
      case 'nehezseg': return irasZarral_(ss, d, irNehezseg_);
      case 'allapot': return irasZarral_(ss, d, irAllapot_);
      case 'napi': return irasZarral_(ss, d, irNapi_);
      case 'kovetkezoHet':
        if (d.uuid && marVolt_(ss, d.uuid)) return { ok: true, ismetelt: true, het: hetJson_(ss) };
        kovetkezoHet();
        if (d.uuid) appNaplo_(ss, d.uuid, 'kovetkezoHet');
        return { ok: true, het: hetJson_(ss) };
      case 'generalas':
        if (!teszt) return { ok: false, hiba: 'csak tesztmódban' };
        return { ok: true, generalas: generalas_(ss, Math.min(Number(d.hetek) || 1, 3)), het: hetJson_(ss) };
      default: return { ok: false, hiba: 'ismeretlen művelet: ' + d.a };
    }
  } catch (x) {
    return { ok: false, hiba: String(x && x.message || x) };
  }
}

/** Írás: dupla küldés elleni védelem (uuid az AppNapló lapon) + dokumentumzár. */
function irasZarral_(ss, d, fv) {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) return { ok: false, hiba: 'foglalt, próbáld újra' };
  try {
    if (d.uuid && marVolt_(ss, d.uuid)) return { ok: true, ismetelt: true };
    var e = fv(ss, d);
    SpreadsheetApp.flush();
    if (d.uuid) appNaplo_(ss, d.uuid, d.a);
    return { ok: true, eredmeny: e };
  } finally {
    lock.releaseLock();
  }
}

function appNaploLap_(ss) {
  var sh = ss.getSheetByName('AppNapló');
  if (!sh) {
    sh = ss.insertSheet('AppNapló');
    sh.getRange(1, 1, 1, 3).setValues([['uuid', 'művelet', 'időpont']]).setFontWeight('bold');
    sh.hideSheet();
  }
  return sh;
}

function marVolt_(ss, uuid) {
  var sh = appNaploLap_(ss), n = sh.getLastRow();
  if (n < 2) return false;
  return sh.getRange(Math.max(2, n - 1999), 1, Math.min(n - 1, 2000), 1).getValues()
    .some(function (r) { return r[0] === uuid; });
}

function appNaplo_(ss, uuid, muvelet) {
  appNaploLap_(ss).appendRow([uuid, muvelet, new Date()]);
}

// ---------------------------------------------------------------- olvasás: hét

function ymd_(d) { return d instanceof Date ? Utilities.formatDate(d, TZ, 'yyyy-MM-dd') : ''; }
function szamV_(v) { if (v === '' || v === null) return null; var n = Number(String(v).replace(',', '.'));
  return isNaN(n) ? null : n; }

/** Az Edzés lap teljes hete JSON-ban (napok → gyakorlatok → sorozatok). */
function hetJson_(ss) {
  var sh = ss.getSheetByName(LAP.EDZES);
  var n = sh.getLastRow();
  var v = sh.getRange(1, 1, n, 14).getValues();
  var het = { het: ymd_(sh.getRange('B2').getValue()), fejlec: String(sh.getRange('A3').getValue()),
    deload: sh.getRange('L1').getValue() === true, napok: [],
    listak: { allapot: ['Elvégezve', 'Kihagyás ', 'Félbeszakadt '], nehezseg: NEHEZSEG_LISTA, info: INFO_LISTA } };
  het.fajtaDatum = fajtaDatum_(ss, het.het);
  var nap = null, gy = null, mult = multEdzes_(ss, het.het);
  for (var i = 0; i < n; i++) {
    var r = v[i], jel = r[11], sor = i + 1;
    if (jel === 'D') {
      nap = { cim: String(r[0]).split('  ·  ')[0], datum: ymd_(r[12]), allapot: String((v[i + 1] || [])[0] || ''),
        nehezseg: '', gyakorlatok: [], osszesito: null };
      het.napok.push(nap); gy = null; continue;
    }
    if (!nap) continue;
    if (jel === 'S') {
      if (r[13] === 1 || !gy || gy.nev !== r[12]) {
        var c = String(r[2] || '').split('\n');
        gy = { nev: r[12], info: String(r[1] || ''), cimke: c[0] || '', tartomany: c[1] || '', sorozatok: [],
          multDatum: mult[r[12]] ? mult[r[12]].datum : '' };
        nap.gyakorlatok.push(gy);
      } else if (r[13] === 2 && !gy.tartomany) {
        gy.tartomany = String(r[2] || '');
      }
      gy.sorozatok.push({ s: r[13], sor: sor,
        cel: { suly: szamV_(r[4]), ism: szamV_(r[5]), rpe: szamV_(r[6]) },
        eredmeny: { suly: szamV_(r[7]), ism: szamV_(r[8]), rpe: szamV_(r[9]) }, jel: String(r[10] || ''),
        mult: mult[r[12]] && mult[r[12]].s[r[13]] || null });
      continue;
    }
    if (jel === 'N') {
      nap.nehezseg = String(r[2] || '');
      nap.osszesito = { celKg: String(r[4] || '').split('\n')[0], celIsm: String(r[5] || '').split('\n')[0],
        tenyKg: String(r[7] || '').split('\n')[0], tenyIsm: String(r[8] || '').split('\n')[0],
        arany: r[9] === '' ? null : r[9], jel: String(r[10] || '') };
    }
  }
  return het;
}

/** A hét napjai közül melyiken melyik edzésfajtát rögzítetted a napi bevitelben (Napi lap: A dátum, H fajta). */
function fajtaDatum_(ss, hetYmd) {
  var napi = ss.getSheetByName(LAP.NAPI), n = napi.getLastRow(), ki = {};
  if (n < 2 || !hetYmd) return ki;
  var h0 = new Date(hetYmd + 'T12:00:00'), h7 = new Date(h0); h7.setDate(h7.getDate() + 7);
  napi.getRange(2, 1, n - 1, 8).getValues().forEach(function (x) {
    if (x[0] instanceof Date && x[0] >= hetfo_(h0) && x[0] < h7 && x[7]) ki[String(x[7])] = ymd_(x[0]);
  });
  return ki;
}

/** Gyakorlatonként az aktuális hét előtti utolsó edzés sorozatai a Naplóból (deload hetek nélkül). */
function multEdzes_(ss, hetYmd) {
  var gy = naploEdzesek_(ss), ki = {};
  Object.keys(gy).forEach(function (nev) {
    var d = Object.keys(gy[nev]).filter(function (k) { return k < hetYmd; }).sort().pop();
    if (!d) return;
    var s = {};
    gy[nev][d].forEach(function (x) { s[x.sorozat] = { suly: x.suly, ism: x.ism, rpe: x.rpe === '' ? null : x.rpe }; });
    ki[nev] = { datum: d, s: s };
  });
  return ki;
}

/** Egy gyakorlat sorozatsora az adott napon. */
function sorozatSor_(sh, datum, nev, s) {
  var v = sh.getRange(1, 1, sh.getLastRow(), 14).getValues(), napOk = false;
  for (var i = 0; i < v.length; i++) {
    if (v[i][11] === 'D') napOk = ymd_(v[i][12]) === datum;
    else if (napOk && v[i][11] === 'S' && v[i][12] === nev && v[i][13] === Number(s)) return i + 1;
  }
  throw new Error('nincs ilyen sorozat: ' + datum + ' / ' + nev + ' / ' + s);
}

function napSor_(sh, datum, jel) {
  var v = sh.getRange(1, 1, sh.getLastRow(), 14).getValues(), napOk = false;
  for (var i = 0; i < v.length; i++) {
    if (v[i][11] === 'D') { napOk = ymd_(v[i][12]) === datum; if (napOk && jel === 'D') return i + 1; }
    else if (napOk && v[i][11] === jel) return i + 1;
  }
  throw new Error('nincs ilyen nap: ' + datum);
}

// ---------------------------------------------------------------- írás: edzés

function irSorozat_(ss, d) {
  var sh = ss.getSheetByName(LAP.EDZES);
  var sor = sorozatSor_(sh, d.datum, d.gyakorlat, d.s);
  var ert = [[d.suly === null || d.suly === undefined ? '' : Number(d.suly),
    d.ism === null || d.ism === undefined ? '' : Number(d.ism),
    d.rpe === null || d.rpe === undefined ? '' : Number(d.rpe)]];
  sh.getRange(sor, 8, 1, 3).setValues(ert);
  return { sor: sor };
}

function irInfo_(ss, d) {
  var sh = ss.getSheetByName(LAP.EDZES), v = sh.getRange(1, 1, sh.getLastRow(), 14).getValues(), db = 0;
  for (var i = 0; i < v.length; i++) {
    if (v[i][11] === 'S' && v[i][12] === d.gyakorlat && v[i][13] === 1) { sh.getRange(i + 1, 2).setValue(d.ertek || ''); db++; }
  }
  return { db: db };
}

function irNehezseg_(ss, d) {
  var sh = ss.getSheetByName(LAP.EDZES);
  if (d.ertek && NEHEZSEG_LISTA.indexOf(d.ertek) < 0) throw new Error('ismeretlen nehézség: ' + d.ertek);
  var sor = napSor_(sh, d.datum, 'N');
  sh.getRange(sor, 3).setValue(d.ertek || '');
  return { sor: sor };
}

function irAllapot_(ss, d) {
  var sh = ss.getSheetByName(LAP.EDZES);
  var sor = napSor_(sh, d.datum, 'D') + 1;
  sh.getRange(sor, 1).setValue(d.ertek || '');
  return { sor: sor };
}

// ---------------------------------------------------------------- napi bevitel

var NAPI_OSZLOP = { ch: 4, feh: 5, zsir: 6, macro: 7, suly: 9, lepes: 11, fajta: 13, cardio: 14, info: 15 };

function napiSor_(ss, datum) {
  var dt = new Date(datum + 'T12:00:00'), nq = negyedev_(hetfo_(dt));
  var sh = ss.getSheetByName(napiLapNev_(nq.ev, nq.q));
  if (!sh) { lapNapiBevitel_(ss, nq.ev, nq.q); sh = ss.getSheetByName(napiLapNev_(nq.ev, nq.q)); }
  var b = sh.getRange(1, 2, sh.getLastRow(), 1).getValues();
  for (var i = 0; i < b.length; i++) if (ymd_(b[i][0]) === datum) return { sh: sh, sor: i + 1 };
  throw new Error('nincs napi sor: ' + datum);
}

function napJson_(ss, datum) {
  datum = datum || ymd_(new Date());
  var h = napiSor_(ss, datum), r = h.sh.getRange(h.sor, 1, 1, 15).getValues()[0];
  // a hét saját Cél sora (a napi lapon hetente módosítható): blokk = 10 sor, 7. sortól; cél = blokk 9. sora
  var r0 = 7 + Math.floor((h.sor - 7) / 10) * 10, celSor = h.sh.getRange(r0 + 9, 4, 1, 3).getValues()[0];
  // utolsó 21 nap testsúlya a heti átlagokhoz (a Napi összefűzött lapról)
  var napi = ss.getSheetByName(LAP.NAPI), n = napi.getLastRow(), sulyok = [];
  if (n >= 2) {
    var tol = new Date(datum + 'T12:00:00'); tol.setDate(tol.getDate() - 21);
    napi.getRange(2, 1, n - 1, 2).getValues().forEach(function (x) {
      if (x[0] instanceof Date && x[0] >= tol && szamV_(x[1]) !== null && ymd_(x[0]) <= datum) sulyok.push([ymd_(x[0]), szamV_(x[1])]);
    });
  }
  return { datum: datum, ch: szamV_(r[3]), feh: szamV_(r[4]), zsir: szamV_(r[5]), macro: String(r[6] || ''),
    kcal: szamV_(r[7]), suly: szamV_(r[8]), lepes: szamV_(r[10]), edzes: String(r[11] || ''),
    fajta: String(r[12] || ''), cardio: String(r[13] || ''), info: String(r[14] || ''),
    cel: { ch: szamV_(celSor[0]) || beallitas_('CEL_CH'), feh: szamV_(celSor[1]) || beallitas_('CEL_FEH'),
      zsir: szamV_(celSor[2]) || beallitas_('CEL_ZSIR'),
      lepes: beallitas_('CEL_LEPES'), kcal: beallitas_('CEL_KCAL') },
    tenyezok: { ch: beallitas_('F_CH') || 4.1, feh: beallitas_('F_FEH') || 4.1, zsir: beallitas_('F_ZSIR') || 9.1 },
    sulyok: sulyok, fajtak: fajtaLista_(ss) };
}

function irNapi_(ss, d) {
  var h = napiSor_(ss, d.datum), db = 0;
  Object.keys(NAPI_OSZLOP).forEach(function (k) {
    if (d[k] === undefined) return;
    var v = d[k];
    if (['ch', 'feh', 'zsir', 'suly', 'lepes'].indexOf(k) >= 0) v = v === null || v === '' ? '' : Number(v);
    h.sh.getRange(h.sor, NAPI_OSZLOP[k]).setValue(v);
    db++;
  });
  return { sor: h.sor, mezok: db };
}

// ---------------------------------------------------------------- heti összegzés

function osszegzesJson_(ss) {
  var het = hetJson_(ss), h0 = new Date(het.het + 'T12:00:00');
  var napi = ss.getSheetByName(LAP.NAPI), n = napi.getLastRow(), hetek = {};
  if (n >= 2) {
    napi.getRange(2, 1, n - 1, 10).getValues().forEach(function (x) {
      if (!(x[0] instanceof Date)) return;
      var k = ymd_(hetfo_(x[0])), o = hetek[k] || (hetek[k] = { suly: [], kcal: [], lepes: [] });
      if (szamV_(x[1]) !== null) o.suly.push(szamV_(x[1]));
      if (szamV_(x[9]) !== null) o.kcal.push(szamV_(x[9]));
      if (szamV_(x[5]) !== null) o.lepes.push(szamV_(x[5]));
    });
  }
  var atl = function (a) { return a.length ? Math.round(a.reduce(function (s, x) { return s + x; }, 0) / a.length * 10) / 10 : null; };
  var trend = [];
  for (var w = 4; w >= 0; w--) {
    var hd = new Date(h0); hd.setDate(hd.getDate() - 7 * w);
    var o = hetek[ymd_(hdHetfo_(hd))] || { suly: [], kcal: [], lepes: [] };
    trend.push({ het: ymd_(hdHetfo_(hd)), suly: atl(o.suly), kcal: atl(o.kcal), lepes: atl(o.lepes) });
  }
  var kesz = het.napok.filter(function (x) { return x.gyakorlatok.some(function (g) {
    return g.sorozatok.some(function (s) { return s.eredmeny.ism !== null; }); }); }).length;
  var valtozas = [];
  het.napok.forEach(function (x) { x.gyakorlatok.forEach(function (g) {
    if (g.cimke && !valtozas.some(function (v) { return v.nev === g.nev; })) valtozas.push({ nev: g.nev, cimke: g.cimke });
  }); });
  // heti volumen (kg × ism.): a mostani hét a lapról, az előző hét a Naplóból
  var most = 0, elozo = 0, eh = new Date(h0); eh.setDate(eh.getDate() - 7);
  het.napok.forEach(function (x) { x.gyakorlatok.forEach(function (g) { g.sorozatok.forEach(function (s) {
    if (s.eredmeny.ism !== null) most += (s.eredmeny.suly === null ? (s.cel.suly || 0) : s.eredmeny.suly) * s.eredmeny.ism;
  }); }); });
  var nl = ss.getSheetByName(LAP.NAPLO), un = utolsoAdatsor_(nl);
  if (un >= 2) nl.getRange(2, 1, un - 1, 6).getValues().forEach(function (r) {
    if (r[0] instanceof Date && ymd_(hetfo_(r[0])) === ymd_(hetfo_(eh))) elozo += (szamV_(r[4]) || 0) * (szamV_(r[5]) || 0);
  });
  return { het: het.het, fejlec: het.fejlec, edzesKesz: kesz, edzesOssz: het.napok.length, trend: trend,
    volumen: { most: Math.round(most), elozo: Math.round(elozo) }, celKcal: beallitas_('CEL_KCAL'),
    valtozasok: valtozas, napiOsszesitok: het.napok.map(function (x) { return { cim: x.cim, o: x.osszesito }; }) };
}

function hdHetfo_(d) { return hetfo_(d); }

// ---------------------------------------------------------------- tesztadat-generátor (csak TESZT=IGEN)

/** Kitalált eredményekkel kitölti az aktuális hetet (edzés + napi bevitel), majd hétváltást futtat.
 *  Forgatókönyvek gyakorlatonként: célt hoz, túlteljesít, elbukik, magas RPE. */
function generalas_(ss, hetek) {
  var ki = [];
  for (var w = 0; w < hetek; w++) {
    var sh = ss.getSheetByName(LAP.EDZES), het = sh.getRange('B2').getValue();
    var v = sh.getRange(1, 1, sh.getLastRow(), 14).getValues(), forg = {}, db = 0;
    for (var i = 0; i < v.length; i++) {
      var r = v[i];
      if (r[11] === 'D') {
        sh.getRange(i + 2, 1).setValue('Elvégezve');
        continue;
      }
      if (r[11] === 'N') { sh.getRange(i + 1, 3).setValue(veletlen_(['közepes', 'közepes', 'könnyű', 'nehéz', 'nagyon könnyű', 'nagyon nehéz'])); continue; }
      if (r[11] !== 'S') continue;
      var f = forg[r[12]] || (forg[r[12]] = veletlen_(['cel', 'cel', 'cel', 'tobb', 'tobb', 'kevesebb', 'rpe']));
      var cs = szamV_(r[4]) || 0, ci = szamV_(r[5]) || 8, cr = szamV_(r[6]) || 8;
      var ism = f === 'tobb' ? ci + 1 + Math.floor(Math.random() * 3) : f === 'kevesebb' ? Math.max(1, ci - 1 - Math.floor(Math.random() * 3)) : ci;
      var rpe = f === 'rpe' ? Math.min(10, cr + 1.5) : f === 'tobb' ? Math.max(6, cr - 1) : cr;
      sh.getRange(i + 1, 8, 1, 3).setValues([[cs, ism, rpe]]);
      if (r[13] === 1 && Math.random() < 0.3) sh.getRange(i + 1, 2).setValue(veletlen_(INFO_LISTA));
      db++;
    }
    // napi bevitel a hét 7 napjára – a legutóbbi beírt testsúlyból indul, hetente kb. −0,3 kg
    var alap = utolsoSuly_(ss) - 0.3, fajtaNap = {};
    v.forEach(function (r) { if (r[11] === 'D') fajtaNap[ymd_(r[12])] = String(r[0]).split('  ·  ')[0]; });
    for (var nap = 0; nap < 7; nap++) {
      var dt = new Date(het); dt.setDate(dt.getDate() + nap);
      try {
        irNapi_(ss, { datum: ymd_(dt), ch: Math.round(220 * (0.85 + Math.random() * 0.3)),
          feh: Math.round(180 * (0.9 + Math.random() * 0.2)), zsir: Math.round(60 * (0.8 + Math.random() * 0.4)),
          suly: Math.round((alap - nap * 0.05 + (Math.random() - 0.5) * 0.6) * 10) / 10,
          lepes: 6000 + Math.round(Math.random() * 6000), fajta: fajtaNap[ymd_(dt)] || '' });
      } catch (x) {}
    }
    SpreadsheetApp.flush();
    kovetkezoHet();
    ki.push({ het: ymd_(het), sorozat: db, forgatokonyv: forg });
  }
  return ki;
}

function utolsoSuly_(ss) {
  var napi = ss.getSheetByName(LAP.NAPI), n = napi.getLastRow(), v = null;
  if (n >= 2) napi.getRange(2, 1, n - 1, 2).getValues().forEach(function (x) {
    if (x[0] instanceof Date && szamV_(x[1]) !== null) v = szamV_(x[1]); });
  return v || 80;
}

function veletlen_(l) { return l[Math.floor(Math.random() * l.length)]; }
