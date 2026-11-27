// E-mail frio automático, de um domínio secundário (nunca o olorin.com.br),
// em volume pequeno e constante, com descadastro em 1 clique.
// Quem responde vai para o WhatsApp oficial, onde o agente atende.
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { config, agoraBR, somarDias, diasEntre } from './config.js';
import { estado, salvar, registrar, bloqueado, bloquear } from './dados.js';
import { base, empresa as acharEmpresa } from './base.js';
import { raioX } from './raiox.js';
import { faixaPara } from './mensagens.js';
import { claudeAtivo, perguntar, texto as textoClaude } from './claude.js';
import { avisar, usarEmail } from './avisos.js';
import { acao } from './fila.js';

const CADENCIA_EMAIL_ETAPA = 4; // etapa "E-mail ou LinkedIn" da cadência de 14 dias

const c = config.email;
let transporte = null;
function transp() {
  if (transporte) return transporte;
  transporte = c.teste
    ? nodemailer.createTransport({ jsonTransport: true })
    : nodemailer.createTransport({
      host: c.smtpHost, port: c.smtpPorta, secure: c.smtpPorta === 465,
      auth: { user: c.smtpUsuario, pass: c.smtpSenha },
    });
  return transporte;
}

export const emailConfigurado = () => c.ligado && (c.teste || (c.smtpHost && c.smtpUsuario && c.smtpSenha && c.de));

// Usado também para os avisos ao Derek
export async function enviarSimples({ para, assunto, texto }) {
  if (!emailConfigurado()) return null;
  return transp().sendMail({ from: c.de, to: para, subject: assunto, text: texto });
}
usarEmail(enviarSimples);

const segredo = () => config.painelChave || 'olorin';
export const tokenSair = (email) => crypto.createHmac('sha256', segredo()).update(email.toLowerCase()).digest('hex').slice(0, 24);
export function linkSair(email) {
  return `${config.urlPublica}/sair?e=${encodeURIComponent(email)}&t=${tokenSair(email)}`;
}

function rodape(e) {
  return `--\n${config.remetente} | Olorin, agência de marketing digital\nCuritiba/PR · CNPJ ${config.cnpj} · ${config.site.replace(/^https?:\/\//, '')}\n\nVocê recebeu este e-mail porque o endereço ${e.em} está publicado como contato de ${e.n}. Para não receber mais, responda SAIR ou clique: ${linkSair(e.em)}`;
}

function linkWhats(e) {
  return `https://wa.me/${config.whatsappOficial}?text=${encodeURIComponent(`Oi! Vim pelo e-mail da Olorin sobre ${e.n}.`)}`;
}

// Ritmo de aquecimento do domínio novo: 10/dia na semana 1, 20 na 2,
// 30 na 3 e depois o teto configurado (padrão 40 por caixa de e-mail).
export function tetoHoje(hoje = agoraBR().data) {
  const inicio = (estado.config || {}).emailInicio || c.inicio;
  if (!inicio) return 10;
  const semana = Math.floor(Math.max(0, diasEntre(inicio, hoje)) / 7) + 1;
  return Math.min(c.tetoDia, [10, 20, 30][semana - 1] ?? c.tetoDia);
}

const ASSUNTOS = [
  (e) => `2 pontos sobre ${e.n}`,
  (e) => `${e.n}: uma coisa que dá pra arrumar rápido`,
  (e) => `Pergunta rápida sobre ${e.n}`,
];

