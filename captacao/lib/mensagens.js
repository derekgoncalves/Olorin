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
export function noNa(nome) {
  const primeira = String(nome || '').trim().split(/\s+/)[0].replace(/[^\p{L}.]/gu, '');
  return MASCULINOS.test(primeira) ? 'no' : 'na';
}

// Pedido final conforme o tipo de ponto
function pedido(raiox, curto = false) {
  const cod = raiox?.principal?.codigo;
  if (cod === 'sem-site' || cod === 'site-e-rede') return curto ? 'Posso te mostrar em 2 prints?' : 'Posso te mostrar em 2 prints como isso aparece pra quem procura no Google?';
  return 'Posso te mandar 2 prints mostrando?';
}

const MODELOS = [
  (e, p, r, rx) => `Oi, tudo bem? Aqui é o ${r}, da Olorin, agência de marketing aqui de Curitiba. Dei uma olhada em ${e.n} e vi um ponto que dá pra arrumar rápido: ${p}. ${pedido(rx)} 1) pode 2) agora não\n\n${SAIR}`,
  (e, p, r, rx) => `Olá! Sou o ${r}, da Olorin, uma agência de marketing de Curitiba. Pesquisando empresas de ${seg(e.s)} aqui da região, cheguei ${noNaNome(e.n)}. Um ponto que dá pra arrumar rápido: ${p}. ${pedido(rx, true)} 1) quero 2) agora não\n\n${SAIR}`,
  (e, p, r, rx) => `Oi! Aqui é o ${r}, da agência Olorin, de Curitiba. Reparei numa coisa sobre ${e.n}: ${p}. Dá pra resolver sem complicação. ${pedido(rx)} 1) pode 2) não precisa\n\n${SAIR}`,
  (e, p, r, rx) => `${saudacao()}! Me chamo ${r}, sou da Olorin, agência de marketing aqui de Curitiba. Fiz uma checagem rápida de ${e.n} e anotei um ponto: ${p}. ${pedido(rx)} 1) pode 2) agora não\n\n${SAIR}`,
];

export function primeiraMensagemModelo(empresa, raiox, indice = 0) {
  const ponto = raiox?.principal?.texto || 'dá pra deixar a presença on-line mais fácil de achar e de chamar no WhatsApp';
  return MODELOS[indice % MODELOS.length](empresa, ponto, config.remetente, raiox);
}

const REGRAS_PRIMEIRA = `Você escreve a PRIMEIRA mensagem de WhatsApp de prospecção da Olorin, agência de marketing de Curitiba (equipe: Derek e Natalia), para uma empresa que nunca falou com a Olorin.
Regras obrigatórias:
- Português do Brasil, tom de gente conversando no WhatsApp ("pra", "tá"), educado, sem bajular, sem emoji ou no máximo 1.
- Até 4 linhas curtas. Diga quem escreve (o remetente indicado, da Olorin, agência de marketing aqui de Curitiba) e por que escolheu aquela empresa: o ponto concreto que foi conferido.
- Use SOMENTE o ponto informado. Pode reescrever com suas palavras, mas nunca acrescente fatos, números, elogios inventados ou promessa de resultado.
- Peça licença para mandar 2 prints mostrando, com opções numeradas: "1) pode 2) agora não" (ou parecido).
- Não fale de preço, não mande link, não peça reunião, não peça para a pessoa mandar nada.
- Termine, numa linha separada, com exatamente: "${SAIR}"
- Varie a abertura e a estrutura: nunca use sempre a mesma frase.
Responda só com o texto da mensagem, sem aspas e sem comentários.`;

