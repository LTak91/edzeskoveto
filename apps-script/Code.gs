// EDZÉSKÖVETŐ – Apps Script v2.18 (2026-11-26)
// Fejléc csak // megjegyzés: bemásolásnál nem törheti el a kódot.
// v2.23: eltérő sorozatsúlyoknál a döntés a legnagyobb (munka)súlyú sorozatokból készül, nem az 1. sorozatból.
// v2.22: emelés pontosan a lépcsővel (nincs rácsra kerekítés: 82,5 + 5 = 87,5); csökkentés/deload 2,5 kg-ra kerekítve.
// v2.21: „nagyon nehéz” – 1. alkalommal tartás, 2. egymás után súlycsökkentés; sorozatot nem vesz el.
// v2.20: hétváltási hiba javítva (Infó érvényesítés), hiba esetén automatikus visszaállítás; menü: Utolsó hétváltás visszavonása.
// v2.19: Nehézség sor cellái 2 soronként egyesítve, középre igazítva, volumen „kg” jelöléssel.
// v2.18: minden sor rövid (max. 175 karakter): bemásoláskor a nagyon hosszú sorok eltörtek.
// EDZÉSKÖVETŐ – Google Sheets, közvetlen táblás kitöltés, automatikus progresszió
// Verzió: 2.16 (2026-11-25) – napi összesítő a Nehézség sorban: cél és tényleges volumen (kg × ism.) és
// ismétlés, %, ▲/▼; 2.15: Infó (gyakorlat-értékelés) átvitele a következő hétre, heti napló és összesítés a
// Gyakorlat-értékelés lapon; 2.14: javítás: csak az 1. nap rajzolódott ki (nehézség sor összevonása); 2.13:
// RPE ≤ 7 → 2 lépcső emelés; tartomány az Info oszlopban; telefonos elrendezés (keskeny oszlopok, egységes
// betűk, rövid Infó lista); 2.12: verziójel (Edzés!A1 megjegyzés, toast), képletbiztos Info felirat; 2.11:
// Info oszlop #NAME/#ERROR javítás („■ tartás”); változásikonok, számformátum az eredmény oszlopokban,
// telefonra keskeny oszlopok – sorozatszámnyi sor gyakorlatonként; edzésnehézség a progresszióban;
// visszaállítás – eredeti sablonok; dinamikus gyakorlatsorok; Fajta a Tervből; Következő negyedév gomb (C3);
// izomcsoport-színek
//
// Felépítés:
//  - „Napi bevitel ÉÉÉÉ Qn”: negyedévenként egy lap, hetek egymás alatt, naponként egy sor
//    (szénhidrát, fehérje, zsír, kalória, testsúly, lépés, edzés, cardio, infó), heti átlag és cél sor.
//    Az adatok képlettel kerülnek a „Napi” adattáblába → Heti / Negyedév elemzés.
//  - „Edzés”: egy hét, napokra bontva, sorozatonként cél súly / cél ismétlés és tény (súly, ismétlés, RPE).
//    „Következő hét ▶” jelölőnégyzet (telefonon is működik): a tényt a „Napló”-ba menti, a hetet
//    rejtett másolatba archiválja, és kiszámolja a következő hét céljait (dupla progresszió, deload).
//
// Telepítés / frissítés v1.x-ről:
//  1. Bővítmények > Apps Script → a Code.gs teljes tartalmát cseréld erre → mentés.
//  2. Függvénylista: telepites → Futtatás (első futásnál engedélyezés).
//     Ha „Telepítés folytatása szükséges” üzenet jön (értesítés jobb alul / napló), futtasd újra.
//  3. A v1.x Google Form leválasztásra kerül; az űrlapfájl a Drive-on marad, törölhető.

// ======================= KONSTANSOK =======================

var LAP = {
  UTMUTATO: 'Útmutató', EDZES: 'Edzés', OSSZEVETES: 'Összevetés', NEGYEDEV: 'Negyedév',
  TREND: 'Trend', HETI: 'Heti', NAPI: 'Napi', NAPLO: 'Napló', TERV: 'Terv',
  KATALOGUS: 'Katalógus', BEALLITASOK: 'Beállítások', SEGED: 'Segéd',
  AJANLAS: 'Ajánlás', VALASZOK: 'Form_válaszok', ERTEKELES: 'Gyakorlat-értékelés'
};
var NAPI_PREFIX = 'Napi bevitel ';
var EREDETI_FAJL_ID = '1VoH4VfDXrsTW0Dt-RX-akk4sVNobUd5DGYTPyceXVP4'; // „2025 SS 1H”
var SABLON_MACRO = '_Sablon Macro', SABLON_TERV = '_Sablon Terv';
var VERZIO = '2.23';
var NAP_SOROK = [10, 48, 86, 124];   // Terv sablon: napblokkok kezdősora
var GYAK_SABLON = 8, SOR_MAX = 4, NAP_BLOKK = 38; // sablon: napi 8 gyakorlathely × 4 sor; napblokk magassága
var INFO_LISTA = ['jó gyakorlat', 'kedvenc', 'nehéz a teremben', 'fájdalom', 'rossz gép', 'helyettesítve', 'semleges'];
var BETU = 12;                                  // egységes betűméret a gyakorlatsorokban
var ARCHIV_PREFIX = 'Edzés ';
var NAPNEVEK = ['hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat', 'vasárnap'];
var TZ = 'Europe/Budapest';

// ---- Törzsadatok ----

var KATALOGUS = [
  // Gyakorlat, Izomcsoport, Eszköz, Emelési lépcső (kg)
  ['Fekvenyomás', 'Mell', 'Rúd', 2.5],
  ['Ferdepados nyomás', 'Mell', 'Rúd', 2.5],
  ['Kábeles tárogatás', 'Mell', 'Kábel', 2.5],
  ['Evezés döntött törzzsel', 'Hát', 'Rúd', 2.5],
  ['Lehúzás széles fogással', 'Hát', 'Kábel', 5],
  ['Ülő kábeles evezés', 'Hát', 'Kábel', 5],
  ['Húzódzkodás', 'Hát', 'Testsúly + pótsúly', 2.5],
  ['Vállból nyomás állva', 'Váll', 'Rúd', 2.5],
  ['Oldalemelés', 'Váll', 'Kézisúlyzó', 1],
  ['Face Pull', 'Hátsó váll', 'Kábel', 5],
  ['Bicepsz állva rúddal', 'Bicepsz', 'Rúd', 2.5],
  ['Döntött ülő bicepsz', 'Bicepsz', 'Kézisúlyzó', 2],
  ['Kalapács bicepsz', 'Bicepsz', 'Kézisúlyzó', 2],
  ['Tricepsz letolás kábelen', 'Tricepsz', 'Kábel', 2.5],
  ['Fej fölötti tricepsz nyújtás kábelen', 'Tricepsz', 'Kábel', 2.5],
  ['Guggolás', 'Comb elülső', 'Rúd', 5],
  ['Lábtoló', 'Comb elülső', 'Gép', 10],
  ['Bolgár guggolás', 'Comb elülső / far', 'Kézisúlyzó', 2],
  ['Lábnyújtás', 'Comb elülső', 'Gép', 5],
  ['Felhúzás', 'Comb hátsó / hát', 'Rúd', 5],
  ['Román felhúzás', 'Comb hátsó', 'Rúd', 5],
  ['Lábhajlítás fekve', 'Comb hátsó', 'Gép', 5],
  ['Lábhajlítás ülve', 'Comb hátsó', 'Gép', 5],
  ['Vádli állva', 'Vádli', 'Gép', 5],
  ['Vádli ülve', 'Vádli', 'Gép', 5],
  ['Hasprés', 'Has', 'Kábel', 5]
];

var NAP_A = 'A – Felső (erő)';
var NAP_B = 'B – Alsó (guggolás)';
var NAP_C = 'C – Felső (volumen)';
var NAP_D = 'D – Alsó (felhúzás)';

