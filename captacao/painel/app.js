/* Painel da captação Olorin (sem bibliotecas). */
const $ = (s, el = document) => el.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let resumo = null;
let convAberta = null;

function aviso(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => { el.hidden = true; }, 3500);
}

async function api(caminho, opcoes = {}) {
  const r = await fetch(caminho, {
    method: opcoes.metodo || (opcoes.corpo !== undefined ? 'POST' : 'GET'),
    headers: opcoes.bruto ? { 'content-type': 'text/csv' } : { 'content-type': 'application/json' },
    body: opcoes.bruto ?? (opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined),
  });
  if (r.status === 401) { location.reload(); throw new Error('Entre de novo'); }
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro || 'Erro');
  return j;
}

// ---------- Abas
document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => abrirAba(b.dataset.aba)));
function abrirAba(nome) {
  document.querySelectorAll('.abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === nome));
  document.querySelectorAll('.aba').forEach((s) => { s.hidden = s.id !== `aba-${nome}`; });
  if (nome === 'conversas') carregarConversas();
  if (nome === 'ajustes') carregarAjustes();
}

// ---------- Resumo
async function carregarResumo() {
  resumo = await api('/api/resumo');
  const p = resumo.placar;
  $('#placar').innerHTML = [
    [p.metaHoje, 'empresas novas hoje'], [p.abordadasSemana, 'abordadas na semana (meta 50)'],
    [p.emConversa, 'em conversa'], [p.proximoPasso, 'próximo passo aceito'],
    [p.propostas, 'propostas'], [p.fechados, 'fechados'],
    [`${resumo.email.enviadosHoje}/${resumo.email.tetoHoje}`, 'e-mails hoje'], [resumo.email.responderam, 'responderam e-mail'],
    ...(p.abordagens || []).map((a) => [`${a.taxa}%`, `${a.nome}: ${a.responderam} de ${a.enviadas} responderam`]),
  ].map(([n, t]) => `<div><b>${esc(n)}</b><span>${esc(t)}</span></div>`).join('');
  const s = (on, t) => `<span class="sinal ${on ? 'on' : ''}">${t}</span>`;
  $('#sinais').innerHTML = s(resumo.claude, 'Claude') + s(resumo.whatsappApi && resumo.robo, 'Robô WhatsApp') + s(resumo.email.ligado, resumo.email.modoTeste ? 'E-mail (teste)' : 'E-mail');
}

// ---------- Hoje
function cartaoHTML(c) {
  const e = c.empresa;
  const links = [
    e.site && `<a href="${esc(/^https?:/.test(e.site) ? e.site : `http://${e.site}`)}" target="_blank" rel="noopener">site</a>`,
    e.ig && `<a href="${esc(e.ig)}" target="_blank" rel="noopener">Instagram</a>`,
    e.fb && `<a href="${esc(e.fb)}" target="_blank" rel="noopener">página</a>`,
    `<a href="https://www.google.com/search?q=${encodeURIComponent(`${e.n} ${e.c}`)}" target="_blank" rel="noopener">Google</a>`,
  ].filter(Boolean).join('');
  const editavel = c.etapa === 1;
  const principal = [];
  if (c.link) principal.push(`<a class="btn neon" data-abrir href="${esc(c.link)}" target="_blank" rel="noopener">Abrir no WhatsApp</a>`);
  if (c.ligar && /liga/i.test(c.canal || '')) principal.push(`<a class="btn neon" href="${esc(c.ligar)}">Ligar ${esc(e.tel.replace(/^55(\d\d)(\d{5})(\d{4})$/, '($1) $2-$3'))}</a>`);
  if (c.etapa === 5 && e.nv === 'A') principal.push(`<a class="btn" href="/api/empresa/${c.id}/raiox" target="_blank">Imprimir folheto</a>`);
  return `<article class="cartao" data-id="${c.id}">
    <h3>${esc(e.n)}</h3>
    <div class="meta">${esc(e.s)} · ${esc([e.b, e.c].filter(Boolean).join(', '))} · <span class="nivel">Nível ${esc(e.nv)}</span>${e.em ? ` · ${esc(e.em)}` : ''}</div>
    <div class="links">${links}</div>
    <span class="etapa">Etapa ${c.etapa}/6 · ${esc(c.etapaTitulo || '')}</span>
    ${c.abordagemNome ? `<div class="meta">Abordagem: <b>${esc(c.abordagemNome)}</b>${c.seguir ? ` · ${esc(c.seguir)}` : ''}</div>` : ''}
    ${c.pontos.length ? `<details class="pontos"><summary>Notas internas do site (não mandar)</summary><ul>${c.pontos.slice(0, 3).map((p) => `<li>${esc(p.texto)}</li>`).join('')}</ul></details>` : ''}
    ${editavel
    ? `<textarea rows="6" data-msg>${esc(c.texto)}</textarea><div class="meta">${c.autor === 'claude' ? 'Escrita pelo Claude' : c.autor === 'editado' ? 'Editada por você' : 'Modelo pronto do manual'}</div>`
    : `<div class="texto-etapa">${esc(c.texto)}</div>`}
    <div class="acoes">${principal.join('')}<button class="btn" data-copiar>Copiar</button></div>
    <div class="acoes">
      <button class="btn violeta" data-acao="feito">Feito</button>
      <button class="btn" data-status="Em conversa">Respondeu</button>
      <button class="btn pequeno" data-acao="adiar">Amanhã</button>
      ${c.etapa === 1 ? '<button class="btn pequeno" data-acao="pular-etapa">Pular empresa</button><button class="btn pequeno" data-acao="sem-whatsapp">Não é WhatsApp</button>' : '<button class="btn pequeno" data-acao="pular-etapa">Pular etapa</button>'}
      <button class="btn pequeno perigo" data-status="Não contatar">Não contatar</button>
    </div>
  </article>`;
}

function desenharTarefas(lista) {
  $('#tarefas').innerHTML = lista.length ? lista.map(cartaoHTML).join('') : '<div class="vazio">Nada para hoje. Toque em "Montar fila de hoje" ou importe a base em "Base e ajustes".</div>';
}

async function carregarTarefas() {
  desenharTarefas((await api('/api/tarefas')).tarefas);
}

$('#montar').addEventListener('click', async (ev) => {
  ev.target.disabled = true;
  ev.target.textContent = 'Montando (abre o site de cada empresa)...';
  try {
    desenharTarefas((await api('/api/fila', { corpo: {} })).tarefas);
    await carregarResumo();
  } catch (e) { aviso(e.message); }
  ev.target.disabled = false;
  ev.target.textContent = 'Montar fila de hoje';
});

$('#tarefas').addEventListener('input', (ev) => {
  if (!ev.target.matches('[data-msg]')) return;
  const art = ev.target.closest('article');
  const link = art.querySelector('[data-abrir]');
  if (link) link.href = link.href.replace(/text=.*$/, `text=${encodeURIComponent(ev.target.value)}`);
  clearTimeout(ev.target.t);
  ev.target.t = setTimeout(() => api(`/api/empresa/${art.dataset.id}/acao`, { corpo: { tipo: 'trocar-mensagem', texto: ev.target.value } }).catch(() => null), 800);
});

$('#tarefas').addEventListener('click', async (ev) => {
  const art = ev.target.closest('article');
  if (!art) return;
  const id = art.dataset.id;
  if (ev.target.matches('[data-copiar]')) {
    const t = art.querySelector('[data-msg]')?.value || art.querySelector('.texto-etapa')?.textContent || '';
    await navigator.clipboard.writeText(t).catch(() => null);
    aviso('Copiado');
    return;
  }
  const tipo = ev.target.dataset.acao;
  const status = ev.target.dataset.status;
  if (!tipo && !status) return;
  if (status === 'Não contatar' && !confirm('Colocar na lista Não contatar? Não volta mais em nenhum canal.')) return;
  try {
    await api(`/api/empresa/${id}/acao`, { corpo: status ? { tipo: 'status', status } : { tipo, dias: 1 } });
    art.remove();
    aviso(status ? `Marcado: ${status}` : tipo === 'feito' ? 'Feito! Próximo toque agendado.' : 'Ok');
    carregarResumo();
  } catch (e) { aviso(e.message); }
});

let tBusca;
$('#busca').addEventListener('input', (ev) => {
  clearTimeout(tBusca);
  tBusca = setTimeout(async () => {
    const q = ev.target.value.trim();
    if (q.length < 2) return carregarTarefas();
    const r = await api(`/api/buscar?q=${encodeURIComponent(q)}`);
    $('#tarefas').innerHTML = r.resultados.map((c) => cartaoHTML(c).replace('<h3>', `<div class="meta">Status: ${esc(c.status)} · próximo toque: ${esc(c.proximo || '-')}</div><h3>`)).join('') || '<div class="vazio">Nada encontrado.</div>';
  }, 300);
});

// ---------- Conversas do WhatsApp oficial
async function carregarConversas() {
  const { conversas } = await api('/api/conversas');
  $('#lista-conv').innerHTML = conversas.length ? conversas.map((c) => `<button class="btn item-conv" data-wa="${c.wa}">
    ${esc(c.lead?.empresa || c.nome || `+${c.wa}`)} ${c.pausado ? '⏸' : ''} ${c.lead?.etapa === 'Próximo passo aceito' ? '★' : ''}
    <small>${esc(c.ultima?.texto || '')}</small></button>`).join('') : '<div class="vazio">Nenhuma conversa ainda.</div>';
  const novas = conversas.filter((c) => c.ultima?.papel === 'lead').length;
  $('#badge-conv').hidden = !novas;
  $('#badge-conv').textContent = novas;
  if (convAberta) abrirConversa(convAberta);
}

async function abrirConversa(wa) {
  convAberta = wa;
  const c = await api(`/api/conversas/${wa}`);
  const pausado = c.pausadoAte > Date.now();
  const lead = Object.entries(c.lead || {}).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(' · ');
  const el = $('#conv');
  el.hidden = false;
  el.innerHTML = `<h3>${esc(c.lead?.empresa || c.nome || `+${wa}`)}</h3>
    <div class="meta">+${esc(wa)}${lead ? ` · ${lead}` : ''}</div>
    <div class="msgs">${(c.mensagens || []).map((m) => `<div class="msg ${m.papel}">${esc(m.texto)}<small>${m.papel === 'lead' ? 'lead' : m.papel === 'robo' ? 'Claude' : 'equipe'} · ${new Date(m.quando).toLocaleString('pt-BR')}</small></div>`).join('')}</div>
    <textarea id="resp" rows="3" placeholder="Responder como equipe (pausa o robô por 12 h)"></textarea>
    <div class="acoes">
      <button class="btn neon" id="enviar-resp">Enviar</button>
      <button class="btn" id="pausa">${pausado ? 'Devolver para o robô' : 'Pausar robô 24 h'}</button>
      <a class="btn" href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">Abrir no celular</a>
    </div>`;
  const msgs = el.querySelector('.msgs');
  msgs.scrollTop = msgs.scrollHeight;
  $('#enviar-resp').onclick = async () => {
    const texto = $('#resp').value.trim();
    if (!texto) return;
    try { await api(`/api/conversas/${wa}/enviar`, { corpo: { texto } }); abrirConversa(wa); } catch (e) { aviso(e.message); }
  };
  $('#pausa').onclick = async () => {
    await api(`/api/conversas/${wa}/pausar`, { corpo: { horas: pausado ? 0 : 24 } });
    abrirConversa(wa);
  };
}

$('#lista-conv').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-wa]');
  if (b) abrirConversa(b.dataset.wa);
});

