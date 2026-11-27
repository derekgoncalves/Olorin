// Armazenamento simples em arquivos JSON dentro de DADOS_DIR.
// Um processo só escreve, então não precisa de banco de dados.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

fs.mkdirSync(config.dadosDir, { recursive: true });

const caminho = (nome) => path.join(config.dadosDir, nome);

export function ler(nome, padrao) {
  try {
    return JSON.parse(fs.readFileSync(caminho(nome), 'utf8'));
  } catch {
    return padrao;
  }
}

export function gravar(nome, valor) {
  const destino = caminho(nome);
  const tmp = `${destino}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(valor));
  fs.renameSync(tmp, destino);
}

// Estado vivo (contatos, conversas, e-mails). Fica em memória e é
// gravado no disco no máximo a cada 2 segundos.
const ESTADO = 'estado.json';
const vazio = () => ({
  empresas: {}, // id -> { status, etapa, inicio, proximo, historico[] }
  conversas: {}, // wa_id -> { nome, mensagens[], pausadoAte, lead{} }
  emails: {}, // id -> { passo, enviados[], proximo, respondeu }
  naoContatar: { telefones: [], emails: [] },
  log: [],
});

export const estado = Object.assign(vazio(), ler(ESTADO, {}));
let timer = null;
export function salvar(imediato = false) {
  if (imediato) {
    clearTimeout(timer);
    timer = null;
    gravar(ESTADO, estado);
    return;
  }
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    gravar(ESTADO, estado);
  }, 2000);
}

export function registrar(tipo, texto) {
  estado.log.unshift({ quando: new Date().toISOString(), tipo, texto });
  estado.log = estado.log.slice(0, 500);
  salvar();
}

// Lista de "Não contatar": vale para WhatsApp, ligação e e-mail.
export const so_digitos = (t) => String(t || '').replace(/\D/g, '');

export function bloqueado({ telefone, email }) {
  const tel = so_digitos(telefone);
  const em = String(email || '').toLowerCase().trim();
  return (tel && estado.naoContatar.telefones.includes(tel))
    || (em && estado.naoContatar.emails.includes(em));
}

export function bloquear({ telefone, email }, motivo = '') {
  const tel = so_digitos(telefone);
  const em = String(email || '').toLowerCase().trim();
  if (tel && !estado.naoContatar.telefones.includes(tel)) estado.naoContatar.telefones.push(tel);
  if (em && !estado.naoContatar.emails.includes(em)) estado.naoContatar.emails.push(em);
  registrar('nao-contatar', `${tel || em} ${motivo}`.trim());
  salvar(true);
}