var TERV = [
  // Nap, Sorrend, Gyakorlat, Sorozat, Ism min, Ism max, Cél RPE, Kezdősúly, Pihenő, Megjegyzés
  [NAP_A, 1, 'Fekvenyomás', 3, 4, 6, 8, 70, '2–3 perc', 'Kezdősúly: 2026/II. utolsó adat'],
  [NAP_A, 2, 'Evezés döntött törzzsel', 3, 6, 8, 8, 70, '2 perc', 'Kezdősúly: 2026/II.'],
  [NAP_A, 3, 'Vállból nyomás állva', 3, 6, 8, 8, '', '2 perc', 'Kezdősúly: első edzésen RPE 8-ra'],
  [NAP_A, 4, 'Lehúzás széles fogással', 3, 8, 10, 8, 50, '90 mp', 'Kezdősúly: 2026/II.'],
  [NAP_A, 5, 'Bicepsz állva rúddal', 3, 8, 10, 9, 20, '60–90 mp', 'Kezdősúly: 2026/II.'],
  [NAP_A, 6, 'Tricepsz letolás kábelen', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 1, 'Guggolás', 3, 5, 7, 8, '', '2–3 perc', 'Kezdősúly: első edzésen RPE 8-ra'],
  [NAP_B, 2, 'Román felhúzás', 3, 8, 10, 8, '', '2 perc', 'Kezdősúly: első edzésen'],
  [NAP_B, 3, 'Lábtoló', 3, 10, 12, 8, '', '90 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 4, 'Lábhajlítás fekve', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 5, 'Vádli állva', 3, 10, 15, 9, '', '60 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 6, 'Hasprés', 3, 10, 12, 9, 25, '60 mp', 'Kezdősúly: 2026/II.'],
  [NAP_C, 1, 'Ferdepados nyomás', 3, 8, 10, 8, 55, '2 perc', 'Kezdősúly: 2026/II.'],
  [NAP_C, 2, 'Ülő kábeles evezés', 3, 10, 12, 8, 55, '90 mp', 'Kezdősúly: 2025/II. adat alapján'],
  [NAP_C, 3, 'Húzódzkodás', 3, 6, 10, 8, 0, '2 perc', 'Súly = pótsúly (0 = saját testsúly)'],
  [NAP_C, 4, 'Kábeles tárogatás', 2, 12, 15, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_C, 5, 'Oldalemelés', 3, 12, 15, 9, '', '60 mp', 'Kezdősúly: első edzésen'],
  [NAP_C, 6, 'Face Pull', 3, 12, 15, 9, 55, '60 mp', 'Kezdősúly: 2026/II.'],
  [NAP_C, 7, 'Döntött ülő bicepsz', 3, 10, 12, 9, 10, '60 mp', 'Kezdősúly: 2026/II.; szuperszett a fej fölötti tricepsszel'],
  [NAP_C, 8, 'Fej fölötti tricepsz nyújtás kábelen', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen; szuperszett a döntött ülő bicepsszel'],
  [NAP_C, 9, 'Kalapács bicepsz', 2, 12, 15, 9, 12, '60 mp', 'Kezdősúly: 2026/II.'],
  [NAP_D, 1, 'Felhúzás', 3, 4, 6, 8, 100, '3 perc', 'Kezdősúly: 2026/II.'],
  [NAP_D, 2, 'Bolgár guggolás', 3, 8, 10, 8, '', '90 mp', 'Súly = egy kézisúlyzó; lábanként'],
  [NAP_D, 3, 'Lábnyújtás', 3, 12, 15, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_D, 4, 'Lábhajlítás ülve', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_D, 5, 'Vádli ülve', 3, 12, 20, 9, '', '60 mp', 'Kezdősúly: első edzésen'],
  [NAP_D, 6, 'Hasprés', 3, 10, 12, 9, 25, '60 mp', 'Kezdősúly: 2026/II.']
];

var NAP_A = 'A – Felső (erő)';
var NAP_B = 'B – Alsó (guggolás)';
var NAP_C = 'C – Felső (volumen)';
var NAP_D = 'D – Alsó (felhúzás)';

var TERV = [
  // Nap, Sorrend, Gyakorlat, Sorozat, Ism min, Ism max, Cél RPE, Kezdősúly, Pihenő, Megjegyzés
  [NAP_A, 1, 'Fekvenyomás', 3, 4, 6, 8, 70, '2–3 perc', 'Kezdősúly: 2026/II. utolsó adat'],
  [NAP_A, 2, 'Evezés döntött törzzsel', 3, 6, 8, 8, 70, '2 perc', 'Kezdősúly: 2026/II.'],
  [NAP_A, 3, 'Vállból nyomás állva', 3, 6, 8, 8, '', '2 perc', 'Kezdősúly: első edzésen RPE 8-ra'],
  [NAP_A, 4, 'Lehúzás széles fogással', 3, 8, 10, 8, 50, '90 mp', 'Kezdősúly: 2026/II.'],
  [NAP_A, 5, 'Bicepsz állva rúddal', 3, 8, 10, 9, 20, '60–90 mp', 'Kezdősúly: 2026/II.'],
  [NAP_A, 6, 'Tricepsz letolás kábelen', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 1, 'Guggolás', 3, 5, 7, 8, '', '2–3 perc', 'Kezdősúly: első edzésen RPE 8-ra'],
  [NAP_B, 2, 'Román felhúzás', 3, 8, 10, 8, '', '2 perc', 'Kezdősúly: első edzésen'],
  [NAP_B, 3, 'Lábtoló', 3, 10, 12, 8, '', '90 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 4, 'Lábhajlítás fekve', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 5, 'Vádli állva', 3, 10, 15, 9, '', '60 mp', 'Kezdősúly: első edzésen'],
  [NAP_B, 6, 'Hasprés', 3, 10, 12, 9, 25, '60 mp', 'Kezdősúly: 2026/II.'],
  [NAP_C, 1, 'Ferdepados nyomás', 3, 8, 10, 8, 55, '2 perc', 'Kezdősúly: 2026/II.'],
  [NAP_C, 2, 'Ülő kábeles evezés', 3, 10, 12, 8, 55, '90 mp', 'Kezdősúly: 2025/II. adat alapján'],
  [NAP_C, 3, 'Húzódzkodás', 3, 6, 10, 8, 0, '2 perc', 'Súly = pótsúly (0 = saját testsúly)'],
  [NAP_C, 4, 'Kábeles tárogatás', 2, 12, 15, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_C, 5, 'Oldalemelés', 3, 12, 15, 9, '', '60 mp', 'Kezdősúly: első edzésen'],
  [NAP_C, 6, 'Face Pull', 3, 12, 15, 9, 55, '60 mp', 'Kezdősúly: 2026/II.'],
  [NAP_C, 7, 'Döntött ülő bicepsz', 3, 10, 12, 9, 10, '60 mp', 'Kezdősúly: 2026/II.; szuperszett a fej fölötti tricepsszel'],
  [NAP_C, 8, 'Fej fölötti tricepsz nyújtás kábelen', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen; szuperszett a döntött ülő bicepsszel'],
  [NAP_C, 9, 'Kalapács bicepsz', 2, 12, 15, 9, 12, '60 mp', 'Kezdősúly: 2026/II.'],
  [NAP_D, 1, 'Felhúzás', 3, 4, 6, 8, 100, '3 perc', 'Kezdősúly: 2026/II.'],
  [NAP_D, 2, 'Bolgár guggolás', 3, 8, 10, 8, '', '90 mp', 'Súly = egy kézisúlyzó; lábanként'],
  [NAP_D, 3, 'Lábnyújtás', 3, 12, 15, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_D, 4, 'Lábhajlítás ülve', 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen'],
  [NAP_D, 5, 'Vádli ülve', 3, 12, 20, 9, '', '60 mp', 'Kezdősúly: első edzésen'],
  [NAP_D, 6, 'Hasprés', 3, 10, 12, 9, 25, '60 mp', 'Kezdősúly: 2026/II.']
];

var BEALLITASOK = [
  // Név (named range), Megnevezés, Érték, Megjegyzés
  ['F_CH', 'Kalóriatényező – szénhidrát (kcal/g)', 4.1, 'Az eredeti tábla értéke'],
  ['F_FEH', 'Kalóriatényező – fehérje (kcal/g)', 4.1, 'Az eredeti tábla értéke'],
  ['F_ZSIR', 'Kalóriatényező – zsír (kcal/g)', 9.1, 'Az eredeti tábla napi értéke (a cél sorban 9,3 volt – most egységesen ' +
      'ez)'],
  ['CEL_CH', 'Napi cél – szénhidrát (g)', 170, 'Új negyedév első hetének célja; utána hetente a Napi bevitel lap Cél ' +
      'sorában módosítható'],
  ['CEL_FEH', 'Napi cél – fehérje (g)', 180, 'Lásd fent'],
  ['CEL_ZSIR', 'Napi cél – zsír (g)', 45, 'Lásd fent'],
  ['CEL_KCAL', 'Napi cél – kalória (számított)', '=CEL_CH*F_CH+CEL_FEH*F_FEH+CEL_ZSIR*F_ZSIR', 'Képlet, ne írd felül'],
  ['CEL_LEPES', 'Napi cél – lépésszám', 10000, 'Állítsd a saját célodra'],
  ['HATAR_LASSU', 'Heti súlyváltozás – „túl lassú” határ (kg)', -0.1, 'Efölött: kalóriacsökkentési javaslat (Heti fül)'],
  ['HATAR_GYORS', 'Heti súlyváltozás – „túl gyors” határ (kg)', -0.5, 'Ez alatt: kalóriaemelési javaslat (Heti fül)'],
  ['KCAL_LEPES', 'Kalóriamódosítás lépése (kcal)', 100, 'A heti javaslat ekkora lépésben módosít'],
  ['RPE_HATAR', 'Súlyemelés max. RPE', 9, 'Ha minden sorozat elérte a tartomány tetejét, de az RPE efölött volt: ' +
      'nincs emelés'],
  ['RPE_DUPLA', 'Dupla emelés max. RPE', 7, 'Ha minden sorozat elérte a tartomány tetejét és az RPE legfeljebb ' +
      'ennyi: 2 lépcső emelés'],
  ['CSOKK_ARANY', 'Súlycsökkentés mértéke', 0.1, '2 egymást követő sikertelen edzés után ennyivel csökken a súly'],
  ['PROGRAM_KEZDET', 'Program kezdete (dátum)', 'MA', 'Ettől számolja a programhetet és a deloadot'],
  ['DELOAD_GYAK', 'Deload gyakorisága (hét)', 6, 'Minden hányadik programhét legyen könnyített (0 = nincs)'],
  ['DELOAD_ARANY', 'Deload súlycsökkentés', 0.1, 'Deload héten a súly ennyivel kisebb, a sorozatszám eggyel kevesebb'],
  ['NAP_ELTOLAS', 'Edzésnapok a héten (A,B,C,D… sorrendben, 0 = hétfő)', '0,1,3,4', 'Alapból A=hétfő, B=kedd, C=csütörtök, D=péntek'],
  ['ARCHIV_MASOLAT', 'Lezárt hét másolata rejtett lapként', 'IGEN', 'IGEN / NEM – a Napló mindig megkapja az adatot']
];

// ======================= MENÜ, TRIGGEREK =======================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Edzéskövető')
    .addItem('Következő hét (hét lezárása)', 'kovetkezoHet')
    .addItem('Aktuális hét céljainak újraszámolása', 'aktualisHetUjra')
    .addItem('Gyakorlat-értékelés összesítése', 'ertekelesFrissites')
    .addItem('Napi összesítők (kg × ism.) – eredmények megtartásával', 'napiOsszesitokFrissites')
    .addItem('Utolsó hétváltás visszavonása', 'hetvaltasVisszavonasa')
    .addItem('Következő negyedév napi lapja', 'kovetkezoNegyedevLap')
    .addItem('Visszaállítás az 1. hétre (tesztadatok törlése)', 'visszaallitasElsoHetre')
    .addItem('Napi lapok frissítése (Fajta lista, súlyváltozás képletek)', 'napiLapokFrissitese')
    .addItem('Izomcsoport-színek alkalmazása (Katalógus után)', 'aktualisHetSzinezes')
    .addSeparator()
    .addItem('Telepítés / javítás', 'telepites')
    .addToUi();
}

/** Telepíthető onEdit: a „Következő hét ▶” jelölőnégyzet (telefonon is működik). */
function edzesSzerkesztes(e) {
  try {
    var sh = e.range.getSheet(), a1 = e.range.getA1Notation();
    if (e.range.getValue() !== true) return;
    if (sh.getName() === LAP.EDZES && a1 === 'B4') { kovetkezoHet(); return; }
    if (sh.getName().indexOf(NAPI_PREFIX) === 0 && a1 === 'C3') {
      e.range.setValue(false);
      kovetkezoNegyedevLap();
    }
  } catch (err) {
    console.error(err);
    try { e.source.toast('Hiba: ' + err.message, 'Edzéskövető', 15); } catch (x) {}
  }
}

// ======================= TELEPÍTÉS =======================

var TELEPITES_LEPESEK = [
  ['beallitasok', function (ss) { lapBeallitasok_(ss); }],
  ['katalogus', function (ss) { lapKatalogus_(ss); }],
  ['katalogus_szinek', function (ss) { katalogusSzinek_(ss); }],
  ['terv', function (ss) { lapTerv_(ss); }],
  ['naplo', function (ss) { lapNaplo_(ss); }],
  ['takaritas_v1', function (ss) { takaritasV1_(ss); }],
  ['sablon', function (ss) { sablonImport_(ss); }],
  ['napi', function (ss) { lapNapi_(ss); }],
  ['napi_regi_torles', function (ss) { regiNapiLapokTorlese_(ss); }],
  ['napi_bevitel', function (ss) { var h = hetfo_(new Date()); lapNapiBevitel_(ss, negyedev_(h).ev, negyedev_(h).q); }],
  ['napi_osszefuzes', function (ss) { napiOsszefuzes_(ss); }],
  ['napi_lapok_frissites', function (ss) { napiLapokFrissitese_(ss); }],
  ['seged', function (ss) { lapSeged_(ss); }],
  ['heti', function (ss) { lapHeti_(ss); }],
  ['osszevetes', function (ss) { lapOsszevetes_(ss); }],
  ['negyedev', function (ss) { lapNegyedev_(ss); }],
  ['trend', function (ss) { lapTrend_(ss); }],
  ['edzes', function (ss) { lapEdzes_(ss); }],
  ['utmutato', function (ss) { lapUtmutato_(ss); }],
  ['trigger', function (ss) { triggerBeallitas_(ss); }],
  ['sorrend', function (ss) { lapSorrend_(ss); }]
];

function telepites() {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getDocumentProperties();
  var kesz = JSON.parse(props.getProperty('TELEPITES23_KESZ') || '[]');
  var start = Date.now();
  // Képletek angol (vesszős) szintaxissal → írás közben en_US, a végén hu_HU.
  ss.setSpreadsheetLocale('en_US');
  ss.setSpreadsheetTimeZone(TZ);
  SpreadsheetApp.flush();
  try {
    for (var i = 0; i < TELEPITES_LEPESEK.length; i++) {
      var nev = TELEPITES_LEPESEK[i][0];
      if (kesz.indexOf(nev) >= 0) continue;
      if (Date.now() - start > 270000) {
        var uz = 'Telepítés folytatása szükséges: futtasd újra a telepites függvényt ' +
            '(hátralévő lépés: ' + nev + ').';
        console.log(uz); ss.toast(uz, 'Edzéskövető', 20);
        return;
      }
      var t0 = Date.now();
      TELEPITES_LEPESEK[i][1](ss);
      SpreadsheetApp.flush();
      console.log('Lépés kész: ' + nev + ' (' + Math.round((Date.now() - t0) / 1000) + ' mp)');
      kesz.push(nev);
      props.setProperty('TELEPITES23_KESZ', JSON.stringify(kesz));
    }
    props.deleteProperty('TELEPITES23_KESZ');
    console.log('Telepítés kész.');
    ss.toast('Telepítés kész. Kezdés: Edzés és Napi bevitel fül.', 'Edzéskövető', 20);
    var e = ss.getSheetByName(LAP.EDZES); if (e) ss.setActiveSheet(e);
  } finally {
    ss.setSpreadsheetLocale('hu_HU');
  }
}

/** Képletet író művelet futtatása en_US területi beállítás mellett (utána visszaállít). */
function kepletModban_(ss, fn) {
  var l = ss.getSpreadsheetLocale();
  if (l !== 'en_US') { ss.setSpreadsheetLocale('en_US'); SpreadsheetApp.flush(); }
  try { return fn(); } finally {
    if (l !== 'en_US') { SpreadsheetApp.flush(); ss.setSpreadsheetLocale(l); }
  }
}

/** v1.x maradványok: Form leválasztása, Ajánlás és Form_válaszok fül törlése, régi trigger. */
function takaritasV1_(ss) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'urlapBekuldes') ScriptApp.deleteTrigger(t);
  });
  var props = PropertiesService.getDocumentProperties();
  var id = props.getProperty('FORM_ID');
  if (id) {
    try { FormApp.openById(id).removeDestination(); } catch (e) { console.log('Form leválasztás: ' +
        e.message); }
    props.deleteProperty('FORM_ID');
  }
  SpreadsheetApp.flush();
  [LAP.VALASZOK, LAP.AJANLAS].forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && ss.getSheets().length > 1) { try { ss.deleteSheet(sh); } catch (e) { console.log(n + ': ' +
        e.message); } }
  });
  var alap = ss.getSheetByName('Munkalap1') || ss.getSheetByName('Sheet1');
  if (alap && ss.getSheets().length > 1) ss.deleteSheet(alap);
}

function triggerBeallitas_(ss) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var f = t.getHandlerFunction();
    if (f === 'edzesSzerkesztes' || f === 'urlapBekuldes') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('edzesSzerkesztes').forSpreadsheet(ss).onEdit().create();
}

function lapSorrend_(ss) {
  var sorrend = [LAP.UTMUTATO, LAP.EDZES];
  ss.getSheets().map(function (s) { return s.getName(); })
    .filter(function (n) { return n.indexOf(NAPI_PREFIX) === 0; }).sort().reverse()
    .forEach(function (n) { sorrend.push(n); });
  sorrend = sorrend.concat([LAP.OSSZEVETES, LAP.NEGYEDEV, LAP.TREND, LAP.HETI, LAP.NAPI, LAP.NAPLO, LAP.ERTEKELES,
    LAP.TERV, LAP.KATALOGUS, LAP.BEALLITASOK]);
  sorrend.forEach(function (nev, i) {
    var sh = ss.getSheetByName(nev);
    if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
  });
  var seg = ss.getSheetByName(LAP.SEGED); if (seg) seg.hideSheet();
}

function q_(nev) { return "'" + nev + "'"; }

function lap_(ss, nev) {
  return ss.getSheetByName(nev) || ss.insertSheet(nev);
}

function torol_(sh) {
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
}

function fejlec_(sh, sor, ertekek) {
  var r = sh.getRange(sor, 1, 1, ertekek.length);
  r.setValues([ertekek]).setFontWeight('bold').setBackground('#1f3b57').setFontColor('#ffffff').setWrap(true);
  return r;
}

function cim_(sh, szoveg) {
  sh.getRange('A1').setValue(szoveg).setFontSize(14).setFontWeight('bold');
}

function lapBeallitasok_(ss) {
  var sh = lap_(ss, LAP.BEALLITASOK);
  sh.clear();
  cim_(sh, 'Beállítások');
  sh.getRange('A2').setValue('A sárga cellák bemenetek, átírhatók. A képletek a nevesített ' +
      'tartományokra hivatkoznak.');
  fejlec_(sh, 4, ['Megnevezés', 'Érték', 'Megjegyzés']);
  BEALLITASOK.forEach(function (b, i) {
    var sor = 5 + i;
    sh.getRange(sor, 1).setValue(b[1]);
    var c = sh.getRange(sor, 2);
    if (typeof b[2] === 'string' && b[2].charAt(0) === '=') {
      c.setFormula(b[2]);
    } else {
      c.setValue(b[2]).setBackground('#fff2cc');
    }
    if (b[0] === 'PROGRAM_KEZDET') {
      var regi = PropertiesService.getDocumentProperties().getProperty('PROGRAM_KEZDET');
      var kezd = regi ? new Date(regi) : hetfo_(new Date());
      PropertiesService.getDocumentProperties().setProperty('PROGRAM_KEZDET', kezd.toISOString());
      c.setValue(kezd).setNumberFormat('yyyy.mm.dd.');
    }
    if (b[0] === 'NAP_ELTOLAS' || b[0] === 'ARCHIV_MASOLAT') c.setNumberFormat('@').setValue(b[2]);
    sh.getRange(sor, 3).setValue(b[3]);
    ss.setNamedRange(b[0], c);
  });
  sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 110); sh.setColumnWidth(3, 420);
  sh.setFrozenRows(4);
}

function beallitas_(nev) {
  var r = SpreadsheetApp.getActive().getRangeByName(nev);
  return r ? r.getValue() : null;
}

function lapKatalogus_(ss) {
  var sh = lap_(ss, LAP.KATALOGUS);
  if (sh.getLastRow() > 1) return; // meglévő adatot nem írunk felül
  sh.clear();
  fejlec_(sh, 1, ['Gyakorlat', 'Izomcsoport', 'Eszköz', 'Emelési lépcső (kg)']);
  sh.getRange(2, 1, KATALOGUS.length, 4).setValues(KATALOGUS);
  sh.getRange(2, 4, KATALOGUS.length, 1).setBackground('#fff2cc');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 220); sh.setColumnWidth(2, 150); sh.setColumnWidth(3, 150); sh.setColumnWidth(4, 130);
}

function lapTerv_(ss) {
  var sh = lap_(ss, LAP.TERV);
  if (sh.getLastRow() > 1) return;
  sh.clear();
  fejlec_(sh, 1, ['Edzésnap', 'Sorrend', 'Gyakorlat', 'Sorozat', 'Ism. min', 'Ism. max', 'Cél RPE', 'Kezdősúly (kg)', 'Pihenő', 'Megjegyzés']);
  sh.getRange(2, 1, TERV.length, 10).setValues(TERV);
  sh.getRange(2, 4, TERV.length, 5).setBackground('#fff2cc');
  var gyakRule = SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getSheetByName(LAP.KATALOGUS).getRange('A2:A200'), true).setAllowInvalid(false).build();
  sh.getRange('C2:C200').setDataValidation(gyakRule);
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 170); sh.setColumnWidth(3, 220); sh.setColumnWidth(10, 280);
}

function lapNaplo_(ss) {
  var sh = lap_(ss, LAP.NAPLO);
  if (sh.getLastRow() === 0) {
    fejlec_(sh, 1, ['Dátum', 'Edzésnap', 'Gyakorlat', 'Sorozat', 'Súly (kg)', 'Ismétlés', 'RPE', 'Megjegyzés', 'Rögzítve']);
  }
  sh.getRange('J1').setFormula('={"Volumen (kg)";ARRAYFORMULA(IF(E2:E="","",E2:E*F2:F))}');
  sh.getRange('K1').setFormula('={"e1RM ' +
      '(kg)";ARRAYFORMULA(IF((E2:E="")+(F2:F=""),"",ROUND(E2:E*(1+F2:F/30),1)))}');
  sh.getRange('L1').setFormula('={"Hét";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A-WEEKDAY(A2:A,2)+4)&"-H"&TEXT(ISOWEEKNUM(A2:A),"00")))}');
  sh.getRange('M1').setFormula('={"Hétszám";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A-WEEKDAY(A2:A,2)+4)*100+ISOWEEKNUM(A2:A)))}');
  sh.getRange('N1').setFormula('={"Negyedév";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A)&" ' +
      'Q"&ROUNDUP(MONTH(A2:A)/3,0)))}');
  sh.getRange('J1:N1').setFontWeight('bold').setBackground('#5b7a99').setFontColor('#ffffff');
  sh.getRange('A2:A').setNumberFormat('yyyy.mm.dd.');
  sh.getRange('I2:I').setNumberFormat('yyyy.mm.dd. hh:mm');
  sh.setFrozenRows(1);
  sh.setColumnWidth(2, 160); sh.setColumnWidth(3, 200);
}