export async function primeiraMensagem(empresa, raiox, indice = 0) {
  const modelo = primeiraMensagemModelo(empresa, raiox, indice);
  if (!claudeAtivo() || !raiox?.principal) return { texto: modelo, autor: 'modelo' };
  try {
    const r = await perguntar({
      system: REGRAS_PRIMEIRA,
      maxTokens: 1500,
      messages: [{
        role: 'user',
        content: `Remetente: ${config.remetente}\nEmpresa: ${empresa.n}\nSegmento: ${empresa.s}\nCidade/bairro: ${empresa.c}${empresa.b ? `, ${empresa.b}` : ''}\nPonto conferido: ${raiox.principal.texto}\nSaudação conforme a hora: ${saudacao()}`,
      }],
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
  { etapa: 3, dia: 4, canal: 'WhatsApp', titulo: 'Raio-X relâmpago' },
  { etapa: 4, dia: 7, canal: 'E-mail ou LinkedIn', titulo: 'E-mail curto ou nota no LinkedIn' },
  { etapa: 5, dia: 10, canal: 'Visita ou ligação', titulo: 'Visita (nível A) ou 2ª ligação (nível B)' },
  { etapa: 6, dia: 13, canal: 'WhatsApp', titulo: 'Despedida' },
];

export function textoEtapa(etapa, empresa, raiox) {
  const p = raiox?.pontos || [];
  const p1 = p[0]?.texto || 'a presença on-line pode ficar mais fácil de achar';
  const p2 = p[1]?.texto || 'falta um caminho direto para o cliente chamar no WhatsApp';
  const { faixa, nome } = faixaPara(p[0]?.produto);
  const r = config.remetente;
  switch (etapa) {
    case 2:
      return `ROTEIRO (até 2 min)\n"Oi, aqui é o ${r}, da Olorin, de Curitiba. É rapidinho: falo com o responsável pelo marketing ou com o dono?"\nCom a pessoa certa: "Te mandei uma mensagem no WhatsApp sobre um ponto de ${empresa.n}: ${p1}. Liguei porque mensagem se perde. Você tem 1 minuto?"\nPergunta: "Hoje o cliente chega mais por indicação, Instagram ou Google?"\nFecho: "Posso te mandar 2 prints com o que eu vi e uma faixa de preço pra arrumar? Sem compromisso."\nSe não é a hora: "Quando faz mais sentido eu te chamar de novo: mês que vem ou só no ano que vem?"\nRecepcionista: "Qual é o melhor horário pra falar com o dono, e o nome dele?"\nSem atender: mandar no WhatsApp "Te liguei agora há pouco. Melhor de manhã ou no fim da tarde? 1) manhã 2) tarde"`;
    case 3:
      return `Oi! Conforme falei, seguem 2 pontos de ${empresa.n} que dá pra arrumar:\n1) ${p1}\n2) ${p2}\nPra resolver, ${nome.toLowerCase()} começa em ${faixa}. Quer que eu te mande uma proposta de 1 página? 1) manda 2) agora não`;
    case 4:
      return empresa.em
        ? `E-MAIL (o sistema envia sozinho se o e-mail frio estiver ligado)\nAssunto: 2 pontos sobre ${empresa.n}\n\nOi, tudo bem? Aqui é o ${r}, da Olorin, agência de marketing de Curitiba.\nTe escrevi no WhatsApp e reforço por aqui. Dois pontos de ${empresa.n} que dá pra arrumar:\n1) ${p1}\n2) ${p2}\nPra resolver, o investimento começa em ${faixa}. Te mando a proposta de 1 página?\n\nSe não quiser mais receber, responda SAIR.`
        : `NOTA DE CONEXÃO NO LINKEDIN (até 300 caracteres)\nOi! Sou o ${r}, da Olorin, agência aqui de Curitiba. Separei 2 pontos de ${empresa.n} que dão pra arrumar rápido. Se fizer sentido, te mando por aqui.`;
    case 5:
      return empresa.nv === 'A'
        ? `VISITA (3 minutos em pé)\nEndereço: ${empresa.end || '-'}, ${empresa.b ? `${empresa.b}, ` : ''}${empresa.c}\nLevar o Raio-X impresso (botão "Imprimir Raio-X"). Pedir para entregar ao dono. Se ele estiver: "Deixei isso pra você. Se quiser, te mando a proposta para arrumar."`
        : 'SEGUNDA LIGAÇÃO: mesmo roteiro da etapa 2, em outro horário (se a primeira foi de manhã, ligue à tarde).';
    case 6:
      return `Oi! Vou parar por aqui pra não incomodar. Se um dia quiser arrumar o que comentei sobre ${empresa.n}, é só responder 1 que eu retomo. Sucesso!`;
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