async function corpoPasso(passo, e, rx) {
  const p = rx?.pontos || [];
  const p1 = p[0]?.texto || 'a presença on-line pode ficar mais fácil de achar';
  const p2 = p[1]?.texto;
  const { nome, faixa } = faixaPara(p[0]?.produto);
  const r = config.remetente;
  if (passo === 1) {
    const modelo = `Oi, tudo bem?\n\nAqui é o ${r}, da Olorin, agência de marketing aqui de Curitiba. Dei uma olhada em ${e.n} e vi ${p2 ? '2 pontos' : 'um ponto'} que dá pra arrumar rápido:\n\n- ${p1}${p2 ? `\n- ${p2}` : ''}\n\nPosso te mandar uma proposta de 1 página pra resolver? Se for mais fácil, me chama no WhatsApp: ${linkWhats(e)}`;
    if (!claudeAtivo() || !p.length) return modelo;
    try {
      const resp = await perguntar({
        maxTokens: 1500,
        system: `Você escreve um e-mail frio curto em nome de ${r}, da Olorin, agência de marketing de Curitiba, para uma empresa que nunca falou com a Olorin. Regras: português do Brasil, simples e educado, até 6 linhas, sem bajular, sem prometer resultado, sem preço. Diga quem escreve, cite SÓ os pontos informados (sem inventar fatos), pergunte se pode mandar uma proposta de 1 página e inclua o link de WhatsApp informado como alternativa. Não escreva assunto nem assinatura nem rodapé. Responda só com o corpo do e-mail.`,
        messages: [{ role: 'user', content: `Empresa: ${e.n} (${e.s}, ${e.c})\nPontos conferidos:\n- ${p1}${p2 ? `\n- ${p2}` : ''}\nLink de WhatsApp: ${linkWhats(e)}` }],
      });
      return textoClaude(resp) || modelo;
    } catch {
      return modelo;
    }
  }
  if (passo === 2) {
    return `Oi! Só pra não deixar passar: pra resolver ${p2 ? 'os pontos que comentei' : 'o ponto que comentei'} sobre ${e.n}, ${nome.toLowerCase()} começa em ${faixa}.\n\nQuer que eu te mande a proposta de 1 página? Responder "sim" já basta. Ou, se preferir, me chama no WhatsApp: ${linkWhats(e)}`;
  }
  return `Oi! Vou parar de escrever pra não incomodar. Se um dia quiser arrumar o que comentei sobre ${e.n}, é só responder este e-mail ou chamar no WhatsApp: ${linkWhats(e)}\n\nSucesso!`;
}