// ======================= IZOMCSOPORT-SZÍNEK =======================

var IZOM_SZINEK = {
  'Mell': '#b6d7a8',               // zöld
  'Hát': '#9fc5e8',                // kék
  'Váll': '#b4a7d6',               // lila
  'Hátsó váll': '#d9d2e9',         // halványlila
  'Bicepsz': '#f9cb9c',            // narancs
  'Tricepsz': '#ffe599',           // sárga
  'Comb elülső': '#ea9999',        // piros
  'Comb elülső / far': '#e6b8af',  // téglavörös
  'Comb hátsó': '#dd7e6b',         // sötétebb piros
  'Comb hátsó / hát': '#e6b8af',   // téglavörös
  'Vádli': '#ead1dc',              // rózsaszín
  'Has': '#d9d9d9'                 // szürke
};

/** Katalógus E oszlop: „Szín” – izomcsoport szerinti alapszín, a cella háttere mutatja; átírható. */
function katalogusSzinek_(ss) {
  var sh = ss.getSheetByName(LAP.KATALOGUS);
  var n = Math.max(sh.getLastRow() - 1, 0);
  fejlec_(sh, 1, ['Gyakorlat', 'Izomcsoport', 'Eszköz', 'Emelési lépcső (kg)', 'Szín (hex)']);
  if (!n) return;
  var adat = sh.getRange(2, 1, n, 5).getValues();
  var ertek = [], hatter = [];
  adat.forEach(function (r) {
    var szin = String(r[4] || '').trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(szin)) szin = IZOM_SZINEK[r[1]] || '#ffffff';
    ertek.push([szin]); hatter.push([szin]);
  });
  sh.getRange(2, 5, n, 1).setValues(ertek).setBackgrounds(hatter);
  sh.setColumnWidth(5, 100);
  sh.getRange('E1').setNote('A gyakorlat színe az Edzés lapon. Írd át hex kódra (pl. #ea9999), ' +
      'majd menü: Izomcsoport-színek alkalmazása.');
}

function gyakorlatSzinek_(ss) {
  var sh = ss.getSheetByName(LAP.KATALOGUS);
  var m = {};
  if (sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(function (r) {
    var c = String(r[4] || '').trim();
    m[r[0]] = /^#[0-9a-fA-F]{6}$/.test(c) ? c : (IZOM_SZINEK[r[1]] || null);
  });
  return m;
}

/** Az Edzés lap gyakorlatainak színezése (név, Infó, Info oszlop) izomcsoport szerint. */
function edzesSzinezes_(ss, sh) {
  var szinek = gyakorlatSzinek_(ss);
  var n = sh.getLastRow();
  var adat = sh.getRange(1, 12, n, 3).getValues();
  var bg = sh.getRange(1, 1, n, 3).getBackgrounds();
  for (var i = 0; i < n; i++) {
    var c = adat[i][0] === 'S' ? szinek[adat[i][1]] : null;
    if (c) bg[i] = [c, c, c];
  }
  sh.getRange(1, 1, n, 3).setBackgrounds(bg);
}

function aktualisHetSzinezes() {
  var ss = SpreadsheetApp.getActive();
  katalogusSzinek_(ss);
  var sh = ss.getSheetByName(LAP.EDZES);
  if (sh) edzesSzinezes_(ss, sh);
}

// ======================= SABLONOK =======================

/** Az eredeti „2025 SS 1H” fájl üres sablonfüleinek átmásolása (rejtve). */
function sablonImport_(ss) {
  var forras = null;
  [[SABLON_MACRO, 'Macro üres'], [SABLON_TERV, 'Terv üres']].forEach(function (p) {
    if (ss.getSheetByName(p[0])) return;
    if (!forras) forras = SpreadsheetApp.openById(EREDETI_FAJL_ID);
    var src = forras.getSheetByName(p[1]);
    if (!src) throw new Error('Az eredeti fájlban nincs „' + p[1] + '” fül.');
    var m = src.copyTo(ss).setName(p[0]);
    m.hideSheet();
  });
}

function sablonbol_(ss, sablonNev, ujNev) {
  var sab = ss.getSheetByName(sablonNev);
  if (!sab) { sablonImport_(ss); sab = ss.getSheetByName(sablonNev); }
  var sh = sab.copyTo(ss).setName(ujNev);
  sh.showSheet();
  sh.setFrozenRows(0); sh.setFrozenColumns(0);
  return sh;
}

// ======================= NAPI ADATOK =======================

function lapNapi_(ss) {
  var sh = lap_(ss, LAP.NAPI);
  sh.getRange(1, 1, sh.getMaxRows(), 10).clearContent();
  fejlec_(sh, 1, ['Dátum', 'Testsúly (kg)', 'Szénhidrát (g)', 'Fehérje (g)', 'Zsír (g)', 'Lépésszám', 'Cardio', 'Edzés fajta', 'Infó', 'Kalória']);
  sh.getRange('K1').setFormula('={"Edzés";MAP(A2:A,LAMBDA(d,IF(d="","",IFERROR(TEXTJOIN(", ' +
      '",TRUE,UNIQUE(FILTER(' + q_(LAP.NAPLO) + '!B2:B,' + q_(LAP.NAPLO) + '!A2:A=d))),""))))}');
  sh.getRange('L1').setFormula('={"Hét";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A-WEEKDAY(A2:A,2)+4)&"-H"&TEXT(ISOWEEKNUM(A2:A),"00")))}');
  sh.getRange('M1').setFormula('={"Negyedév";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A)&" ' +
      'Q"&ROUNDUP(MONTH(A2:A)/3,0)))}');
  sh.getRange('N1').setFormula('={"Hétszám";ARRAYFORMULA(IF(A2:A="","",YEAR(A2:A-WEEKDAY(A2:A,2)+4)*100+ISOWEEKNUM(A2:A)))}');
  sh.getRange('K1:N1').setFontWeight('bold').setBackground('#5b7a99').setFontColor('#ffffff');
  sh.getRange('A2:A').setNumberFormat('yyyy.mm.dd.');
  sh.getRange('A1').setNote('Ez a lap képlettel töltődik a „Napi bevitel” lapokból – ide ne írj.');
  sh.setFrozenRows(1);
}

/** v2.0-s (nem sablon alapú) napi lapok törlése – csak ha nincs bennük valódi adat a sablonon kívül. */
function regiNapiLapokTorlese_(ss) {
  ss.getSheets().forEach(function (sh) {
    if (sh.getName().indexOf(NAPI_PREFIX) === 0 && String(sh.getRange('A1').getValue()).indexOf('Napi bevitel –') === 0) {
      ss.deleteSheet(sh);
    }
  });
}

/** A Napi adattábla A2 képlete: az összes „Napi bevitel” lap napi sorai, dátum szerint. */
function napiOsszefuzes_(ss) {
  kepletModban_(ss, function () {
    var lapok = ss.getSheets().map(function (s) { return s.getName(); })
      .filter(function (n) { return n.indexOf(NAPI_PREFIX) === 0; }).sort();
    var sh = ss.getSheetByName(LAP.NAPI);
    sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), 10).clearContent();
    if (!lapok.length) return;
    var reszek = lapok.map(function (n) {
      var s = q_(n) + '!';
      var osz = ['B', 'I', 'D', 'E', 'F', 'K', 'N', 'M', 'O', 'H'].map(function (c) { return s + c + '8:' +
          c; });
      return 'IFERROR(FILTER({' + osz.join(',') + '},ISNUMBER(' + s +
          'B8:B)),{"","","","","","","","","",""})';
    });
    sh.getRange('A2').setFormula('=QUERY({' + reszek.join(';') +
        '},"select * where Col1 is not null order by Col1",0)');
  });
}

function negyedev_(d) {
  var q = Math.floor(d.getMonth() / 3) + 1;
  return { ev: d.getFullYear(), q: q, kezd: new Date(d.getFullYear(), (q - 1) * 3, 1), veg: new Date(d.getFullYear(), q * 3, 0) };
}

function napiLapNev_(ev, q) { return NAPI_PREFIX + ev + ' Q' + q; }

/** A negyedév hetei: azok a hetek, amelyek hétfője a negyedévbe esik. */
function negyedevHetfoi_(ev, q) {
  var nq = { kezd: new Date(ev, (q - 1) * 3, 1), veg: new Date(ev, q * 3, 0) };
  var h = hetfo_(nq.kezd);
  if (h < nq.kezd) h.setDate(h.getDate() + 7);
  var lista = [];
  while (h <= nq.veg) { lista.push(new Date(h)); h.setDate(h.getDate() + 7); }
  return lista;
}

/** Negyedéves napi lap az eredeti „Macro üres” sablonból (elrendezés, színek, legördülők változatlanok). */
function lapNapiBevitel_(ss, ev, q) {
  var nev = napiLapNev_(ev, q);
  if (ss.getSheetByName(nev)) return false;
  var hetek = negyedevHetfoi_(ev, q), n = hetek.length, BL = 10, ELSO = 7, SABLON_HETEK = 13;
  var sh = sablonbol_(ss, SABLON_MACRO, nev);
  // hetek száma a negyedévhez igazítva (sablon: 13 hét)
  if (n > SABLON_HETEK) {
    for (var x = SABLON_HETEK; x < n; x++) {
      var forr = sh.getRange(ELSO + (x - 1) * BL, 1, BL, 24);
      forr.copyTo(sh.getRange(ELSO + x * BL, 1));
      sh.getRange(ELSO + x * BL + 1, 1).setValue((x + 1) + '.hét');
    }
  } else if (n < SABLON_HETEK) {
    sh.deleteRows(ELSO + n * BL, (SABLON_HETEK - n) * BL);
  }
  sh.getRange('A5').setValue(ev + ' Q' + q);
  sh.getRange('B8').setValue(hetek[0]);
  // Kalória képletek egységesen a Beállítások tényezőivel; első hét célja a Beállításokból
  kepletModban_(ss, function () {
    var hOszlop = [];
    for (var i = 0; i < n; i++) {
      var r0 = ELSO + i * BL;
      hOszlop.push(['Kalória ']);
      for (var d = 1; d <= 7; d++) {
        var r = r0 + d;
        hOszlop.push(['=IF(COUNT(D' + r + ':F' + r + ')=0,"",ROUND(N(D' + r + ')*F_CH+N(E' + r +
            ')*F_FEH+N(F' + r + ')*F_ZSIR,0))']);
      }
      hOszlop.push(['=IFERROR(ROUND(AVERAGE(H' + (r0 + 1) + ':H' + (r0 + 7) + '),0),"")']);
      var rc = r0 + 9;
      hOszlop.push(['=ROUND(N(D' + rc + ')*F_CH+N(E' + rc + ')*F_FEH+N(F' + rc + ')*F_ZSIR,0)']);
    }
    sh.getRange(ELSO, 8, n * BL, 1).setValues(hOszlop);
    sh.getRange('D16:F16').setValues([['=CEL_CH', '=CEL_FEH', '=CEL_ZSIR']]);
  });
  napiLapVezerlok_(ss, sh);
  napiValtozasKepletek_(ss, sh);
  napiOsszefuzes_(ss);
  return true;
}

/** Fajta legördülő a Terv edzésnapjaiból (+ Cardio, Egyéb). */
function fajtaLista_(ss) {
  var shT = ss.getSheetByName(LAP.TERV);
  var l = [];
  shT.getRange(2, 1, Math.max(shT.getLastRow() - 1, 1), 1).getValues().forEach(function (r) { if (r[0] && l.indexOf(r[0]) < 0) l.push(r[0]); });
  return l.concat(['Cardio', 'Egyéb']);
}

/** Napi lap: Következő negyedév jelölőnégyzet (B3) és a Fajta legördülő frissítése. */
function napiLapVezerlok_(ss, sh) {
  var regi = sh.getRange('B3');                   // v2.2: itt volt a jelölőnégyzet
  if (regi.getDataValidation() !== null) regi.removeCheckboxes();
  sh.getRange('A3').clearContent();
  // felirat a B3-ban, jobbra igazítva: a jelölőnégyzet (C3) előtt áll, és balra kifut az üres A3-ba
  sh.getRange('B3').setValue('Következő negyedév ▶').setFontWeight('bold')
    .setHorizontalAlignment('right').setWrap(false);
  var cb = sh.getRange('C3');
  if (cb.getDataValidation() === null) cb.insertCheckboxes();
  cb.setValue(false);
  var szabaly = SpreadsheetApp.newDataValidation().requireValueInList(fajtaLista_(ss), true).setAllowInvalid(true).build();
  var b = sh.getRange(1, 2, sh.getLastRow(), 1).getValues();
  for (var i = 7; i < b.length; i++) {           // 8. sortól: napi sorok (B = dátum)
    if (b[i][0] instanceof Date) sh.getRange(i + 1, 13).setDataValidation(szabaly);
  }
  fajtaSzinek_(ss, sh);
  // Telefonra keskeny oszlopok, fejlécsorok tördelve
  [40, 72, 58, 42, 42, 38, 52, 50, 50, 40, 52, 56, 72, 44, 100].forEach(function (w, i) { sh.setColumnWidth(i +
      1, w); });
  for (var j = 0; j < b.length; j++) {
    if (String(b[j][0]).indexOf('Heti átlag') === 0 && j >= 8) sh.getRange(j - 7, 1, 1, 15).setWrap(true).setFontSize(9);
  }
}

/** Fajta (M) színkód: felső testes napok kék, alsó testes napok piros árnyalat, Cardio zöld, Egyéb szürke. */
function fajtaSzinkod_(ss) {
  var kek = ['#9fc5e8', '#cfe2f3', '#6fa8dc'], piros = ['#ea9999', '#f4cccc', '#e06666'], egyeb = ['#b4a7d6', '#f9cb9c', '#ffe599'];
  var ik = 0, ip = 0, ie = 0, m = {};
  fajtaLista_(ss).forEach(function (n) {
    if (n === 'Cardio') m[n] = '#b6d7a8';
    else if (n === 'Egyéb') m[n] = '#d9d9d9';
    else if (/felső/i.test(n)) m[n] = kek[ik++ % kek.length];
    else if (/alsó/i.test(n)) m[n] = piros[ip++ % piros.length];
    else m[n] = egyeb[ie++ % egyeb.length];
  });
  return m;
}

function fajtaSzinek_(ss, sh) {
  var tart = sh.getRange(8, 13, Math.max(sh.getLastRow() - 7, 1), 1);
  var szinek = fajtaSzinkod_(ss);
  var szabalyok = sh.getConditionalFormatRules().filter(function (r) {   // korábbi M oszlopos szabályok ki
    return !r.getRanges().some(function (g) { return g.getColumn() === 13 && g.getNumColumns() === 1; });
  });
  Object.keys(szinek).forEach(function (n) {
    szabalyok.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(n).setBackground(szinek[n]).setRanges([tart]).build());
  });
  sh.setConditionalFormatRules(szabalyok);
}

/** Minden napi lapon frissíti a vezérlőket és a testsúly-változás képleteit. */
function napiLapokFrissitese_(ss) {
  ss.getSheets().forEach(function (sh) {
    if (sh.getName().indexOf(NAPI_PREFIX) !== 0) return;
    napiLapVezerlok_(ss, sh);
    napiValtozasKepletek_(ss, sh);
  });
}

