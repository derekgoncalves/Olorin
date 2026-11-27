// Configuração lida das variáveis de ambiente (arquivo .env no computador
// ou "Variables" no Railway). Nenhuma senha fica no código.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const arquivoEnv = path.join(RAIZ, '.env');
if (fs.existsSync(arquivoEnv) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(arquivoEnv);
}

const e = (nome, padrao = '') => (process.env[nome] ?? padrao).toString().trim();
const n = (nome, padrao) => {
  const v = Number(e(nome, String(padrao)));
  return Number.isFinite(v) ? v : padrao;
};
const sim = (nome, padrao = false) => {
  const v = e(nome, padrao ? 'sim' : 'nao').toLowerCase();
  return ['1', 'sim', 'true', 'yes', 's'].includes(v);
};

export const config = {
  porta: n('PORT', 3000),
  urlPublica: e('URL_PUBLICA', 'http://localhost:3000').replace(/\/$/, ''),
  dadosDir: path.resolve(RAIZ, e('DADOS_DIR', 'dados')),
  fuso: 'America/Sao_Paulo',

  // Painel
  painelChave: e('PAINEL_CHAVE'),

  // Quem assina as mensagens
  remetente: e('REMETENTE_NOME', 'Derek'),
  agencia: 'Olorin',
  cidade: 'Curitiba',
  site: e('SITE_OLORIN', 'https://olorin.com.br'),
  portfolio: e('LINK_PORTFOLIO', 'https://olorin.com.br/portfolio/'),
  cnpj: '57.027.011/0001-82',
  whatsappOficial: e('WHATSAPP_OFICIAL', '5541996460861'),

  // Claude
  claudeModelo: e('CLAUDE_MODELO', 'claude-opus-5-5'),
  claudeEsforco: e('CLAUDE_ESFORCO', 'low'),
  claudeLigado: Boolean(e('ANTHROPIC_API_KEY')) || sim('CLAUDE_FORCAR', false),
  anthropicBaseUrl: e('ANTHROPIC_BASE_URL'),

  // WhatsApp Cloud API (número de atendimento)
  wa: {
    token: e('WA_TOKEN'),
    phoneNumberId: e('WA_PHONE_NUMBER_ID'),
    verifyToken: e('WA_VERIFY_TOKEN'),
    appSecret: e('WA_APP_SECRET'),
    graphVersao: e('WA_GRAPH_VERSAO', 'v23.0'),
    graphBase: e('WA_GRAPH_BASE', 'https://graph.facebook.com').replace(/\/$/, ''),
    esperaSegundos: n('WA_ESPERA_SEGUNDOS', 8),
    roboLigado: sim('ROBO_LIGADO', true),
  },

  // Fila de prospecção no WhatsApp comum (segundo chip)
  fila: {
    inicio: e('PROSPECCAO_INICIO'), // AAAA-MM-DD do primeiro dia de envio
    teto: n('PROSPECCAO_TETO', 15),
  },

  // Avisos para Derek e Natalia
  avisos: {
    ntfyTopico: e('NTFY_TOPICO'),
    ntfyServidor: e('NTFY_SERVIDOR', 'https://ntfy.sh').replace(/\/$/, ''),
    email: e('AVISO_EMAIL'),
  },

  // E-mail frio (domínio secundário)
  email: {
    ligado: sim('EMAIL_LIGADO', false),
    smtpHost: e('SMTP_HOST'),
    smtpPorta: n('SMTP_PORTA', 465),
    smtpUsuario: e('SMTP_USUARIO'),
    smtpSenha: e('SMTP_SENHA'),
    imapHost: e('IMAP_HOST'),
    imapPorta: n('IMAP_PORTA', 993),
    de: e('EMAIL_DE'), // ex.: "Derek | Olorin <derek@olorindigital.com.br>"
    inicio: e('EMAIL_INICIO'), // AAAA-MM-DD do primeiro dia de envio
    tetoDia: n('EMAIL_TETO_DIA', 40),
    horaInicio: n('EMAIL_HORA_INICIO', 8),
    horaFim: n('EMAIL_HORA_FIM', 18),
    teste: sim('EMAIL_TESTE', false), // true = não envia de verdade, só registra
  },
};

export function oferta() {
  const arq = path.join(RAIZ, 'config', 'oferta.json');
  return JSON.parse(fs.readFileSync(arq, 'utf8'));
}

// Data e hora no fuso de Brasília
export function agoraBR(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.fuso, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
    }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    hora: Number(p.hour) % 24,
    minuto: Number(p.minute),
    diaSemana: p.weekday, // Mon, Tue...
    util: !['Sat', 'Sun'].includes(p.weekday),
  };
}

export function somarDiasUteis(dataISO, dias) {
  const d = new Date(`${dataISO}T12:00:00-03:00`);
  let restam = dias;
  while (restam > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6) restam -= 1;
  }
  return agoraBR(d).data;
}

export function somarDias(dataISO, dias) {
  const d = new Date(`${dataISO}T12:00:00-03:00`);
  d.setUTCDate(d.getUTCDate() + dias);
  return agoraBR(d).data;
}

export function diasEntre(aISO, bISO) {
  const a = new Date(`${aISO}T12:00:00-03:00`);
  const b = new Date(`${bISO}T12:00:00-03:00`);
  return Math.round((b - a) / 86400000);
}
