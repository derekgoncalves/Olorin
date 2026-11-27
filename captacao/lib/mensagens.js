// Textos da prospecção ativa, seguindo o "Manual Olorin: captação sem IA".
// Com o Claude ligado, cada primeira mensagem é escrita sob medida; sem ele,
// o sistema alterna 4 modelos prontos (nunca manda o mesmo texto idêntico).
import { config, oferta, agoraBR } from './config.js';
import { claudeAtivo, perguntar, texto } from './claude.js';

const SEGMENTO_CURTO = {
  'Restaurantes e lanchonetes': 'alimentação', 'Beleza e estética': 'beleza e estética',
  'Casa, construção e decoração': 'construção e decoração', 'Serviços profissionais e B2B': 'serviços',
  'Moda e acessórios': 'moda', 'Oficinas e serviços automotivos': 'serviços automotivos',
  'Clínicas e saúde': 'saúde', 'Comércio de alimentos': 'alimentação', 'Varejo especializado': 'comércio',
  'Veículos e autopeças': 'veículos', 'Imobiliárias e corretores': 'imóveis', 'Cafés, bares e cervejarias': 'gastronomia',
  'Indústria e distribuição': 'indústria', 'Eletrônicos e assistência técnica': 'assistência técnica',
  'Escolas e cursos': 'educação', 'Advocacia': 'advocacia', 'Odontologia': 'odontologia',
  'Contabilidade, seguros e finanças': 'contabilidade e finanças', 'Pet': 'pet', 'Eventos e festas': 'eventos',
  'Academias e estúdios fitness': 'academia e fitness', 'Bem-estar e terapias': 'bem-estar',
  'Hotéis e pousadas': 'hotelaria', 'Turismo e viagens': 'turismo', 'Lavanderias': 'lavanderia', 'Farmácias': 'farmácia',
};
const seg = (s) => SEGMENTO_CURTO[s] || 'negócios';