// ---------- Sugerir resposta
let sugId = null;
let tSug;
$('#sug-empresa').addEventListener('input', (ev) => {
  sugId = null;
  clearTimeout(tSug);
  tSug = setTimeout(async () => {
    const q = ev.target.value.trim();
    if (q.length < 2) { $('#sug-opcoes').innerHTML = ''; return; }
    const r = await api(`/api/buscar?q=${encodeURIComponent(q)}`);
    $('#sug-opcoes').innerHTML = r.resultados.slice(0, 6).map((c) => `<button class="btn pequeno" data-id="${c.id}" data-nome="${esc(c.empresa.n)}" data-tel="${esc(c.empresa.tel)}">${esc(c.empresa.n)}</button>`).join('');
  }, 300);
});
$('#sug-opcoes').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-id]');
  if (!b) return;
  sugId = b.dataset.id;
  $('#sug-empresa').value = b.dataset.nome;
  $('#sug-empresa').dataset.tel = b.dataset.tel;
  $('#sug-opcoes').innerHTML = '';
});
$('#sug-botao').addEventListener('click', async (ev) => {
  const conversa = $('#sug-conversa').value.trim();
  if (!conversa) return aviso('Cole a conversa primeiro');
  ev.target.disabled = true;
  try {
    const r = await api('/api/sugerir', { corpo: { id: sugId, conversa } });
    if (r.erro) { $('#sug-resultado').innerHTML = `<p class="dica">${esc(r.erro)}</p>`; return; }
    const tel = $('#sug-empresa').dataset.tel;
    $('#sug-resultado').innerHTML = `<div class="cartao"><textarea id="sug-texto" rows="5">${esc(r.texto)}</textarea>
      <div class="acoes"><button class="btn" id="sug-copiar">Copiar</button>${sugId && tel ? `<a class="btn neon" id="sug-abrir" target="_blank" rel="noopener" href="https://wa.me/${esc(tel)}?text=${encodeURIComponent(r.texto)}">Abrir no WhatsApp</a>` : ''}</div></div>`;
    $('#sug-copiar').onclick = () => navigator.clipboard.writeText($('#sug-texto').value).then(() => aviso('Copiado'));
  } catch (e) { aviso(e.message); } finally { ev.target.disabled = false; }
});

