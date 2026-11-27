// Importa a base de empresas (CSV com ; exportado da planilha de Curitiba
// e região), dá uma nota de prioridade e guarda uma versão enxuta.
import crypto from 'node:crypto';
import { ler, gravar, so_digitos } from './dados.js';

// Peso por segmento: ticket médio e quanto o marketing digital pesa na venda.
const PESO_SEGMENTO = {
  'Odontologia': 25, 'Clínicas e saúde': 25, 'Imobiliárias e corretores': 25,
  'Advocacia': 22, 'Escolas e cursos': 25, 'Casa, construção e decoração': 22,
  'Veículos e autopeças': 22, 'Indústria e distribuição': 20,
  'Serviços profissionais e B2B': 20, 'Contabilidade, seguros e finanças': 20,
  'Academias e estúdios fitness': 20, 'Hotéis e pousadas': 20, 'Turismo e viagens': 18,
  'Bem-estar e terapias': 16, 'Beleza e estética': 16, 'Pet': 16, 'Eventos e festas': 16,
  'Moda e acessórios': 14, 'Varejo especializado': 14, 'Oficinas e serviços automotivos': 14,
  'Eletrônicos e assistência técnica': 12, 'Cafés, bares e cervejarias': 12,
  'Restaurantes e lanchonetes': 10, 'Comércio de alimentos': 10,
  'Farmácias': 4, 'Lavanderias': 6, 'Outros': 6,
};

const EMAIL_GRATIS = /@(gmail|hotmail|outlook|live|yahoo|bol|uol|terra|icloud|ig)\./i;

export function lerCSV(texto) {
  const linhas = [];
  let campo = '';
  let linha = [];
  let aspas = false;
  const t = texto.replace(/^﻿/, '');
  const sep = t.slice(0, t.indexOf('\n')).includes(';') ? ';' : ',';
  for (let i = 0; i < t.length; i += 1) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"') {
        if (t[i + 1] === '"') { campo += '"'; i += 1; } else aspas = false;
      } else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n') { linha.push(campo.replace(/\r$/, '')); linhas.push(linha); linha = []; campo = ''; }
    else campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cab, ...resto] = linhas;
  return resto.filter((l) => l.length > 1).map((l) => Object.fromEntries(cab.map((c, i) => [c.trim(), (l[i] || '').trim()])));
}

export function telefoneWa(t) {
  let d = so_digitos(t);
  if (!d) return '';
  if (d.startsWith('55') && d.length >= 12) return d;
  if (d.length === 10 || d.length === 11) return `55${d}`;
  return d;
}

function nota(r) {
  let p = 0;
  p += { Alta: 25, 'Média': 12 }[r['Qualidade do cadastro']] ?? (r['Nível (A/B/C)'] ? 20 : 0);
  if (r.Site) p += 15;
  if (r.Instagram) p += 10;
  if (r['E-mail']) p += EMAIL_GRATIS.test(r['E-mail']) ? 5 : 8;
  if ((r['Já está na lista de 1.000'] || '').startsWith('Princ') || r.Aba === 'Principal') p += 10;
  if (r.Cidade === 'Curitiba') p += 5;
  p += PESO_SEGMENTO[r.Segmento] ?? 6;
  return p;
}

// "Alltours Viagens - Agência de Viagens - Batel" vira "Alltours Viagens"
export function nomeCurto(nome) {
  const curto = nome.split(/\s+[-|–—]\s+/)[0].trim();
  return curto.length >= 3 ? curto : nome;
}

export function nivel(pts, temSite) {
  if (pts >= 65 && temSite) return 'A';
  if (pts >= 40) return 'B';
  return 'C';
}

// Converte as linhas do CSV na base enxuta, ordenada por nota.
export function montarBase(linhas) {
  const porTelefone = new Map();
  const saida = [];
  for (const r of linhas) {
    const nome = r.Empresa;
    if (!nome) continue;
    const tel = telefoneWa(r['Telefone principal'] || r.Celular);
    const celular = r['Celular?'] === 'Sim' || (r['Tipo de número'] || '').startsWith('Celular');
    const repetido = r['Telefone repetido'] || 'Não';
    const vezes = Number((repetido.match(/\d+/) || [1])[0]);
    const email = (r['E-mail'] || '').toLowerCase();
    const pts = nota(r);
    const item = {
      id: crypto.createHash('sha1').update(`${nome}|${r.CEP || ''}|${tel || email}`).digest('hex').slice(0, 12),
      n: nomeCurto(nome),
      nomeCompleto: nome,
      s: r.Segmento || 'Outros',
      c: r.Cidade || '',
      b: r.Bairro || '',
      end: r['Endereço'] || '',
      tel,
      cel: celular && vezes <= 2,
      em: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email) ? email : '',
      site: r.Site || '',
      ig: r.Instagram || '',
      fb: r['Página comercial (fonte do contato)'] || '',
      pts,
      nv: nivel(pts, Boolean(r.Site)),
    };
    // Mesmo celular em 2 cadastros: fica só o de nota maior.
    if (item.cel && tel) {
      const anterior = porTelefone.get(tel);
      if (anterior) {
        if (anterior.pts >= pts) { item.cel = false; } else { anterior.cel = false; porTelefone.set(tel, item); }
      } else porTelefone.set(tel, item);
    }
    if (!item.cel && !item.em) continue; // sem canal, não serve
    saida.push(item);
  }
  saida.sort((a, b) => b.pts - a.pts || a.n.localeCompare(b.n));
  return saida;
}

let cache = null;
export function base() {
  if (!cache) cache = ler('base.json', []);
  return cache;
}

export function salvarBase(lista) {
  gravar('base.json', lista);
  cache = lista;
  porId = null;
}

let porId = null;
export function empresa(id) {
  if (!porId) porId = new Map(base().map((x) => [x.id, x]));
  return porId.get(id);
}

export function resumoBase() {
  const b = base();
  const cont = (f) => b.filter(f).length;
  return {
    total: b.length,
    comCelular: cont((x) => x.cel),
    comEmail: cont((x) => x.em),
    nivelA: cont((x) => x.nv === 'A'),
    nivelB: cont((x) => x.nv === 'B'),
  };
}