export function saudacao() {
  const h = agoraBR().hora;
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

const SAIR = 'Se preferir que eu não escreva mais, é só responder SAIR.';

// Faixa de preço aprovada que combina com o ponto achado
export function faixaPara(produto) {
  const lista = oferta().produtos.filter((p) => p.aprovado);
  const busca = { site: /^Site/i, trafego: /tráfego/i, redes: /redes sociais/i }[produto] || /^Site/i;
  const p = lista.find((x) => busca.test(x.nome)) || lista[0];
  return p ? { nome: p.nome, faixa: p.faixa } : { nome: 'o ajuste', faixa: 'um valor fechado que eu te passo' };
}

// "na Padaria X" / "no Restaurante Y": artigo pela primeira palavra do nome.
// Nome próprio sem pista (ex.: "Akure Physio") fica no feminino, como "a empresa".
const MASCULINOS = /^(restaurante|bar|boteco|caf[eé]|sal[aã]o|studio|st[uú]dio|espa[cç]o|instituto|centro|consult[oó]rio|escrit[oó]rio|mercado|supermercado|minimercado|a[cç]ougue|hotel|hostel|pet|colégio|col[eé]gio|curso|grupo|ateli[eê]r?|laborat[oó]rio|posto|emp[oó]rio|armaz[eé]m|buffet|bistr[oô]|est[uú]dio|sindicato|clube|shopping|condom[ií]nio|dep[oó]sito|atacad[aã]o|atacado|varej[aã]o|brech[oó]|sacol[aã]o|hortifruti|bazar|box|petshop|pub|empor[ií]o|ponto|recanto|cantinho|cantin|cl[uú]be|escrit[oó]rio|gabinete|n[uú]cleo|hospital|a[cç]a[ií]|sushi|burger|lanche|espetinho|s[ií]tio|mundo|imp[eé]rio|reino|canto|ninho|lar|museu|parque|teatro|templo|est[uú]dio|ambulat[oó]rio|bufê|dr\.?|doutor)$/i;
// "A Fera Pet Shop" vira "na Fera Pet Shop" (em + a); "O Boticário" vira "no Boticário".
export function noNaNome(nome) {
  const m = String(nome || '').trim().match(/^(A|O|As|Os)\s+(.+)$/);
  if (m) return `${{ A: 'na', O: 'no', As: 'nas', Os: 'nos' }[m[1]]} ${m[2]}`;
  return `${noNa(nome)} ${nome}`;
}
// "da Padaria X" / "do Restaurante Y"
export function daDoNome(nome) {
  return noNaNome(nome).replace(/^n(as?|os?) /, 'd$1 ');
}
export function noNa(nome) {
  const primeira = String(nome || '').trim().split(/\s+/)[0].replace(/[^\p{L}.]/gu, '');
  return MASCULINOS.test(primeira) ? 'no' : 'na';
}

// Três abordagens de primeira mensagem, sem apontar defeito (pedido do
// Derek em 27/11/2026). O sistema alterna entre elas e o painel mostra qual
// responde mais.
export const ABORDAGENS = {
  previa: {
    nome: 'Prévia de presente',
    seguir: 'Se responder "pode": monte a prévia em até 24 h (uma tela de celular no Canva com a logo, 2 ou 3 fotos do Instagram da empresa e um botão de WhatsApp) e mande junto com a faixa: "site completo a partir de R$ 3.000". Se responder "agora não", siga a cadência normal.',
  },
  vizinho: {
    nome: 'Vizinho da região',
    seguir: 'Se responder "faz sentido": pergunte como o cliente chega hoje (1 indicação 2 Instagram 3 Google) e ofereça a proposta de 1 página com a faixa.',
  },
  pergunta: {
    nome: 'Pergunta sobre o cliente',
    seguir: 'Qualquer resposta: agradeça, comente em 1 frase e ofereça mostrar como empresas parecidas recebem mais pedidos por esse canal, com a proposta de 1 página.',
  },
};
export const ORDEM_ABORDAGENS = ['previa', 'vizinho', 'pergunta'];

const abertura = (i, r) => [
  `Oi, tudo bem? Aqui é o ${r}, da Olorin, agência de marketing aqui de Curitiba.`,
  `${saudacao()}! Sou o ${r}, da Olorin, uma agência de marketing de Curitiba.`,
  `Oi! Me chamo ${r}, sou da agência Olorin, aqui de Curitiba.`,
][i % 3];

const BAIRRO_FEM = /^(Vila|Cidade|Barreirinha|Fazendinha|Lamenha|Lind[oó]ia|Cachoeira|Caximba|Riviera|Ganchinho|Alto da|Pra[cç]a)/i;
const regiao = (e) => (e.b ? `aqui ${BAIRRO_FEM.test(e.b) ? 'da' : 'do'} ${e.b}` : e.c && e.c !== 'Curitiba' ? `aqui de ${e.c}` : 'aqui da região');

const MODELOS = {
  previa: [
    (e, r, i) => `${abertura(i, r)} Posso montar uma prévia, sem custo, de como ficaria uma página ${daDoNome(e.n)} pra receber cliente pelo WhatsApp e te mandar aqui? 1) pode 2) agora não\n\n${SAIR}`,
    (e, r, i) => `${abertura(i, r)} Pesquisando empresas de ${seg(e.s)} ${regiao(e)}, cheguei ${noNaNome(e.n)}. Queria te mandar uma prévia, de presente, de como ficaria uma página de vocês. Posso montar e te mandar? 1) pode 2) agora não\n\n${SAIR}`,
  ],
  vizinho: [
    (e, r, i) => `${abertura(i, r)} Estou conversando com empresas de ${seg(e.s)} ${regiao(e)} sobre como receber mais pedidos pelo Instagram e pelo WhatsApp. Faz sentido pra vocês? 1) faz 2) agora não\n\n${SAIR}`,
    (e, r, i) => `${abertura(i, r)} Pesquisando empresas ${regiao(e)}, cheguei ${noNaNome(e.n)}. A gente ajuda negócios daqui a receber mais pedidos pelo Instagram e pelo WhatsApp. Faz sentido conversar? 1) faz 2) agora não\n\n${SAIR}`,
  ],
  pergunta: [
    (e, r, i) => `${abertura(i, r)} Pergunta rápida, de quem trabalha com marketing: hoje a maioria dos clientes ${daDoNome(e.n)} chega por onde? 1) indicação 2) Instagram 3) Google\n\n${SAIR}`,
    (e, r, i) => `${abertura(i, r)} Pesquisando empresas de ${seg(e.s)} ${regiao(e)}, cheguei ${noNaNome(e.n)} e fiquei curioso: hoje o cliente de vocês chega mais por indicação, Instagram ou Google? 1) indicação 2) Instagram 3) Google\n\n${SAIR}`,
  ],
};

export function primeiraMensagemModelo(empresa, abordagem = 'previa', indice = 0) {
  const lista = MODELOS[abordagem] || MODELOS.previa;
  return lista[Math.floor(indice / 3) % lista.length](empresa, config.remetente, indice);
}

const REGRAS_PRIMEIRA = `Você reescreve a PRIMEIRA mensagem de WhatsApp de prospecção da Olorin, agência de marketing de Curitiba, para uma empresa que nunca falou com a Olorin.
Você recebe um texto-base. Reescreva com outras palavras, mantendo a mesma ideia, o mesmo pedido e as mesmas opções numeradas.
Regras obrigatórias:
- Português do Brasil, tom de WhatsApp ("pra", "tá"), educado, sem bajular, sem emoji ou no máximo 1. Até 4 linhas curtas.
- Nunca aponte defeito, problema ou falha da empresa (site, Instagram, atendimento). Nunca diga que olhou algo e achou erro.
- Não acrescente fatos, números, clientes, elogios inventados nem promessa de resultado. Não fale de preço, não mande link, não peça reunião.
- Ao citar a empresa, use "na"/"no" ou "da"/"do" conforme soar natural em português (nunca "cheguei em Fulano").
- Termine, numa linha separada, com exatamente: "${SAIR}"
Responda só com o texto da mensagem, sem aspas e sem comentários.`;

export async function primeiraMensagem(empresa, abordagem, indice = 0) {
  const modelo = primeiraMensagemModelo(empresa, abordagem, indice);
  if (!claudeAtivo()) return { texto: modelo, autor: 'modelo' };
  try {
    const r = await perguntar({
      system: REGRAS_PRIMEIRA,
      maxTokens: 1500,
      messages: [{ role: 'user', content: `Empresa: ${empresa.n} (${empresa.s}, ${[empresa.b, empresa.c].filter(Boolean).join(', ')})\nTexto-base:\n${modelo}` }],
    });
    let t = texto(r);
    if (!t) return { texto: modelo, autor: 'modelo' };
    if (!t.includes('SAIR')) t = `${t}\n\n${SAIR}`;
    return { texto: t, autor: 'claude' };
  } catch (erro) {
    return { texto: modelo, autor: 'modelo', erro: erro.message };
  }
}

// Cadência de 14 dias (seção 5 do manual). "dia" é contado a partir do 1º toque.
export const CADENCIA = [
  { etapa: 1, dia: 0, canal: 'WhatsApp', titulo: 'Mensagem 1' },
  { etapa: 2, dia: 2, canal: 'Ligação', titulo: 'Ligação (até 2 minutos)' },
  { etapa: 3, dia: 4, canal: 'WhatsApp', titulo: 'Faixa de preço e proposta' },
  { etapa: 4, dia: 7, canal: 'E-mail ou LinkedIn', titulo: 'E-mail curto ou nota no LinkedIn' },
  { etapa: 5, dia: 10, canal: 'Visita ou ligação', titulo: 'Visita (nível A) ou 2ª ligação (nível B)' },
  { etapa: 6, dia: 13, canal: 'WhatsApp', titulo: 'Despedida' },
];

export function textoEtapa(etapa, empresa, raiox) {
  // O Raio-X fica só como nota interna (escolhe o serviço e a faixa); nada
  // de apontar defeito nas mensagens.
  const { faixa, nome } = faixaPara(raiox?.pontos?.[0]?.produto);
  const r = config.remetente;
  const de = daDoNome(empresa.n);
  switch (etapa) {
    case 2:
      return `ROTEIRO (até 2 min)\n"Oi, aqui é o ${r}, da Olorin, de Curitiba. É rapidinho: falo com o responsável pelo marketing ou com o dono?"\nCom a pessoa certa: "Te mandei uma mensagem no WhatsApp e liguei porque mensagem se perde. Você tem 1 minuto?"\nPergunta: "Hoje o cliente chega mais por indicação, Instagram ou Google?"\nFecho: "Posso te mandar uma proposta de 1 página com uma faixa de preço? Sem compromisso."\nSe não é a hora: "Quando faz mais sentido eu te chamar de novo: mês que vem ou só no ano que vem?"\nRecepcionista: "Qual é o melhor horário pra falar com o dono, e o nome dele?"\nSem atender: mandar no WhatsApp "Te liguei agora há pouco. Melhor de manhã ou no fim da tarde? 1) manhã 2) tarde"`;
    case 3:
      return `Oi! Passando de novo rapidinho. Pra você ter uma referência: ${nome.toLowerCase()} começa em ${faixa}. Quer que eu te mande uma proposta de 1 página, com o que entra e o prazo? 1) manda 2) agora não`;
    case 4:
      return empresa.em
        ? `E-MAIL (o sistema envia sozinho se o e-mail frio estiver ligado)\nAssunto: Uma ideia para ${empresa.n}\n\nOi, tudo bem? Aqui é o ${r}, da Olorin, agência de marketing de Curitiba.\nTe escrevi no WhatsApp e reforço por aqui: a gente ajuda empresas da região a receber mais clientes pelo Instagram, pelo Google e pelo WhatsApp. Pra você ter referência, ${nome.toLowerCase()} começa em ${faixa}.\nTe mando uma proposta de 1 página?\n\nSe não quiser mais receber, responda SAIR.`
        : `NOTA DE CONEXÃO NO LINKEDIN (até 300 caracteres)\nOi! Sou o ${r}, da Olorin, agência aqui de Curitiba. A gente ajuda empresas da região a receber mais clientes pelo Instagram e pelo WhatsApp. Se fizer sentido, conecto por aqui.`;
    case 5:
      return empresa.nv === 'A'
        ? `VISITA (3 minutos em pé)\nEndereço: ${empresa.end || '-'}, ${empresa.b ? `${empresa.b}, ` : ''}${empresa.c}\nLevar o folheto impresso (botão "Imprimir folheto"). Pedir para entregar ao dono. Se ele estiver: "Deixei isso pra você. Se quiser, te mando uma proposta de 1 página."`
        : 'SEGUNDA LIGAÇÃO: mesmo roteiro da etapa 2, em outro horário (se a primeira foi de manhã, ligue à tarde).';
    case 6:
      return `Oi! Vou parar por aqui pra não incomodar. Se um dia quiser conversar sobre o marketing ${de}, é só responder 1 que eu retomo. Sucesso!`;
    default:
      return '';
  }
}

export function linkWhatsApp(telefone, mensagem) {
  return `https://wa.me/${telefone}?text=${encodeURIComponent(mensagem)}`;
}

// Sugestão de resposta para conversas do segundo chip (o painel cola a
// conversa e o Claude sugere o próximo texto, que o Derek revisa e envia).
const REGRAS_SUGESTAO = () => {
  const o = oferta();
  const produtos = o.produtos.filter((p) => p.aprovado).map((p) => `- ${p.nome}: ${p.faixa} (para ${p.para})`).join('\n');
  return `Você ajuda o ${config.remetente}, da Olorin (agência de marketing de Curitiba), a responder uma conversa de prospecção no WhatsApp. Escreva SÓ a próxima mensagem que ele deve mandar.
Regras do manual da Olorin:
- Objetivo: um próximo passo aceito (receber a faixa de preço, receber proposta de 1 página pelo WhatsApp ou topar ligação de 15 minutos com 2 opções de horário). Não peça reunião.
- Nunca dê tarefa ao lead (não peça perfil, site ou material).
- Nunca aponte defeito ou problema da empresa.
- Preço cedo: se a pessoa pede serviço ou pergunta preço, diga a faixa.
- Toda mensagem termina com pergunta fácil, de preferência com opções numeradas.
- Curta (até 4 linhas), "pra", sem bajular, sem prometer resultado em número.
- Se a pessoa disser não, SAIR, "pare" ou "quem te deu meu número": responda com educação, diga que o número estava publicado como contato da empresa e que não vai mais escrever. Nada de insistir.
- Objeções: "tá caro" → começar menor; "já tenho quem faça" → oferecer só olhar sem custo; "vou pensar" → perguntar o que pesa (1 preço 2 prazo 3 confiança) e quando pode chamar; "manda por e-mail" → pedir o e-mail e qual serviço.
Faixas que podem ser citadas:
${produtos}
Portfólio: ${o.portfolio.join(' ')}
Responda só com o texto da mensagem.`;
};

export async function sugerirResposta(empresa, conversa) {
  if (!claudeAtivo()) return { texto: '', erro: 'Claude desligado: configure ANTHROPIC_API_KEY para receber sugestões.' };
  const r = await perguntar({
    system: REGRAS_SUGESTAO(),
    maxTokens: 1500,
    messages: [{ role: 'user', content: `Empresa: ${empresa?.n || 'não informada'} (${empresa?.s || ''}, ${empresa?.c || ''})\nConversa até agora (copiada do WhatsApp):\n${conversa}` }],
  });
  return { texto: texto(r) };
}
