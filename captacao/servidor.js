// Servidor da captação Olorin: painel de envio, agente do WhatsApp oficial,
// e-mail frio e descadastro. Um processo só, sem banco de dados.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, agoraBR, RAIZ } from './lib/config.js';
import { estado, salvar, registrar } from './lib/dados.js';
import { base, empresa as acharEmpresa, lerCSV, montarBase, salvarBase, resumoBase } from './lib/base.js';
import { montarFilaHoje, tarefasHoje, acao, placar, buscar, cartao, STATUS } from './lib/fila.js';
import { sugerirResposta } from './lib/mensagens.js';
import { claudeAtivo } from './lib/claude.js';
import { assinaturaValida, extrair } from './lib/whatsapp.js';
import { receber, eco, listaConversas, responderManual, pausar } from './lib/agente.js';
import { rodadaEmail, lerCaixa, resumoEmail, sairPorLink } from './lib/email.js';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

function lerCorpo(req, limite = 2_000_000) {
  return new Promise((ok, falha) => {
    const partes = [];
    let tam = 0;
    req.on('data', (p) => {
      tam += p.length;
      if (tam > limite) { falha(new Error('Arquivo grande demais')); req.destroy(); return; }
      partes.push(p);
    });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', falha);
  });
}

const json = (res, codigo, dados) => {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(dados));
};
const html = (res, codigo, corpo) => {
  res.writeHead(codigo, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(corpo);
};
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Login do painel: cookie assinado com a PAINEL_CHAVE
const tokenPainel = () => crypto.createHmac('sha256', config.painelChave || 'sem-chave').update('painel-olorin').digest('hex');
function logado(req) {
  if (!config.painelChave) return true; // uso local no computador, sem chave
  const cookie = req.headers.cookie || '';
  return cookie.split(';').some((c) => c.trim() === `olorin=${tokenPainel()}`);
}

const paginaLogin = (erro = '') => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Captação Olorin</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0f;color:#fff;font-family:system-ui,sans-serif}form{background:#1E065A;padding:28px;border-radius:16px;width:min(340px,90vw)}h1{font-size:20px;margin:0 0 16px}input,button{width:100%;box-sizing:border-box;padding:14px;border-radius:10px;border:0;font-size:16px;margin-top:10px}button{background:#ECFF36;color:#000;font-weight:700}p{color:#ffb4b4}</style></head>
<body><form method="post" action="/entrar"><h1>Captação Olorin</h1><input type="password" name="chave" placeholder="Chave do painel" autofocus required><button>Entrar</button>${erro ? `<p>${esc(erro)}</p>` : ''}</form></body></html>`;

function paginaSair(ok) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Olorin</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#fff;color:#111;padding:16px}div{max-width:420px;text-align:center}</style></head>
<body><div><h1>${ok ? 'Pronto, você não vai mais receber nossos e-mails.' : 'Link inválido.'}</h1><p>${ok ? 'Desculpe o incômodo. Seu endereço foi para a nossa lista de não contatar.' : 'Responda o e-mail com a palavra SAIR que a gente remove na hora.'}</p><p>Olorin · Curitiba/PR · CNPJ ${config.cnpj}</p></div></body></html>`;
}

