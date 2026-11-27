// Agente Claude que atende o WhatsApp oficial (API da Meta).
// Responde quem escreveu, dá faixa de preço, oferece o próximo passo e
// avisa o Derek quando alguém topa ou pede gente.
import fs from 'node:fs';
import path from 'node:path';
import { config, oferta, agoraBR, RAIZ } from './config.js';
import { estado, salvar, registrar, bloquear } from './dados.js';
import { claudeAtivo, perguntar, texto } from './claude.js';
import { enviarTexto, marcarLido } from './whatsapp.js';
import { avisar } from './avisos.js';
import { raioX } from './raiox.js';

const HORA = 3600 * 1000;
const timers = new Map();

function conversa(wa, nome = '') {
  estado.conversas[wa] ||= { nome, mensagens: [], lead: {}, pausadoAte: 0, criado: new Date().toISOString() };
  const c = estado.conversas[wa];
  if (nome && !c.nome) c.nome = nome;
  return c;
}

export function guardar(wa, papel, textoMsg, extra = {}) {
  const c = conversa(wa, extra.nome);
  c.mensagens.push({ papel, texto: textoMsg, quando: extra.quando || Date.now(), id: extra.id, tipo: extra.tipo });
  c.mensagens = c.mensagens.slice(-200);
  c.atualizado = Date.now();
  salvar();
  return c;
}

export function pausar(wa, horas = 12) {
  const c = conversa(wa);
  c.pausadoAte = horas > 0 ? Date.now() + horas * HORA : 0;
  salvar();
}

// Mensagem que chegou pelo webhook
export function receber(m) {
  const c = conversa(m.de, m.nome);
  if (c.mensagens.some((x) => x.id === m.id)) return; // a Meta às vezes repete
  const conteudo = m.texto || `[${m.tipo === 'audio' ? 'áudio' : m.tipo === 'image' ? 'foto' : m.tipo}]`;
  guardar(m.de, 'lead', conteudo, { id: m.id, nome: m.nome, quando: m.quando, tipo: m.tipo });
  if (m.anuncio) c.lead.origem ||= 'anúncio';
  marcarLido(m.id);
  clearTimeout(timers.get(m.de));
  // Espera alguns segundos: lead costuma mandar 2 ou 3 mensagens seguidas.
  timers.set(m.de, setTimeout(() => {
    timers.delete(m.de);
    responder(m.de).catch((e) => registrar('erro', `agente ${m.de}: ${e.message}`));
  }, config.wa.esperaSegundos * 1000));
}

// Eco: alguém da equipe respondeu pelo celular (coexistência). O robô
// sai da conversa por 12 horas para não atropelar.
export function eco(m) {
  const c = conversa(m.para);
  if (c.mensagens.some((x) => x.id === m.id)) return;
  guardar(m.para, 'equipe', m.texto, { id: m.id, quando: m.quando });
  pausar(m.para, 12);
}

