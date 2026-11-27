// Raio-X automático: abre o site da empresa e acha pontos concretos que dá
// para arrumar. Só aponta o que conferiu de verdade; nunca inventa.

const SITE_DE_REDE = /(facebook\.com|instagram\.com|linktr\.ee|wa\.me|whatsapp\.com|linkedin\.com|google\.com|goo\.gl|bit\.ly|ifood\.com|tiktok\.com)/i;
const EMAIL_GRATIS = /@(gmail|hotmail|outlook|live|yahoo|bol|uol|terra|icloud|ig)\./i;

function dominio(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

async function baixar(url, timeoutMs = 12000) {
  const inicio = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; OlorinRaioX/1.0)', accept: 'text/html' },
    });
    const html = (await r.text()).slice(0, 1_500_000);
    return { ok: r.ok, status: r.status, url: r.url, html, ms: Date.now() - inicio };
  } finally {
    clearTimeout(t);
  }
}

// Antes de dizer que um site "não carregou", confere se a internet do
// próprio servidor está funcionando (resultado guardado por 10 minutos).
let redeOk = { quando: 0, ok: true };
async function internetFunciona() {
  if (process.env.RAIOX_PULAR_TESTE_REDE === '1') return true;
  if (Date.now() - redeOk.quando < 10 * 60 * 1000) return redeOk.ok;
  let ok = false;
  for (const teste of ['https://www.google.com/generate_204', 'https://www.cloudflare.com/cdn-cgi/trace']) {
    try { const r = await baixar(teste, 6000); if (r.status < 500) { ok = true; break; } } catch { /* tenta o próximo */ }
  }
  redeOk = { quando: Date.now(), ok };
  return ok;
}

// empresa: { n, site, em, ig, fb }
export async function raioX(empresa, { semRede = false } = {}) {
  if (!semRede && !(await internetFunciona())) semRede = true;
  const pontos = [];
  const add = (codigo, texto, peso, produto) => pontos.push({ codigo, texto, peso, produto });
  let site = (empresa.site || '').trim();
  // Sem site na base, mas com e-mail de domínio próprio: o site deve ser esse domínio.
  if (!site && empresa.em && !EMAIL_GRATIS.test(empresa.em)) {
    if (semRede) return { quando: new Date().toISOString(), pontos: [], principal: null };
    site = `https://${empresa.em.split('@')[1]}`;
  }
  if (site && !/^https?:\/\//i.test(site)) site = `http://${site}`;

  if (!site) {
    add('sem-site', empresa.fb ? 'não achei site próprio da empresa, só a página no Facebook' : 'não achei site próprio da empresa no Google', 90, 'site');
  } else if (SITE_DE_REDE.test(site)) {
    add('site-e-rede', 'o link de site da empresa no Google leva pra uma rede social, não pra um site próprio', 80, 'site');
  } else if (!semRede) {
    let res = null;
    try { res = await baixar(site); } catch { /* tenta de novo abaixo */ }
    if (!res || !res.ok) {
      try { res = await baixar(site, 15000); } catch { res = null; }
    }
    if (!res || !res.ok) {
      add('site-fora', `tentei abrir o site ${dominio(site)} e ele não carregou`, 95, 'site');
    } else {
      const h = res.html;
      const hl = h.toLowerCase();
      if (res.ms > 6000) add('lento', `o site levou uns ${Math.round(res.ms / 1000)} segundos pra abrir`, 60, 'site');
      if (res.url.startsWith('http://')) add('sem-https', 'o site abre sem o cadeado de segurança (https), e o navegador avisa "não seguro"', 70, 'site');
      if (!/<meta[^>]+name=["']?viewport/i.test(h)) add('sem-celular', 'o site não se ajusta direito à tela do celular', 75, 'site');
      if (!/(wa\.me\/|api\.whatsapp\.com|whatsapp:\/\/|web\.whatsapp\.com)/i.test(h)) add('sem-whatsapp', 'o site não tem botão de WhatsApp', 65, 'site');
      const anos = [...h.matchAll(/(?:©|&copy;|copyright)\s*(?:[^<\d]{0,20})?((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi)]
        .map((m) => Number(m[2] || m[1]));
      const anoAtual = new Date().getFullYear();
      if (anos.length && Math.max(...anos) <= anoAtual - 3) add('rodape-velho', `o rodapé do site ainda mostra © ${Math.max(...anos)}, o que passa ideia de site parado`, 55, 'site');
      if (!/(googletagmanager\.com|gtag\(|google-analytics\.com|fbq\(|connect\.facebook\.net)/i.test(h)) add('sem-medicao', 'o site não tem medição de visitas (Google Analytics ou Pixel da Meta), então não dá pra saber de onde vem cliente', 50, 'trafego');
      const titulo = (h.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1]?.trim() || '';
      if (!titulo || /^(home|in[ií]cio|index|untitled|sem t[ií]tulo|my site|meu site|site)$/i.test(titulo)) add('titulo', `o título do site no Google aparece como "${titulo || 'sem título'}"`, 45, 'site');
      if (!/<meta[^>]+name=["']?description["']?[^>]+content=["'][^"']{20,}/i.test(h)
        && !/<meta[^>]+content=["'][^"']{20,}["'][^>]+name=["']?description/i.test(h)) add('sem-descricao', 'no Google o site aparece sem uma descrição do que a empresa faz', 40, 'site');
      if (empresa.ig && !hl.includes('instagram.com')) add('sem-instagram', 'o site não tem link pro Instagram da empresa', 30, 'redes');
    }
  }
  if (site && empresa.em && EMAIL_GRATIS.test(empresa.em) && !SITE_DE_REDE.test(site)) {
    add('email-gratis', `o e-mail de contato é @${empresa.em.split('@')[1].split('.')[0]} mesmo com domínio próprio`, 35, 'site');
  }
  pontos.sort((a, b) => b.peso - a.peso);
  return { quando: new Date().toISOString(), pontos, principal: pontos[0] || null };
}

// Versão sem rede (para gerar a primeira fila aqui, sem abrir os sites):
// usa só o que está na planilha.
export function raioXSemRede(empresa) {
  return raioX(empresa, { semRede: true });
}
