// EDZÉSKÖVETŐ – webapp API (Api.gs) v2.7 (2026-12-22) – asztali dashboard: egy hét napi bevitele egy hívásban (hetNapi)
// A Code.gs mellé, külön fájlként kerül ugyanabba az Apps Script projektbe.
// Telepítés: 1) apiBeallitas futtatása (kulcs), 2) Telepítés > Új telepítés > Webalkalmazás,
//            végrehajtás: én, hozzáférés: bárki. A webalkalmazás URL-je kell az apphoz.
// Hívás: GET ?a=muvelet&k=KULCS[&d=JSON] vagy POST (text/plain) {"a":"muvelet","k":"KULCS",...}.
// Minden válasz JSON: {ok:true, ...} vagy {ok:false, hiba:"..."}.

var API_VERZIO = '2.7';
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
      case 'hetNapi': return { ok: true, hetNapi: hetNapiJson_(ss, d.datum) };
      case 'osszegzes': return { ok: true, osszegzes: osszegzesJson_(ss) };
      case 'sorozat': return irasZarral_(ss, d, irSorozat_);
      case 'info': return irasZarral_(ss, d, irInfo_);
      case 'nehezseg': return irasZarral_(ss, d, irNehezseg_);
      case 'allapot': return irasZarral_(ss, d, irAllapot_);
      case 'napi': return irasZarral_(ss, d, irNapi_);
      case 'cel': return irasZarral_(ss, d, irCel_);
      case 'negyedevLap': return irasZarral_(ss, d, function (s2) { return { lap: negyedevElokeszites_(s2, true) }; });
      case 'trendek': return { ok: true, trendek: trendekJson_(ss) };
      case 'ertekeles': return { ok: true, ertekeles: ertekelesJson_(ss) };
      case 'beallitasok': return { ok: true, beallitasok: beallitasokJson_(ss) };
      case 'beallitasIr': return irasZarral_(ss, d, irBeallitas_);
      case 'ujraszamolas': var uj = irasZarral_(ss, d, ujraszamolas_); if (uj.ok) uj.het = hetJson_(ss); return uj;
      case 'visszavonas': var vv = irasZarral_(ss, d, visszavonasApi_); if (vv.ok) vv.het = hetJson_(ss); return vv;
      case 'terv': return { ok: true, terv: tervJson_(ss) };
      case 'tortenet': return { ok: true, tortenet: tortenetJson_(ss) };
      case 'tervMentes': var tm = irasZarral_(ss, d, irTerv_); if (tm.ok) tm.terv = tervJson_(ss); return tm;
      case 'katalogusLepes': var kl = irasZarral_(ss, d, irKatalogusLepes_); if (kl.ok) kl.terv = tervJson_(ss); return kl;
      case 'katalogusUj': var ku = irasZarral_(ss, d, irKatalogus_); if (ku.ok) ku.terv = tervJson_(ss); return ku;
      case 'kovetkezoHet':
        if (d.uuid && marVolt_(ss, d.uuid)) return { ok: true, ismetelt: true, het: hetJson_(ss) };
        kovetkezoHet();
        if (d.uuid) appNaplo_(ss, d.uuid, 'kovetkezoHet');
        var nql = ''; try { nql = negyedevElokeszites_(ss); } catch (x) { nql = ''; }
        return { ok: true, het: hetJson_(ss), ujNegyedevLap: nql };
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
  var lepesek = {}, kk = ss.getSheetByName(LAP.KATALOGUS);
  var izmok = {};
  if (kk.getLastRow() >= 2) kk.getRange(2, 1, kk.getLastRow() - 1, 5).getValues().forEach(function (x) { if (x[0]) { lepesek[x[0]] = szamV_(x[3]) || 2.5; izmok[x[0]] = { izom: String(x[1] || ''), szin: String(x[4] || IZOM_SZINEK[x[1]] || '') }; } });
  var het = { het: ymd_(sh.getRange('B2').getValue()), fejlec: String(sh.getRange('A3').getValue()),
    deload: sh.getRange('L1').getValue() === true, napok: [],
    listak: { allapot: ['Elvégezve', 'Kihagyás ', 'Félbeszakadt '], nehezseg: NEHEZSEG_LISTA, info: INFO_LISTA } };
  het.fajtaDatum = fajtaDatum_(ss, het.het);
  het.program = programInfo_(het.fejlec, het.het);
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
        gy = { nev: r[12], info: String(r[1] || ''), cimke: c[0] || '', tartomany: c[1] || '', sorozatok: [], lepes: lepesek[r[12]] || 2.5, izom: (izmok[r[12]] || {}).izom || '', szin: (izmok[r[12]] || {}).szin || '',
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
    cel: hetCel_(celSor),
    tenyezok: { ch: beallitas_('F_CH') || 4.1, feh: beallitas_('F_FEH') || 4.1, zsir: beallitas_('F_ZSIR') || 9.1 },
    sulyok: sulyok, fajtak: fajtaLista_(ss) };
}

