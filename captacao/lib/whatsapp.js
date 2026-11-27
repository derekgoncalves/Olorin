// WhatsApp Cloud API oficial da Meta: só responde quem escreveu para a
// Olorin (mensagem de atendimento). Nada de disparo para desconhecidos.
import crypto from 'node:crypto';
import { config } from './config.js';

export function assinaturaValida(corpoBruto, cabecalho) {
  if (!config.wa.appSecret) return true; // sem segredo configurado, aceita (aviso no /saude)
  if (!cabecalho || !cabecalho.startsWith('sha256=')) return false;
  const esperado = crypto.createHmac('sha256', config.wa.appSecret).update(corpoBruto).digest('hex');
  const recebido = cabecalho.slice(7);
  return esperado.length === recebido.length
    && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(recebido));
}

const url = (caminho) => `${config.wa.graphBase}/${config.wa.graphVersao}/${config.wa.phoneNumberId}/${caminho}`;

async function postar(caminho, corpo) {
  if (!config.wa.token || !config.wa.phoneNumberId) throw new Error('WhatsApp API não configurada (WA_TOKEN e WA_PHONE_NUMBER_ID).');
  const r = await fetch(url(caminho), {
    method: 'POST',
    headers: { authorization: `Bearer ${config.wa.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Meta respondeu ${r.status}: ${j?.error?.message || 'erro'}`);
  return j;
}

export function enviarTexto(para, texto) {
  return postar('messages', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: para,
    type: 'text',
    text: { preview_url: false, body: String(texto).slice(0, 4000) },
  });
}

export function marcarLido(idMensagem) {
  return postar('messages', { messaging_product: 'whatsapp', status: 'read', message_id: idMensagem }).catch(() => null);
}

// Extrai as mensagens recebidas do aviso (webhook) da Meta
export function extrair(payload) {
  const recebidas = [];
  const ecos = [];
  for (const entrada of payload?.entry || []) {
    for (const mudanca of entrada.changes || []) {
      const v = mudanca.value || {};
      const nomes = Object.fromEntries((v.contacts || []).map((c) => [c.wa_id, c.profile?.name || '']));
      for (const m of v.messages || []) {
        let texto = '';
        if (m.type === 'text') texto = m.text?.body || '';
        else if (m.type === 'button') texto = m.button?.text || '';
        else if (m.type === 'interactive') texto = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '';
        else if (m.type === 'reaction') continue;
        recebidas.push({
          de: m.from, id: m.id, nome: nomes[m.from] || '', tipo: m.type, texto,
          quando: Number(m.timestamp) * 1000 || Date.now(),
          anuncio: Boolean(m.referral),
        });
      }
      // Coexistência (app WhatsApp Business + API no mesmo número): mensagens
      // que a equipe mandou pelo celular chegam como "eco".
      for (const m of v.message_echoes || []) {
        ecos.push({ para: m.to, id: m.id, texto: m.text?.body || `[${m.type}]`, quando: Number(m.timestamp) * 1000 || Date.now() });
      }
    }
  }
  return { recebidas, ecos };
}
