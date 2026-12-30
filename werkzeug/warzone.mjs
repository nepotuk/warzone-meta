// Baut index.html: Die Inhalte (META) liegen dort nur verschlüsselt, lesbar mit dem Zugangscode.
// Aufruf: node werkzeug/warzone.mjs <Seite mit offenem META-Block> [Ziel]
// Der öffentliche Schlüssel bleibt in der Seite. Ein Update braucht deshalb keinen Code, alte Codes gelten weiter.
// Gibt es noch keine Seite, wird ein neues Paar erzeugt und der Code einmal ausgegeben.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { webcrypto as c } from 'node:crypto';
const [quelle, ziel = 'index.html'] = process.argv.slice(2);
if (!quelle) throw new Error('Quelle fehlt');
const seite = readFileSync(quelle, 'utf8'), BLOCK = /\/\*META-START\*\/[\s\S]*?\/\*META-END\*\//, START = '/*START*/render();';
if (!BLOCK.test(seite) || !seite.includes(START)) throw new Error('Die Seite hat keinen offenen META-Block');
const META = new Function(seite.match(BLOCK)[0] + ';return META')();
const b64 = (b) => Buffer.from(b).toString('base64url'), ec = { name: 'ECDH', namedCurve: 'P-256' };
let pub = existsSync(ziel) && JSON.parse(readFileSync(ziel, 'utf8').match(/const VAULT=(\{.*?\});\n/)?.[1] ?? 'null')?.pub;
if (!pub) {
  const k = await c.subtle.generateKey(ec, true, ['deriveBits']), j = await c.subtle.exportKey('jwk', k.privateKey);
  pub = { x: j.x, y: j.y }; console.log('Neuer Zugangscode: wz_' + j.d);
}
const ziffer = await c.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', ...pub }, ec, false, []);
const einmal = await c.subtle.generateKey(ec, true, ['deriveBits']), e = await c.subtle.exportKey('jwk', einmal.publicKey);
const bits = await c.subtle.deriveBits({ name: 'ECDH', public: ziffer }, einmal.privateKey, 256);
const aes = await c.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt']), iv = c.getRandomValues(new Uint8Array(12));
const daten = await c.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(JSON.stringify(META)));
const VAULT = { pub, epk: { x: e.x, y: e.y }, iv: b64(iv), daten: b64(daten) };
const TOR = `
const VAULT=${JSON.stringify(VAULT)};
const MERK='wzmeta-code',unb=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function oeffne(code){const d=code.trim().replace(/^wz_/,''),ec={name:'ECDH',namedCurve:'P-256'},s=crypto.subtle,jwk=o=>({kty:'EC',crv:'P-256',...o});
 const mein=await s.importKey('jwk',jwk({...VAULT.pub,d}),ec,false,['deriveBits']),dein=await s.importKey('jwk',jwk(VAULT.epk),ec,false,[]);
 const k=await s.importKey('raw',await s.deriveBits({name:'ECDH',public:dein},mein,256),'AES-GCM',false,['decrypt']);
 META=JSON.parse(new TextDecoder().decode(await s.decrypt({name:'AES-GCM',iv:unb(VAULT.iv)},k,unb(VAULT.daten))))}
function tor(fehler){app.innerHTML='<header class="top"><h1>Warzone Meta</h1></header><form class="stage cut" id="tor" novalidate><div class="big">Zugang</div><p>Gib den Code ein, den du bekommen hast.</p><label class="label" for="code">Dein Zugangscode</label><input id="code" type="password" placeholder="Hier einfügen" autocomplete="off" autocapitalize="none" spellcheck="false"><p class="err" role="alert">'+(fehler||'')+'</p><button class="btn full" type="submit">Los geht\\u2019s</button></form>'+fuss;
 document.getElementById('tor').onsubmit=e=>{e.preventDefault();rein(document.getElementById('code').value)}}
async function rein(code){if(!code.trim())return tor('Füg den Code ein, den du bekommen hast.');
 try{await oeffne(code)}catch{return tor('Der Code passt nicht. Ist er vollständig kopiert?')}
 try{localStorage.setItem(MERK,code.trim())}catch{}render()}
(()=>{const m=location.hash.match(/^#code=([\\w-]+)$/);if(m)history.replaceState(null,'',location.pathname+location.search);
 let c=m&&m[1];if(!c)try{c=localStorage.getItem(MERK)}catch{}
 if(c)rein(c);else tor()})();`;
let aus = seite.replace(BLOCK, () => 'let META=null;').replace(START, () => TOR.trimStart())
  .replace("addEventListener('hashchange',()=>{", "addEventListener('hashchange',()=>{if(!META)return;")
  .replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"');
mkdirSync(dirname(ziel), { recursive: true }); writeFileSync(ziel, aus);
console.log('Geschrieben:', ziel);