function raioXImpresso(id) {
  const c = cartao(id);
  if (!c) return null;
  const e = c.empresa;
  const pontos = c.pontos.slice(0, 2);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Raio-X ${esc(e.n)}</title>
<style>@page{size:A4;margin:18mm}body{font-family:system-ui,sans-serif;color:#111}header{border-bottom:6px solid #7E3BED;padding-bottom:12px;margin-bottom:24px}h1{font-size:30px;margin:0}small{color:#555}.ponto{border-left:6px solid #1E065A;padding:12px 16px;margin:18px 0;background:#f4f0ff;font-size:18px}.rodape{margin-top:40px;padding:16px;background:#0b0b0f;color:#fff}.rodape b{color:#ECFF36}</style></head>
<body onload="window.print()"><header><small>RAIO-X OLORIN</small><h1>${esc(e.n)}</h1><small>${esc([e.b, e.c].filter(Boolean).join(', '))}</small></header>
<p>Olhamos a presença on-line de ${esc(e.n)} e separamos ${pontos.length || 'alguns'} ponto${pontos.length === 1 ? '' : 's'} que dá pra arrumar rápido:</p>
${pontos.map((p, i) => `<div class="ponto"><b>${i + 1}.</b> ${esc(p.texto.charAt(0).toUpperCase() + p.texto.slice(1))}.</div>`).join('') || '<div class="ponto">Presença on-line com espaço para ficar mais fácil de achar e de chamar no WhatsApp.</div>'}
<p>Se quiser, a gente te manda uma proposta de 1 página para resolver, com o que entra, prazo e valor.</p>
<div class="rodape"><b>Olorin</b> · agência de marketing digital · Curitiba<br>${esc(config.remetente)} · WhatsApp (41) 99646-0861 · olorin.com.br</div></body></html>`;
}

function exportarCSV() {
  const linhas = [['Empresa', 'Segmento', 'Cidade', 'Bairro', 'Celular', 'E-mail', 'Nível', 'Status', 'Etapa', 'Data do 1º toque', 'Próximo toque', 'Ponto principal', 'Nota', 'Histórico']];
  for (const [id, s] of Object.entries(estado.empresas)) {
    const e = acharEmpresa(id);
    if (!e) continue;
    linhas.push([e.n, e.s, e.c, e.b, e.tel, e.em, e.nv, s.status, s.etapa, s.inicio || '', s.proximo || '', s.raiox?.principal?.texto || '', s.nota || '', s.historico.map((h) => `${h.quando.slice(0, 10)} ${h.texto}`).join(' | ')]);
  }
  for (const [id, s] of Object.entries(estado.emails)) {
    const e = acharEmpresa(id);
    if (!e || estado.empresas[id]) continue;
    linhas.push([e.n, e.s, e.c, e.b, e.tel, e.em, e.nv, s.respondeu ? 'Em conversa' : (s.parado || 'E-mail em andamento'), `e-mail ${s.passo}`, s.inicio, s.proximo || '', s.raiox?.principal?.texto || '', '', s.enviados.join(' | ')]);
  }
  return `﻿${linhas.map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')}`;
}

async function api(req, res, url) {
  const p = url.pathname;
  const corpoJson = async () => JSON.parse((await lerCorpo(req)).toString('utf8') || '{}');

  if (p === '/api/resumo') {
    return json(res, 200, {
      hoje: agoraBR(), placar: placar(), email: resumoEmail(), base: resumoBase(),
      claude: claudeAtivo(), whatsappApi: Boolean(config.wa.token && config.wa.phoneNumberId),
      robo: config.wa.roboLigado, config: estado.config || {}, status: STATUS,
      segmentos: [...new Set(base().map((x) => x.s))].sort(),
      cidades: [...new Set(base().map((x) => x.c))].sort(),
    });
  }
  if (p === '/api/fila' && req.method === 'POST') {
    await montarFilaHoje();
    return json(res, 200, { tarefas: tarefasHoje() });
  }
  if (p === '/api/tarefas') return json(res, 200, { tarefas: tarefasHoje() });
  if (p === '/api/buscar') return json(res, 200, { resultados: buscar(url.searchParams.get('q') || '') });
  let m = p.match(/^\/api\/empresa\/([a-f0-9]+)\/acao$/);
  if (m && req.method === 'POST') {
    const { tipo, ...extra } = await corpoJson();
    return json(res, 200, { cartao: acao(m[1], tipo, extra) });
  }
  m = p.match(/^\/api\/empresa\/([a-f0-9]+)\/raiox$/);
  if (m) {
    const pagina = raioXImpresso(m[1]);
    return pagina ? html(res, 200, pagina) : json(res, 404, { erro: 'não encontrada' });
  }
  if (p === '/api/sugerir' && req.method === 'POST') {
    const { id, conversa } = await corpoJson();
    return json(res, 200, await sugerirResposta(id ? acharEmpresa(id) : null, String(conversa || '').slice(0, 8000)));
  }
  if (p === '/api/conversas') return json(res, 200, { conversas: listaConversas() });
  m = p.match(/^\/api\/conversas\/(\d+)$/);
  if (m) return json(res, 200, { wa: m[1], ...(estado.conversas[m[1]] || {}) });
  m = p.match(/^\/api\/conversas\/(\d+)\/enviar$/);
  if (m && req.method === 'POST') {
    const { texto } = await corpoJson();
    await responderManual(m[1], String(texto || '').trim());
    return json(res, 200, { ok: true });
  }
  m = p.match(/^\/api\/conversas\/(\d+)\/pausar$/);
  if (m && req.method === 'POST') {
    const { horas } = await corpoJson();
    pausar(m[1], Number(horas || 0));
    return json(res, 200, { ok: true });
  }
  if (p === '/api/config' && req.method === 'POST') {
    const novo = await corpoJson();
    estado.config = { ...(estado.config || {}) };
    for (const k of ['segmento', 'cidade', 'bairro', 'inicio', 'emailInicio', 'metaManual']) {
      if (k in novo) estado.config[k] = String(novo[k] || '').trim();
    }
    salvar(true);
    return json(res, 200, { config: estado.config });
  }
  if (p === '/api/importar' && req.method === 'POST') {
    const bruto = await lerCorpo(req, 80_000_000);
    const linhas = lerCSV(bruto.toString('utf8'));
    const lista = montarBase(linhas);
    if (!lista.length) return json(res, 400, { erro: 'Não achei empresas no arquivo. Use o .csv da base (separado por ;).' });
    salvarBase(lista);
    registrar('base', `Base importada: ${lista.length} empresas`);
    return json(res, 200, { base: resumoBase() });
  }
  if (p === '/api/exportar') {
    res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="captacao-olorin-${agoraBR().data}.csv"` });
    return res.end(exportarCSV());
  }
  if (p === '/api/log') return json(res, 200, { log: estado.log.slice(0, 100) });
  return json(res, 404, { erro: 'rota não encontrada' });
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    if (p === '/' ) { res.writeHead(302, { location: '/painel' }); return res.end(); }
    if (p === '/saude') {
      return json(res, 200, {
        ok: true, base: base().length, claude: claudeAtivo(),
        whatsappApi: Boolean(config.wa.token && config.wa.phoneNumberId),
        assinaturaMeta: Boolean(config.wa.appSecret), painelProtegido: Boolean(config.painelChave),
        email: resumoEmail().ligado, avisos: Boolean(config.avisos.ntfyTopico || config.avisos.email),
      });
    }

    // Webhook da Meta
    if (p === '/webhook' && req.method === 'GET') {
      const ok = url.searchParams.get('hub.mode') === 'subscribe' && config.wa.verifyToken
        && url.searchParams.get('hub.verify_token') === config.wa.verifyToken;
      res.writeHead(ok ? 200 : 403, { 'content-type': 'text/plain' });
      return res.end(ok ? url.searchParams.get('hub.challenge') : 'proibido');
    }
    if (p === '/webhook' && req.method === 'POST') {
      const bruto = await lerCorpo(req);
      if (!assinaturaValida(bruto, req.headers['x-hub-signature-256'])) { res.writeHead(401); return res.end(); }
      res.writeHead(200); res.end('ok');
      const { recebidas, ecos } = extrair(JSON.parse(bruto.toString('utf8') || '{}'));
      recebidas.forEach(receber);
      ecos.forEach(eco);
      return undefined;
    }

    // Descadastro do e-mail
    if (p === '/sair') {
      const e = url.searchParams.get('e') || '';
      const t = url.searchParams.get('t') || '';
      if (req.method === 'POST') { await lerCorpo(req).catch(() => null); sairPorLink(e, t); res.writeHead(200); return res.end('ok'); }
      return html(res, 200, paginaSair(sairPorLink(e, t)));
    }

    // Painel
    if (p === '/entrar' && req.method === 'POST') {
      const dados = new URLSearchParams((await lerCorpo(req)).toString('utf8'));
      if (config.painelChave && dados.get('chave') === config.painelChave) {
        res.writeHead(302, { 'set-cookie': `olorin=${tokenPainel()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${config.urlPublica.startsWith('https') ? '; Secure' : ''}`, location: '/painel' });
        return res.end();
      }
      return html(res, 401, paginaLogin('Chave errada.'));
    }
    if (p === '/painel' || p.startsWith('/painel/')) {
      if (!logado(req)) return html(res, 200, paginaLogin());
      const arq = p === '/painel' || p === '/painel/' ? 'index.html' : p.slice('/painel/'.length);
      const caminho = path.join(RAIZ, 'painel', path.normalize(arq).replace(/^(\.\.[/\\])+/, ''));
      if (!caminho.startsWith(path.join(RAIZ, 'painel')) || !fs.existsSync(caminho)) return json(res, 404, { erro: 'não encontrado' });
      res.writeHead(200, { 'content-type': TIPOS[path.extname(caminho)] || 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(fs.readFileSync(caminho));
    }
    if (p.startsWith('/api/')) {
      if (!logado(req)) return json(res, 401, { erro: 'entre no painel' });
      return await api(req, res, url);
    }
    return json(res, 404, { erro: 'não encontrado' });
  } catch (erro) {
    registrar('erro', `${p}: ${erro.message}`);
    if (!res.headersSent) json(res, 500, { erro: erro.message });
    return undefined;
  }
});

// Rotina a cada 5 minutos: monta a fila do dia às 7h, envia e-mails no
// expediente e lê a caixa de entrada a cada 10 minutos.
let volta = 0;
async function rotina() {
  volta += 1;
  try {
    const a = agoraBR();
    if (a.util && a.hora >= 7 && base().length && !(estado.filas || {})[a.data]?.length) await montarFilaHoje();
    await rodadaEmail();
    if (volta % 2 === 0) await lerCaixa();
  } catch (erro) {
    registrar('erro', `rotina: ${erro.message}`);
  }
}

if (process.env.SEM_ROTINA !== '1') {
  setInterval(rotina, 5 * 60 * 1000);
  setTimeout(rotina, 15 * 1000);
}

servidor.listen(config.porta, () => {
  console.log(`Captação Olorin no ar: ${config.urlPublica} (porta ${config.porta})`);
  console.log(`Base: ${base().length} empresas · Claude: ${claudeAtivo() ? 'ligado' : 'desligado'} · WhatsApp API: ${config.wa.token ? 'ligada' : 'desligada'} · E-mail: ${resumoEmail().ligado ? 'ligado' : 'desligado'}`);
});

const encerrar = () => { salvar(true); process.exit(0); };
process.on('SIGTERM', encerrar);
process.on('SIGINT', encerrar);