// ---------- Ajustes
async function carregarAjustes() {
  await carregarResumo();
  const b = resumo.base;
  $('#resumo-base').innerHTML = `<h3>Base</h3><div class="meta">${b.total.toLocaleString('pt-BR')} empresas · ${b.comCelular.toLocaleString('pt-BR')} com celular · ${b.comEmail.toLocaleString('pt-BR')} com e-mail · nível A ${b.nivelA.toLocaleString('pt-BR')} · nível B ${b.nivelB.toLocaleString('pt-BR')}</div>
    <div class="meta">E-mail: ${resumo.email.ligado ? `ligado${resumo.email.modoTeste ? ' (modo teste, não envia de verdade)' : ''}` : 'desligado'} · ${resumo.email.empresas} empresas na sequência · ${resumo.email.naFila.toLocaleString('pt-BR')} esperando · ${resumo.email.sairam} pediram para sair · ${resumo.email.devolvidos} devolvidos</div>`;
  const opt = (lista, atual) => ['<option value="">Todos</option>', ...lista.map((x) => `<option ${x === atual ? 'selected' : ''}>${esc(x)}</option>`)].join('');
  const cfg = resumo.config || {};
  $('#cfg-segmento').innerHTML = opt(resumo.segmentos, cfg.segmento);
  $('#cfg-cidade').innerHTML = opt(resumo.cidades, cfg.cidade);
  $('#cfg-inicio').value = cfg.inicio || '';
  $('#cfg-email').value = cfg.emailInicio || '';
  $('#cfg-meta').value = cfg.metaManual || '';
  const { log } = await api('/api/log');
  $('#log').innerHTML = log.map((l) => `<div>${esc(new Date(l.quando).toLocaleString('pt-BR'))} · ${esc(l.tipo)} · ${esc(l.texto)}</div>`).join('');
}