/**
 * Testsúly: heti átlag és a −/+ oszlop (J) hétfői bejegyzés nélkül is.
 *  Heti átlag (I): a hét bármely napi bejegyzéseinek átlaga.
 *  J felső (a hét 1. sora): eltérés az előző, adatot tartalmazó hét átlagától
 *    (1. héten: a hét átlaga − a hét első bejegyzése, ahogy az eredetiben).
 *  J alsó (a hét 5. sora): eltérés a negyedév első testsúly-bejegyzésétől.
 */
function napiValtozasKepletek_(ss, sh) {
  var b = sh.getRange(1, 2, sh.getLastRow(), 1).getValues();
  var atlagSorok = [];
  for (var i = 0; i < b.length; i++) if (String(b[i][0]).indexOf('Heti átlag') === 0) atlagSorok.push(i + 1);
  if (!atlagSorok.length) return;
  var elso = atlagSorok[0] - 7, utolso = atlagSorok[atlagSorok.length - 1] - 1;   // napi sorok tartománya
  var elsoBej = 'INDEX(FILTER($I$' + elso + ':$I$' + utolso + ',ISNUMBER($B$' + elso + ':$B$' + utolso +
      '),$I$' + elso + ':$I$' + utolso + '<>""),1)';
  kepletModban_(ss, function () {
    atlagSorok.forEach(function (ra, w) {
      var d1 = ra - 7, d7 = ra - 1;
      sh.getRange(ra, 9).setFormula('=IFERROR(ROUND(AVERAGE(I' + d1 + ':I' + d7 + '),2),"")');
      var felso;
      if (w === 0) {
        felso = '=IFERROR(IF(I' + ra + '="","",ROUND(I' + ra + '-INDEX(FILTER(I' + d1 + ':I' + d7 + ',I' + d1 +
            ':I' + d7 + '<>""),1),2)),"")';
      } else {
        var elozok = atlagSorok.slice(0, w).map(function (r) { return 'I' + r; }).join(';');
        felso = '=IFERROR(IF(I' + ra + '="","",LET(p,{' + elozok + '},f,FILTER(p,p<>""),ROUND(I' + ra +
            '-INDEX(f,ROWS(f)),2))),"")';
      }
      sh.getRange(d1, 10).setFormula(felso);
      sh.getRange(d1 + 4, 10).setFormula('=IFERROR(IF(I' + ra + '="","",ROUND(I' + ra + '-' + elsoBej +
          ',2)),"")');
    });
  });
}

function napiLapokFrissitese() { napiLapokFrissitese_(SpreadsheetApp.getActive()); }

function kovetkezoNegyedevLap() {
  var ss = SpreadsheetApp.getActive();
  var lapok = ss.getSheets().map(function (s) { return s.getName(); }).filter(function (n) { return n.indexOf(NAPI_PREFIX) === 0; }).sort();
  var ev, q;
  if (lapok.length) {
    var m = lapok[lapok.length - 1].match(/(\d{4}) Q(\d)/);
    ev = +m[1]; q = +m[2] + 1; if (q > 4) { q = 1; ev++; }
  } else { var nq = negyedev_(new Date()); ev = nq.ev; q = nq.q; }
  var uj = lapNapiBevitel_(ss, ev, q);
  lapSorrend_(ss);
  var sh = ss.getSheetByName(napiLapNev_(ev, q)); if (sh) ss.setActiveSheet(sh);
  ss.toast((uj ? 'Elkészült: ' : 'Már létezik: ') + napiLapNev_(ev, q), 'Edzéskövető', 10);
}

/** Lezárt edzésnapnál a napi lapon az Edzés oszlopba „edzés” kerül (ha üres). */
function napiEdzesJelol_(ss, datum, napNev) {
  var h = hetfo_(datum), nq = negyedev_(h);
  var sh = ss.getSheetByName(napiLapNev_(nq.ev, nq.q));
  if (!sh) return;
  var b = sh.getRange(1, 2, sh.getLastRow(), 1).getValues();
  var kulcs = Utilities.formatDate(datum, TZ, 'yyyy-MM-dd');
  for (var i = 0; i < b.length; i++) {
    if (b[i][0] instanceof Date && Utilities.formatDate(b[i][0], TZ, 'yyyy-MM-dd') === kulcs) {
      var lm = sh.getRange(i + 1, 12, 1, 2), v = lm.getValues()[0];
      try { lm.setValues([[v[0] || 'edzés', v[1] || napNev || '']]); } catch (e) {}
      return;
    }
  }
}

function lapSeged_(ss) {
  var sh = lap_(ss, LAP.SEGED);
  sh.clear();
  sh.getRange('A1').setFormula('=IFERROR(SORT(UNIQUE(FILTER(' + q_(LAP.NAPLO) + '!L2:L,' + q_(LAP.NAPLO) +
      '!L2:L<>"")),1,FALSE),"")');
  sh.getRange('B1').setFormula('=IFERROR(SORT(UNIQUE(FILTER(' + q_(LAP.NAPLO) + '!N2:N,' + q_(LAP.NAPLO) +
      '!N2:N<>"")),1,FALSE),"")');
  sh.getRange('C1').setFormula('=FILTER(' + q_(LAP.KATALOGUS) + '!A2:A,' + q_(LAP.KATALOGUS) + '!A2:A<>"")');
  sh.hideSheet();
}

function lapHeti_(ss) {
  var sh = lap_(ss, LAP.HETI);
  sh.clear();
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  cim_(sh, 'Heti összesítés – testsúly, táplálkozás, aktivitás');
  sh.getRange('A3').setFormula(
    '=IFERROR(QUERY(' + q_(LAP.NAPI) + '!A1:N,"select L, avg(B), avg(J), avg(C), avg(D), avg(E), avg(F), ' +
        'count(G), count(B) ' +
    'where L is not null and (B is not null or J is not null) group by L order by L ' +
    'label L \'Hét\', avg(B) \'Átl. súly (kg)\', avg(J) \'Átl. kcal\', avg(C) \'Átl. CH (g)\', avg(D) \'Átl. fehérje (g)\', ' +
    'avg(E) \'Átl. zsír (g)\', avg(F) \'Átl. lépés\', count(G) \'Cardio napok\', count(B) \'Mérések\'",1),"Még nincs napi adat")');
  sh.getRange('J3:N3').setValues([['Δ súly (kg)', 'Kalória javaslat', 'Δ kcal a célhoz', 'Fehérje (g/kg)', 'Edzésnapok']]);
  sh.getRange('J5').setFormula('=ARRAYFORMULA(IF((A5:A400="")+(B5:B400="")+(B4:B399=""),"",ROUND(B5:B400-B4:B399,2)))');
  sh.getRange('K5').setFormula('=ARRAYFORMULA(IF(J5:J400="","",IF(J5:J400>HATAR_LASSU,"−"&KCAL_LEPES&" ' +
      'kcal",IF(J5:J400<HATAR_GYORS,"+"&KCAL_LEPES&" kcal","tartsd"))))');
  sh.getRange('L4').setFormula('=ARRAYFORMULA(IF((A4:A400="")+(C4:C400=""),"",ROUND(C4:C400-CEL_KCAL,0)))');
  sh.getRange('M4').setFormula('=ARRAYFORMULA(IF((A4:A400="")+(B4:B400="")+(E4:E400=""),"",ROUND(E4:E400/B4:B400,2)))');
  sh.getRange('N4').setFormula('=MAP(A4:A400,LAMBDA(w,IF(w="","",COUNTUNIQUEIFS(' + q_(LAP.NAPLO) + '!A2:A,' +
      q_(LAP.NAPLO) + '!L2:L,w))))');
  sh.getRange('A3:N3').setFontWeight('bold').setBackground('#1f3b57').setFontColor('#ffffff').setWrap(true);
  sh.getRange('B4:B400').setNumberFormat('0.00');
  sh.getRange('C4:H400').setNumberFormat('0');
  sh.setFrozenRows(3);
  sh.setFrozenColumns(1);
  var chart = sh.newChart().asLineChart()
    .addRange(sh.getRange('A3:B200'))
    .setNumHeaders(1)
    .setOption('title', 'Heti átlagos testsúly')
    .setOption('legend', { position: 'none' })
    .setPosition(3, 16, 0, 0)
    .build();
  sh.insertChart(chart);
}

function lapOsszevetes_(ss) {
  var sh = lap_(ss, LAP.OSSZEVETES);
  torol_(sh);
  sh.clearConditionalFormatRules();
  var N = q_(LAP.NAPLO);
  cim_(sh, 'Heti összevetés – adott hét az előző edzéshéttel');
  sh.getRange('A2').setValue('Hét (választható):');
  sh.getRange('B2').setFormula('=IFERROR(' + q_(LAP.SEGED) + '!A1,"")').setBackground('#fff2cc');
  sh.getRange('A3').setValue('Előző edzéshét:');
  sh.getRange('B3').setFormula('=IFERROR(INDEX(' + q_(LAP.SEGED) + '!A1:A300,MATCH(B2,' + q_(LAP.SEGED) +
      '!A1:A300,0)+1),"")');
  sh.getRange('D2').setValue('Edzésnapok:');
  sh.getRange('E2').setFormula('=IF(B2="","",COUNTUNIQUEIFS(' + N + '!A2:A,' + N + '!L2:L,B2))');
  sh.getRange('D3').setValue('Edzésnapok:');
  sh.getRange('E3').setFormula('=IF(B3="","",COUNTUNIQUEIFS(' + N + '!A2:A,' + N + '!L2:L,B3))');
  sh.getRange('B2').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getSheetByName(LAP.SEGED).getRange('A1:A300'), true).setAllowInvalid(true).build());

  fejlec_(sh, 5, ['Edzésnap', 'Gyakorlat', 'Top súly', 'Ism. össz.', 'e1RM', 'Volumen', 'e1RM előző', 'Volumen előző', 'Δ e1RM', 'Δ e1RM %', 'Δ volumen', 'Irány']);
  var T = q_(LAP.TERV);
  sh.getRange('A6').setFormula('=FILTER({' + T + '!A2:A,' + T + '!C2:C},' + T + '!C2:C<>"")');
  function m(oszlop, kep) { sh.getRange(oszlop + '6').setFormula(kep); }
  var g = 'B6:B80';
  m('C', '=MAP(' + g + ',LAMBDA(g,IF(OR(g="",$B$2=""),"",LET(v,MAXIFS(' + N + '!E2:E,' + N + '!C2:C,g,' + N +
      '!L2:L,$B$2),IF(v=0,"",v)))))');
  m('D', '=MAP(' + g + ',LAMBDA(g,IF(OR(g="",$B$2=""),"",LET(v,SUMIFS(' + N + '!F2:F,' + N + '!C2:C,g,' + N +
      '!L2:L,$B$2),IF(v=0,"",v)))))');
  m('E', '=MAP(' + g + ',LAMBDA(g,IF(OR(g="",$B$2=""),"",LET(v,MAXIFS(' + N + '!K2:K,' + N + '!C2:C,g,' + N +
      '!L2:L,$B$2),IF(v=0,"",v)))))');
  m('F', '=MAP(' + g + ',LAMBDA(g,IF(OR(g="",$B$2=""),"",LET(v,SUMIFS(' + N + '!J2:J,' + N + '!C2:C,g,' + N +
      '!L2:L,$B$2),IF(v=0,"",v)))))');
  m('G', '=MAP(' + g + ',LAMBDA(g,IF(OR(g="",$B$3=""),"",LET(v,MAXIFS(' + N + '!K2:K,' + N + '!C2:C,g,' + N +
      '!L2:L,$B$3),IF(v=0,"",v)))))');
  m('H', '=MAP(' + g + ',LAMBDA(g,IF(OR(g="",$B$3=""),"",LET(v,SUMIFS(' + N + '!J2:J,' + N + '!C2:C,g,' + N +
      '!L2:L,$B$3),IF(v=0,"",v)))))');
  m('I', '=MAP(E6:E80,G6:G80,LAMBDA(a,b,IF(OR(a="",b=""),"",ROUND(a-b,1))))');
  m('J', '=MAP(E6:E80,G6:G80,LAMBDA(a,b,IF(OR(a="",b=""),"",a/b-1)))');
  m('K', '=MAP(F6:F80,H6:H80,LAMBDA(a,b,IF(OR(a="",b=""),"",a-b)))');
  m('L', '=MAP(I6:I80,LAMBDA(d,IF(d="","",IF(d>0,"↑",IF(d<0,"↓","=")))))');
  sh.getRange('J6:J80').setNumberFormat('0.0%');
  var rules = [
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('↑').setBackground('#d9ead3').setFontColor('#274e13').setRanges([sh.getRange('L6:L80')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('↓').setBackground('#f4cccc').setFontColor('#990000').setRanges([sh.getRange('L6:L80')]).build()
  ];
  sh.setConditionalFormatRules(rules);
  sh.setFrozenRows(5);
  sh.setFrozenColumns(2);
  sh.setColumnWidth(1, 160); sh.setColumnWidth(2, 200);
}

function lapNegyedev_(ss) {
  var sh = lap_(ss, LAP.NEGYEDEV);
  torol_(sh);
  sh.clearConditionalFormatRules();
  var N = q_(LAP.NAPLO), D = q_(LAP.NAPI);
  cim_(sh, 'Negyedéves progresszió');
  sh.getRange('A2').setValue('Negyedév (választható):');
  sh.getRange('B2').setFormula('=IFERROR(' + q_(LAP.SEGED) + '!B1,"")').setBackground('#fff2cc');
  sh.getRange('B2').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getSheetByName(LAP.SEGED).getRange('B1:B100'), true).setAllowInvalid(true).build());

  fejlec_(sh, 5, ['Gyakorlat', 'Edzések', 'Első hét', 'e1RM első hét', 'Utolsó hét', 'e1RM utolsó hét', 'Δ e1RM', 'Δ e1RM %', 'Max súly', 'Össz. volumen']);
  sh.getRange('A6').setFormula('=IFERROR(SORT(UNIQUE(FILTER(' + N + '!C2:C,' + N + '!N2:N=$B$2))),"")');
  var g = 'A6:A80';
  var f = function (o, k) { sh.getRange(o + '6').setFormula(k); };
  var hetTxt = 'INT(w/100)&"-H"&TEXT(MOD(w,100),"00")';
  f('B', '=MAP(' + g + ',LAMBDA(g,IF(g="","",COUNTUNIQUEIFS(' + N + '!A2:A,' + N + '!C2:C,g,' + N +
      '!N2:N,$B$2))))');
  f('C', '=MAP(' + g + ',LAMBDA(g,IF(g="","",LET(w,MINIFS(' + N + '!M2:M,' + N + '!C2:C,g,' + N +
      '!N2:N,$B$2),' + hetTxt + '))))');
  f('D', '=MAP(' + g + ',LAMBDA(g,IF(g="","",LET(w,MINIFS(' + N + '!M2:M,' + N + '!C2:C,g,' + N +
      '!N2:N,$B$2),MAXIFS(' + N + '!K2:K,' + N + '!C2:C,g,' + N + '!M2:M,w)))))');
  f('E', '=MAP(' + g + ',LAMBDA(g,IF(g="","",LET(w,MAXIFS(' + N + '!M2:M,' + N + '!C2:C,g,' + N +
      '!N2:N,$B$2),' + hetTxt + '))))');
  f('F', '=MAP(' + g + ',LAMBDA(g,IF(g="","",LET(w,MAXIFS(' + N + '!M2:M,' + N + '!C2:C,g,' + N +
      '!N2:N,$B$2),MAXIFS(' + N + '!K2:K,' + N + '!C2:C,g,' + N + '!M2:M,w)))))');
  f('G', '=MAP(D6:D80,F6:F80,LAMBDA(a,b,IF(OR(a="",b=""),"",ROUND(b-a,1))))');
  f('H', '=MAP(D6:D80,F6:F80,LAMBDA(a,b,IF(OR(a="",b="",a=0),"",b/a-1)))');
  f('I', '=MAP(' + g + ',LAMBDA(g,IF(g="","",MAXIFS(' + N + '!E2:E,' + N + '!C2:C,g,' + N + '!N2:N,$B$2))))');
  f('J', '=MAP(' + g + ',LAMBDA(g,IF(g="","",SUMIFS(' + N + '!J2:J,' + N + '!C2:C,g,' + N + '!N2:N,$B$2))))');
  sh.getRange('H6:H80').setNumberFormat('0.0%');
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setBackground('#d9ead3').setRanges([sh.getRange('G6:H80')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0).setBackground('#f4cccc').setRanges([sh.getRange('G6:H80')]).build()
  ]);

  // Testsúly és táplálkozás blokk
  sh.getRange('L5:M5').setValues([['Testsúly és táplálkozás', 'Érték']]).setFontWeight('bold').setBackground('#1f3b57').setFontColor('#ffffff');
  var q = '$B$2';
  var sorok = [
    ['Kezdő heti átlagsúly (kg)', '=IFERROR(LET(w,MINIFS(' + D + '!N2:N,' + D + '!M2:M,' + q +
        '),ROUND(AVERAGEIFS(' + D + '!B2:B,' + D + '!N2:N,w),2)),"")'],
    ['Utolsó heti átlagsúly (kg)', '=IFERROR(LET(w,MAXIFS(' + D + '!N2:N,' + D + '!M2:M,' + q +
        '),ROUND(AVERAGEIFS(' + D + '!B2:B,' + D + '!N2:N,w),2)),"")'],
    ['Súlyváltozás (kg)', '=IF(OR(M6="",M7=""),"",ROUND(M7-M6,2))'],
    ['Átlag kalória', '=IFERROR(ROUND(AVERAGEIFS(' + D + '!J2:J,' + D + '!M2:M,' + q + '),0),"")'],
    ['Átlag fehérje (g)', '=IFERROR(ROUND(AVERAGEIFS(' + D + '!D2:D,' + D + '!M2:M,' + q + '),0),"")'],
    ['Átlag lépésszám', '=IFERROR(ROUND(AVERAGEIFS(' + D + '!F2:F,' + D + '!M2:M,' + q + '),0),"")'],
    ['Edzésnapok száma', '=IF(' + q + '="","",COUNTUNIQUEIFS(' + N + '!A2:A,' + N + '!N2:N,' + q + '))'],
    ['Javuló gyakorlatok (Δ e1RM > 0)', '=COUNTIF(G6:G80,">0")'],
    ['Romló gyakorlatok (Δ e1RM < 0)', '=COUNTIF(G6:G80,"<0")']
  ];
  sorok.forEach(function (s, i) {
    sh.getRange(6 + i, 12).setValue(s[0]);
    sh.getRange(6 + i, 13).setFormula(s[1]);
  });
  sh.setFrozenRows(5);
  sh.setFrozenColumns(1);
  sh.setColumnWidth(1, 200); sh.setColumnWidth(12, 240);
}