/** A hét makrócélja (üres Cél sor esetén a Beállítások értékei), kalóriával. */
function hetCel_(celSor) {
  var c = { ch: szamV_(celSor[0]) || beallitas_('CEL_CH'), feh: szamV_(celSor[1]) || beallitas_('CEL_FEH'),
    zsir: szamV_(celSor[2]) || beallitas_('CEL_ZSIR'), lepes: beallitas_('CEL_LEPES') };
  c.kcal = Math.round(c.ch * (beallitas_('F_CH') || 4.1) + c.feh * (beallitas_('F_FEH') || 4.1) + c.zsir * (beallitas_('F_ZSIR') || 9.1));
  return c;
}
function hetCelOlvas_(ss, datum) {
  var h = napiSor_(ss, datum), r0 = 7 + Math.floor((h.sor - 7) / 10) * 10;
  return hetCel_(h.sh.getRange(r0 + 9, 4, 1, 3).getValues()[0]);
}

/** Makrócél (CH, fehérje, zsír g) az adott naptól kezdődő héttől a negyedév végéig (a korábbi hetek célja nem változik). */
function irCel_(ss, d) {
  var ch = Number(d.ch), feh = Number(d.feh), zsir = Number(d.zsir);
  if (![ch, feh, zsir].every(function (x) { return x >= 0 && x <= 1000; })) throw new Error('hibás makrócél');
  var h = napiSor_(ss, d.datum), r0 = 7 + Math.floor((h.sor - 7) / 10) * 10, utolso = h.sh.getLastRow(), db = 0;
  for (var r = r0; r + 9 <= utolso; r += 10) {
    if (!(h.sh.getRange(r + 1, 2).getValue() instanceof Date)) break;      // a hét első napja: ha nincs, vége a heteknek
    h.sh.getRange(r + 9, 4, 1, 3).setValues([[ch, feh, zsir]]); db++;
  }
  return { hetek: db };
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
  // kalóriajavaslat (mint a Heti lap): az utolsó lezárt hét átlagsúlya az előzőhöz képest
  var a = trend[3].suly, b = trend[2].suly, ds = a !== null && b !== null ? Math.round((a - b) * 100) / 100 : null;
  var hl = Number(beallitas_('HATAR_LASSU')), hg = Number(beallitas_('HATAR_GYORS')), kl = Number(beallitas_('KCAL_LEPES')) || 100;
  var kaloria = { delta: ds, het: trend[3].het, elozo: trend[2].het, hatarLassu: hl, hatarGyors: hg, lepes: kl,
    javaslat: ds === null ? null : ds > hl ? -kl : ds < hg ? kl : 0 };
  var cel = null; try { cel = hetCelOlvas_(ss, het.het); } catch (e) { cel = null; }
  return { het: het.het, fejlec: het.fejlec, edzesKesz: kesz, edzesOssz: het.napok.length, trend: trend, kaloria: kaloria, cel: cel,
    tenyezok: { ch: beallitas_('F_CH') || 4.1, feh: beallitas_('F_FEH') || 4.1, zsir: beallitas_('F_ZSIR') || 9.1 },
    volumen: { most: Math.round(most), elozo: Math.round(elozo) }, celKcal: Math.round(Number(beallitas_('CEL_KCAL')) || 0),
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
    var alap = utolsoSuly_(ss) - 0.3;
    for (var nap = 0; nap < 7; nap++) {
      var dt = new Date(het); dt.setDate(dt.getDate() + nap);
      try {
        irNapi_(ss, { datum: ymd_(dt), ch: Math.round(220 * (0.85 + Math.random() * 0.3)),
          feh: Math.round(180 * (0.9 + Math.random() * 0.2)), zsir: Math.round(60 * (0.8 + Math.random() * 0.4)),
          suly: Math.round((alap - nap * 0.05 + (Math.random() - 0.5) * 0.6) * 10) / 10,
          lepes: 6000 + Math.round(Math.random() * 6000) });   // edzésfajtát nem tölt: azt a felhasználó választja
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

// ---------------------------------------------------------------- edzésterv szerkesztése (v1.5)
// Terv lap: A Edzésnap, B Sorrend, C Gyakorlat, D Sorozat, E Ism. min, F Ism. max, G Cél RPE, H Kezdősúly, I Pihenő, J Megjegyzés.
// A változás a következő hétváltáskor kerül az Edzés lapra (a futó hét nem változik).

var TERV_KORLAT = { napMax: 4, sorozatMax: 4, sorozatMin: 1, ismMin: 1, ismMax: 30, rpeMin: 5, rpeMax: 10 };

function tervJson_(ss) {
  var sh = ss.getSheetByName(LAP.TERV), n = sh.getLastRow(), napok = [], idx = {};
  if (n >= 2) sh.getRange(2, 1, n - 1, 10).getValues().forEach(function (r) {
    if (!r[0] || !r[2]) return;
    var nap = String(r[0]);
    if (!(nap in idx)) { idx[nap] = napok.length; napok.push({ nev: nap, gyakorlatok: [] }); }
    napok[idx[nap]].gyakorlatok.push({ nev: String(r[2]), sorozat: szamV_(r[3]), min: szamV_(r[4]), max: szamV_(r[5]),
      rpe: szamV_(r[6]), kezdo: szamV_(r[7]), piheno: String(r[8] || ''), megj: String(r[9] || ''), sorrend: szamV_(r[1]) });
  });
  napok.forEach(function (x) { x.gyakorlatok.sort(function (a, b) { return (a.sorrend || 99) - (b.sorrend || 99); }); });
  var k = ss.getSheetByName(LAP.KATALOGUS), kat = [];
  if (k.getLastRow() >= 2) k.getRange(2, 1, k.getLastRow() - 1, 5).getValues().forEach(function (r) {
    if (r[0]) kat.push({ nev: String(r[0]), izom: String(r[1] || ''), eszkoz: String(r[2] || ''), lepes: szamV_(r[3]) || 2.5, szin: String(r[4] || IZOM_SZINEK[r[1]] || '') });
  });
  var elt = String(beallitas_('NAP_ELTOLAS') || '0,1,3,4').split(/[,; ]+/).map(Number).filter(function (x) { return !isNaN(x); });
  return { napok: napok, eltolas: elt, katalogus: kat, izomcsoportok: Object.keys(IZOM_SZINEK), izomSzinek: IZOM_SZINEK, korlat: TERV_KORLAT };
}

/** A teljes tervet felülírja (napok → gyakorlatok sorrendben). Előtte az előző állapotot elmenti a rejtett „TervElőzmény” lapra. */
function irTerv_(ss, d) {
  var K = TERV_KORLAT, napok = d.napok;
  if (!napok || !napok.length) throw new Error('üres terv');
  if (napok.length > K.napMax) throw new Error('legfeljebb ' + K.napMax + ' edzésnap lehet');
  var kat = {}, k = ss.getSheetByName(LAP.KATALOGUS);
  k.getRange(2, 1, Math.max(k.getLastRow() - 1, 1), 1).getValues().forEach(function (r) { if (r[0]) kat[r[0]] = 1; });
  var sorok = [], nevek = {};
  napok.forEach(function (nap) {
    var nn = String(nap.nev || '').trim();
    if (!nn) throw new Error('névtelen edzésnap');
    if (nevek[nn]) throw new Error('ismétlődő edzésnap: ' + nn);
    nevek[nn] = 1;
    if (!nap.gyakorlatok || !nap.gyakorlatok.length) throw new Error(nn + ': nincs gyakorlat');
    nap.gyakorlatok.forEach(function (g, i) {
      if (!kat[g.nev]) throw new Error('nincs a katalógusban: ' + g.nev);
      var sz = Math.round(Number(g.sorozat)), mi = Math.round(Number(g.min)), ma = Math.round(Number(g.max)), rpe = Number(g.rpe);
      if (!(sz >= K.sorozatMin && sz <= K.sorozatMax)) throw new Error(g.nev + ': sorozat ' + K.sorozatMin + '–' + K.sorozatMax);
      if (!(mi >= K.ismMin && ma <= K.ismMax && mi <= ma)) throw new Error(g.nev + ': hibás ismétlés-tartomány');
      if (!(rpe >= K.rpeMin && rpe <= K.rpeMax)) throw new Error(g.nev + ': RPE ' + K.rpeMin + '–' + K.rpeMax);
      var kz = g.kezdo === null || g.kezdo === undefined || g.kezdo === '' ? '' : Number(g.kezdo);
      sorok.push([nn, i + 1, g.nev, sz, mi, ma, rpe, kz, String(g.piheno || ''), String(g.megj || '')]);
    });
  });
  if (d.eltolas) {                                 // melyik héten melyik napon (0 = hétfő), edzésnapok sorrendjében
    var el = d.eltolas.slice(0, napok.length).map(Number);
    if (el.length !== napok.length || el.some(function (x, i) { return !(x >= 0 && x <= 6) || (i && x <= el[i - 1]); }))
      throw new Error('a hét napjai növekvő sorrendben, edzésnaponként egy-egy');
    var nr = ss.getRangeByName('NAP_ELTOLAS'); if (nr) nr.setNumberFormat('@').setValue(el.join(','));
  }
  var sh = ss.getSheetByName(LAP.TERV), regiN = Math.max(sh.getLastRow() - 1, 0);
  if (regiN) {
    var e = ss.getSheetByName('TervElőzmény');
    if (!e) { e = ss.insertSheet('TervElőzmény'); e.getRange(1, 1, 1, 2).setValues([['időpont', 'terv (JSON)']]); e.hideSheet(); }
    e.appendRow([new Date(), JSON.stringify(sh.getRange(2, 1, regiN, 10).getValues())]);
  }
  var hossz = Math.max(regiN, sorok.length), ki = sorok.slice();
  while (ki.length < hossz) ki.push(['', '', '', '', '', '', '', '', '', '']);
  sh.getRange(2, 1, hossz, 10).setValues(ki);
  return { napok: napok.length, gyakorlatok: sorok.length };
}

/** Új gyakorlat a Katalógusba (név, izomcsoport, eszköz, súlylépcső). */
function irKatalogus_(ss, d) {
  var nev = String(d.nev || '').trim();
  if (!nev) throw new Error('hiányzó gyakorlatnév');
  var k = ss.getSheetByName(LAP.KATALOGUS), n = k.getLastRow();
  var van = n >= 2 && k.getRange(2, 1, n - 1, 1).getValues().some(function (r) { return String(r[0]).toLowerCase() === nev.toLowerCase(); });
  if (van) return { mar: true };
  var izom = String(d.izom || ''), szin = IZOM_SZINEK[izom] || '';
  k.getRange(n + 1, 1, 1, 5).setValues([[nev, izom, String(d.eszkoz || ''), Number(d.lepes) || 2.5, szin]]);
  if (szin) k.getRange(n + 1, 5).setBackground(szin);
  return { sor: n + 1 };
}

/** Egy gyakorlat súlylépcsője (Katalógus D oszlop): emeléskor ennyivel nő a súly. */
function irKatalogusLepes_(ss, d) {
  var nev = String(d.nev || ''), l = Number(d.lepes);
  if (!(l > 0 && l <= 50)) throw new Error('hibás súlylépcső: ' + d.lepes);
  var k = ss.getSheetByName(LAP.KATALOGUS), n = k.getLastRow(), v = k.getRange(2, 1, Math.max(n - 1, 1), 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === nev) { k.getRange(i + 2, 4).setValue(l); return { sor: i + 2 }; }
  throw new Error('nincs a katalógusban: ' + nev);
}

// ---------------------------------------------------------------- fejlődés (v1.8)
/** A Napló összes edzése gyakorlatonként, dátum szerint: [{nev, edzesek:[{d, dl, s:[[súly, ism, rpe], …]}]}]. A deload heteket jelöli. */
function tortenetJson_(ss) {
  var sh = ss.getSheetByName(LAP.NAPLO), n = utolsoAdatsor_(sh), gy = {}, sorrend = [];
  if (n < 2) return [];
  var teny = {}, napi = ss.getSheetByName(LAP.NAPI), nn = napi ? napi.getLastRow() : 0;   // hét|edzésfajta → tényleges dátum
  if (nn >= 2) napi.getRange(2, 1, nn - 1, 8).getValues().forEach(function (x) {
    if (x[0] instanceof Date && x[7]) teny[ymd_(hetfo_(x[0])) + '|' + String(x[7])] = ymd_(x[0]);
  });
  sh.getRange(2, 1, n - 1, 8).getValues().forEach(function (r) {
    if (!(r[0] instanceof Date) || !r[2] || r[4] === '' || r[5] === '') return;
    var nev = String(r[2]), d = teny[ymd_(hetfo_(r[0])) + '|' + String(r[1])] || ymd_(r[0]);
    if (!gy[nev]) { gy[nev] = {}; sorrend.push(nev); }
    var e = gy[nev][d] || (gy[nev][d] = { d: d, dl: String(r[7]).indexOf('DELOAD') >= 0, s: [] });
    e.s.push([szamV_(r[4]) || 0, szamV_(r[5]) || 0, r[6] === '' ? null : szamV_(r[6])]);
  });
  return sorrend.map(function (nev) {
    return { nev: nev, edzesek: Object.keys(gy[nev]).sort().map(function (d) { return gy[nev][d]; }) };
  });
}

// ---------------------------------------------------------------- E2: beállítások és hétműveletek (v2.0)
var BEALL_NEM_SZERK = { CEL_KCAL: 'számított (képlet)', NAP_ELTOLAS: 'a Terv fülön állítható' };

function beallitasokJson_(ss) {
  var l = BEALLITASOK.slice(), i = l.map(function (b) { return b[0]; }).indexOf('DELOAD_GYAK');
  l.splice(i < 0 ? l.length : i, 0, ['PROGRAM_HOSSZ', 'Program hossza (hét)', null, 'A Haladás és az Edzés fül „Programhét X/Y” kijelzéséhez']);
  return l.map(function (b) {
    if (b[0] === 'PROGRAM_HOSSZ') return { kulcs: b[0], nev: b[1], megj: b[3], tipus: 'szam', csakOlvas: '', ertek: programHossz_() };
    var r = ss.getRangeByName(b[0]), v = r ? r.getValue() : null;
    var tipus = b[0] === 'PROGRAM_KEZDET' ? 'datum' : b[0] === 'ARCHIV_MASOLAT' ? 'igennem' :
      b[0] === 'NAP_ELTOLAS' ? 'szoveg' : /_ARANY$/.test(b[0]) ? 'arany' : 'szam';
    return { kulcs: b[0], nev: b[1], megj: b[3], tipus: tipus, csakOlvas: BEALL_NEM_SZERK[b[0]] || '',
      ertek: v instanceof Date ? ymd_(v) : v };
  });
}

function irBeallitas_(ss, d) {
  if (d.kulcs === 'PROGRAM_HOSSZ') {
    var ph = Math.round(Number(String(d.ertek).replace(',', '.')));
    if (!(ph >= 1 && ph <= 104)) throw new Error('Program hossza: 1–104 hét');
    PropertiesService.getScriptProperties().setProperty('PROGRAM_HOSSZ', String(ph));
    return { kulcs: d.kulcs };
  }
  var b = BEALLITASOK.filter(function (x) { return x[0] === d.kulcs; })[0];
  if (!b) throw new Error('ismeretlen beállítás: ' + d.kulcs);
  if (BEALL_NEM_SZERK[d.kulcs]) throw new Error(b[1] + ': ' + BEALL_NEM_SZERK[d.kulcs]);
  var r = beallitasTartomany_(ss, b), v = d.ertek;
  if (d.kulcs === 'PROGRAM_KEZDET') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new Error('dátum: ÉÉÉÉ-HH-NN');
    v = new Date(v + 'T12:00:00');
  } else if (d.kulcs === 'ARCHIV_MASOLAT') {
    v = String(v).toUpperCase() === 'NEM' ? 'NEM' : 'IGEN';
  } else {
    v = Number(String(v).replace(',', '.'));
    if (isNaN(v)) throw new Error(b[1] + ': nem szám');
    if (/_ARANY$/.test(d.kulcs) && !(v >= 0 && v < 1)) throw new Error(b[1] + ': 0 és 1 között (pl. 0,1 = 10%)');
  }
  r.setValue(v);
  return { kulcs: d.kulcs };
}

/** „Aktuális hét céljainak újraszámolása” a Terv mostani állapotával, a héten már beírt eredmények, nehézség és állapot megtartásával. */
function ujraszamolas_(ss, d) {
  var elotte = hetJson_(ss), sh = ss.getSheetByName(LAP.EDZES), het = sh.getRange('B2').getValue();
  hetFeltoltes_(ss, het instanceof Date ? het : new Date(), aktualisInfo_(sh));
  var vissza = 0, elveszett = [];
  elotte.napok.forEach(function (nap) {
    nap.gyakorlatok.forEach(function (g) {
      g.sorozatok.forEach(function (s) {
        var e = s.eredmeny;
        if (e.suly === null && e.ism === null && e.rpe === null) return;
        try { irSorozat_(ss, { datum: nap.datum, gyakorlat: g.nev, s: s.s, suly: e.suly, ism: e.ism, rpe: e.rpe }); vissza++; }
        catch (x) { if (elveszett.indexOf(g.nev) < 0) elveszett.push(g.nev); }
      });
    });
    try { if (nap.nehezseg) irNehezseg_(ss, { datum: nap.datum, ertek: nap.nehezseg }); } catch (x) {}
    try { if (nap.allapot) irAllapot_(ss, { datum: nap.datum, ertek: nap.allapot }); } catch (x) {}
  });
  try { napiOsszesitok_(ss, ss.getSheetByName(LAP.EDZES)); } catch (x) {}
  return { visszairt: vissza, elveszett: elveszett };
}

function visszavonasApi_(ss, d) {
  var het = visszavonas_(ss);
  if (!het) throw new Error('nincs visszavonható hétváltás (nincs archivált előző hét)');
  return { het: ymd_(het) };
}

// ---------------------------------------------------------------- E3: hosszú távú trendek, értékelés (v2.1)
/** Az összes hét: átlagsúly, átlag kcal, átlag lépés, mérések (Napi lap) + edzésnapok, sorozatok, volumen (Napló). */
function trendekJson_(ss) {
  var hetek = {}, uj = function (k) { return hetek[k] || (hetek[k] = { het: k, suly: [], kcal: [], lepes: [], napok: {}, sorozat: 0, vol: 0 }); };
  var napi = ss.getSheetByName(LAP.NAPI), n = napi.getLastRow();
  if (n >= 2) napi.getRange(2, 1, n - 1, 10).getValues().forEach(function (x) {
    if (!(x[0] instanceof Date)) return;
    var o = uj(ymd_(hetfo_(x[0])));
    if (szamV_(x[1]) !== null) o.suly.push(szamV_(x[1]));
    if (szamV_(x[9]) !== null) o.kcal.push(szamV_(x[9]));
    if (szamV_(x[5]) !== null) o.lepes.push(szamV_(x[5]));
  });
  var nl = ss.getSheetByName(LAP.NAPLO), un = utolsoAdatsor_(nl);
  if (un >= 2) nl.getRange(2, 1, un - 1, 8).getValues().forEach(function (r) {
    if (!(r[0] instanceof Date) || r[5] === '' || r[5] === null) return;
    var o = uj(ymd_(hetfo_(r[0])));
    o.napok[ymd_(r[0])] = 1; o.sorozat++; o.vol += (szamV_(r[4]) || 0) * (szamV_(r[5]) || 0);
    if (String(r[7]).indexOf('DELOAD') >= 0) o.deload = true;
  });
  var atl = function (a, t) { return a.length ? Math.round(a.reduce(function (s, x) { return s + x; }, 0) / a.length * t) / t : null; };
  return Object.keys(hetek).sort().map(function (k) {
    var o = hetek[k];
    return { het: k, suly: atl(o.suly, 100), kcal: atl(o.kcal, 1), lepes: atl(o.lepes, 1), meres: o.suly.length,
      edzes: Object.keys(o.napok).length, sorozat: o.sorozat, vol: Math.round(o.vol), deload: !!o.deload };
  }).filter(function (o) { return o.suly !== null || o.kcal !== null || o.edzes; });
}

/** Gyakorlatonként az Infó értékelések (Gyakorlat-értékelés lap A–C), ugyanazzal az összképpel, mint a táblázat összesítője. */
function ertekelesJson_(ss) {
  var sh = ss.getSheetByName(LAP.ERTEKELES), gy = {}, poz = ['jó gyakorlat', 'kedvenc'], neg = ['nehéz a teremben', 'fájdalom', 'rossz gép'];
  if (sh && utolsoAdatsor_(sh) >= 2) sh.getRange(2, 1, utolsoAdatsor_(sh) - 1, 3).getValues().forEach(function (r) {
    if (!r[1] || !r[2]) return;
    var g = gy[r[1]] || (gy[r[1]] = { nev: String(r[1]), db: 0, cnt: {}, ut: '', utHet: null });
    g.db++; g.cnt[r[2]] = (g.cnt[r[2]] || 0) + 1;
    if (!g.utHet || (r[0] instanceof Date && r[0] >= g.utHet)) { g.utHet = r[0]; g.ut = String(r[2]); }
  });
  var most = {}, terv = {}, shE = ss.getSheetByName(LAP.EDZES);
  if (shE) shE.getRange(1, 1, shE.getLastRow(), 14).getValues().forEach(function (r) {
    if (r[11] === 'S') { terv[r[12]] = 1; if (r[13] === 1 && r[1]) most[r[12]] = String(r[1]); }
  });
  Object.keys(terv).forEach(function (n) { if (!gy[n]) gy[n] = { nev: n, db: 0, cnt: {}, ut: '', utHet: null }; });
  return { lista: INFO_LISTA, poz: poz, neg: neg, gyakorlatok: Object.keys(gy).sort().map(function (n) {
    var g = gy[n], p = 0, q = 0;
    poz.forEach(function (x) { p += g.cnt[x] || 0; }); neg.forEach(function (x) { q += g.cnt[x] || 0; });
    return { nev: n, tervben: !!terv[n], most: most[n] || '', db: g.db, cnt: g.cnt, ut: g.ut, utHet: g.utHet instanceof Date ? ymd_(g.utHet) : '',
      osszkep: p > q ? 'inkább jó' : q > p ? 'inkább rossz' : p + q ? 'vegyes' : 'semleges' };
  }) };
}

// ---------------------------------------------------------------- E4: következő negyedév napi lapja (v2.2)
/** Ha az aktuális hét után 2 héten belül új negyedév kezdődik (vagy kenyszer), létrehozza a következő negyedév napi lapját. Visszaad: a létrehozott lap neve vagy ''. */
function negyedevElokeszites_(ss, kenyszer) {
  var sh = ss.getSheetByName(LAP.EDZES), het = sh ? sh.getRange('B2').getValue() : new Date();
  if (!(het instanceof Date)) het = new Date();
  var most = negyedev_(hetfo_(het)), d = new Date(het); d.setDate(d.getDate() + 14);
  var kov = negyedev_(hetfo_(d));
  if (kov.ev === most.ev && kov.q === most.q) {
    if (!kenyszer) return '';
    kov = most.q === 4 ? { ev: most.ev + 1, q: 1 } : { ev: most.ev, q: most.q + 1 };
  }
  if (ss.getSheetByName(napiLapNev_(kov.ev, kov.q))) return '';
  lapNapiBevitel_(ss, kov.ev, kov.q);
  try { lapSorrend_(ss); } catch (x) {}
  return napiLapNev_(kov.ev, kov.q);
}

// ---------------------------------------------------------------- programhét X/Y (v2.3)
function programHossz_() {
  var r = SpreadsheetApp.getActive().getRangeByName('PROGRAM_HOSSZ');
  var v = r ? Number(r.getValue()) : Number(PropertiesService.getScriptProperties().getProperty('PROGRAM_HOSSZ'));
  return v > 0 ? v : 12;
}
/** {het, hossz, kezdet, veg}: a programhét az Edzés lap fejlécéből, a kezdet a Beállításokból, a vég = kezdet + hossz hét − 1 nap. */
function programInfo_(fejlec, hetfo) {
  var m = String(fejlec || '').match(/Programhét:\s*(\d+)/), ph = m ? Number(m[1]) : null, hossz = programHossz_();
  var k = beallitas_('PROGRAM_KEZDET'), kd = k instanceof Date ? hetfo_(k) : null;
  if (!kd && ph && hetfo) { kd = new Date(hetfo + 'T12:00:00'); kd.setDate(kd.getDate() - 7 * (ph - 1)); }
  var veg = kd ? new Date(kd) : null; if (veg) veg.setDate(veg.getDate() + 7 * hossz - 1);
  return { het: ph, hossz: hossz, kezdet: kd ? ymd_(kd) : '', veg: veg ? ymd_(veg) : '' };
}

/** A beállítás nevesített tartománya; ha hiányzik (régebbi táblában később bevezetett beállítás), a Beállítások lapon
 *  megkeresi a sort a megnevezés alapján, vagy új sort vesz fel, és létrehozza a nevesített tartományt. */
function beallitasTartomany_(ss, b) {
  var r = ss.getRangeByName(b[0]); if (r) return r;
  var sh = ss.getSheetByName(LAP.BEALLITASOK); if (!sh) throw new Error('nincs Beállítások lap');
  var n = Math.max(sh.getLastRow(), 4), a = sh.getRange(1, 1, n, 1).getValues(), sor = 0;
  for (var i = 4; i < a.length; i++) if (String(a[i][0]).trim() === b[1]) { sor = i + 1; break; }
  if (!sor) {
    sor = n + 1;
    sh.getRange(sor, 1).setValue(b[1]); sh.getRange(sor, 3).setValue(b[3] || '');
    if (b[2] !== null && b[2] !== undefined && !(typeof b[2] === 'string' && (b[2] === 'MA' || b[2].charAt(0) === '='))) sh.getRange(sor, 2).setValue(b[2]);
    sh.getRange(sor, 2).setBackground('#fff2cc');
  }
  ss.setNamedRange(b[0], sh.getRange(sor, 2));
  return ss.getRangeByName(b[0]);
}

// ---------------------------------------------------------------- asztali dashboard (v2.7)
/** Az adott nap hetének 7 napja a negyedéves napi lapról (egy olvasással) + a hét makrócélja. */
function hetNapiJson_(ss, datum) {
  var h = napiSor_(ss, datum || ymd_(new Date())), r0 = 7 + Math.floor((h.sor - 7) / 10) * 10, O = NAPI_OSZLOP;
  var v = h.sh.getRange(r0 + 1, 1, 7, 15).getValues(), cel = hetCel_(h.sh.getRange(r0 + 9, 4, 1, 3).getValues()[0]);
  return { cel: cel, napok: v.map(function (r) {
    return { datum: r[1] instanceof Date ? ymd_(r[1]) : '', ch: szamV_(r[O.ch - 1]), feh: szamV_(r[O.feh - 1]), zsir: szamV_(r[O.zsir - 1]),
      suly: szamV_(r[O.suly - 1]), lepes: szamV_(r[O.lepes - 1]), fajta: String(r[O.fajta - 1] || ''), cardio: String(r[O.cardio - 1] || ''), info: String(r[O.info - 1] || '') };
  }) };
}