$('#salvar-cfg').addEventListener('click', async () => {
  await api('/api/config', { corpo: { segmento: $('#cfg-segmento').value, cidade: $('#cfg-cidade').value, inicio: $('#cfg-inicio').value, emailInicio: $('#cfg-email').value, metaManual: $('#cfg-meta').value } });
  aviso('Salvo');
  carregarResumo();
});

$('#importar').addEventListener('click', async (ev) => {
  const arq = $('#arquivo').files[0];
  if (!arq) return aviso('Escolha o arquivo .csv');
  ev.target.disabled = true;
  $('#import-status').textContent = 'Enviando e organizando... (pode levar 1 minuto)';
  try {
    const r = await api('/api/importar', { bruto: await arq.arrayBuffer() });
    $('#import-status').textContent = `Pronto: ${r.base.total.toLocaleString('pt-BR')} empresas.`;
    carregarAjustes();
  } catch (e) { $('#import-status').textContent = e.message; }
  ev.target.disabled = false;
});

// ---------- Início
(async () => {
  try {
    await carregarResumo();
    await carregarTarefas();
    const m = location.hash.match(/conversa=(\d+)/);
    if (m) { abrirAba('conversas'); abrirConversa(m[1]); }
    setInterval(() => { if (!$('#aba-conversas').hidden) carregarConversas(); }, 20000);
  } catch (e) { aviso(e.message); }
})();