function lapTrend_(ss) {
  var sh = lap_(ss, LAP.TREND);
  torol_(sh);
  sh.getCharts().forEach(function (c) { sh.removeChart(c); });
  cim_(sh, 'Gyakorlat trend – heti legjobb e1RM');
  sh.getRange('A2').setValue('Gyakorlat:');
  sh.getRange('B2').setValue('Fekvenyomás').setBackground('#fff2cc');
  sh.getRange('B2').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getSheetByName(LAP.SEGED).getRange('C1:C200'), true).setAllowInvalid(true).build());
  sh.getRange('A4').setFormula(
    '=IFERROR(QUERY(' + q_(LAP.NAPLO) + '!A1:N,"select L, max(K), max(E), sum(J) where C = \'"&B2&"\' group by L order by L ' +
    'label L \'Hét\', max(K) \'e1RM (kg)\', max(E) \'Top súly (kg)\', sum(J) \'Volumen (kg)\'",1),"Nincs adat ehhez a gyakorlathoz")');
  sh.getRange('A4:D4').setFontWeight('bold');
  var chart = sh.newChart().asLineChart()
    .addRange(sh.getRange('A4:C150'))
    .setNumHeaders(1)
    .setOption('title', 'e1RM és top súly hetente')
    .setPosition(4, 6, 0, 0)
    .build();
  sh.insertChart(chart);
  sh.setColumnWidth(2, 200);
}

// ======================= EDZÉS (HETI) LAP =======================
// Az eredeti „Terv üres” sablon: napblokk kezdősora NAP_SOROK; blokkon belül
// +1: Elvégezve / Cél / Eredmény, +2: fejléc, +3…: gyakorlatonként 4 sor (név a 2. sorban),
// oszlopok: A Gyakorlat, B Infó, C Info, D Sorozat, E Cél súly, F Cél ism., G Cél RPE,
// H Eredmény súly, I Eredmény ism., J Eredmény RPE. Rejtett L1: deload jelző.

function lapEdzes_(ss) {
  var sh = ss.getSheetByName(LAP.EDZES);
  var het = sh ? sh.getRange('B2').getValue() : null;
  if (!(het instanceof Date)) het = hetfo_(new Date());
  hetFeltoltes_(ss, het);
}

function napEltolasok_() {
  var v = String(beallitas_('NAP_ELTOLAS') || '0,1,3,4').split(/[,; ]+/).map(Number).filter(function (x) { return !isNaN(x); });
  return v.length ? v : [0, 1, 3, 4];
}

function deloadHet_(programHet) {
  var gyak = szam_(beallitas_('DELOAD_GYAK')) || 0;
  return gyak > 0 && programHet > 0 && programHet % gyak === 0;
}

function kovetkezoDeload_(programHet) {
  var gyak = szam_(beallitas_('DELOAD_GYAK')) || 0;
  if (!gyak) return null;
  var n = programHet; while (n % gyak !== 0) n++;
  return n;
}

/** Napló → gyakorlatonként, dátum szerint csoportosított edzések (deload hetek nélkül). */
function naploEdzesek_(ss) {
  var shN = ss.getSheetByName(LAP.NAPLO);
  var utolso = utolsoAdatsor_(shN);
  var naplo = utolso >= 2 ? shN.getRange(2, 1, utolso - 1, 8).getValues() : [];
  var gy = {};
  naplo.forEach(function (r) {
    if (!(r[0] instanceof Date) || !r[2]) return;
    if (String(r[7]).indexOf('DELOAD') >= 0) return;
    var k = Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd');
    gy[r[2]] = gy[r[2]] || {};
    gy[r[2]][k] = gy[r[2]][k] || [];
    var nm = String(r[7] || '').match(/NEH=([^;]+)/);
    gy[r[2]][k].push({ sorozat: r[3], suly: szam_(r[4]) || 0, ism: szam_(r[5]) || 0, rpe: szam_(r[6]), neh: nm ? nm[1].trim() : '' });
  });
  return gy;
}

/**
 * Edzésnehézség (a nap „Edzés nehézsége” legördülője) – elsőbbséget élvez a dupla progresszióval szemben.
 *  nagyon könnyű: emelésnél +1 extra súlylépcső; ismétlésnövelésnél +2 ism. (+1 helyett)
 *  könnyű / közepes / üres: nincs módosítás
 *  nehéz: emelés elhalasztva (súly marad, ism. a tartomány tetején); +1 ism. helyett az előző ismétlés
 *  nagyon nehéz (1. alkalom): tartás – mint „nehéz”, az „ismételd” is marad
 *  nagyon nehéz (2. egymás után, ugyanannál a gyakorlatnál): súly −10%, ism. a tartomány alja +2; sorozatot nem vesz el
 */
function nehezsegKorrekcio_(p, neh, terv, ut, elNeh) {
  if (!neh || !ut.length) return p;
  var elozoSuly = ut[0].suly;
  var elozoIsm = ut.map(function (s) { return s.ism; });
  var kerek = function (x) { return Math.max(0, Math.round(x * 4) / 4); };
  var csokkKerek = function (x) { var g = Math.min(terv.lepes, 2.5); return Math.max(0, Math.round(x / g) * g); };
  if (neh === 'nagyon könnyű') {
    if (p.dontes === 'Emelés') { p.suly = kerek(p.suly +
        terv.lepes); p.ok += ' +1 lépcső (nagyon könnyű edzés)'; }
    else if (p.dontes === 'Tartás +1 ism.') { p.celIsm = p.celIsm.map(function (c) { return Math.min(c +
        1, terv.max); }); p.ok = '+2 ism. (nagyon könnyű edzés)'; }
  } else if (neh === 'nehéz' || neh === 'nagyon nehéz') {
    var nagyon = neh === 'nagyon nehéz', masodik = nagyon && elNeh === 'nagyon nehéz';
    if (masodik) {
      p.suly = csokkKerek(elozoSuly * (1 - terv.csokkArany));
      p.celIsm = p.celIsm.map(function () { return Math.min(terv.min + 2, terv.max); });
      p.ok = 'Csökkentés (2. nagyon nehéz edzés egymás után)';
      return p;
    }
    if (p.dontes === 'Emelés') {
      p.suly = elozoSuly; p.celIsm = p.celIsm.map(function () { return terv.max; });
      p.ok = 'Emelés elhalasztva (' + neh + ' edzés)';
    } else if (p.dontes === 'Tartás +1 ism.') {
      p.celIsm = p.celIsm.map(function (c, i) { return i < elozoIsm.length ? elozoIsm[i] : terv.min; });
      p.ok = 'Ismétlés tartása (' + neh + ' edzés)';
    } else if (nagyon && p.dontes === 'Csökkentés') {
      p.suly = elozoSuly;
      p.celIsm = p.celIsm.map(function (c, i) { return i < elozoIsm.length ? elozoIsm[i] : terv.min; });
      p.ok = 'Tartás (nagyon nehéz edzés)';
    }
  }
  return p;
}

/** A megadott hét Edzés lapja az eredeti sablonból. Napokként annyi gyakorlat, ahány a Tervben van,
 *  gyakorlatonként annyi sor, ahány sorozat. Rejtett jelölők: L ('D' nap, 'S' sorozat, 'N' nehézség sor),
 *  M = gyakorlat neve, N = sorozat sorszáma; L1 = deload. */
