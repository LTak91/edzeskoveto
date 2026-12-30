// RECEPTKÖNYV webapp 1.2 – pizza és kamado smoker receptek
// Két futási mód ugyanazzal a kóddal:
//   1) Claude-oldal: adatok a db-ben, képek az assets-ben, írni csak a tulajdonos/szerkesztő tud
//   2) nyilvános webcím: adatok a Drive-on (Api.gs), írni csak a szerkesztőkulccsal lehet
{
const API_ID='AKfycby6UlHxJozpAASIB3Owar8guwQGoC3OkohDSwx2td6j1KpvkuHA9AumsrFUMzPbHsTX';            // a közzétett Apps Script webalkalmazás azonosítója (…/macros/s/EZ/exec)
const $=s=>document.querySelector(s), app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CS={pizza:{teszta:'Tészta',szosz:'Szósz',feltet:'Feltét'},smoker:{hus:'Hús',rub:'Fűszerkeverék',szosz:'Szósz, pác',egyeb:'Egyéb'}};
const EGYS=['g','kg','ml','dl','l','ek','tk','kk','db','gerezd','csipet','ízlés szerint'];
let S={t:'pizza',nez:'lista',id:null,q:'',n:0,w:0,f:null,l:[],ir:false,mod:'',kesz:false,hiba:'',pipa:{},tal:null,torol:false,ment:false}, tar=null;
const szam=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:0};
const menny=x=>{if(!x)return'';const t=x<2?100:x<20?10:1;return(Math.round(x*t)/t).toLocaleString('hu-HU',{maximumFractionDigits:2})};
let uzT;const uzen=s=>{const u=$('#uz');u.textContent=s;u.hidden=false;clearTimeout(uzT);uzT=setTimeout(()=>u.hidden=true,3500)};

// ------------------------------------------------ számítás
const tesztaG=r=>(r.hozz||[]).filter(h=>h.cs==='teszta').reduce((a,h)=>a+szam(h.m),0);
const alapW=r=>r.adag?tesztaG(r)/r.adag:0;
/** Egy hozzávaló átszámolt mennyisége: tészta a teljes tésztatömeggel, minden más a darabszámmal (vagy húsmennyiséggel) arányos. */
function szoroz(r,h,n,w){const k=n/(r.adag||1);return szam(h.m)*(r.tipus==='pizza'&&h.cs==='teszta'&&alapW(r)?k*w/alapW(r):k)}
function arany(r){const t=(r.hozz||[]).filter(h=>h.cs==='teszta'),g=re=>t.filter(h=>re.test(h.nev.toLowerCase())).reduce((a,h)=>a+szam(h.m),0),l=g(/liszt/);
  return l?{viz:g(/víz/)/l*100,so:g(/(^|\s)só/)/l*100}:null}

// ------------------------------------------------ jegyzet értelmezése
const EJ={'kg':'kg','dkg':'dkg','gramm':'g','gr':'g','g':'g','dl':'dl','cl':'cl','ml':'ml','liter':'l','l':'l','evőkanál':'ek','ek':'ek','teáskanál':'tk','tk':'tk','kávéskanál':'kk','kk':'kk','db':'db','darab':'db','gerezd':'gerezd','csipet':'csipet'};
const ER=Object.keys(EJ).sort((a,b)=>b.length-a.length).join('|'), SZ='(\\d+(?:[.,]\\d+)?|½|¼|¾)(?:\\s*[-–]\\s*\\d+(?:[.,]\\d+)?)?';
const R1=new RegExp('^'+SZ+'\\s*('+ER+')\\.?(?=\\s|$)\\s*(.+)$','i'), R2=new RegExp('^(.+?)\\s*[:–-]?\\s*'+SZ+'\\s*('+ER+')\\.?$','i');
function ertelmez(szoveg,tipus){
  const r=uj(tipus),sorok=szoveg.split(/\r?\n/).map(s=>s.replace(/^[\s•*✓☐☑▪◦\-–]+/,'').trim()).filter(Boolean);
  r.hozz=[];r.nev=(sorok.shift()||'').slice(0,90);const lep=[],meg=[];let sz='';
  const tort=s=>({'½':.5,'¼':.25,'¾':.75}[s]??szam(s));
  for(const s of sorok){
    if(/^(hozzávalók|tészta|feltét|szósz|rub|fűszerkeverék|pác)[^\d]{0,25}:?$/i.test(s)){sz='h';continue}
    if(/^(elkészítés|lépések|menete|sütés)[^\d]{0,20}:?$/i.test(s)){sz='l';continue}
    if(/^(megjegyzés|jegyzet|tipp)[^\d]{0,15}:?$/i.test(s)){sz='m';continue}
    const a=sz!=='l'&&sz!=='m'&&s.length<70&&(R1.exec(s)||null),b=!a&&sz!=='l'&&sz!=='m'&&s.length<70&&R2.exec(s);
    if(a||b){let m=tort(a?a[1]:b[2]),e=EJ[(a?a[2]:b[3]).toLowerCase()],nev=a?a[3]:b[1];
      const te=tipus==='pizza'&&/liszt|víz|(^|\s)só(\s|$)|élesztő|cukor|maláta|kovász|olaj|biga|poolish/i.test(nev);
      if(e==='dkg'){m*=10;e='g'}if(e==='cl'){m*=10;e='ml'}
      if(te&&/^(kg|l)$/.test(e)){m*=1000;e='g'}if(te&&e==='dl'){m*=100;e='g'}if(te&&e==='ml')e='g';
      const suly=e==='g';
      r.hozz.push({cs:tipus==='pizza'?(te&&suly?'teszta':'feltet'):(/^(kg)$/.test(e)||/hús|borda|oldalas|tarja|lapocka|csirke|szegy|marha|sertés/i.test(nev)?'hus':'rub'),nev:nev.trim(),m,e});
    }else if(!/^\d+\s*(db\s*)?(gombóc|pizza|cipó|adag)\S*$/i.test(s))(sz==='m'?meg:lep).push(s);
    const d=tipus==='pizza'&&/(\d+)\s*(?:db\s*)?(?:gombóc|pizza|cipó|adag)/i.exec(s);if(d&&+d[1]>0&&+d[1]<100)r.adag=+d[1];
    const mh=/maghő\S*\D{0,25}(\d{2,3})/i.exec(s);if(mh)r.mag=mh[1]+' °C';
  }
  if(tipus==='smoker'){const h=r.hozz.find(x=>x.cs==='hus'&&x.e==='kg');if(h){r.adag=h.m;r.adagE='kg'}}
  r.lepesek=lep;r.jegyzet=meg.join('\n');return r}