async function enviar(e, assunto, corpo, emReplyTo) {
  const info = await transp().sendMail({
    from: c.de,
    to: e.em,
    subject: assunto,
    text: `${corpo}\n\n${rodape(e)}`,
    headers: {
      'List-Unsubscribe': `<${linkSair(e.em)}>, <mailto:${(c.de.match(/<([^>]+)>/) || [, c.de])[1]}?subject=SAIR>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    ...(emReplyTo ? { inReplyTo: emReplyTo, references: emReplyTo } : {}),
  });
  return info.messageId;
}

const PASSOS_DIAS = { 2: 4, 3: 10 }; // dias depois do 1º e-mail

function enviadosHoje(hoje) {
  return (estado.emailDia?.[hoje]) || 0;
}
function contar(hoje) {
  estado.emailDia ||= {};
  estado.emailDia[hoje] = enviadosHoje(hoje) + 1;
}

function candidatasEmail() {
  return base().filter((x) => x.em
    && !(x.cel && x.nv !== 'C') // quem tem celular bom fica para a fila de WhatsApp
    && !estado.emails[x.id]
    && !estado.empresas[x.id]
    && !bloqueado({ telefone: x.tel, email: x.em }));
}

// Quantos e-mails já deviam ter saído até agora, espalhados no expediente
function cotaAteAgora(hoje) {
  const a = agoraBR();
  if (!a.util || a.hora < c.horaInicio || a.hora >= c.horaFim) return 0;
  const total = (c.horaFim - c.horaInicio) * 60;
  const passados = (a.hora - c.horaInicio) * 60 + a.minuto + 1;
  return Math.ceil(tetoHoje(hoje) * Math.min(1, passados / total));
}

let rodando = false;
export async function rodadaEmail() {
  if (!emailConfigurado() || rodando) return 0;
  rodando = true;
  let feitos = 0;
  try {
    const hoje = agoraBR().data;
    let livre = cotaAteAgora(hoje) - enviadosHoje(hoje);
    if (livre <= 0) return 0;
    livre = Math.min(livre, 3); // no máximo 3 por rodada de 5 minutos

    // 1) E-mail da etapa 4 da cadência do WhatsApp
    for (const [id, s] of Object.entries(estado.empresas)) {
      if (livre <= 0) break;
      const e = acharEmpresa(id);
      if (!e?.em || s.etapa !== CADENCIA_EMAIL_ETAPA || !s.proximo || s.proximo > hoje) continue;
      if (!['1º toque enviado'].includes(s.status) || bloqueado({ email: e.em, telefone: e.tel })) continue;
      const p = s.raiox?.pontos || [];
      const { faixa } = faixaPara(p[0]?.produto);
      const corpo = `Oi, tudo bem? Aqui é o ${config.remetente}, da Olorin, agência de marketing de Curitiba.\n\nTe escrevi no WhatsApp e reforço por aqui. ${p.length > 1 ? 'Dois pontos' : 'Um ponto'} de ${e.n} que dá pra arrumar:\n\n${p.slice(0, 2).map((x) => `- ${x.texto}`).join('\n') || '- a presença on-line pode ficar mais fácil de achar'}\n\nPra resolver, o investimento começa em ${faixa}. Te mando a proposta de 1 página?`;
      try {
        await enviar(e, `2 pontos sobre ${e.n}`, corpo);
        contar(hoje); livre -= 1; feitos += 1;
        acao(id, 'feito', { resultado: 'e-mail enviado pelo sistema' });
      } catch (err) { registrar('erro', `e-mail cadência ${e.em}: ${err.message}`); }
    }

    // 2) Continuações da sequência (têm prioridade sobre novos)
    for (const [id, s] of Object.entries(estado.emails)) {
      if (livre <= 0) break;
      if (s.parado || !s.proximo || s.proximo > hoje) continue;
      const e = acharEmpresa(id);
      if (!e || bloqueado({ email: e.em, telefone: e.tel })) { s.parado = 'não contatar'; continue; }
      const passo = s.passo + 1;
      try {
        const corpo = await corpoPasso(passo, e, s.raiox);
        await enviar(e, `Re: ${s.assunto}`, corpo, s.ids[0]);
        s.passo = passo; s.enviados.push(hoje);
        s.proximo = passo >= 3 ? null : somarDias(s.inicio, PASSOS_DIAS[passo + 1]);
        if (passo >= 3) s.parado = 'sequência completa';
        contar(hoje); livre -= 1; feitos += 1;
      } catch (err) { registrar('erro', `e-mail ${e.em}: ${err.message}`); s.proximo = somarDias(hoje, 1); }
    }

    // 3) Empresas novas
    for (const e of candidatasEmail()) {
      if (livre <= 0) break;
      const rx = await raioX(e);
      const assunto = ASSUNTOS[Object.keys(estado.emails).length % ASSUNTOS.length](e);
      try {
        const corpo = await corpoPasso(1, e, rx);
        const idMsg = await enviar(e, assunto, corpo);
        estado.emails[e.id] = { passo: 1, inicio: hoje, enviados: [hoje], ids: [idMsg], assunto, raiox: rx, proximo: somarDias(hoje, PASSOS_DIAS[2]) };
        contar(hoje); livre -= 1; feitos += 1;
      } catch (err) {
        registrar('erro', `e-mail ${e.em}: ${err.message}`);
        estado.emails[e.id] = { passo: 0, parado: `erro: ${err.message}`, inicio: hoje, enviados: [], ids: [] };
      }
    }
    if (feitos) registrar('email', `${feitos} e-mails enviados`);
    salvar();
    return feitos;
  } finally {
    rodando = false;
  }
}

// Lê a caixa de entrada: respostas param a sequência e viram aviso;
// SAIR vira Não contatar; devolução (bounce) para a sequência.
const PEDIU_SAIR = /\b(sair|descadastr|remov[ae]|n[aã]o (quero|tenho interesse)|pare|parem|unsubscribe|spam)\b/i;

export async function lerCaixa() {
  if (!emailConfigurado() || c.teste || !c.imapHost) return 0;
  const cliente = new ImapFlow({
    host: c.imapHost, port: c.imapPorta, secure: true,
    auth: { user: c.smtpUsuario, pass: c.smtpSenha }, logger: false,
  });
  let lidos = 0;
  await cliente.connect();
  const trava = await cliente.getMailboxLock('INBOX');
  try {
    const porEmail = new Map(Object.keys(estado.emails).map((id) => [acharEmpresa(id)?.em, id]).filter(([k]) => k));
    for (const [id] of Object.entries(estado.empresas)) {
      const e = acharEmpresa(id);
      if (e?.em && !porEmail.has(e.em)) porEmail.set(e.em, id);
    }
    for await (const msg of cliente.fetch({ seen: false }, { envelope: true, source: true, uid: true })) {
      lidos += 1;
      const de = (msg.envelope?.from?.[0]?.address || '').toLowerCase();
      const assunto = msg.envelope?.subject || '';
      const corpo = msg.source.toString('utf8').slice(0, 20000);
      if (/mailer-daemon|postmaster/i.test(de)) {
        for (const [em, id] of porEmail) {
          if (corpo.toLowerCase().includes(em) && estado.emails[id]) { estado.emails[id].parado = 'devolvido (e-mail não existe)'; }
        }
      } else if (porEmail.has(de)) {
        const id = porEmail.get(de);
        const e = acharEmpresa(id);
        const trecho = corpo.split(/\r?\n\r?\n/).slice(1).join('\n').replace(/^>.*$/gm, '').trim().slice(0, 400);
        if (PEDIU_SAIR.test(`${assunto}\n${trecho.slice(0, 200)}`)) {
          bloquear({ email: de, telefone: e?.tel }, '(pediu por e-mail)');
          if (estado.emails[id]) estado.emails[id].parado = 'pediu para sair';
          if (estado.empresas[id]) { estado.empresas[id].status = 'Não contatar'; estado.empresas[id].proximo = null; }
        } else {
          if (estado.emails[id]) { estado.emails[id].parado = 'respondeu'; estado.emails[id].respondeu = true; }
          if (estado.empresas[id]) { estado.empresas[id].status = 'Em conversa'; estado.empresas[id].proximo = null; }
          await avisar(`Respondeu o e-mail: ${e?.n || de}`, `${de}\n${trecho}`, { urgente: true });
        }
      }
      await cliente.messageFlagsAdd({ uid: msg.uid }, ['\\Seen'], { uid: true }).catch(() => null);
    }
  } finally {
    trava.release();
    await cliente.logout().catch(() => null);
  }
  salvar();
  return lidos;
}

export function resumoEmail() {
  const lista = Object.values(estado.emails);
  const hoje = agoraBR().data;
  return {
    ligado: Boolean(emailConfigurado()),
    modoTeste: c.teste,
    enviadosHoje: enviadosHoje(hoje),
    tetoHoje: tetoHoje(hoje),
    empresas: lista.length,
    responderam: lista.filter((x) => x.respondeu).length,
    sairam: lista.filter((x) => x.parado === 'pediu para sair').length,
    devolvidos: lista.filter((x) => String(x.parado || '').startsWith('devolvido')).length,
    naFila: candidatasEmail().length,
  };
}

export function sairPorLink(email, token) {
  if (!email || token !== tokenSair(email)) return false;
  bloquear({ email }, '(link de descadastro)');
  for (const [id, s] of Object.entries(estado.emails)) {
    if (acharEmpresa(id)?.em === email.toLowerCase()) s.parado = 'pediu para sair';
  }
  salvar();
  return true;
}