function hetFeltoltes_(ss, het, elozoB) {
  het = hetfo_(het);
  var infoMap = utolsoErtekelesek_(ss);           // gyakorlat → utolsó naplózott Infó
  if (elozoB) Object.keys(elozoB).forEach(function (k) { if (elozoB[k]) infoMap[k] = elozoB[k]; });
  var kezdet = beallitas_('PROGRAM_KEZDET');
  var pHet = kezdet instanceof Date ? programHete_(het, kezdet) : 1;
  var deload = deloadHet_(pHet), kovD = kovetkezoDeload_(pHet);

  var lepesek = {};
  var shK = ss.getSheetByName(LAP.KATALOGUS);
  shK.getRange(2, 1, Math.max(shK.getLastRow() - 1, 1), 4).getValues().forEach(function (r) { if (r[0]) lepesek[r[0]] = szam_(r[3]) || 2.5; });
  var szinek = gyakorlatSzinek_(ss);
  var rpeHatar = szam_(beallitas_('RPE_HATAR')) || 9;
  var rpeDupla = szam_(beallitas_('RPE_DUPLA')) || 7;
  var csokk = szam_(beallitas_('CSOKK_ARANY')) || 0.1;
  var deloadArany = szam_(beallitas_('DELOAD_ARANY')) || 0.1;
  var gy = naploEdzesek_(ss);
  var shT = ss.getSheetByName(LAP.TERV);
  var tervSorok = shT.getRange(2, 1, Math.max(shT.getLastRow() - 1, 1), 8).getValues().filter(function (r) { return r[2]; });
  var napok = [];
  tervSorok.forEach(function (t) { if (napok.indexOf(t[0]) < 0) napok.push(t[0]); });
  if (napok.length > NAP_SOROK.length) throw new Error('A sablon legfeljebb ' + NAP_SOROK.length +
      ' edzésnapot kezel.');
  var eltol = napEltolasok_();

  // 1) Heti terv kiszámolása (gyakorlatonként: súly, sorozat, cél ismétlések, javaslat)
  var terv = napok.map(function (nap) {
    return tervSorok.filter(function (t) { return t[0] === nap; }).map(function (t) {
      var nev = t[2];
      var tv = {
        sorozat: szam_(t[3]) || 3, min: szam_(t[4]) || 8, max: szam_(t[5]) || 12, rpeCel: szam_(t[6]) || 8,
        kezdo: t[7] === '' ? '' : szam_(t[7]), rpeHatar: rpeHatar, rpeDupla: rpeDupla, lepes: lepesek[nev] || 2.5, csokkArany: csokk
      };
      var ed = gy[nev] ? Object.keys(gy[nev]).sort() : [];
      var srt = function (a, b) { return a.sorozat - b.sorozat; };
      var ut = ed.length ? gy[nev][ed[ed.length - 1]].sort(srt) : [];
      var el = ed.length > 1 ? gy[nev][ed[ed.length - 2]].sort(srt) : [];
      var dn = dontes_(tv, ut, el);
      var p = { nev: nev, dontes: dn.dontes, sorozat: tv.sorozat, suly: dn.suly, celIsm: celIsmetlesek_(dn, tv, ut), rpe: tv.rpeCel,
                ok: dn.dontes === 'Tartás +1 ism.' ? '+1 ism.' : (dn.dupla ? 'Emelés, 2 lépcső (RPE ≤ ' +
                    rpeDupla + ')' : dn.dontes),
                tart: tv.min + '–' + tv.max + ' · RPE ' + String(tv.rpeCel).replace('.', ',') };
      var neh = ut.length ? (ut.filter(function (s) { return s.neh; })[0] || {}).neh : '';
      var elNeh = el.length ? (el.filter(function (s) { return s.neh; })[0] || {}).neh : '';
      p = nehezsegKorrekcio_(p, neh, tv, ut, elNeh);
      if (deload && p.suly !== '') {
        p.sorozat = Math.max(1, p.sorozat - 1);
        var dg = Math.min(tv.lepes, 2.5); p.suly = Math.round(p.suly * (1 - deloadArany) / dg) * dg;
        p.celIsm = p.celIsm.map(function () { return tv.min; });
        p.rpe = 7; p.ok = 'Deload';
      }
      if (dn.dontes === 'Kezdés' && p.suly === '') p.ok = 'Kezdés: súly RPE ' + tv.rpeCel + '-ra';
      p.sorozat = Math.max(1, p.sorozat);
      var vc = valtozasCimke_(p, ut, deload, tv.sorozat);
      p.cimke = vc.cimke; p.szin = vc.szin;
      return p;
    });
  });

  // 2) Lap a sablonból
  var regi = ss.getSheetByName(LAP.EDZES);
  var poz = regi ? regi.getIndex() : 2;
  if (regi) ss.deleteSheet(regi);
  var sh = sablonbol_(ss, SABLON_TERV, LAP.EDZES);
  ss.setActiveSheet(sh); ss.moveActiveSheet(Math.min(poz, ss.getNumSheets()));

  // 3) Sorok igazítása alulról felfelé
  for (var ni = NAP_SOROK.length - 1; ni >= 0; ni--) {
    var d0 = NAP_SOROK[ni];
    if (ni >= napok.length) { sh.deleteRows(d0, Math.min(NAP_BLOKK, sh.getMaxRows() - d0 + 1)); continue; }
    var lista = terv[ni], db = lista.length;
    if (db < GYAK_SABLON) {
      sh.deleteRows(d0 + 3 + db * 4, (GYAK_SABLON - db) * 4);
    } else if (db > GYAK_SABLON) {
      var minta = sh.getRange(d0 + 3 + (GYAK_SABLON - 1) * 4, 1, 4, 10);
      sh.insertRowsAfter(d0 + 2 + GYAK_SABLON * 4, (db - GYAK_SABLON) * 4);
      for (var x = GYAK_SABLON; x < db; x++) {
        var cel = sh.getRange(d0 + 3 + x * 4, 1, 4, 10);
        minta.copyTo(cel, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
        minta.copyTo(cel, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
      }
    }
    for (var k = db - 1; k >= 0; k--) {          // gyakorlatonként a sorozatszámhoz igazítva
      var g = d0 + 3 + k * 4, n = lista[k].sorozat;
      if (n < 4) sh.deleteRows(g + n, 4 - n);
      else if (n > 4) {
        sh.insertRowsAfter(g + 3, n - 4);
        sh.getRange(g + 3, 1, 1, 10).copyTo(sh.getRange(g +
            4, 1, n - 4, 10), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      }
    }
  }

  // 4) Fejléc (a sablon fekete felső sávjában fehér betűvel)
  var vege = new Date(het); vege.setDate(vege.getDate() + 6);
  sh.getRange('A1:J4').setFontColor('#ffffff').setFontFamily('Comfortaa');
  sh.getRange('A1').setValue('Edzés – heti terv és eredmény').setFontWeight('bold').setFontSize(BETU);
  sh.getRange('A2:B2').setValues([['Hét:', het]]);
  sh.getRange('B2').setNumberFormat('yyyy.mm.dd.');
  sh.getRange('A3').setValue('Programhét: ' + pHet + '  ·  Deload: ' +
      (deload ? 'IGEN – könnyített hét' : 'nem') +
    '  ·  Következő deload: ' + (kovD ? kovD + '. programhét' : '–'));
  if (deload) sh.getRange('A3').setFontWeight('bold').setFontColor('#9fc5e8');
  sh.getRange('A4').setValue('Következő hét ▶').setFontWeight('bold').setHorizontalAlignment('right');
  sh.getRange('B4').insertCheckboxes().setValue(false);
  sh.getRange('L1').setValue(deload);
  var nq = negyedev_(het);
  sh.getRange('A7').setValue(nq.ev + ' Q' + nq.q + '  (' + Utilities.formatDate(het, TZ, 'yyyy.MM.dd.') +
      ' – ' + Utilities.formatDate(vege, TZ, 'MM.dd.') + ')');
  var a8 = sh.getRange('A8');
  if (pHet > 20 || pHet < 1) a8.clearDataValidations();
  a8.setValue(pHet + '.hét');
  sh.getRange('A7:A8').setFontSize(11).setWrap(false);
  sh.getRange('A2:A4').setFontSize(10);
  sh.getRange('A3').setFontSize(8);

  // 5) Napok kitöltése felülről lefelé
  var d = NAP_SOROK[0];
  // B: a sablon fix (csak B oszlopos) összevonásai helyett gyakorlatonként vonjuk össze; a több oszlopos (pl.
  // A:C) marad
  sh.getRange(d, 2, sh.getMaxRows() - d + 1, 1).getMergedRanges().forEach(function (m) {
    if (m.getColumn() === 2 && m.getNumColumns() === 1) m.breakApart();
  });
  napok.forEach(function (nap, ni) {
    var lista = terv[ni];
    var R = lista.reduce(function (s, p) { return s + p.sorozat; }, 0);
    var dt = new Date(het); dt.setDate(dt.getDate() + (eltol[ni] !== undefined ? eltol[ni] : ni));
    var napSzoveg = nap + '  ·  ' + Utilities.formatDate(dt, TZ, 'MM.dd.') + ' ' + NAPNEVEK[(dt.getDay() +
        6) % 7];
    sh.getRange(d, 1, 1, 2).setValues([[napSzoveg, '']]);
    sh.getRange(d, 1).setFontSize(12).setFontWeight('bold').setWrap(false);
    sh.getRange(d, 12, 1, 2).setValues([['D', dt]]);
    var nevek = [], blokk = [], jel = [], hatter = [], cSzin = [], kKeplet = [], bErt = [];
    var sor = d + 3;
    var hTer = sh.getRange(sor, 1, R, 3).getBackgrounds();
    var idx = 0;
    lista.forEach(function (p) {
      var szin = szinek[p.nev];
      for (var s = 0; s < p.sorozat; s++) {
        nevek.push([s === 0 ? p.nev : '']);
        bErt.push([s === 0 ? (infoMap[p.nev] || '') : '']);
        var cTxt = s === 0 ? szovegBiztos_(p.cimke) : (s === 1 ? p.tart : '');
        if (s === 0 && p.sorozat === 1) cTxt += '\n' + p.tart;
        blokk.push([cTxt, 1, p.suly, p.celIsm[s] !== undefined ? p.celIsm[s] : p.celIsm[p.celIsm.length - 1], p.rpe, '', '', '']);
        cSzin.push([s === 0 ? p.szin : '#666666']);
        var rr = sor + idx;
        kKeplet.push(['=IF(I' + rr + '="","",LET(w,IF(H' + rr + '="",N(E' + rr + '),IFERROR(VALUE(H' + rr +
            '),0)),c,N(E' + rr + '),i,IFERROR(VALUE(I' + rr + '),0),f,N(F' + rr +
            '),IF(OR(AND(c>0,w<c),i<f),"▼",IF(OR(AND(c>0,w>c),i>f),"▲","="))))']);
        jel.push(['S', p.nev, s + 1]);
        hatter.push(szin ? [szin, szin, szin] : hTer[idx]);
        idx++;
      }
    });
    if (R) {
      sh.getRange(sor, 1, R, 1).setValues(nevek);
      sh.getRange(sor, 2, R, 1).clearDataValidations();   // a sablon régi Infó listája elutasítaná az új értékeket
      sh.getRange(sor, 2, R, 1).setValues(bErt);
      sh.getRange(sor, 3, R, 8).setValues(blokk);
      sh.getRange(sor, 3, R, 1).setFontColors(cSzin).setWrap(true);
      sh.getRange(sor, 5, R, 1).setNumberFormat('0.0');   // cél súly
      sh.getRange(sor, 6, R, 1).setNumberFormat('0');     // cél ism.
      sh.getRange(sor, 7, R, 1).setNumberFormat('0.0');   // cél RPE
      sh.getRange(sor, 8, R, 1).setNumberFormat('0.0');   // eredmény súly (a sablonban szöveg volt)
      sh.getRange(sor, 9, R, 1).setNumberFormat('0');     // eredmény ism.
      sh.getRange(sor, 10, R, 1).setNumberFormat('0.0');  // eredmény RPE
      sh.getRange(d + 2, 1, 1, 11).setWrap(true).setFontSize(9);
      kepletModban_(ss, function () { sh.getRange(sor, 11, R, 1).setValues(kKeplet); });
      sh.getRange(d + 2, 10).copyTo(sh.getRange(d + 2, 11), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      sh.getRange(sor, 11, R, 1).setHorizontalAlignment('center').setFontSize(BETU).setFontWeight('bold');
      sh.getRange(sor, 12, R, 3).setValues(jel);
      sh.getRange(sor, 1, R, 3).setBackgrounds(hatter);
      sh.getRange(sor, 1, R, 10).setFontSize(BETU).setFontFamily('Comfortaa');
      sh.getRange(sor, 1, R, 1).setFontWeight('bold').setVerticalAlignment('middle').setWrap(true).setFontSize(10);
      // Telefonos elrendezés: Infó/Info kicsi, cél szürke, eredmény hangsúlyos
      sh.getRange(sor, 2, R, 2).setFontSize(8).setVerticalAlignment('middle');
      sh.getRange(sor, 4, R, 1).setFontSize(8).setFontColor('#999999').setHorizontalAlignment('center');
      sh.getRange(sor, 5, R, 3).setFontSize(10).setFontColor('#666666').setHorizontalAlignment('center');
      sh.getRange(sor, 8, R, 3).setFontSize(11).setFontWeight('bold').setHorizontalAlignment('center');
      sh.getRange(sor, 2, R, 1).setDataValidation(SpreadsheetApp.newDataValidation()
        .requireValueInList(INFO_LISTA, true).setAllowInvalid(true).build());
      sh.getRange(d + 2, 1, 1, 11).setValues([['Gyakorlat', 'Infó', 'Info', '#', 'Súly', 'Ism', 'RPE', 'Súly', 'Ism', 'RPE', '▲▼']])
        .setFontSize(8).setWrap(false).setHorizontalAlignment('center');
      var g = sor;
      lista.forEach(function (p) {                 // név összevonása a gyakorlat soraira
        if (p.sorozat > 1) { try { sh.getRange(g, 1, p.sorozat, 1).merge(); sh.getRange(g, 2, p.sorozat, 1).merge(); } catch (e) {} }
        g += p.sorozat;
      });
    }
    sh.getRange(d + 3 + R, 12).setValue('N');      // Edzés nehézsége sor
    var nSor = d + 3 + R;
    sh.getRange(nSor, 1, 1, 2).setFontSize(10).setFontWeight('bold').setWrap(false);
    sh.getRange(nSor, 1).setValue('Nehézség ▸');
    // A sablonban C:C (2 sor) már össze van vonva a legördülőhöz – új összevonás nem kell (hibát okozott)
    sh.getRange(nSor, 3).setFontSize(10).setFontWeight('bold').setHorizontalAlignment('left').setWrap(false);
    d = d + 3 + R + 3;
  });
  // K oszlop: heti eredmény a célhoz képest – ▲ zöld, ▼ piros, = szürke
  var kTart = sh.getRange(1, 11, sh.getMaxRows(), 1);
  var cf = sh.getConditionalFormatRules().filter(function (r) { return !r.getRanges().some(function (g) { return g.getColumn() === 11; }); });
  cf.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('▲').setFontColor('#38761d').setBackground('#d9ead3').setRanges([kTart]).build());
  cf.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('▼').setFontColor('#cc0000').setBackground('#f4cccc').setRanges([kTart]).build());
  cf.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('=').setFontColor('#666666').setRanges([kTart]).build());
  sh.setConditionalFormatRules(cf);
  // Telefonra keskeny oszlopok (a sablon szélességei helyett)
  [88, 52, 80, 16, 36, 24, 26, 38, 26, 26, 20].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange('A3').setWrap(false);
  sh.hideColumns(12, 3);
  napiOsszesitok_(ss, sh);
  return sh;
}

/** A kód által a hétváltáskor beállított változás az előző edzéshez képest (a döntés alapján): ikon + szín +
    ok. */
function valtozasCimke_(p, ut, deload, tervSor) {
  var szam = function (x) { return String(Math.round(x * 100) / 100).replace('.', ','); };
  if (!ut.length) return { cimke: '● ' + p.ok, szin: '#666666' };
  var dS = p.suly === '' ? 0 : p.suly - ut[0].suly;
  var reszek = [], fel = false, le = false;
  if (dS > 0) { reszek.push('▲ +' + szam(dS) + ' kg'); fel = true; }
  else if (dS < 0) { reszek.push('▼ ' + szam(dS) + ' kg'); le = true; }
  else {
    var m = String(p.ok).match(/\+(\d) ism/);
    if (m) { reszek.push('▲ +' + m[1] + ' ism.'); fel = true; }
  }
  if (p.sorozat < tervSor) { reszek.push('▼ −' + (tervSor - p.sorozat) + ' sor.'); le = true; }
  var ok = /^\+\d ism\.$/.test(p.ok) ? '' : ' (' + p.ok + ')';
  if (!reszek.length) {
    if (/^Tartás/.test(p.ok)) { reszek.push('■ ' + p.ok.replace(/^Tartás\s*/, 'tartás ')); ok = ''; }
    else reszek.push('■ tartás');
  }
  var szin = deload ? '#3d85c6' : (le ? '#cc0000' : (fel ? '#38761d' : '#666666'));
  var cimke = reszek.join(' ') + ok;
  if (/^[=+\-@]/.test(cimke)) cimke = '■ ' + cimke; // ne értelmezze képletként
  return { cimke: cimke, szin: szin };
}

/** Szöveg, amit a Sheets nem értelmez képletként (=, +, -, @ eleje). */
function szovegBiztos_(t) {
  t = String(t || '');
  return /^[=+\-@]/.test(t) ? '■ ' + t.replace(/^[=+\-@]\s*/, '') : t;
}

/** Sorozatonkénti cél ismétlés a döntésből. */
function celIsmetlesek_(dn, terv, ut) {
  var c = [];
  for (var i = 0; i < terv.sorozat; i++) {
    if (dn.dontes === 'Tartás +1 ism.') {
      var mi = dn.isms || ut.map(function (s) { return s.ism; });
      var r = i < mi.length ? mi[i] : terv.min;
      c.push(Math.min(r + 1, terv.max));
    } else if (dn.dontes === 'Tartás (magas RPE)') c.push(terv.max);
    else if (dn.dontes === 'Csökkentés') c.push(Math.min(terv.min + 2, terv.max));
    else c.push(terv.min);
  }
  return c;
}

/** Hét lezárása: eredmény → Napló, a lap rejtett archívvá válik, új hét a sablonból. */
function kovetkezoHet() {
  var ss = SpreadsheetApp.getActive();
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) return;
  try {
    var sh = ss.getSheetByName(LAP.EDZES);
    var het = sh.getRange('B2').getValue();
    if (!(het instanceof Date)) het = hetfo_(new Date());
    var deload = sh.getRange('L1').getValue() === true;
    var most = new Date(), naplo = [], napok = {};
    var adat = sh.getRange(1, 1, sh.getLastRow(), 14).getValues();
    var napNev = '', datum = null, kihagy = false, infoB = {}, napSorai = [];
    for (var i = 1; i < adat.length; i++) {        // 1. sor: deload jelző
      var r = adat[i], jel = r[11];
      if (jel === 'D') {
        napNev = String(r[0]).split('  ·  ')[0]; datum = r[12] instanceof Date ? napKezdet_(r[12]) : (r[1] instanceof Date ? napKezdet_(r[1]) : null);
        kihagy = String((adat[i + 1] || [])[0] || '').indexOf('Kihagy') === 0;
        napSorai = [];
        continue;
      }
      if (jel === 'N') {                            // Edzés nehézsége → a nap összes sorához
        var neh = String(r[2] || '').trim();
        if (neh) napSorai.forEach(function (ix) { naplo[ix][7] = (naplo[ix][7] ? naplo[ix][7] + '; ' : '') +
            'NEH=' + neh; });
        continue;
      }
      if (jel === 'S' && r[13] === 1 && String(r[1] || '').trim()) infoB[r[12]] = String(r[1]).trim();   // B: Infó (1. sorozat sora)
      if (jel !== 'S' || !datum || kihagy) continue;
      var ism = szam_(r[8]);
      if (ism === '') continue;
      var suly = szam_(r[7]); if (suly === '') suly = szam_(r[4]); if (suly === '') suly = 0;
      var megj = (String(infoB[r[12]] || '') + (deload ? ' DELOAD' : '')).trim();
      napSorai.push(naplo.length);
      naplo.push([datum, napNev, r[12], r[13], suly, ism, szam_(r[9]), megj, most]);
      napok[Utilities.formatDate(datum, TZ, 'yyyy-MM-dd')] = { d: datum, n: napNev };
    }
    if (naplo.length) {
      var nl = ss.getSheetByName(LAP.NAPLO);
      nl.getRange(utolsoAdatsor_(nl) + 1, 1, naplo.length, 9).setValues(naplo);
      Object.keys(napok).forEach(function (k) { napiEdzesJelol_(ss, napok[k].d, napok[k].n); });
    }
    ertekelesNaplo_(ss, het, infoB);               // Infó heti naplója (edzés nélkül is)
    // Archiválás: a mostani lap átnevezve és elrejtve (a régi szokás szerint)
    if (String(beallitas_('ARCHIV_MASOLAT') || 'IGEN').toUpperCase() !== 'NEM') {
      var nev = ARCHIV_PREFIX + hetKulcs_(het);
      if (ss.getSheetByName(nev)) nev += ' (' + Utilities.formatDate(most, TZ, 'HHmm') + ')';
      sh.getRange('B4').removeCheckboxes().setValue('lezárva');
      sh.setName(nev);
      sh.hideSheet();
    }
    var kov = new Date(het); kov.setDate(kov.getDate() + 7);
    var nq = negyedev_(kov);
    if (lapNapiBevitel_(ss, nq.ev, nq.q)) lapSorrend_(ss);
    var uj;
    try {
      uj = hetFeltoltes_(ss, kov);
    } catch (hiba) {
      visszavonas_(ss);                             // félkész új hét helyett visszaáll a lezárt hét
      ss.toast('Hiba a következő hét felépítésekor, a hét visszaállítva: ' + hiba.message, 'Edzéskövető', 15);
      throw hiba;
    }
    ertekelesOsszesites_(ss);
    ss.setActiveSheet(uj);
    ss.toast('Hét lezárva (' + naplo.length + ' sorozat a Naplóba). Új hét: ' +
        Utilities.formatDate(kov, TZ, 'yyyy.MM.dd.'), 'Edzéskövető', 10);
  } finally {
    lock.releaseLock();
  }
}