const FERRAMENTAS = [
  {
    name: 'registrar_lead',
    description: 'Guarda o que você descobriu sobre o lead. Chame sempre que souber algo novo (nome, empresa, cidade, serviço, site ou Instagram).',
    input_schema: {
      type: 'object',
      properties: {
        nome: { type: 'string' }, empresa: { type: 'string' }, cidade: { type: 'string' },
        servico: { type: 'string', description: 'serviço de interesse' },
        site_ou_instagram: { type: 'string' },
        etapa: { type: 'string', enum: ['Em conversa', 'Faixa enviada', 'Próximo passo aceito'] },
        resumo: { type: 'string', description: 'uma frase sobre o que a pessoa quer' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'checar_site',
    description: 'Abre o site informado pelo lead e devolve pontos que dá para melhorar. Use SÓ quando a pessoa pedir sua opinião sobre o site dela; nunca aponte defeito sem ela pedir.',
    input_schema: {
      type: 'object',
      properties: { url: { type: 'string' } },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'chamar_equipe',
    description: 'Avisa Derek e Natalia no celular. Use quando o lead aceitar proposta, ligação ou videochamada, quiser fechar, pedir para falar com uma pessoa, reclamar, for cliente atual ou trouxer algo que você não sabe responder.',
    input_schema: {
      type: 'object',
      properties: {
        motivo: { type: 'string', enum: ['proposta_pedida', 'ligacao_marcada', 'quer_fechar', 'pediu_humano', 'duvida_sem_resposta', 'reclamacao', 'outro'] },
        resumo: { type: 'string', description: 'o que a pessoa quer e o que já foi combinado, em 1 ou 2 frases' },
        horario: { type: 'string', description: 'horário combinado ou preferido, se houver' },
        pausar_robo: { type: 'boolean', description: 'true para você parar de responder e deixar a equipe assumir' },
      },
      required: ['motivo', 'resumo'],
      additionalProperties: false,
    },
  },
  {
    name: 'pedir_para_sair',
    description: 'A pessoa pediu para não receber mais mensagens. Coloca o número na lista Não contatar de todos os canais.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

function sistema(wa, c) {
  const base = fs.readFileSync(path.join(RAIZ, 'config', 'prompt-agente.md'), 'utf8');
  const o = oferta();
  const produtos = o.produtos.filter((p) => p.aprovado).map((p) => `- ${p.nome}: ${p.faixa}. Para: ${p.para}.`).join('\n');
  return `${base}

## Faixas que você pode citar (nenhuma outra)
${produtos}

## Portfólio real
${o.portfolio.join('\n')}

## Horário de atendimento da equipe
${o.horarioAtendimento} (horário de Brasília).`;
}

function contexto(wa, c) {
  const a = agoraBR();
  const lead = Object.entries(c.lead || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('; ');
  return `Agora: ${a.data} ${String(a.hora).padStart(2, '0')}:${String(a.minuto).padStart(2, '0')} (${a.util && a.hora >= 8 && a.hora < 20 ? 'dentro' : 'fora'} do horário de atendimento). Nome no WhatsApp: ${c.nome || 'desconhecido'}. Telefone: +${wa}.${lead ? ` Já registrado: ${lead}.` : ''}`;
}

function historicoParaClaude(c) {
  const msgs = [];
  for (const m of c.mensagens.slice(-40)) {
    const role = m.papel === 'lead' ? 'user' : 'assistant';
    const conteudo = m.papel === 'equipe' ? `[${config.remetente} respondeu pessoalmente] ${m.texto}` : m.texto;
    const ultimo = msgs[msgs.length - 1];
    if (ultimo && ultimo.role === role) ultimo.content += `\n${conteudo}`;
    else msgs.push({ role, content: conteudo });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}

async function executar(wa, c, nome, entrada) {
  switch (nome) {
    case 'registrar_lead': {
      const mapa = { site_ou_instagram: 'site' };
      for (const [k, v] of Object.entries(entrada || {})) if (v) c.lead[mapa[k] || k] = v;
      salvar();
      return 'registrado';
    }
    case 'checar_site': {
      const rx = await raioX({ n: c.lead.empresa || 'a empresa', site: entrada.url, em: '', ig: '' });
      if (!rx.pontos.length) return 'Não achei problema claro no site. Diga que o Derek pode olhar com calma e mandar 2 pontos.';
      return rx.pontos.slice(0, 3).map((p) => `- ${p.texto}`).join('\n');
    }
    case 'chamar_equipe': {
      if (entrada.pausar_robo) pausar(wa, 24);
      if (['proposta_pedida', 'ligacao_marcada', 'quer_fechar'].includes(entrada.motivo)) c.lead.etapa = 'Próximo passo aceito';
      const quem = [c.lead.nome || c.nome, c.lead.empresa].filter(Boolean).join(', ') || `+${wa}`;
      await avisar(`Lead: ${entrada.motivo.replace(/_/g, ' ')}`, `${quem}\n${entrada.resumo}${entrada.horario ? `\nHorário: ${entrada.horario}` : ''}\nWhatsApp: +${wa}`, {
        urgente: ['proposta_pedida', 'ligacao_marcada', 'quer_fechar', 'pediu_humano', 'reclamacao'].includes(entrada.motivo),
        link: `${config.urlPublica}/painel#conversa=${wa}`,
      });
      salvar();
      return entrada.pausar_robo ? 'Equipe avisada. Você está pausado nesta conversa depois desta resposta.' : 'Equipe avisada.';
    }
    case 'pedir_para_sair':
      bloquear({ telefone: wa }, '(pediu no WhatsApp oficial)');
      c.lead.etapa = 'Não contatar';
      pausar(wa, 24 * 365);
      return 'Número na lista Não contatar. Confirme com educação em uma frase e encerre.';
    default:
      return 'ferramenta desconhecida';
  }
}

const RESPOSTA_SEM_CLAUDE = (nome) => `Oi${nome ? `, ${nome.split(' ')[0]}` : ''}! Aqui é da Olorin. Pra eu te ajudar direito: o que mais pesa hoje? 1) chegar mais cliente 2) site 3) anúncio que não dá retorno`;

export async function responder(wa) {
  const c = conversa(wa);
  const ultima = c.mensagens[c.mensagens.length - 1];
  if (!ultima || ultima.papel !== 'lead') return;
  const quem = c.lead.nome || c.nome || `+${wa}`;

  if (c.pausadoAte > Date.now() || !config.wa.roboLigado) {
    // Equipe no comando: só avisa (no máximo 1 aviso a cada 10 minutos)
    if (!c.ultimoAviso || Date.now() - c.ultimoAviso > 10 * 60 * 1000) {
      c.ultimoAviso = Date.now();
      await avisar(`Mensagem nova: ${quem}`, ultima.texto.slice(0, 300), { link: `${config.urlPublica}/painel#conversa=${wa}` });
    }
    return;
  }

  let resposta = '';
  if (!claudeAtivo()) {
    if (c.mensagens.filter((m) => m.papel !== 'lead').length === 0) resposta = RESPOSTA_SEM_CLAUDE(c.nome);
    await avisar(`Mensagem nova: ${quem}`, ultima.texto.slice(0, 300), { urgente: true, link: `${config.urlPublica}/painel#conversa=${wa}` });
  } else {
    const messages = historicoParaClaude(c);
    messages.push({ role: 'system', content: contexto(wa, c) });
    for (let volta = 0; volta < 5; volta += 1) {
      const r = await perguntar({ system: sistema(wa, c), messages, tools: FERRAMENTAS, maxTokens: 4000 });
      if (r.stop_reason === 'refusal') break;
      messages.push({ role: 'assistant', content: r.content });
      const usos = r.content.filter((b) => b.type === 'tool_use');
      if (r.stop_reason !== 'tool_use' || !usos.length) { resposta = texto(r); break; }
      const resultados = [];
      for (const u of usos) {
        let saida;
        try { saida = await executar(wa, c, u.name, u.input); } catch (e) { saida = `erro: ${e.message}`; }
        resultados.push({ type: 'tool_result', tool_use_id: u.id, content: String(saida) });
      }
      messages.push({ role: 'user', content: resultados });
    }
    if (!resposta) {
      resposta = 'Recebi sua mensagem! Vou pedir pro Derek te responder pessoalmente em seguida, tá?';
      pausar(wa, 24);
      await avisar(`Robô passou a conversa: ${quem}`, ultima.texto.slice(0, 300), { urgente: true, link: `${config.urlPublica}/painel#conversa=${wa}` });
    }
  }

  if (resposta) {
    await enviarTexto(wa, resposta);
    guardar(wa, 'robo', resposta);
  }
}

export function listaConversas() {
  return Object.entries(estado.conversas)
    .map(([wa, c]) => ({
      wa, nome: c.nome, lead: c.lead, pausado: c.pausadoAte > Date.now(),
      ultima: c.mensagens[c.mensagens.length - 1], atualizado: c.atualizado || 0,
    }))
    .sort((a, b) => b.atualizado - a.atualizado);
}

// Resposta manual pelo painel (só dentro da janela de 24 h da Meta)
export async function responderManual(wa, textoMsg) {
  const c = conversa(wa);
  const ultimaDoLead = [...c.mensagens].reverse().find((m) => m.papel === 'lead');
  if (!ultimaDoLead || Date.now() - ultimaDoLead.quando > 24 * HORA) {
    throw new Error('Passaram mais de 24 horas desde a última mensagem desta pessoa. A Meta só deixa responder dentro de 24 h; chame pelo celular.');
  }
  await enviarTexto(wa, textoMsg);
  guardar(wa, 'equipe', textoMsg);
  pausar(wa, 12);
}
