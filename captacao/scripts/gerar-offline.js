// Gera uma página única (abre no celular, sem servidor) com as primeiras
// empresas da fila e as mensagens prontas. Serve para começar antes de o
// servidor estar no ar. Uso: npm run offline -- base.csv saida.html [quantidade]
import fs from 'node:fs';
import { lerCSV, montarBase } from '../lib/base.js';
import { primeiraMensagemModelo, linkWhatsApp, ABORDAGENS, ORDEM_ABORDAGENS } from '../lib/mensagens.js';

const [arq, saida, qtd = '50'] = process.argv.slice(2);
if (!arq || !saida) { console.error('Uso: npm run offline -- base.csv saida.html [quantidade]'); process.exit(1); }
const lista = montarBase(lerCSV(fs.readFileSync(arq, 'utf8'))).filter((x) => x.cel && x.nv === 'A');

// Alterna segmentos para a primeira leva não ficar toda num ramo só
const porSeg = new Map();
for (const e of lista) { if (!porSeg.has(e.s)) porSeg.set(e.s, []); porSeg.get(e.s).push(e); }
const escolhidas = [];
while (escolhidas.length < Number(qtd) && [...porSeg.values()].some((v) => v.length)) {
  for (const v of porSeg.values()) if (v.length && escolhidas.length < Number(qtd)) escolhidas.push(v.shift());
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cartoes = [];
for (const [i, e] of escolhidas.entries()) {
  const ab = ORDEM_ABORDAGENS[i % 3];
  const msg = primeiraMensagemModelo(e, ab, i);
  const site = e.site ? (/^https?:/.test(e.site) ? e.site : `http://${e.site}`) : '';
  cartoes.push(`<article data-id="${e.id}" data-ab="${ab}"><div class="n">${i + 1}</div><h2>${esc(e.n)}</h2>
<p class="meta">${esc(e.s)} · ${esc([e.b, e.c].filter(Boolean).join(', '))}${e.em ? ` · ${esc(e.em)}` : ''}</p>
<p class="links">${site ? `<a href="${esc(site)}" target="_blank" rel="noopener">abrir site</a>` : ''}${e.ig ? `<a href="${esc(e.ig)}" target="_blank" rel="noopener">Instagram</a>` : ''}<a href="https://www.google.com/search?q=${encodeURIComponent(`${e.n} ${e.c}`)}" target="_blank" rel="noopener">Google</a></p>
<p class="ab"><b>${esc(ABORDAGENS[ab].nome)}</b> · ${esc(ABORDAGENS[ab].seguir)}</p>
<textarea rows="7">${esc(msg)}</textarea>
<div class="acoes"><a class="btn neon" target="_blank" rel="noopener" href="${esc(linkWhatsApp(e.tel, msg))}" data-tel="${e.tel}">Abrir no WhatsApp</a><label><input type="checkbox" data-k="env"> Enviei</label><label><input type="checkbox" data-k="resp"> Respondeu</label></div></article>`);
}

const pagina = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Primeira fila Olorin</title><style>
:root{color-scheme:dark}body{margin:0;background:#0b0b0f;color:#f4f4f6;font:15px/1.45 system-ui,sans-serif}header{padding:16px;border-bottom:1px solid #2a2a35;position:sticky;top:0;background:#0b0b0f;z-index:2}
h1{font-size:18px;margin:0}header p{color:#a7a7b3;font-size:13px;margin:6px 0 0}main{padding:16px;max-width:720px;margin:0 auto;display:grid;gap:12px}
article{background:#16161d;border:1px solid #2a2a35;border-radius:14px;padding:14px;position:relative}article.ok{opacity:.45}.n{position:absolute;right:14px;top:12px;color:#a7a7b3;font-size:12px}
h2{font-size:17px;margin:0 28px 4px 0}.meta{color:#a7a7b3;font-size:13px;margin:0}.links a{color:#a7a7b3;font-size:13px;margin-right:12px}.ab{font-size:13px;color:#a7a7b3}#placar{color:#ECFF36!important}
textarea{width:100%;box-sizing:border-box;background:#0f0f15;color:#f4f4f6;border:1px solid #2a2a35;border-radius:10px;padding:10px;font:inherit}
.acoes{display:flex;gap:12px;align-items:center;margin-top:10px}.btn{flex:1;text-align:center;padding:12px;border-radius:10px;text-decoration:none;font-weight:700}.neon{background:#ECFF36;color:#000}label{white-space:nowrap}
</style></head><body><header><h1>Primeira fila: ${escolhidas.length} empresas, 3 abordagens alternadas</h1>
<p>Use o WhatsApp do chip de prospecção. Ritmo seguro: 5 por dia nas semanas 1 e 2, 10 nas semanas 3 e 4, no máximo 15 depois. Quem responder SAIR ou "não": nunca mais. Marcações ficam salvas neste celular.</p><p id="placar"></p></header>
<main>${cartoes.join('\n')}</main>
<script>
const NOMES=${JSON.stringify(Object.fromEntries(Object.entries(ABORDAGENS).map(([k,v])=>[k,v.nome])))};
const chave='olorin-offline-v2';let m={};try{m=JSON.parse(localStorage.getItem(chave)||'{}')}catch(e){}
function placar(){const t={};document.querySelectorAll('article').forEach(a=>{const ab=a.dataset.ab,x=m[a.dataset.id]||{};t[ab]=t[ab]||{e:0,r:0};if(x.env)t[ab].e++;if(x.resp)t[ab].r++;});
document.getElementById('placar').textContent=Object.entries(t).map(([k,v])=>NOMES[k]+': '+v.r+' de '+v.e+' responderam'+(v.e?' ('+Math.round(v.r*100/v.e)+'%)':'')).join(' · ')}
document.querySelectorAll('article').forEach(a=>{const id=a.dataset.id,ta=a.querySelector('textarea'),l=a.querySelector('[data-tel]');
a.querySelectorAll('input[type=checkbox]').forEach(cb=>{const k=cb.dataset.k;cb.checked=!!(m[id]&&m[id][k]);
cb.addEventListener('change',()=>{m[id]=m[id]||{};m[id][k]=cb.checked;a.classList.toggle('ok',!!m[id].env);try{localStorage.setItem(chave,JSON.stringify(m))}catch(e){}placar()})});
a.classList.toggle('ok',!!(m[id]&&m[id].env));
ta.addEventListener('input',()=>{l.href='https://wa.me/'+l.dataset.tel+'?text='+encodeURIComponent(ta.value)})});placar();
</script></body></html>`;
fs.writeFileSync(saida, pagina);
console.log(`Página gerada com ${escolhidas.length} empresas: ${saida}`);