/** Teszt utáni visszaállítás: Napló ürítése, archív hetek törlése, napi edzésjelölések törlése,
 *  üres jövőbeli negyedéves lapok törlése, programkezdet = aktuális hét, Edzés lap az 1. héttel. */
function visszaallitasElsoHetre() {
  var ss = SpreadsheetApp.getActive();
  var nl = ss.getSheetByName(LAP.NAPLO);
  var ut = utolsoAdatsor_(nl);
  if (ut >= 2) {
    var datumok = {};
    nl.getRange(2, 1, ut - 1, 1).getValues().forEach(function (r) {
      if (r[0] instanceof Date) datumok[Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd')] = 1;
    });
    ss.getSheets().forEach(function (sh) {
      if (sh.getName().indexOf(NAPI_PREFIX) !== 0) return;
      var b = sh.getRange(1, 2, sh.getLastRow(), 1).getValues();
      for (var i = 0; i < b.length; i++) {
        if (b[i][0] instanceof Date && datumok[Utilities.formatDate(b[i][0], TZ, 'yyyy-MM-dd')]) sh.getRange(i + 1, 12, 1, 2).clearContent();
      }
    });
    nl.getRange(2, 1, ut - 1, 9).clearContent();
  }
  var torolt = 0;
  ss.getSheets().forEach(function (sh) {
    if (/^Edzés \d{4}-H\d{2}/.test(sh.getName())) { ss.deleteSheet(sh); torolt++; }
  });
  var ma = hetfo_(new Date()), nq = negyedev_(ma), napiTorolt = false;
  ss.getSheets().forEach(function (sh) {
    var m = sh.getName().match(/^Napi bevitel (\d{4}) Q(\d)$/);
    if (!m || (+m[1] * 10 + +m[2]) <= (nq.ev * 10 + nq.q)) return;
    var adat = sh.getRange(8, 4, Math.max(sh.getLastRow() - 7, 1), 6).getValues();
    var vanAdat = adat.some(function (r) { return [0, 1, 2, 5].some(function (c) { return typeof r[c] === 'number' && r[c] !== 0; }); });
    if (!vanAdat) { ss.deleteSheet(sh); napiTorolt = true; }
  });
  if (napiTorolt) napiOsszefuzes_(ss);
  PropertiesService.getDocumentProperties().setProperty('PROGRAM_KEZDET', ma.toISOString());
  var pk = ss.getRangeByName('PROGRAM_KEZDET'); if (pk) pk.setValue(ma);
  hetFeltoltes_(ss, ma);
  ss.toast('Visszaállítva: 1. programhét (' + Utilities.formatDate(ma, TZ, 'yyyy.MM.dd.') + '), ' + torolt +
      ' archív hét törölve.', 'Edzéskövető', 15);
}

/** Egyszeri tervmódosítás (2026-11-15): kar hangsúlyosabb – meglévő Terv/Katalógus frissítése.
 *  A: Bicepsz rúd 2→3, Tricepsz letolás 2→3 sorozat; C: Döntött ülő bicepsz 2→3, új „Fej fölötti tricepsz nyújtás kábelen” 3×10–12.
 *  Az aktuális hetet NEM építi újra; a következő hét már ez alapján készül. */
function tervKarHangsuly() {
  var ss = SpreadsheetApp.getActive();
  var UJ = 'Fej fölötti tricepsz nyújtás kábelen';
  var shK = ss.getSheetByName(LAP.KATALOGUS);
  var kat = shK.getRange(2, 1, Math.max(shK.getLastRow() - 1, 1), 1).getValues().map(function (r) { return r[0]; });
  if (kat.indexOf(UJ) < 0) {
    var r = shK.getLastRow() + 1;
    shK.getRange(r, 1, 1, 5).setValues([[UJ, 'Tricepsz', 'Kábel', 2.5, IZOM_SZINEK['Tricepsz']]]);
    shK.getRange(r, 5).setBackground(IZOM_SZINEK['Tricepsz']);
  }
  var shT = ss.getSheetByName(LAP.TERV);
  var n = shT.getLastRow() - 1;
  var t = shT.getRange(2, 1, n, 10).getValues();
  var sorozat = function (nap, gyak, db) {
    for (var i = 0; i < t.length; i++) if (t[i][0] === nap && t[i][2] === gyak) { shT.getRange(i +
        2, 4).setValue(db); return i; }
    return -1;
  };
  sorozat(NAP_A, 'Bicepsz állva rúddal', 3);
  sorozat(NAP_A, 'Tricepsz letolás kábelen', 3);
  var iDontott = sorozat(NAP_C, 'Döntött ülő bicepsz', 3);
  var marVan = t.some(function (r) { return r[0] === NAP_C && r[2] === UJ; });
  if (!marVan && iDontott >= 0) {
    shT.getRange(iDontott + 2, 10).setValue('Kezdősúly: 2026/II.; szuperszett a fej fölötti tricepsszel');
    shT.insertRowAfter(iDontott + 2);
    shT.getRange(iDontott + 3, 1, 1, 10).setValues([[NAP_C, '', UJ, 3, 10, 12, 9, '', '60–90 mp', 'Kezdősúly: első edzésen; szuperszett a döntött ülő bicepsszel']]);
  }
  // C nap sorrendjének újraszámozása
  t = shT.getRange(2, 1, shT.getLastRow() - 1, 2).getValues();
  var sz = 0;
  t.forEach(function (r, i) { if (r[0] === NAP_C) shT.getRange(i + 2, 2).setValue(++sz); });
  ss.toast('Terv frissítve: kar hangsúlyosabb. A következő hét már ez alapján készül.', 'Edzéskövető', 10);
}

/** Az aktuális hét céljainak újraszámolása (pl. Terv módosítása után). A beírt eredmény elvész! */
function aktualisHetUjra() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(LAP.EDZES);
  var het = sh ? sh.getRange('B2').getValue() : null;
  hetFeltoltes_(ss, het instanceof Date ? het : new Date(), aktualisInfo_(sh));
  verzioJelzes_(ss);
}

/** Verziójel: Edzés!A1 megjegyzés + toast – így ellenőrizhető, melyik kód futott. */
function verzioJelzes_(ss) {
  var sh = ss.getSheetByName(LAP.EDZES);
  if (sh) sh.getRange('A1').setNote('Script v' + VERZIO + ' · ' +
      Utilities.formatDate(new Date(), 'Europe/Budapest', 'yyyy.MM.dd. HH:mm'));
  ss.toast('Kész – script v' + VERZIO, 'Edzéskövető', 8);
}

function hetKulcs_(d) {
  var x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7) + 3);
  var ev = x.getFullYear();
  var elsoCs = new Date(ev, 0, 4);
  var het = 1 + Math.round(((x - elsoCs) / 86400000 - 3 + ((elsoCs.getDay() + 6) % 7)) / 7);
  return ev + '-H' + (het < 10 ? '0' : '') + het;
}

function lapUtmutato_(ss) {
  var sh = lap_(ss, LAP.UTMUTATO);
  sh.clear();
  cim_(sh, 'Edzéskövető – útmutató');
  var sorok = [
    ['Napi bevitel', 'A „Napi bevitel ÉÉÉÉ Qn” lap az eredeti Macro fül: a nap sorába írd a ' +
        'szénhidrátot, fehérjét, zsírt, makró típust, testsúlyt, lépést, ' +
        'edzést, fajtát, cardiót, infót. Kalória, heti átlag, −/+ számolt; a ' +
        'Cél sor hetente módosítható.'],
    ['Edzés', 'Az „Edzés” lap az eredeti Terv fül, egy héttel. Cél (Sorozat, Súly, ' +
        'Ismétlés, RPE) számolt → az Eredmény oszlopokba (Súly, Ismétlés, RPE) ' +
        'írsz. Ha az eredmény súly üres, a cél súlyt veszi. „Kihagyás” a nap ' +
        'állapotában → a nap nem kerül a Naplóba. Az Info oszlop a javaslat ' +
        'oka.'],
    ['Következő hét', 'A hét végén pipáld be a „Következő hét ▶” jelölőnégyzetet (B4; ' +
        'telefonon is működik): az eredmény a Naplóba kerül, a lap „Edzés ' +
        'ÉÉÉÉ-Hnn” néven elrejtve archiválódik, és megnyílik a következő hét ' +
        'az új célokkal.'],
    ['Progresszió', 'Dupla progresszió: minden sorozat elérte a tartomány tetejét és RPE ≤ ' +
        (beallitas_('RPE_HATAR') || 9) + ' → súlyemelés (RPE ≤ ' + (beallitas_('RPE_DUPLA') || 7) +
        ' esetén 2 lépcső), ismétlés vissza az aljára. Tartományon belül → ' +
        'azonos súly, sorozatonként +1 ismétlés. Tartomány alja alatt → azonos ' +
        'súly; két edzésen át → −10%.'],
    ['Deload', 'Minden ' + (beallitas_('DELOAD_GYAK') || 6) +
        '. programhét könnyített: −10% súly, −1 sorozat. Az Edzés lap fejléce ' +
        'mutatja a programhetet és a következő deloadot. A deload hét nem ' +
        'számít bele a progresszióba.'],
    ['Elemzés', 'Összevetés (hét vs. előző hét), Negyedév, Trend (gyakorlat grafikon) ' +
        '– a Naplóból; Heti (súly, kalória, kalóriajavaslat) – a Napi ' +
        'bevitelből.'],
    ['Új negyedév', 'A következő negyedév napi lapja automatikusan létrejön, amikor az ' +
        'edzéshét átlép rá; kézzel: menü Edzéskövető → Következő negyedév napi ' +
        'lapja.'],
    ['Módosítás', 'Terv, Katalógus, Beállítások szabadon szerkeszthető. Terv módosítása ' +
        'után: menü → Aktuális hét céljainak újraszámolása (a már beírt tény ' +
        'elvész, ezért hét elején használd).'],
    ['Adattáblák', 'A „Napi” és a „Napló” lap adattábla, kézzel nem kell szerkeszteni. A ' +
        'sablonok („_Sablon Macro”, „_Sablon Terv”) rejtett lapok – ne töröld ' +
        'őket.']
  ];
  sh.getRange(3, 1, sorok.length, 2).setValues(sorok);
  sh.getRange(3, 1, sorok.length, 1).setFontWeight('bold');
  sh.getRange(3, 2, sorok.length, 1).setWrap(true);
  sh.setColumnWidth(1, 160); sh.setColumnWidth(2, 640);
}

function szam_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (typeof v === 'number') return v;
  if (v instanceof Date) return '';
  var n = parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? '' : n;
}

