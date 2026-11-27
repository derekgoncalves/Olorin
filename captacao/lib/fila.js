// Fila diária da prospecção semiautomática no WhatsApp comum (segundo chip).
// O sistema escolhe as empresas, alterna 3 abordagens sem apontar defeito
// (o Raio-X do site fica só como nota interna) e escreve a mensagem;
// o Derek só toca em "Abrir no WhatsApp" e em "Enviei".
import { config, agoraBR, somarDias, diasEntre } from './config.js';
import { estado, salvar, registrar, bloqueado, bloquear } from './dados.js';
import { base, empresa as acharEmpresa } from './base.js';
import { raioX } from './raiox.js';
import { primeiraMensagem, CADENCIA, textoEtapa, linkWhatsApp, ABORDAGENS, ORDEM_ABORDAGENS } from './mensagens.js';

export const STATUS = ['Novo', 'Na fila', '1º toque enviado', 'Em conversa', 'Próximo passo aceito',
  'Proposta enviada', 'Fechado', 'Perdido', 'Não contatar', 'Lista de 60 dias', 'Pulado'];

const ATIVOS_NA_CADENCIA = ['Na fila', '1º toque enviado'];

function diaUtil(dataISO) {
  let d = dataISO;
  for (let i = 0; i < 3; i += 1) {
    const dia = new Date(`${d}T12:00:00-03:00`).getUTCDay();
    if (dia !== 0 && dia !== 6) return d;
    d = somarDias(d, 1);
  }
  return d;
}

// Ritmo seguro de empresas novas por dia (seção 6 do manual):
// semanas 1-2: 5; semanas 3-4: 10; depois, até o teto (15).
export function metaDoDia(hoje = agoraBR().data) {
  const cfg = estado.config || {};
  if (cfg.metaManual) return Number(cfg.metaManual);
  const inicio = cfg.inicio || config.fila.inicio;
  if (!inicio) return 5;
  const semana = Math.floor(Math.max(0, diasEntre(inicio, hoje)) / 7) + 1;
  if (semana <= 2) return 5;
  if (semana <= 4) return 10;
  return Math.min(15, config.fila.teto);
}

function candidatas() {
  const cfg = estado.config || {};
  return base().filter((x) => x.cel
    && !estado.empresas[x.id]
    && x.nv !== 'C'
    && !bloqueado({ telefone: x.tel, email: x.em })
    && (!cfg.segmento || x.s === cfg.segmento)
    && (!cfg.cidade || x.c === cfg.cidade)
    && (!cfg.bairro || x.b === cfg.bairro));
}

// A abordagem menos usada até agora vai para a próxima empresa.
function proximaAbordagem() {
  const usos = Object.fromEntries(ORDEM_ABORDAGENS.map((a) => [a, 0]));
  for (const s of Object.values(estado.empresas)) if (s.abordagem in usos) usos[s.abordagem] += 1;
  return ORDEM_ABORDAGENS.reduce((melhor, a) => (usos[a] < usos[melhor] ? a : melhor), ORDEM_ABORDAGENS[0]);
}

let montando = null;
export async function montarFilaHoje() {
  if (montando) return montando;
  montando = (async () => {
    const hoje = agoraBR().data;
    estado.filas ||= {};
    const ja = estado.filas[hoje] || [];
    const falta = metaDoDia(hoje) - ja.length;
    if (falta <= 0) return ja;
    const escolhidas = candidatas().slice(0, falta);
    let indice = Object.keys(estado.empresas).length;
    for (const e of escolhidas) {
      const rx = await raioX(e);
      const abordagem = proximaAbordagem();
      const msg = await primeiraMensagem(e, abordagem, indice);
      indice += 1;
      estado.empresas[e.id] = {
        status: 'Na fila', etapa: 1, criado: hoje, inicio: null, proximo: hoje, abordagem,
        raiox: rx, mensagem: msg.texto, autor: msg.autor, historico: [],
      };
      ja.push(e.id);
    }
    estado.filas[hoje] = ja;
    if (escolhidas.length) registrar('fila', `${escolhidas.length} empresas novas na fila de ${hoje}`);
    salvar(true);
    return ja;
  })();
  try { return await montando; } finally { montando = null; }
}

export function cartao(id) {
  const e = acharEmpresa(id);
  const s = estado.empresas[id];
  if (!e || !s) return null;
  const etapa = CADENCIA.find((c) => c.etapa === s.etapa);
  const texto = s.etapa === 1 ? s.mensagem : textoEtapa(s.etapa, e, s.raiox);
  const ehWhats = etapa?.canal === 'WhatsApp';
  return {
    id, empresa: e, status: s.status, etapa: s.etapa, etapaTitulo: etapa?.titulo, canal: etapa?.canal,
    proximo: s.proximo, texto, autor: s.etapa === 1 ? s.autor : 'modelo',
    link: ehWhats && e.tel ? linkWhatsApp(e.tel, texto) : null,
    ligar: e.tel ? `tel:+${e.tel}` : null,
    pontos: s.raiox?.pontos || [], historico: s.historico, nota: s.nota || '',
    abordagem: s.abordagem, abordagemNome: ABORDAGENS[s.abordagem]?.nome || '', seguir: ABORDAGENS[s.abordagem]?.seguir || '',
  };
}

