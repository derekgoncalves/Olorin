// Teste de ponta a ponta sem gastar nada: sobe imitações da API do Claude,
// da API do WhatsApp e do ntfy, liga o servidor e confere cada caminho.
// Uso: npm run teste -- caminho/da/base.csv
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csv = process.argv[2];
if (!csv) { console.error('Uso: npm run teste -- base.csv'); process.exit(1); }
const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'captacao-teste-'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let falhas = 0;
const confere = (ok, nome) => { console.log(`${ok ? 'OK  ' : 'FALHOU'} ${nome}`); if (!ok) falhas += 1; };

// --- imitação do Claude
const pedidosClaude = [];
const claude = http.createServer(async (req, res) => {
  let corpo = '';
  for await (const p of req) corpo += p;
  const j = JSON.parse(corpo);
  pedidosClaude.push(j);
  const ultima = j.messages[j.messages.length - 1];
  const temResultado = Array.isArray(ultima.content) && ultima.content.some((b) => b.type === 'tool_result');
  let content;
  let stop = 'end_turn';
  if (j.tools && !temResultado) {
    content = [{ type: 'tool_use', id: 'tu_1', name: 'registrar_lead', input: { empresa: 'Padaria Teste', servico: 'site' } },
      { type: 'tool_use', id: 'tu_2', name: 'chamar_equipe', input: { motivo: 'proposta_pedida', resumo: 'Quer site, pediu proposta' } }];
    stop = 'tool_use';
  } else if (j.tools) {
    content = [{ type: 'text', text: 'Site completo começa em R$ 3.000. Quer que o Derek te mande a proposta de 1 página? 1) quero 2) tenho dúvida' }];
  } else {
    content = [{ type: 'text', text: 'Oi! Aqui é o Derek, da Olorin, agência de marketing de Curitiba. Vi um ponto rápido de arrumar. Posso te mandar 2 prints? 1) pode 2) agora não' }];
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ id: `msg_${pedidosClaude.length}`, type: 'message', role: 'assistant', model: j.model, content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 10 } }));
}).listen(4101);

// --- imitação da Meta e do ntfy
const enviadosWa = [];
const graph = http.createServer(async (req, res) => {
  let corpo = '';
  for await (const p of req) corpo += p;
  enviadosWa.push({ url: req.url, auth: req.headers.authorization, corpo: JSON.parse(corpo) });
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end('{"messages":[{"id":"wamid.x"}]}');
}).listen(4201);
const avisos = [];
const ntfy = http.createServer(async (req, res) => {
  let corpo = '';
  for await (const p of req) corpo += p;
  avisos.push({ titulo: req.headers.title, corpo });
  res.end('ok');
}).listen(4301);

const env = {
  ...process.env, PORT: '4001', URL_PUBLICA: 'http://localhost:4001', DADOS_DIR: dados, PAINEL_CHAVE: 'chave-teste',
  ANTHROPIC_API_KEY: 'sk-teste', ANTHROPIC_BASE_URL: 'http://localhost:4101',
  WA_TOKEN: 'tok', WA_PHONE_NUMBER_ID: '123', WA_VERIFY_TOKEN: 'verifica', WA_APP_SECRET: 'segredo',
  WA_GRAPH_BASE: 'http://localhost:4201', WA_ESPERA_SEGUNDOS: '1',
  NTFY_TOPICO: 'olorin-teste', NTFY_SERVIDOR: 'http://localhost:4301',
  SEM_ROTINA: '1',
};
const srv = spawn(process.execPath, ['servidor.js'], { cwd: RAIZ, env, stdio: ['ignore', 'pipe', 'pipe'] });
let saida = '';
srv.stdout.on('data', (d) => { saida += d; });
srv.stderr.on('data', (d) => { saida += d; });
await espera(1500);

