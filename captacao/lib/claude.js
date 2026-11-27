// Acesso ao Claude (API da Anthropic). Sem chave configurada, o sistema
// continua funcionando com os modelos de texto prontos do manual.
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';

let cliente = null;
if (config.claudeLigado) {
  const op = {};
  if (config.anthropicBaseUrl) op.baseURL = config.anthropicBaseUrl;
  cliente = new Anthropic(op);
}

export const claudeAtivo = () => Boolean(cliente);

// Uma chamada ao Claude. Usa o modelo configurado, esforço baixo (conversa
// de WhatsApp não precisa de raciocínio longo) e o recurso de reserva da
// Anthropic: se o modelo principal recusar, outro modelo responde.
export async function perguntar({ system, messages, tools, maxTokens = 2000 }) {
  if (!cliente) throw new Error('Claude desligado: falta ANTHROPIC_API_KEY');
  const corpo = {
    model: config.claudeModelo,
    max_tokens: maxTokens,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages,
    output_config: { effort: config.claudeEsforco },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  };
  if (tools?.length) corpo.tools = tools;
  try {
    return await cliente.beta.messages.create(corpo);
  } catch (erro) {
    if (erro instanceof Anthropic.RateLimitError) throw new Error('Claude ocupado (limite de uso). Tente de novo em instantes.');
    if (erro instanceof Anthropic.AuthenticationError) throw new Error('Chave do Claude inválida. Confira ANTHROPIC_API_KEY.');
    if (erro instanceof Anthropic.BadRequestError) throw new Error(`Pedido recusado pelo Claude: ${erro.message}`);
    if (erro instanceof Anthropic.APIError) throw new Error(`Erro do Claude (${erro.status}): ${erro.message}`);
    throw erro;
  }
}

export function texto(resposta) {
  if (!resposta || resposta.stop_reason === 'refusal') return '';
  return resposta.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
}
