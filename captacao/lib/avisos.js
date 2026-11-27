// Avisos para Derek e Natalia: notificação no celular pelo app gratuito
// ntfy (sem conta) e, se configurado, e-mail.
import { config } from './config.js';
import { registrar } from './dados.js';

let enviarEmail = null;
export function usarEmail(fn) { enviarEmail = fn; }

export async function avisar(titulo, texto, { urgente = false, link = '' } = {}) {
  registrar('aviso', `${titulo}: ${texto}`);
  const tarefas = [];
  if (config.avisos.ntfyTopico) {
    const cab = {
      // Cabeçalhos HTTP só aceitam ASCII: o título vai sem acento.
      Title: titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, ''),
      Priority: urgente ? 'high' : 'default',
      Tags: urgente ? 'rotating_light' : 'speech_balloon',
    };
    if (link) cab.Click = link;
    tarefas.push(fetch(`${config.avisos.ntfyServidor}/${config.avisos.ntfyTopico}`, {
      method: 'POST', headers: cab, body: texto,
    }).catch(() => null));
  }
  if (config.avisos.email && enviarEmail) {
    tarefas.push(enviarEmail({ para: config.avisos.email, assunto: `[Olorin] ${titulo}`, texto: `${texto}\n\n${link}` }).catch(() => null));
  }
  await Promise.all(tarefas);
}