function napKezdet_(d) {
  var x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function utolsoAdatsor_(sh) {
  // Az A oszlop utolsó nem üres sora (a képletes oszlopok miatt a getLastRow nem megbízható)
  var a = sh.getRange('A1:A').getValues();
  for (var i = a.length - 1; i >= 0; i--) if (a[i][0] !== '') return i + 1;
  return 1;
}

/**
 * Tiszta döntési függvény (tesztelhető).
 * @param {Object} terv {sorozat, min, max, rpeHatar, lepes, csokkArany, kezdo}
 * @param {Array} utolso  az utolsó edzés sorozatai: [{suly, ism, rpe}]
 * @param {Array} elozo   az azt megelőző edzés sorozatai (vagy [])
 * @return {Object} {dontes, suly, cel}
 */
function dontes_(terv, utolso, elozo) {
  var kerekit = function (x) { return Math.max(0, Math.round(x * 4) / 4); };                 // emelés: pontos lépcső
  var csokkKerek = function (x) { var g = Math.min(terv.lepes, 2.5); return Math.max(0, Math.round(x / g) * g); };
  if (!utolso || !utolso.length) {
    return {
      dontes: 'Kezdés',
      suly: terv.kezdo === '' || terv.kezdo === null ? '' : terv.kezdo,
      cel: (terv.kezdo === '' || terv.kezdo === null)
        ? terv.min + '–' + terv.max + ' ism.; válassz súlyt RPE ' + (terv.rpeCel || 8) + '-hoz'
        : terv.min + '–' + terv.max + ' ism. × ' + terv.sorozat + ', RPE ' + (terv.rpeCel || 8)
    };
  }
  // v2.23: munkasúly = a legnagyobb sorozatsúly; csak az ezzel végzett sorozatok számítanak (pl. 30×16, 40×10, 40×8 → 40 kg: 10, 8)
  var sNum = function (x) { var v = Number(x); return isNaN(v) ? 0 : v; };
  var suly = utolso.reduce(function (m, s) { return Math.max(m, sNum(s.suly)); }, 0);
  if (!suly) suly = utolso[0].suly;
  var munka = utolso.filter(function (s) { return sNum(s.suly) === sNum(suly); });
  if (!munka.length) munka = utolso;
  var isms = munka.map(function (s) { return s.ism; });
  var rpe = munka.reduce(function (m, s) { return (s.rpe !== '' && s.rpe > m) ? s.rpe : m; }, 0);
  var eleg = munka.length >= terv.sorozat;
  var mindTeteje = eleg && isms.every(function (r) { return r >= terv.max; });
  var aljaAlatt = isms.some(function (r) { return r < terv.min; });

  if (mindTeteje && (rpe === 0 || rpe <= terv.rpeHatar)) {
    var dupla = rpe > 0 && rpe <= (terv.rpeDupla || 7);
    return { dontes: 'Emelés', dupla: dupla, suly: kerekit(suly +
        terv.lepes * (dupla ? 2 : 1)), cel: terv.min + ' ism. × ' + terv.sorozat };
  }
  if (mindTeteje) {
    return { dontes: 'Tartás (magas RPE)', suly: suly, cel: terv.max + ' ism. × ' + terv.sorozat +
        ', alacsonyabb RPE-vel' };
  }
  if (aljaAlatt) {
    var elMax = elozo && elozo.length ? elozo.reduce(function (m, s) { return Math.max(m, sNum(s.suly)); }, 0) : 0;
    var elozoAlatt = elozo && elozo.length && elMax >= sNum(suly) &&
      elozo.some(function (s) { return sNum(s.suly) === elMax && s.ism < terv.min; });
    if (elozoAlatt) {
      return { dontes: 'Csökkentés', suly: csokkKerek(suly * (1 - terv.csokkArany)), cel: Math.min(terv.min +
          2, terv.max) + ' ism. × ' + terv.sorozat };
    }
    return { dontes: 'Tartás (ismételd)', suly: suly, cel: 'min. ' + terv.min + ' ism. minden sorozatban' };
  }
  var cel = [];
  for (var i = 0; i < terv.sorozat; i++) {
    var r = i < isms.length ? isms[i] : terv.min;
    cel.push(Math.min(r + 1, terv.max));
  }
  return { dontes: 'Tartás +1 ism.', suly: suly, cel: cel.join(' / ') + ' ism.', isms: isms };
}

function hetfo_(x) { var y = napKezdet_(x); var wd = (y.getDay() +
    6) % 7; y.setDate(y.getDate() - wd); return y; }

function programHete_(d, kezdet) {
  return Math.floor((hetfo_(d) - hetfo_(kezdet)) / (7 * 86400000)) + 1;
}

// ===================== Gyakorlat-értékelés (Infó) =====================

/** Az aktuális Edzés lapon beírt Infó értékek: gyakorlat → érték. */
function aktualisInfo_(sh) {
  var m = {};
  if (!sh || sh.getLastRow() < 1) return m;
  sh.getRange(1, 1, sh.getLastRow(), 14).getValues().forEach(function (r) {
    if (r[11] === 'S' && r[13] === 1 && String(r[1] || '').trim()) m[r[12]] = String(r[1]).trim();
  });
  return m;
}

/** A Gyakorlat-értékelés lap (napló A–D, összesítés F-től); ha nincs, létrehozza. */
function ertekelesLap_(ss) {
  var sh = ss.getSheetByName(LAP.ERTEKELES);
  if (!sh) {
    sh = ss.insertSheet(LAP.ERTEKELES);
    fejlec_(sh, 1, ['Hét', 'Gyakorlat', 'Infó', 'Rögzítve']);
    sh.setFrozenRows(1);
    [72, 120, 90, 72].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
    sh.getRange('A:A').setNumberFormat('yyyy.mm.dd.');
    sh.getRange('D:D').setNumberFormat('yyyy.mm.dd. hh:mm');
  }
  return sh;
}

/** Hétváltáskor: minden kitöltött Infó egy sor a naplóba (a gyakorlat akkor is, ha az edzés elmaradt). */
function ertekelesNaplo_(ss, het, infoB) {
  var nevek = Object.keys(infoB || {}).filter(function (k) { return infoB[k]; });
  if (!nevek.length) return;
  var sh = ertekelesLap_(ss), most = new Date(), hetD = hetfo_(het);
  var sorok = nevek.map(function (n) { return [hetD, n, infoB[n], most]; });
  sh.getRange(utolsoAdatsor_(sh) + 1, 1, sorok.length, 4).setValues(sorok);
}

/** Gyakorlatonként a legutóbbi hét Infó értéke (ha a gyakorlat kikerült és visszakerül, ez jön vissza). */
function utolsoErtekelesek_(ss) {
  var sh = ss.getSheetByName(LAP.ERTEKELES), m = {}, t = {};
  if (!sh || utolsoAdatsor_(sh) < 2) return m;
  sh.getRange(2, 1, utolsoAdatsor_(sh) - 1, 4).getValues().forEach(function (r) {
    if (!r[1] || !r[2]) return;
    var k = (r[0] instanceof Date ? r[0].getTime() : 0) * 1 +
        (r[3] instanceof Date ? r[3].getTime() / 1e13 : 0);
    if (t[r[1]] === undefined || k >= t[r[1]]) { t[r[1]] = k; m[r[1]] = String(r[2]); }
  });
  return m;
}

/** Menüből: összesítés frissítése. */
function ertekelesFrissites() {
  var ss = SpreadsheetApp.getActive();
  ertekelesOsszesites_(ss);
  ss.setActiveSheet(ss.getSheetByName(LAP.ERTEKELES));
  ss.toast('Gyakorlat-értékelés összesítve – script v' + VERZIO, 'Edzéskövető', 6);
}

/** Összesítés F-től: gyakorlatonként hány hétig, milyen értékeléssel, mi az összkép, benne van-e most a tervben. */
function ertekelesOsszesites_(ss) {
  var sh = ertekelesLap_(ss);
  var poz = ['jó gyakorlat', 'kedvenc'], neg = ['nehéz a teremben', 'fájdalom', 'rossz gép'];
  var mostTerv = {};
  var shE = ss.getSheetByName(LAP.EDZES);
  if (shE) shE.getRange(1, 1, shE.getLastRow(), 14).getValues().forEach(function (r) { if (r[11] === 'S') mostTerv[r[12]] = 1; });
  var gy = {};
  if (utolsoAdatsor_(sh) >= 2) {
    sh.getRange(2, 1, utolsoAdatsor_(sh) - 1, 3).getValues().forEach(function (r) {
      if (!r[1] || !r[2]) return;
      var g = gy[r[1]] || (gy[r[1]] = { db: 0, cnt: {}, ut: '', utHet: null });
      g.db++; g.cnt[r[2]] = (g.cnt[r[2]] || 0) + 1;
      if (!g.utHet || (r[0] instanceof Date && r[0] >= g.utHet)) { g.utHet = r[0]; g.ut = r[2]; }
    });
  }
  var fej = ['Gyakorlat', 'Most tervben', 'Összkép', 'Utolsó', 'Utolsó hét', 'Hetek'].concat(INFO_LISTA);
  sh.getRange(1, 6, Math.max(sh.getMaxRows(), 2), fej.length).clearContent().clearFormat();
  var r1 = sh.getRange(1, 6, 1, fej.length);
  r1.setValues([fej]).setFontWeight('bold').setBackground('#1f3b57').setFontColor('#ffffff').setWrap(true).setFontSize(9);
  var sorok = Object.keys(gy).sort().map(function (n) {
    var g = gy[n], p = 0, q = 0;
    poz.forEach(function (x) { p += g.cnt[x] || 0; }); neg.forEach(function (x) { q += g.cnt[x] || 0; });
    var ossz = p > q ? 'inkább jó' : (q > p ? 'inkább rossz' : (p + q ? 'vegyes' : 'semleges'));
    return [n, mostTerv[n] ? 'igen' : 'nem', ossz, g.ut, g.utHet || '', g.db].concat(INFO_LISTA.map(function (x) { return g.cnt[x] || ''; }));
  });
  if (sorok.length) {
    sh.getRange(2, 6, sorok.length, fej.length).setValues(sorok).setFontSize(9);
    sh.getRange(2, 10, sorok.length, 1).setNumberFormat('yyyy.mm.dd.');
    var szin = sorok.map(function (s) { return [s[2] === 'inkább jó' ? '#d9ead3' : (s[2] === 'inkább rossz' ? '#f4cccc' : (s[2] === 'vegyes' ? '#fff2cc' : '#ffffff'))]; });
    sh.getRange(2, 8, sorok.length, 1).setBackgrounds(szin);
  }
  [8, 110, 44, 70, 80, 70, 36].concat(INFO_LISTA.map(function () { return 40; })).forEach(function (w, i) { sh.setColumnWidth(i + 5, w); });
}

// ===================== Napi összesítő (volumen) =====================

/** Menüből, a beírt eredmények megtartásával: a Nehézség sorokba írja az összesítő képleteket. */
function napiOsszesitokFrissites() {
  var ss = SpreadsheetApp.getActive();
  napiOsszesitok_(ss, ss.getSheetByName(LAP.EDZES));
  verzioJelzes_(ss);
}

/**
 * A nap „Nehézség” sorában (N jel):
 *  D: Σ  ·  E: cél volumen (kg × ism.)  ·  F: cél ismétlés összesen
 *  H: tényleges volumen  ·  I: tényleges ismétlés  ·  J: tényleges / cél (%) a kitöltött sorozatokra
 *  K: ▲ / ▼ / = a kitöltött sorozatok cél volumenéhez képest (a K oszlop feltételes színezése adja a zöldet/pirosat)
 * Ahol a tényleges súly üres, a cél súllyal számol (mint a Napló).
 */
function napiOsszesitok_(ss, sh) {
  if (!sh) return;
  var adat = sh.getRange(1, 1, sh.getLastRow(), 14).getValues();
  var elso = 0, utolso = 0, feladat = [];
  for (var i = 0; i < adat.length; i++) {
    var jel = adat[i][11], r = i + 1;
    if (jel === 'D') { elso = 0; utolso = 0; continue; }
    if (jel === 'S') { if (!elso) elso = r; utolso = r; continue; }
    if (jel === 'N' && elso) { feladat.push({ n: r, a: elso, b: utolso }); elso = 0; utolso = 0; }
  }
  if (!feladat.length) return;
  // 1) A Nehézség terület (2 sor × A–K) egységesítése: régi összevonások bontása, oszloponként új 2 soros összevonás
  feladat.forEach(function (f) {
    var ter = sh.getRange(f.n, 1, 2, 11);
    ter.getMergedRanges().forEach(function (m) {
      if (m.getRow() >= f.n && m.getLastRow() <= f.n + 1 && m.getLastColumn() <= 11) m.breakApart();
    });
  });
  SpreadsheetApp.flush();
  feladat.forEach(function (f) {
    sh.getRange(f.n + 1, 1, 1, 11).clearContent();
    sh.getRange(f.n, 1, 2, 2).merge();
    for (var c = 3; c <= 11; c++) sh.getRange(f.n, c, 2, 1).merge();
  });
  SpreadsheetApp.flush();
  // 2) Képletek
  kepletModban_(ss, function () {
    feladat.forEach(function (f) {
      var E = 'E' + f.a + ':E' + f.b, F = 'F' + f.a + ':F' + f.b;
      var H = 'H' + f.a + ':H' + f.b, I = 'I' + f.a + ':I' + f.b;
      var tenyKg = 'IF(' + H + '="",IFERROR(' + E + '*1,0),IFERROR(VALUE(' + H + '),0))' +
          '*IFERROR(VALUE(' + I + '),0)';
      var celKitoltott = 'IF(' + I + '="",0,IFERROR(' + E + '*1,0)*IFERROR(' + F + '*1,0))';
      var van = 'COUNTA(' + I + ')=0';
      sh.getRange(f.n, 4, 1, 3).setFormulas([[
        '="Σ"',
        '=ROUND(SUMPRODUCT(' + E + ',' + F + '))&CHAR(10)&"kg"',
        '=SUM(' + F + ')&CHAR(10)&"ism"'
      ]]);
      sh.getRange(f.n, 8, 1, 4).setFormulas([[
        '=IF(' + van + ',"",ROUND(ARRAYFORMULA(SUM(' + tenyKg + ')))&CHAR(10)&"kg")',
        '=IF(' + van + ',"",ARRAYFORMULA(SUM(IFERROR(VALUE(' + I + '),0)))&CHAR(10)&"ism")',
        '=IF(' + van + ',"",IFERROR(ARRAYFORMULA(SUM(' + tenyKg + '))/' +
            'ARRAYFORMULA(SUM(' + celKitoltott + ')),""))',
        '=IF(' + van + ',"",LET(t,ARRAYFORMULA(SUM(' + tenyKg + ')),' +
            'c,ARRAYFORMULA(SUM(' + celKitoltott + ')),IF(t>c,"▲",IF(t<c,"▼","="))))'
      ]]);
    });
  });
  // 3) Formázás: minden középre (vízszintesen és függőlegesen), egy kicsit magasabb sor
  feladat.forEach(function (f) {
    var ter = sh.getRange(f.n, 1, 2, 11);
    ter.setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    sh.getRange(f.n, 1).setFontSize(10).setFontWeight('bold');
    sh.getRange(f.n, 3).setFontSize(10).setFontWeight('bold');
    sh.getRange(f.n, 4, 2, 4).setBackground('#666666').setFontColor('#ffffff');
    sh.getRange(f.n, 4).setFontSize(10).setFontColor('#dddddd');
    sh.getRange(f.n, 5, 2, 2).setFontSize(9).setFontWeight('bold');
    sh.getRange(f.n, 8, 2, 3).setBackground('#434343').setFontColor('#ffffff').setFontSize(9).setFontWeight('bold');
    sh.getRange(f.n, 10).setNumberFormat('0%');
    sh.getRange(f.n, 11).setFontSize(BETU).setFontWeight('bold');
    sh.getRange(f.n, 5).setNote('Cél volumen: Σ cél súly × cél ismétlés');
    sh.getRange(f.n, 6).setNote('Cél ismétlés összesen');
    sh.getRange(f.n, 8).setNote('Tényleges volumen: Σ súly × ismétlés; üres súlynál a cél súly');
    sh.getRange(f.n, 9).setNote('Tényleges ismétlés összesen');
    sh.getRange(f.n, 10).setNote('Tényleges / cél volumen a már kitöltött sorozatokra');
    sh.getRange(f.n, 11).setNote('▲ több, ▼ kevesebb kg × ism. a kitöltött sorozatok céljánál');
    sh.setRowHeight(f.n, 24);
    sh.setRowHeight(f.n + 1, 24);
  });
}

// ===================== Hétváltás visszavonása =====================

/** Menüből: az utolsó hétváltás visszavonása (az előző hét lapja visszakerül, a Naplóból és az
 *  értékelésnaplóból törlődnek az ahhoz a héthez rögzített sorok, így a hétváltás újra futtatható). */
function hetvaltasVisszavonasa() {
  var ss = SpreadsheetApp.getActive();
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(20000)) return;
  try {
    var het = visszavonas_(ss);
    ss.toast(het ? 'Visszaállítva: ' + Utilities.formatDate(het, TZ, 'yyyy.MM.dd.') + ' hete – script v' + VERZIO
        : 'Nincs visszaállítható archív hét.', 'Edzéskövető', 10);
  } finally {
    lock.releaseLock();
  }
}

function visszavonas_(ss) {
  var sh = ss.getSheetByName(LAP.EDZES);
  var most = sh ? sh.getRange('B2').getValue() : null;
  if (!(most instanceof Date)) return null;
  var elozo = hetfo_(most); elozo.setDate(elozo.getDate() - 7);
  var kulcs = ARCHIV_PREFIX + hetKulcs_(elozo);
  var arch = ss.getSheets().filter(function (x) { return x.getName().indexOf(kulcs) === 0; });
  if (!arch.length) return null;
  arch.sort(function (a, b) { return a.getName() < b.getName() ? -1 : 1; });
  var vissza = arch[arch.length - 1];
  var veg = new Date(elozo); veg.setDate(veg.getDate() + 7);
  // Napló: az előző hét sorai törlődnek (a hétváltás újra beírja őket)
  var nl = ss.getSheetByName(LAP.NAPLO), ut = utolsoAdatsor_(nl);
  if (ut >= 2) {
    var sorok = nl.getRange(2, 1, ut - 1, 9).getValues();
    var marad = sorok.filter(function (r) { return !(r[0] instanceof Date && r[0] >= elozo && r[0] < veg); });
    if (marad.length !== sorok.length) {
      nl.getRange(2, 1, ut - 1, 9).clearContent();
      if (marad.length) nl.getRange(2, 1, marad.length, 9).setValues(marad);
    }
  }
  // Gyakorlat-értékelés napló: az előző hét sorai törlődnek
  var ge = ss.getSheetByName(LAP.ERTEKELES);
  if (ge && utolsoAdatsor_(ge) >= 2) {
    var g = ge.getRange(2, 1, utolsoAdatsor_(ge) - 1, 4).getValues();
    var gm = g.filter(function (r) { return !(r[0] instanceof Date && hetfo_(r[0]).getTime() === elozo.getTime()); });
    if (gm.length !== g.length) {
      ge.getRange(2, 1, g.length, 4).clearContent();
      if (gm.length) ge.getRange(2, 1, gm.length, 4).setValues(gm);
    }
  }
  // Lapcsere: a félkész / új hét törlődik, az archív hét lesz újra az Edzés lap
  vissza.showSheet();
  ss.setActiveSheet(vissza);
  ss.deleteSheet(sh);
  vissza.setName(LAP.EDZES);
  vissza.getRange('B4').clearContent().insertCheckboxes().setValue(false);
  lapSorrend_(ss);
  ertekelesOsszesites_(ss);
  ss.setActiveSheet(vissza);
  return elozo;
}