export function tarefasHoje() {
  const hoje = agoraBR().data;
  return Object.entries(estado.empresas)
    .filter(([, s]) => ATIVOS_NA_CADENCIA.includes(s.status) && s.proximo && s.proximo <= hoje)
    .sort(([, a], [, b]) => (a.etapa - b.etapa) || a.proximo.localeCompare(b.proximo))
    .map(([id]) => cartao(id))
    .filter(Boolean);
}

function proximaData(s, etapa) {
  const c = CADENCIA.find((x) => x.etapa === etapa);
  return c ? diaUtil(somarDias(s.inicio, c.dia)) : null;
}

// Ações do painel
export function acao(id, tipo, extra = {}) {
  const s = estado.empresas[id];
  const e = acharEmpresa(id);
  if (!s || !e) throw new Error('Empresa não encontrada');
  const hoje = agoraBR().data;
  const anota = (texto) => s.historico.push({ quando: new Date().toISOString(), etapa: s.etapa, texto });
  switch (tipo) {
    case 'feito': { // enviei / liguei / visitei
      anota(`${CADENCIA.find((c) => c.etapa === s.etapa)?.titulo || 'Toque'} feito${extra.resultado ? `: ${extra.resultado}` : ''}`);
      if (s.etapa === 1) { s.inicio = hoje; s.status = '1º toque enviado'; }
      if (s.etapa >= 6) { s.status = 'Lista de 60 dias'; s.proximo = somarDias(hoje, 60); s.etapa = 7; break; }
      s.etapa += 1;
      s.proximo = proximaData(s, s.etapa);
      break;
    }
    case 'pular-etapa':
      anota('Etapa pulada');
      if (s.etapa === 1) { s.status = 'Pulado'; s.proximo = null; break; }
      if (s.etapa >= 6) { s.status = 'Lista de 60 dias'; s.proximo = somarDias(hoje, 60); s.etapa = 7; break; }
      s.etapa += 1;
      s.proximo = proximaData(s, s.etapa);
      break;
    case 'adiar':
      s.proximo = diaUtil(somarDias(hoje, Number(extra.dias || 1)));
      anota(`Adiado para ${s.proximo}`);
      break;
    case 'sem-whatsapp':
      anota('Não é WhatsApp: seguir por ligação e e-mail');
      s.semWhatsApp = true;
      if (s.etapa === 1) { s.inicio = hoje; s.status = '1º toque enviado'; s.etapa = 2; s.proximo = hoje; }
      break;
    case 'status': {
      if (!STATUS.includes(extra.status)) throw new Error('Status inválido');
      s.status = extra.status;
      if (RESPONDEU.includes(extra.status)) s.respondeu = true;
      anota(`Status: ${extra.status}`);
      if (!ATIVOS_NA_CADENCIA.includes(extra.status)) s.proximo = null;
      if (extra.status === 'Não contatar') bloquear({ telefone: e.tel, email: e.em }, `(${e.n}, pelo painel)`);
      break;
    }
    case 'nota':
      s.nota = String(extra.nota || '').slice(0, 2000);
      break;
    case 'trocar-mensagem':
      if (s.etapa === 1 && extra.texto) { s.mensagem = String(extra.texto).slice(0, 4000); s.autor = 'editado'; }
      break;
    default:
      throw new Error('Ação desconhecida');
  }
  registrar('acao', `${e.n}: ${tipo}${extra.status ? ` (${extra.status})` : ''}`);
  salvar();
  return cartao(id);
}

export function placar() {
  const lista = Object.values(estado.empresas);
  const conta = (st) => lista.filter((s) => s.status === st).length;
  const hoje = agoraBR().data;
  const seteDias = somarDias(hoje, -7);
  return {
    abordadasSemana: lista.filter((s) => s.inicio && s.inicio >= seteDias).length,
    abordadasTotal: lista.filter((s) => s.inicio).length,
    emConversa: conta('Em conversa'),
    proximoPasso: conta('Próximo passo aceito'),
    propostas: conta('Proposta enviada'),
    fechados: conta('Fechado'),
    naoContatar: estado.naoContatar.telefones.length + estado.naoContatar.emails.length,
    metaHoje: metaDoDia(hoje),
    abordagens: placarAbordagens(),
  };
}

// Teste das abordagens: quantas foram enviadas e quantas tiveram resposta
const RESPONDEU = ['Em conversa', 'Próximo passo aceito', 'Proposta enviada', 'Fechado', 'Perdido'];
export function placarAbordagens() {
  return ORDEM_ABORDAGENS.map((a) => {
    const lista = Object.values(estado.empresas).filter((s) => s.abordagem === a && s.inicio);
    const responderam = lista.filter((s) => RESPONDEU.includes(s.status) || s.respondeu).length;
    return { id: a, nome: ABORDAGENS[a].nome, enviadas: lista.length, responderam, taxa: lista.length ? Math.round((responderam / lista.length) * 100) : 0 };
  });
}

export function buscar(texto) {
  const t = texto.toLowerCase();
  return Object.keys(estado.empresas)
    .map((id) => cartao(id))
    .filter((c) => c && (c.empresa.n.toLowerCase().includes(t) || (c.empresa.tel || '').includes(t)))
    .slice(0, 30);
}