const uj=t=>({id:'',tipus:t,nev:'',leiras:'',adag:t==='pizza'?4:1,adagE:t==='pizza'?'gombóc':'kg',ho:'',ido:'',kel:'',mag:'',fa:'',hozz:[{cs:t==='pizza'?'teszta':'hus',nev:'',m:'',e:t==='pizza'?'g':'kg'}],lepesek:[],jegyzet:'',forras:'',kep:null});

// ------------------------------------------------ rajzolt borító (ha nincs kép)
function rajz(r,hatter=true){
  let m=7;for(const c of r.nev||'x')m=(m*31+c.charCodeAt(0))%99991;const rnd=()=>(m=(m*7919+13)%99991)/99991;
  const u='g'+(++rajz.i),nev=((r.nev||'')+' '+(r.hozz||[]).map(h=>h.nev).join(' ')).toLowerCase();let o='';
  const kor=(R,f)=>{const a=rnd()*6.283,d=Math.sqrt(rnd())*R;return f(200+Math.cos(a)*d,200+Math.sin(a)*d,a*57)};
  const szet=(n,R,min,f)=>{const p=[];for(let k=0;k<400&&p.length<n;k++){const a=rnd()*6.283,d=Math.sqrt(rnd())*R,x=200+Math.cos(a)*d,y=200+Math.sin(a)*d;if(p.every(q=>Math.hypot(q[0]-x,q[1]-y)>min)){p.push([x,y]);o+=f(x,y,rnd()*360)}}};
  if(r.tipus==='pizza'){
    o+=`<circle cx="206" cy="212" r="152" fill="#0003"/><circle cx="200" cy="200" r="152" fill="url(#${u})"/>`;
    for(let i=0;i<26;i++){const a=rnd()*6.283,d=138+rnd()*9;o+=`<ellipse cx="${200+Math.cos(a)*d}" cy="${200+Math.sin(a)*d}" rx="${3+rnd()*8}" ry="${2+rnd()*4}" transform="rotate(${a*57+90} ${200+Math.cos(a)*d} ${200+Math.sin(a)*d})" fill="#5b2a12" opacity=".6"/>`}
    o+=`<circle cx="200" cy="200" r="124" fill="#b3230f"/><circle cx="196" cy="195" r="118" fill="#d23a1c"/>`;
    szet(13,98,42,(x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-23-4C-20-21 8-22 20-11 29 0 17 18 0 18-16 19-27 11-23-4Z" fill="#f6dfae"/><path d="M-17-5C-13-16 6-16 14-8 19 1 8 10-3 10-13 10-20 4-17-5Z" fill="#fff6e0"/></g>`);
    if(/szalámi|pepperoni|kolbász|sonka/.test(nev))szet(12,96,45,(x,y)=>`<circle cx="${x+1.5}" cy="${y+3}" r="18" fill="#0003"/><circle cx="${x}" cy="${y}" r="18" fill="#8d1a14"/><circle cx="${x-1}" cy="${y-1}" r="14.5" fill="#b92b20"/><circle cx="${x-5}" cy="${y-4}" r="2.4" fill="#e58871"/><circle cx="${x+5}" cy="${y+4}" r="2" fill="#e58871"/>`);
    if(/gomba/.test(nev))szet(9,92,48,(x,y,a)=>`<path transform="translate(${x} ${y}) rotate(${a})" d="M-15 0A15 13 0 0 1 15 0L5 1 4 13H-4L-5 1Z" fill="#e6d2b8" stroke="#8d6e50" stroke-width="2"/>`);
    if(!/szalámi|pepperoni/.test(nev)||/bazsalikom/.test(nev))szet(6,84,60,(x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-25 0C-13-17 13-17 25 0 13 17-13 17-25 0Z" fill="#24642f"/><path d="M-25 0C-13-17 13-17 25 0Z" fill="#3c8a45"/><path d="M-23 0H21" stroke="#a9d79b" stroke-width="1.6"/></g>`);
  }else{
    o+=`<circle cx="206" cy="212" r="158" fill="#0004"/><circle cx="200" cy="200" r="158" fill="#103a2b"/><circle cx="200" cy="200" r="158" fill="none" stroke="#3c8a6c" stroke-width="5"/><circle cx="200" cy="200" r="138" fill="url(#${u})"/>`;
    for(let i=0;i<24;i++)o+=kor(120,(x,y)=>`<circle cx="${x}" cy="${y}" r="${5+rnd()*11}" fill="${rnd()>.5?'#f07a2b':'#6d2410'}" opacity=".5"/>`);
    for(let i=-7;i<8;i++){const x=200+i*17,h=Math.sqrt(138*138-(i*17)**2);o+=`<path d="M${x} ${200-h}V${200+h}" stroke="#a9b3ae" stroke-width="4"/>`}
    o+='<path d="M64 200H336" stroke="#c4cdc8" stroke-width="6"/>';
    if(/borda|oldalas/.test((r.nev||'').toLowerCase())){for(const y of[118,212]){o+=`<g transform="translate(92 ${y}) rotate(-4)">`;for(let i=0;i<9;i++)o+=`<rect x="${11+i*22}" y="-9" width="10" height="92" rx="5" fill="#ecd9bb"/>`;o+='<rect y="4" width="216" height="68" rx="18" fill="#5c1c0e"/><rect y="2" width="216" height="60" rx="18" fill="#8b3016"/>';for(let i=0;i<8;i++)o+=`<path d="M${22+i*22+6} 8q-5 26 0 48" stroke="#5c1c0e" stroke-width="3" fill="none"/>`;o+='<path d="M16 12Q108 2 200 12" stroke="#d9713a" stroke-width="5" stroke-linecap="round" fill="none"/></g>'}}
    else if(/csirke/.test((r.nev||'').toLowerCase()))o+='<g stroke-linejoin="round"><path d="M136 262C108 292 118 316 138 306L172 276M264 262C292 292 282 316 262 306L228 276" fill="#a8531c" stroke="#7c3510" stroke-width="5"/><path d="M200 96C250 92 290 130 288 186 286 246 246 288 200 270 154 288 114 246 112 186 110 130 150 92 200 96Z" fill="#8d4214"/><path d="M200 92C246 90 281 128 279 180 277 234 242 272 200 256 158 272 123 234 121 180 119 128 154 90 200 92Z" fill="#c8722a"/><path d="M200 104V246" stroke="#8d4214" stroke-width="5"/><path d="M146 142C152 122 172 110 188 112M212 112C232 112 250 124 256 144" stroke="#f3b466" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M118 168C92 160 82 188 104 206L128 214M282 168C308 160 318 188 296 206L272 214" fill="#b9641f" stroke="#8d4214" stroke-width="4"/></g>';
    else{o+='<path d="M112 186C112 128 168 104 222 112 286 118 302 170 292 216 282 272 220 290 172 280 124 272 112 238 112 186Z" fill="#35120a"/><path d="M116 178C118 126 170 104 220 112 278 118 294 164 284 206 274 254 218 270 172 262 128 256 114 224 116 178Z" fill="#6a2712"/>';for(let i=0;i<46;i++)o+=kor(68,(x,y)=>`<circle cx="${x}" cy="${y-12}" r="${1.5+rnd()*3.5}" fill="${rnd()>.5?'#35120a':'#a8512a'}"/>`);o+='<path d="M140 150C156 128 190 122 224 128" stroke="#c9733e" stroke-width="8" stroke-linecap="round" fill="none"/>'}
  }
  const st=r.tipus==='pizza'?'<stop offset=".8" stop-color="#e9b265"/><stop offset=".92" stop-color="#d9954a"/><stop offset="1" stop-color="#b56a2a"/>':'<stop offset="0" stop-color="#a83c14"/><stop offset="1" stop-color="#2a120b"/>';
  return`<svg viewBox="${hatter?'0 50 400 300':'0 0 400 400'}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="${u}">${st}</radialGradient></defs>${hatter?`<path d="M0 0H400V400H0Z" fill="${r.tipus==='pizza'?'#efe3d6':'#cfdcd4'}"/>`:''}${o}</svg>`}
rajz.i=0;
const kepUrl=(k,w=1000)=>!k?'':k.t==='asset'&&/^[\w-]+$/.test(k.id)?'/_blob/'+k.id:k.t==='drive'&&/^[\w-]+$/.test(k.id)?`https://lh3.googleusercontent.com/d/${k.id}=w${w}`:k.t==='url'&&/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(k.url)?k.url:k.t==='helyi'?k.url:'';
const kep=(r,w)=>`<span class="kep">${kepUrl(r.kep)?`<img src="${esc(kepUrl(r.kep,w))}" alt="${esc(r.nev)}" loading="lazy">`:rajz(r)}</span>`;

// ------------------------------------------------ nézetek
function rajzol(){document.body.dataset.t=S.nez==='lista'?S.t:(S.nez==='urlap'?S.f?.tipus:akt()?.tipus)||S.t;
  app.innerHTML=S.nez==='urlap'?urlap():S.nez==='beill'?beill():S.nez==='kulcs'?kulcs():S.nez==='recept'&&akt()?recept(akt()):lista();S.nez==='lista'&&racs()}
const akt=()=>S.l.find(r=>r.id===S.id);
function lista(){const p=S.t==='pizza';return`<header class="fej">${rajz(p?{tipus:'pizza',nev:'Margherita bazsalikom'}:{tipus:'smoker',nev:'Oldalas borda'},false)}<div class="w"><h1>Receptkönyv</h1><p>${p?'Pizza, gombócra kiszámolva':'Kamado, húsra kiszámolva'}</p><div class="seg" role="group" aria-label="Recepttípus"><button data-a="tip" data-v="pizza" aria-pressed="${p}">Pizza</button><button data-a="tip" data-v="smoker" aria-pressed="${!p}">Smoker</button></div></div></header>
<div class="w"><div class="esz"><input id="q" type="search" placeholder="Keresés" aria-label="Keresés" value="${esc(S.q)}">${S.ir?'<button class="b f" data-a="uj">Új recept</button><button class="b" data-a="beill">Jegyzet beillesztése</button>':''}</div>${S.hiba?`<p class="hiba">${esc(S.hiba)}</p>`:''}<div id="racs" class="racs"></div>${S.mod==='drive'?`<p class="kis" style="margin:-40px 0 40px">${S.ir?'Szerkesztő mód. <button class="b" data-a="ki">Kilépés</button>':'<button class="b" data-a="kulcs">Szerkesztő belépése</button>'}</p>`:''}</div>`}
function racs(){const q=S.q.toLowerCase().trim(),l=S.l.filter(r=>r.tipus===S.t&&(!q||(r.nev+' '+(r.hozz||[]).map(h=>h.nev).join(' ')).toLowerCase().includes(q))).sort((a,b)=>a.nev.localeCompare(b.nev,'hu')),e=$('#racs');if(!e)return;
  e.innerHTML=l.length?l.map(r=>`<button class="kar" data-a="nyit" data-v="${esc(r.id)}">${kep(r,700)}<h2>${esc(r.nev)}</h2><span class="d">${esc([r.minta?'Minta':'',r.ho,r.ido].filter(Boolean).join(' · '))}</span></button>`).join(''):`<div class="ures"><h2>${!S.kesz?'Betöltés…':q?'Nincs találat':'Itt még nincs recept'}</h2>${S.kesz&&!q?`<p>${S.ir?'Vegyél fel egyet, vagy másold be a telefonos jegyzeted szövegét.':'A receptek hamarosan felkerülnek.'}</p>${S.ir&&S.mod==='drive'&&!S.l.length?'<button class="b f" data-a="mintak">Mintareceptek betöltése</button>':''}`:''}</div>`}
function recept(r){const p=r.tipus==='pizza';if(!S.n){S.n=r.adag||1;S.w=Math.round(alapW(r))||250}
  const t=[['Sütési hőfok',r.ho],['Sütési idő',r.ido],['Kelesztés',r.kel],['Maghőmérséklet',r.mag],['Füstölőfa',r.fa]].filter(x=>x[1]);
  return`<div class="w"><div class="sor" style="padding-top:14px"><button class="b" data-a="vissza">Vissza</button>${S.mod==='drive'?'<button class="b" data-a="link">Link másolása</button>':''}${S.ir?'<button class="b" data-a="szerk">Szerkesztés</button>':''}</div>
<article class="resz"><div>${kep(r,1400)}${r.kep?.oldal&&/^https:\/\//.test(r.kep.oldal)?`<p class="kis">Kép: <a href="${esc(r.kep.oldal)}">${esc(r.kep.szerzo||'Wikimedia Commons')}</a>${r.kep.licenc?', '+esc(r.kep.licenc):''}</p>`:''}<h1>${esc(r.nev)}</h1>${r.leiras?`<p>${esc(r.leiras)}</p>`:''}<dl class="teny">${t.map(x=>`<div><dt>${x[0]}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl></div>
<div><section class="kalk"><h2>Mennyit készítesz?</h2><div class="ket"><div><label for="kn">${p?'Gombóc (db)':'Mennyiség ('+esc(r.adagE||'kg')+')'}</label><div class="lep"><button data-a="n" data-v="-1" aria-label="Kevesebb">−</button><input id="kn" inputmode="decimal" value="${menny(S.n)}"><button data-a="n" data-v="1" aria-label="Több">+</button></div></div>${p&&alapW(r)?`<div><label for="kw">Gombóc súlya (g)</label><div class="lep"><button data-a="w" data-v="-1" aria-label="Kisebb gombóc">−</button><input id="kw" inputmode="numeric" value="${S.w}"><button data-a="w" data-v="1" aria-label="Nagyobb gombóc">+</button></div></div>`:''}</div><p id="ossz"></p></section>
<section id="hozz" style="margin-top:26px"></section></div>
<section><h2>Elkészítés</h2><ol class="lepes">${(r.lepesek||[]).map(l=>`<li><span>${esc(l)}</span></li>`).join('')}</ol></section>
<section>${r.jegyzet?`<h2>Jegyzet</h2><p style="white-space:pre-line">${esc(r.jegyzet)}</p>`:''}${r.forras?`<p class="kis">Forrás: ${/^https:\/\//.test(r.forras)?`<a href="${esc(r.forras)}">${esc(r.forras)}</a>`:esc(r.forras)}</p>`:''}</section></article></div>`}
function hozzavalok(){const r=akt(),e=$('#hozz');if(!r||!e)return;const p=r.tipus==='pizza',a=p&&arany(r);
  $('#ossz').textContent=p&&alapW(r)?`${menny(S.n*S.w)} g tészta összesen${a&&a.viz?`, hidratáció ${Math.round(a.viz)}%, só ${menny(a.so)}%`:''}`:p?'A tészta grammban megadott hozzávalói nélkül csak a darabszám számolható át.':'A sütési idő nem arányos a súllyal: a maghőmérséklet dönt.';
  e.innerHTML='<h2>Hozzávalók</h2>'+Object.entries(CS[r.tipus]).map(([k,c])=>{const h=(r.hozz||[]).map((x,i)=>({...x,i})).filter(x=>x.cs===k&&x.nev);return h.length?`<p class="cs">${c}</p><ul class="hoz">${h.map(x=>`<li><label><input type="checkbox" id="p${x.i}" data-p="${x.i}" ${S.pipa[x.i]?'checked':''}><span>${esc(x.nev)}</span><b>${esc(menny(szoroz(r,x,S.n,S.w))+' '+(x.e||''))}</b></label></li>`).join('')}</ul>`:''}).join('')}
const mezo=(k,c,o='')=>`<label>${c}<input id="f-${k}" data-k="${k}" value="${esc(S.f[k])}" ${o}></label>`;
function urlap(){const f=S.f,p=f.tipus==='pizza';return`<div class="w"><form id="urlap"><div class="sor"><button type="button" class="b" data-a="megse">Mégse</button></div><h1>${f.id?'Recept szerkesztése':'Új recept'}</h1>
${kep(f,900)}<div class="sor" style="margin-top:12px"><label class="b fajl">Fotó feltöltése<input type="file" id="foto" accept="image/*"></label>${S.mod!=='claude'?'<button type="button" class="b" data-a="keres">Kép keresése a neten</button>':''}${f.kep?'<button type="button" class="b" data-a="kepki">Kép törlése</button>':''}</div>${S.tal?`<div class="tal">${S.tal.map((x,i)=>`<button type="button" data-a="valaszt" data-v="${i}"><img src="${esc(x.mini)}" alt="${esc(x.cim)}"><span>${esc(x.licenc)}</span></button>`).join('')||'<p>Nincs találat. Próbáld angol névvel.</p>'}</div>`:''}
<label>Típus<select id="f-tipus" data-k="tipus"><option value="pizza" ${p?'selected':''}>Pizza</option><option value="smoker" ${p?'':'selected'}>Smoker</option></select></label>
${mezo('nev','Név','required maxlength="90"')}${mezo('leiras','Rövid leírás')}${mezo('adag',p?'Hány gombócra szól a recept?':'Mennyi húsra szól a recept?','inputmode="decimal"')}${p?'':mezo('adagE','Egység (kg vagy db)')}
${mezo('ho','Sütési hőfok')}${mezo('ido','Sütési idő')}${p?mezo('kel','Kelesztés'):mezo('mag','Maghőmérséklet')+mezo('fa','Füstölőfa')}
<h2>Hozzávalók</h2><p class="kis">${p?'A tészta hozzávalóit (a vizet is) grammban add meg: ebből számol a kalkulátor.':'A megadott húsmennyiséghez tartozó adagokat írd be.'}</p>
${f.hozz.map((h,i)=>`<div class="hs"><select id="hc${i}" data-h="${i}.cs" aria-label="Csoport">${Object.entries(CS[f.tipus]).map(([k,c])=>`<option value="${k}" ${h.cs===k?'selected':''}>${c}</option>`).join('')}</select><input id="hn${i}" data-h="${i}.nev" value="${esc(h.nev)}" placeholder="Hozzávaló" aria-label="Hozzávaló neve"><input id="hm${i}" data-h="${i}.m" value="${esc(h.m)}" inputmode="decimal" placeholder="0" aria-label="Mennyiség"><select id="he${i}" data-h="${i}.e" aria-label="Egység">${(h.cs==='teszta'?['g']:EGYS).map(e=>`<option ${h.e===e?'selected':''}>${e}</option>`).join('')}</select><button type="button" class="b" style="padding:0" data-a="hdel" data-v="${i}" aria-label="${esc(h.nev||'Sor')} törlése">×</button></div>`).join('')}
<button type="button" class="b" style="margin-top:12px" data-a="hadd">Hozzávaló hozzáadása</button>
<label>Elkészítés, soronként egy lépés<textarea id="f-lepesek" data-k="lepesek" rows="8">${esc(f.lepesek.join('\n'))}</textarea></label><label>Jegyzet<textarea id="f-jegyzet" data-k="jegyzet">${esc(f.jegyzet)}</textarea></label>${mezo('forras','Forrás (link vagy név)')}
<p class="hiba" id="fh"></p><div class="sor" style="margin-top:20px"><button class="b f" ${S.ment?'disabled':''}>${S.ment?'Mentés…':'Mentés'}</button>${f.id?`<button type="button" class="b" data-a="torol">${S.torol?'Biztosan törlöd?':'Recept törlése'}</button>`:''}</div></form></div>`}
const beill=()=>`<div class="w"><form id="beillF"><div class="sor"><button type="button" class="b" data-a="megse">Mégse</button></div><h1>Jegyzet beillesztése</h1><p>Másold ki egy recept szövegét a Jegyzetekből, és illeszd be ide. Az első sor lesz a név. Mentés előtt átnézheted.</p><label>A recept szövege<textarea id="bsz" rows="14" required>${esc(S.bsz||'')}</textarea></label><button class="b f" style="margin-top:16px">Recept felismerése</button></form></div>`;
const kulcs=()=>`<div class="w"><form id="kulcsF"><div class="sor"><button type="button" class="b" data-a="megse">Mégse</button></div><h1>Szerkesztő belépése</h1><label>Szerkesztőkulcs<input id="kul" type="password" autocomplete="off" required></label><p class="hiba" id="fh"></p><button class="b f" style="margin-top:16px">Belépés</button></form></div>`;

// ------------------------------------------------ adattárak
async function claudeTar(){const [db,user]=await Promise.all([claude.use('db'),claude.use('user')]);if(!db)return null;
  S.ir=(await user?.canEdit())??false;const as=S.ir?await claude.use('assets'):null;
  db.collection('receptek').onSnapshot(s=>{S.l=s.docs.map(d=>({...d.data(),id:d.id}));kesz()},()=>hibas('A recepteket nem sikerült betölteni.'));
  return{ment:r=>{const{id,...d}=r;return db.doc('receptek/'+id).set(JSON.parse(JSON.stringify(d)))},torol:id=>db.doc('receptek/'+id).delete(),kep:async b=>{if(!as)throw Error('A képfeltöltés itt nem érhető el.');return{t:'asset',id:(await as.upload(b)).id}}}}
const KK='receptkonyv.kulcs',tarolt=()=>{try{return localStorage.getItem(KK)||''}catch{return''}};
async function driveTar(){const url=`https://script.google.com/macros/s/${API_ID}/exec`;
  const hiv=async o=>{const v=await(await fetch(url,o?{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(o)}:{})).json();if(!v.ok)throw Error(v.hiba||'Ismeretlen hiba');return v};
  const k=o=>hiv({...o,k:tarolt()}),tolt=async()=>{S.l=(await hiv()).receptek;kesz()};
  tolt().catch(()=>hibas('A recepteket nem sikerült betölteni. Ellenőrizd a netkapcsolatot.'));
  if(tarolt())k({a:'ping'}).then(()=>{S.ir=true;S.nez==='urlap'||frissit()},()=>{});
  return{ment:async r=>{await k({a:'ment',recept:r});await tolt()},torol:async id=>{await k({a:'torol',id});await tolt()},
    kep:async b=>{const s=await new Promise((j,n)=>{const f=new FileReader;f.onload=()=>j(f.result.split(',')[1]);f.onerror=n;f.readAsDataURL(b)});return{t:'drive',id:(await k({a:'kep',adat:s})).id}},
    belep:async x=>{await hiv({a:'ping',k:x});try{localStorage.setItem(KK,x)}catch{}S.ir=true}}}
async function probaTar(){S.ir=/^(localhost|127\.0\.0\.1)$/.test(location.hostname);S.l=await(await fetch('receptek.json')).json();S.hiba=S.ir?'Próbaüzem: a változások nem mentődnek.':'Egyelőre csak mintareceptek láthatók.';setTimeout(kesz);
  return{ment:async r=>{S.l=S.l.filter(x=>x.id!==r.id).concat(r)},torol:async id=>{S.l=S.l.filter(x=>x.id!==id)},kep:async b=>({t:'helyi',url:URL.createObjectURL(b)})}}
function kesz(){S.kesz=true;if(S.mod!=='proba')S.hiba='';frissit()}
function hibas(s){S.kesz=true;S.hiba=s;frissit()}
function frissit(){if(S.nez==='lista'||S.nez==='recept'){rajzol();hozzavalok()}}

/** Szabad felhasználású képek keresése a Wikimedia Commonsban (szerző és licenc mentésével). */
async function kepKeres(q){const u='https://commons.wikimedia.org/w/api.php?'+new URLSearchParams({action:'query',generator:'search',gsrnamespace:6,gsrlimit:12,gsrsearch:q+' filetype:bitmap',prop:'imageinfo',iiprop:'url|extmetadata',iiextmetadatafilter:'Artist|LicenseShortName',iiurlwidth:960,format:'json',origin:'*'});
  const v=await(await fetch(u)).json();if(v.error)throw Error('túlterhelt');const sima=h=>new DOMParser().parseFromString(h||'','text/html').body.textContent.trim().slice(0,80);
  return Object.values(v.query?.pages||{}).sort((a,b)=>a.index-b.index).map(p=>{const i=p.imageinfo[0],m=i.extmetadata||{};return{cim:p.title,mini:i.thumburl.split("?")[0],url:i.thumburl.split("?")[0],oldal:i.descriptionurl,szerzo:sima(m.Artist?.value),licenc:sima(m.LicenseShortName?.value)}}).filter(x=>/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(x.url))}
async function kicsinyit(f){const b=await createImageBitmap(f,{imageOrientation:'from-image'}),k=Math.min(1,1400/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=b.width*k;c.height=b.height*k;c.getContext('2d').drawImage(b,0,0,c.width,c.height);return new Promise((j,n)=>c.toBlob(x=>x?j(x):n(Error('kép')),'image/jpeg',.84))}

// ------------------------------------------------ műveletek
function ugras(nez,id=null){Object.assign(S,{nez,id,n:0,w:0,pipa:{},tal:null,torol:false});const h=nez==='recept'?'#r-'+id:'#lista';if(location.hash!==h)history.pushState(null,'',h);rajzol();hozzavalok();scrollTo(0,0)}
function cimbol(){const m=/^#r-([\w-]+)$/.exec(location.hash);Object.assign(S,{nez:m?'recept':'lista',id:m?m[1]:null,n:0,w:0,pipa:{}});rajzol();hozzavalok()}
addEventListener('popstate',cimbol);
const lepesKoz=()=>akt()?.tipus==='smoker'&&akt().adagE==='kg'?.5:1;
const M={
  tip(v){S.t=v;S.q='';rajzol()},nyit(v){ugras('recept',v)},vissza(){const t=akt()?.tipus;if(t)S.t=t;ugras('lista')},
  n(v){const l=lepesKoz();S.n=Math.max(l,Math.min(200,S.n+l*v));$('#kn').value=menny(S.n);hozzavalok()},
  w(v){S.w=Math.max(50,Math.min(2000,S.w+5*v));$('#kw').value=S.w;hozzavalok()},
  async mintak(){uzen('Mintareceptek betöltése…');try{for(const r of await(await fetch('receptek.json')).json())await tar.ment(r);uzen('A mintareceptek bekerültek.')}catch{uzen('A betöltés nem sikerült. Próbáld újra.')}},
  uj(){S.f=uj(S.t);S.nez='urlap';S.tal=null;S.torol=false;rajzol();scrollTo(0,0)},
  szerk(){S.f=JSON.parse(JSON.stringify({...uj(akt().tipus),...akt()}));S.nez='urlap';S.tal=null;S.torol=false;rajzol();scrollTo(0,0)},
  beill(){S.nez='beill';rajzol();scrollTo(0,0)},kulcs(){S.nez='kulcs';rajzol()},ki(){try{localStorage.removeItem(KK)}catch{}S.ir=false;rajzol()},
  megse(){S.f=null;S.tal=null;S.nez=S.id&&akt()?'recept':'lista';rajzol();hozzavalok()},
  hadd(){const u=S.f.hozz.at(-1),p=S.f.tipus==='pizza';S.f.hozz.push({cs:u?.cs||(p?'teszta':'rub'),nev:'',m:'',e:u?.e||'g'});rajzol();$('#hn'+(S.f.hozz.length-1)).focus()},
  hdel(v){S.f.hozz.splice(+v,1);rajzol()},kepki(){S.f.kep=null;rajzol()},
  async keres(){if(!S.f.nev)return uzen('Előbb add meg a recept nevét.');uzen('Képek keresése…');try{S.tal=await kepKeres(S.f.nev);if(S.nez==='urlap')rajzol()}catch{uzen('A képkereső most nem elérhető. Próbáld újra később.')}},
  valaszt(v){const x=S.tal[+v];S.f.kep={t:'url',url:x.url,oldal:x.oldal,szerzo:x.szerzo,licenc:x.licenc};S.tal=null;rajzol()},
  async torol(){if(!S.torol){S.torol=true;return rajzol()}try{await tar.torol(S.f.id);S.t=S.f.tipus;S.f=null;ugras('lista');uzen('Recept törölve.')}catch{uzen('A törlés nem sikerült.')}},
  async link(){try{await navigator.clipboard.writeText(location.href);uzen('Link kimásolva. Aki megnyitja, csak olvasni tudja.')}catch{uzen(location.href)}}};
app.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)M[b.dataset.a](b.dataset.v)});
app.addEventListener('input',e=>{const t=e.target,d=t.dataset;
  if(t.id==='q'){S.q=t.value;racs()}else if(t.id==='bsz')S.bsz=t.value;
  else if(t.id==='kn'){const n=szam(t.value);if(n>0){S.n=Math.min(n,200);hozzavalok()}}else if(t.id==='kw'){const n=szam(t.value);if(n>0){S.w=Math.min(n,2000);hozzavalok()}}
  else if(d.p)S.pipa[d.p]=t.checked;
  else if(d.k&&S.f)S.f[d.k]=d.k==='lepesek'?t.value.split('\n'):t.value;
  else if(d.h&&S.f){const[i,k]=d.h.split('.');S.f.hozz[i][k]=t.value}});
app.addEventListener('change',async e=>{const t=e.target,d=t.dataset;
  if(d.k==='tipus'){const c=Object.keys(CS[S.f.tipus]);S.f.hozz.forEach(h=>{if(!c.includes(h.cs))h.cs=c.at(-1)});S.f.adagE=S.f.tipus==='pizza'?'gombóc':'kg';rajzol()}
  else if(d.h?.endsWith('.cs')){const h=S.f.hozz[d.h.split('.')[0]];if(h.cs==='teszta')h.e='g';rajzol()}
  else if(t.id==='foto'&&t.files[0]){const f=S.f;uzen('Kép feltöltése…');try{f.kep=await tar.kep(await kicsinyit(t.files[0]));if(S.f===f&&S.nez==='urlap')rajzol();uzen('Kép feltöltve. A mentéssel kerül a recepthez.')}catch(x){uzen(x.message&&x.message!=='kép'?x.message:'A képet nem sikerült feltölteni.')}}});
app.addEventListener('submit',async e=>{e.preventDefault();
  if(e.target.id==='beillF'){S.f=ertelmez($('#bsz').value,S.t);S.bsz='';S.nez='urlap';S.tal=null;rajzol();scrollTo(0,0);return uzen('Nézd át a felismert adatokat, majd mentsd el.')}
  if(e.target.id==='kulcsF'){try{await tar.belep($('#kul').value.trim());S.nez='lista';rajzol();uzen('Szerkesztő mód bekapcsolva.')}catch{$('#fh').textContent='A kulcs nem jó, vagy nincs kapcsolat.'}return}
  const f=S.f,r=JSON.parse(JSON.stringify(f));r.nev=r.nev.trim();r.adag=szam(r.adag);
  if(!r.nev||!(r.adag>0)){$('#fh').textContent=!r.nev?'Adj nevet a receptnek.':'Add meg, mennyi gombócra vagy húsra szól a recept.';return}
  r.hozz=r.hozz.filter(h=>h.nev.trim()).map(h=>({cs:h.cs,nev:h.nev.trim(),m:szam(h.m),e:h.e==='ízlés szerint'&&szam(h.m)?'':h.e}));r.lepesek=r.lepesek.map(s=>s.trim()).filter(Boolean);
  if(r.kep?.t==='helyi'&&S.mod!=='proba')r.kep=null;delete r.minta;
  if(!r.id)r.id=(r.nev.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'recept')+'-'+Date.now().toString(36);
  S.ment=true;rajzol();try{await tar.ment(r);S.ment=false;if(!S.l.some(x=>x.id===r.id))S.l=S.l.concat(r);S.f=null;S.t=r.tipus;ugras('recept',r.id);uzen('Recept elmentve.')}catch(x){S.ment=false;rajzol();$('#fh').textContent='A mentés nem sikerült. A beírt adatok megmaradtak, próbáld újra.'}});

async function indul(m){if(m?.nez)Object.assign(S,m);else cimbol();
  S.mod=API_ID?'drive':window.claude?.use?'claude':'proba';rajzol();hozzavalok();
  const ora=setTimeout(()=>S.kesz||hibas('A betöltés a szokásosnál tovább tart.'),12000);
  try{tar=await({claude:claudeTar,drive:driveTar,proba:probaTar}[S.mod])();if(!tar)hibas('A receptek megtekintéséhez jelentkezz be a Claude-ba.')}catch{hibas('A recepteket nem sikerült betölteni.')}
  if(S.kesz)clearTimeout(ora);frissit()}
window.claude?.hot?.snapshot?.(()=>({t:S.t,nez:S.nez==='kulcs'?'lista':S.nez,id:S.id,q:S.q,n:S.n,w:S.w,f:S.f,pipa:S.pipa,bsz:S.bsz}));
window.__teszt={ertelmez,szoroz,alapW,arany};
window.claude?.hot?.ready?window.claude.hot.ready(indul):indul(window.claude?.hot?.data);
}