const U = 'http://localhost:4001';
try {
  const s = await (await fetch(`${U}/saude`)).json();
  confere(s.ok && s.claude && s.whatsappApi, '/saude responde');
  confere((await fetch(`${U}/api/resumo`)).status === 401, 'API exige login');
  const login = await fetch(`${U}/entrar`, { method: 'POST', body: 'chave=chave-teste', headers: { 'content-type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  confere(login.status === 302 && cookie.startsWith('olorin='), 'login com a chave');
  const H = { cookie, 'content-type': 'application/json' };
  const imp = await (await fetch(`${U}/api/importar`, { method: 'POST', headers: { cookie }, body: fs.readFileSync(csv) })).json();
  confere(imp.base?.total > 0, `base importada (${imp.base?.total} empresas, ${imp.base?.comCelular} com celular)`);
  const fila = await (await fetch(`${U}/api/fila`, { method: 'POST', headers: H, body: '{}' })).json();
  confere(fila.tarefas?.length === 5, `fila de hoje com 5 empresas (ritmo da semana 1): ${fila.tarefas?.length}`);
  const c1 = fila.tarefas[0];
  confere(c1.link?.startsWith('https://wa.me/55') && c1.texto.includes('SAIR'), 'mensagem com link wa.me e saída SAIR');
  confere(fila.tarefas.every((t) => t.autor === 'claude') && new Set(fila.tarefas.map((t) => t.abordagem)).size === 3, 'Claude escreve e as 3 abordagens se alternam');
  const pl = await (await fetch(`${U}/api/resumo`, { headers: H })).json();
  confere(pl.placar.abordagens?.length === 3, 'placar por abordagem no painel');
  const textos = new Set(fila.tarefas.map((t) => t.texto));
  confere(textos.size >= 1, 'mensagens geradas');
  const feito = await (await fetch(`${U}/api/empresa/${c1.id}/acao`, { method: 'POST', headers: H, body: JSON.stringify({ tipo: 'feito' }) })).json();
  confere(feito.cartao.etapa === 2 && feito.cartao.status === '1º toque enviado' && feito.cartao.proximo > c1.proximo, `"Feito" agenda a ligação para ${feito.cartao.proximo}`);
  const nc = await (await fetch(`${U}/api/empresa/${fila.tarefas[1].id}/acao`, { method: 'POST', headers: H, body: JSON.stringify({ tipo: 'status', status: 'Não contatar' }) })).json();
  confere(nc.cartao.status === 'Não contatar', 'Não contatar');
  const rx = await fetch(`${U}/api/empresa/${c1.id}/raiox`, { headers: H });
  confere(rx.status === 200 && (await rx.text()).includes('AGÊNCIA DE MARKETING DIGITAL'), 'folheto para imprimir');
  const exp = await (await fetch(`${U}/api/exportar`, { headers: H })).text();
  confere(exp.split('\n').length >= 3, 'planilha exportada');

  // Webhook da Meta
  const v = await fetch(`${U}/webhook?hub.mode=subscribe&hub.verify_token=verifica&hub.challenge=42`);
  confere(v.status === 200 && (await v.text()) === '42', 'verificação do webhook');
  const corpo = JSON.stringify({ entry: [{ changes: [{ value: { contacts: [{ wa_id: '5541999990000', profile: { name: 'Maria' } }], messages: [{ from: '5541999990000', id: 'wamid.1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Oi, quanto custa um site?' } }] } }] }] });
  const ruim = await fetch(`${U}/webhook`, { method: 'POST', body: corpo, headers: { 'x-hub-signature-256': 'sha256=errada', 'content-type': 'application/json' } });
  confere(ruim.status === 401, 'webhook recusa assinatura falsa');
  const ass = `sha256=${crypto.createHmac('sha256', 'segredo').update(corpo).digest('hex')}`;
  const bom = await fetch(`${U}/webhook`, { method: 'POST', body: corpo, headers: { 'x-hub-signature-256': ass, 'content-type': 'application/json' } });
  confere(bom.status === 200, 'webhook aceita assinatura certa');
  await espera(2500);
  const resposta = enviadosWa.find((x) => x.corpo.type === 'text');
  confere(resposta && resposta.corpo.to === '5541999990000' && resposta.corpo.text.body.includes('R$ 3.000'), 'robô respondeu no WhatsApp');
  confere(enviadosWa.some((x) => x.corpo.status === 'read'), 'mensagem marcada como lida');
  confere(avisos.some((a) => /proposta/i.test(a.titulo || '')), 'Derek avisado no celular (ntfy)');
  const pedidoAgente = pedidosClaude.find((p) => p.tools);
  confere(pedidoAgente.messages.some((m) => m.role === 'system') && pedidoAgente.fallbacks === 'default' && pedidoAgente.output_config?.effort === 'low', 'pedido ao Claude com contexto, reserva e esforço baixo');
  const conv = await (await fetch(`${U}/api/conversas/5541999990000`, { headers: H })).json();
  confere(conv.lead?.empresa === 'Padaria Teste' && conv.mensagens.length === 2, 'conversa e lead registrados');
  await fetch(`${U}/api/conversas/5541999990000/enviar`, { method: 'POST', headers: H, body: JSON.stringify({ texto: 'Oi Maria, aqui é o Derek!' }) });
  const conv2 = await (await fetch(`${U}/api/conversas/5541999990000`, { headers: H })).json();
  confere(conv2.pausadoAte > Date.now() && conv2.mensagens.at(-1).papel === 'equipe', 'resposta manual pausa o robô');
} catch (e) {
  console.error(e);
  falhas += 1;
}
srv.kill();
claude.close(); graph.close(); ntfy.close();

// --- E-mail (no mesmo processo, modo teste: não envia de verdade)
process.env.DADOS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'captacao-email-'));
Object.assign(process.env, { EMAIL_LIGADO: 'sim', EMAIL_TESTE: 'sim', EMAIL_DE: 'Derek | Olorin <derek@exemplo.com.br>', PAINEL_CHAVE: 'k', ANTHROPIC_API_KEY: '', EMAIL_HORA_INICIO: '0', EMAIL_HORA_FIM: '24', URL_PUBLICA: 'https://captacao.exemplo' });
const { lerCSV, montarBase, salvarBase } = await import('../lib/base.js');
salvarBase(montarBase(lerCSV(fs.readFileSync(csv, 'utf8'))));
const email = await import('../lib/email.js');
const { estado } = await import('../lib/dados.js');
const { agoraBR } = await import('../lib/config.js');
const util = agoraBR().util;
const n = await email.rodadaEmail();
confere(util ? n > 0 && n <= 3 : n === 0, `rodada de e-mail envia no máximo 3 por vez em dia útil (${n})`);
const primeiro = Object.entries(estado.emails)[0];
if (primeiro) {
  const { empresa } = await import('../lib/base.js');
  const em = empresa(primeiro[0]).em;
  confere(email.sairPorLink(em, email.tokenSair(em)) && estado.naoContatar.emails.includes(em), 'link de descadastro coloca em Não contatar');
  confere(!email.sairPorLink(em, 'falso'), 'link de descadastro falso é recusado');
}
fs.rmSync(dados, { recursive: true, force: true });
if (falhas) { console.log(`\n${falhas} falha(s). Saída do servidor:\n${saida}`); process.exit(1); }
console.log('\nTudo certo.');
process.exit(0);
