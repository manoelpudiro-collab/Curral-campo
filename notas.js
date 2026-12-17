// Curral Digital — notas fiscais do CPF do produtor (Receita) e o certificado digital. Só para o dono (app 2.18, 30/11/2026).
// Mais › Notas fiscais. Precisa de internet para mandar o certificado e buscar; sem internet mostra a última lista vista.
// O arquivo .pfx e a senha vão direto para a função notas-fiscais (cofre do sistema); a senha não fica guardada em lugar nenhum.
// App 2.20 (01/12): só é da fazenda a nota com a inscrição estadual da fazenda; sem ela, "parece da fazenda — confira"
// (botões "É da fazenda" / "Não é da fazenda") ou "fora da fazenda" (escondidas atrás de um botão).
// App 2.21 (02/12, pedido do produtor): botões de mês (Dez 2026, Nov 2026…) — mostra só as notas do mês escolhido, com o total do mês.
// App 2.28 (17/12, pedido do produtor): a operação de cada nota (pelo CFOP): compra, 🎁 bonificação, 📑 nota mãe, 🚚 remessa…;
// o total do mês é o gasto (compra e nota mãe), com bonificação e remessa à parte; e o saldo de cada nota mãe de entrega
// futura, com o valor da nota mãe que não veio pela Receita informado aqui (ex.: Vaccinar 10618 de junho).
const CH_NOTAS = 'cd.notas';
const NF = { dados: undefined, quando: null, carregando: false, enviando: false, erro: null, msg: null, trocar: false, aberta: null, arquivo: null, verFora: false, mes: null,
  maeForm: null };
const nfDados = () => { if (NF.dados === undefined) NF.dados = lerJSON(CH_NOTAS, null); return NF.dados; };

async function nfPedir(corpo, espera = 60000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), espera);
  try {
    const r = await fetch(API.replace('/app-campo', '/notas-fiscais'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-curral-chave': ler(CH.chave) || '' },
      body: JSON.stringify(corpo), cache: 'no-store', signal: ctrl.signal });
    const j = await r.json().catch(() => ({ ok: false, motivo: 'resposta_invalida' }));
    return { status: r.status, j };
  } finally { clearTimeout(t); }
}

function nfGuardar(j) {
  if (!j || !j.ok) return;
  NF.dados = { certificado: j.certificado, busca: j.busca, notas: j.notas || [], ie_fazenda: j.ie_fazenda || [], recuperacao: j.recuperacao || null,
    entregas: j.entregas || [] };
  NF.quando = Date.now();
  gravar(CH_NOTAS, JSON.stringify(NF.dados));
}

function nfRedesenhar() { if (rota().nome === 'notas') { const y = window.scrollY; desenhar(); window.scrollTo(0, y); } }

async function nfCarregar(forcar = false) {
  if (NF.carregando || !navigator.onLine) return;
  if (!forcar && NF.quando && Date.now() - NF.quando < 60000) return;
  NF.carregando = true; NF.erro = null;
  try {
    const { status, j } = await nfPedir({ acao: 'estado' }, 25000);
    if (j.ok) nfGuardar(j);
    else NF.erro = status === 401 ? 'A chave deste aparelho não vale mais. Saia e entre de novo com um código do bot (/app).' : (j.texto || 'Não consegui buscar agora.');
  } catch { NF.erro = 'Sem resposta do sistema agora. Tente de novo.'; }
  NF.carregando = false; NF.quando = Date.now();
  nfRedesenhar();
}

const nfDiaHora = (iso) => (iso ? horaDe(iso) : '—');
const nfCpf = (fim) => (fim ? `***.***.*${fim.slice(0, 2)}-${fim.slice(2)}` : '—');

function nfTextoBusca(b) {
  if (!b || !b.ultima) return 'Ainda não buscou.';
  const quando = nfDiaHora(b.ultima);
  if (b.cstat === '137') return `${quando}: nada novo.`;
  if (b.cstat === '138') return `${quando}: notas recebidas.`;
  return `${quando}: ${b.motivo || 'sem resposta'}`;
}

function nfFormCertificado(temCert) {
  return `<div class="bloco nf-form">
    ${temCert ? '<p class="h2">Trocar o certificado</p>' : `<p class="h2">Mandar o certificado</p>
      <p class="nota">Use o arquivo do certificado A1 (termina em <b>.pfx</b> ou <b>.p12</b>) e a senha dele. Se o arquivo está no computador,
      abra este app no computador (mesmo endereço), entre com um código do bot (<b>/app</b>) e mande por lá.</p>`}
    <label class="btn sec arquivo" id="nf-arquivo-rot"><input type="file" id="nf-arquivo" accept=".pfx,.p12,application/x-pkcs12">
      <span id="nf-arquivo-nome">${NF.arquivo ? `📎 ${esc(NF.arquivo.name)}` : 'Escolher o arquivo do certificado'}</span></label>
    <label class="campo"><span>Senha do certificado</span><input type="password" id="nf-senha" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></label>
    <button class="btn" data-acao="nf-enviar" ${NF.enviando ? 'disabled' : ''}>${NF.enviando ? 'Guardando e buscando as notas…' : 'Guardar no cofre'}</button>
    ${temCert ? '<button class="btn sec" data-acao="nf-cancelar-troca">Cancelar</button>' : ''}
    <p class="nota">🔒 O arquivo e a senha vão direto para o cofre do sistema, pela internet protegida. A senha não fica guardada.
      O sistema usa o certificado só para buscar as suas notas na Receita.</p>
  </div>`;
}

const nfFora = (n) => n.status === 'ignorada';
// mês da nota (AAAA-MM): a função manda a data já no horário da fazenda; data antiga em UTC (guardada no aparelho) é acertada para UTC−3
const nfMes = (n) => {
  const d = String(n.data_emissao || '');
  if (!/^\d{4}-\d{2}/.test(d)) return '';
  return /Z$|[+-]\d{2}:?\d{2}$/.test(d) ? new Date(Date.parse(d) - 3 * 3600e3).toISOString().slice(0, 7) : d.slice(0, 7);
};
const NF_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nfNomeMes = (m) => (m ? `${NF_MESES[Number(m.slice(5, 7)) - 1]} de ${m.slice(0, 4)}` : 'sem data');
const nfMesCurto = (m) => (m ? `${NF_MESES[Number(m.slice(5, 7)) - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase())} ${m.slice(0, 4)}` : 'Sem data');
const nfParece = (n) => !nfFora(n) && n.da_fazenda === 'parece';

// operação da nota (função notas-fiscais, pelo CFOP). Compra não leva etiqueta: é o normal.
const nfGasto = (n) => !n.operacao || n.operacao === 'compra' || n.operacao === 'nota_mae';
const nfEtiqueta = (n) => ({ bonificacao: '🎁 bonificação', nota_mae: '📑 nota mãe', devolucao: '↩️ devolução', entrada: '📥 entrada', outra: '❓ outra operação',
  remessa: n.nota_mae_numero ? `🚚 remessa da nota ${n.nota_mae_numero}` : '🚚 remessa' })[n.operacao] || '';
const nfRaiz = (d) => String(d || '').replace(/\D/g, '').slice(0, 8);
const nfEntregaDa = (n) => ((nfDados() || {}).entregas || []).find((e) => nfRaiz(e.emitente_doc) === nfRaiz(n.emitente_doc) && String(e.numero ?? '') === String(n.nota_mae_numero ?? ''));
function nfSaldoTexto(e) {
  const r = e.remessas ? e.remessas.length : 0;
  const chegou = `chegou ${brl(e.recebido || 0)} em ${r} ${r === 1 ? 'remessa' : 'remessas'}`;
  if (e.valor === null || e.valor === undefined) return `${chegou}; falta o valor da nota mãe`;
  if (e.saldo <= 0) return `${chegou}; tudo entregue${e.saldo < 0 ? ` (passou ${brl(-e.saldo)})` : ''}`;
  return `${chegou}, falta ${brl(e.saldo)}`;
}
function nfOperacaoTexto(n) {
  if (!n.completa || !n.operacao) return '';
  const cfop = n.operacao_cfops ? ` (CFOP ${n.operacao_cfops})` : '';
  if (n.operacao === 'bonificacao') return `🎁 Bonificação${cfop}: veio de graça, não soma no gasto. Entra no estoque com custo zero.`;
  if (n.operacao === 'nota_mae') return `📑 Nota mãe de entrega futura${cfop}: é a que se paga. A mercadoria vem nas remessas, que não somam de novo no gasto.`;
  if (n.operacao === 'remessa') {
    const e = nfEntregaDa(n);
    return `🚚 Remessa de entrega futura${n.nota_mae_numero ? ` da nota mãe ${n.nota_mae_numero}` : ' (a nota não diz qual é a nota mãe)'}${cfop}: já foi paga na nota mãe, não soma de novo no gasto.${e ? ` Nota mãe: ${nfSaldoTexto(e)}.` : ''}`;
  }
  if (n.operacao === 'devolucao') return `↩️ Devolução${cfop}: não soma no gasto.`;
  if (n.operacao === 'entrada') return `📥 Nota de entrada${cfop}: quem comprou de você emitiu (venda de gado ou devolução). Não é gasto.`;
  if (n.operacao === 'outra') return `❓ Outra operação${cfop} (comodato, demonstração, conserto, compra e bonificação na mesma nota…): confira o que é. Não soma no gasto.`;
  return `💰 Compra${cfop}: soma no gasto.`;
}

function nfItem(n) {
  const sit = n.situacao === 'cancelada' ? '<span class="pilula atencao">cancelada</span>'
    : nfFora(n) ? '<span class="pilula neutro">fora da fazenda</span>'
      : nfParece(n) ? '<span class="pilula atencao">confira</span>'
        : n.da_fazenda === 'sim' ? '<span class="pilula ok">da fazenda</span>' : '<span class="pilula neutro">resumo</span>';
  const aberta = NF.aberta === n.id;
  const itens = aberta && n.completa && Array.isArray(n.itens) ? `<div class="nf-itens">${n.itens.map((i) => `<p class="nf-linha">
      <b>${esc(i.descricao || 'item')}</b><span>${esc([i.quantidade !== null && i.quantidade !== undefined ? `${Number(i.quantidade).toLocaleString('pt-BR')} ${i.unidade || ''}`.trim() : null,
        i.valor !== null && i.valor !== undefined ? brl(i.valor) : null, ...(i.lotes || []).map((l) => `partida ${l.lote || '—'}${l.validade ? ` · val. ${dt(l.validade)}` : ''}`)].filter(Boolean).join(' · '))}</span></p>`).join('')}</div>` : '';
  const detalhe = aberta ? `<div class="nf-det">
      ${n.completa ? '' : `<p class="nota">${esc(n.ciencia_em ? `Ciência dada em ${dtc(n.ciencia_em.slice(0, 10))}. A nota completa (com os itens) chega numa das próximas buscas.`
        : n.ciencia_motivo ? `A Receita ainda não aceitou a ciência (${n.ciencia_motivo}). O sistema tenta de novo.`
          : 'Por enquanto veio só o resumo (quem vendeu, data e valor). Na próxima busca o sistema dá a ciência para a Receita liberar a nota completa.')}</p>`}
      ${n.da_fazenda_motivo ? `<p class="nota">${n.da_fazenda === 'sim' ? '✅' : n.da_fazenda === 'parece' && !nfFora(n) ? '⚠️' : '➖'} ${esc(n.da_fazenda_motivo.charAt(0).toUpperCase() + n.da_fazenda_motivo.slice(1))}.</p>` : ''}
      ${nfOperacaoTexto(n) ? `<p class="nota nf-op">${esc(nfOperacaoTexto(n))}</p>` : ''}
      ${n.drive_em ? `<p class="nota">📁 Na pasta Notas fiscais do Drive (para a contadora) desde ${esc(dtc(n.drive_em.slice(0, 10)))}.</p>` : ''}
      ${itens}
      <p class="nota">${esc([n.natureza, n.emitente_cidade, n.numero ? `nota nº ${n.numero}` : null, n.tipo_nf === 0 ? 'nota de entrada (emitida por quem comprou de você)' : null].filter(Boolean).join(' · '))}</p>
      ${n.status !== 'lancada' && (nfFora(n) || n.da_fazenda !== 'sim') ? `<button class="btn${nfParece(n) ? '' : ' sec'}" data-acao="nf-marcar" data-id="${n.id}" data-valor="fazenda">É da fazenda</button>` : ''}
      ${n.status === 'nova' ? `<button class="btn sec" data-acao="nf-marcar" data-id="${n.id}" data-valor="ignorada">Não é da fazenda</button>` : ''}
    </div>` : '';
  if (largo()) return nfLinhaLarga(n, sit, aberta, detalhe);
  return `<button class="item nf-item" data-acao="nf-abrir" data-id="${n.id}" aria-expanded="${aberta}">
      <span><span class="item-n">${esc((n.emitente_nome || 'emitente sem nome').slice(0, 42))}</span>
      <span class="item-m">${esc(dt((n.data_emissao || '').slice(0, 10)))} · ${n.valor !== null && n.valor !== undefined ? esc(brl(n.valor)) : 'R$ —'}${n.tipo_nf === 0 ? ' · entrada'
        : nfEtiqueta(n) ? ` · ${esc(nfEtiqueta(n))}` : ''}</span></span>
      ${sit}${I.seta}</button>${detalhe}`;
}

// computador: cada nota é uma linha da tabela (data, quem emitiu, número, valor, situação); o detalhe abre embaixo da linha
const NF_COLS = [{ t: 'Data' }, { t: 'Emitente' }, { t: 'Nº' }, { t: 'Valor', cl: 'n' }, { t: 'Situação' }];
function nfLinhaLarga(n, sit, aberta, detalhe) {
  return { cl: `nf-linha-l${aberta ? ' aberta' : ''}`, attrs: ` data-acao="nf-abrir" data-id="${n.id}" aria-expanded="${aberta}" tabindex="0"`,
    c: [esc(dt((n.data_emissao || '').slice(0, 10))),
      `<b>${esc(n.emitente_nome || 'emitente sem nome')}</b>${n.emitente_cidade || n.natureza ? `<small>${esc([n.emitente_cidade, n.natureza].filter(Boolean).join(' · '))}</small>` : ''}`,
      esc(n.numero || ''), `${n.valor !== null && n.valor !== undefined ? `<b>${esc(brl(n.valor))}</b>` : 'R$ —'}${n.tipo_nf === 0 ? '<small>entrada</small>' : ''}`,
      `${sit}${n.tipo_nf !== 0 && nfEtiqueta(n) ? `<small>${esc(nfEtiqueta(n))}</small>` : ''}`],
    depois: aberta ? `<tr class="nf-det-l"><td colspan="${NF_COLS.length}">${detalhe}</td></tr>` : '' };
}
const nfLista = (l) => (largo() ? tabelaHTML(NF_COLS, l.map(nfItem)) : `<div class="lista">${l.map(nfItem).join('')}</div>`);

function telaNotas() {
  if (navigator.onLine) setTimeout(() => nfCarregar(), 0);
  const d = nfDados();
  const c = d && d.certificado;
  const venceLogo = c && c.valido_ate && (Date.parse(c.valido_ate) - Date.now()) < 30 * 864e5;
  const todas = (d && d.notas) || [];
  const meses = [...new Set(todas.map(nfMes))].sort().reverse();
  if (!meses.includes(NF.mes)) NF.mes = meses[0] ?? null;
  const notas = todas.filter((n) => nfMes(n) === NF.mes);
  const principais = notas.filter((n) => !nfFora(n));
  const fora = notas.filter(nfFora);
  const parece = principais.filter(nfParece);
  const daFazenda = principais.filter((n) => n.da_fazenda === 'sim' && n.situacao !== 'cancelada');
  // gasto do mês: só compra e nota mãe; bonificação, remessa e o resto à parte (17/12)
  const soma = (l) => l.reduce((s, n) => s + (Number(n.valor) || 0), 0);
  const gasto = daFazenda.filter(nfGasto);
  const total = soma(gasto);
  const totalTexto = `${daFazenda.length} da fazenda · ${gasto.length === daFazenda.length ? '' : 'gasto '}${brl(total)}`;
  const porOp = (op) => daFazenda.filter((n) => n.operacao === op);
  const outras = daFazenda.filter((n) => !nfGasto(n) && n.operacao !== 'bonificacao' && n.operacao !== 'remessa');
  const aParte = [porOp('bonificacao').length ? `🎁 bonificação ${brl(soma(porOp('bonificacao')))}` : null,
    porOp('remessa').length ? `🚚 remessa ${brl(soma(porOp('remessa')))}` : null, outras.length ? `↩️ outras ${brl(soma(outras))}` : null].filter(Boolean).join(' · ');
  const ents = (d && d.entregas) || [];
  const ie = d && d.ie_fazenda && d.ie_fazenda.length ? d.ie_fazenda.join(' ou ') : null;
  const rec = d && d.recuperacao;
  const certBloco = c ? `<div class="bloco"><div class="bloco-h"><p class="h2">Certificado digital</p><span class="pilula ok">no cofre</span></div>
      <dl class="linhas">
        <dt>Nome</dt><dd>${esc(c.nome || '—')}</dd>
        <dt>CPF</dt><dd>${esc(nfCpf(c.cpf_final))}</dd>
        <dt>Vale até</dt><dd>${esc(dt((c.valido_ate || '').slice(0, 10)))}${venceLogo ? ' <span class="pilula atencao">vence logo</span>' : ''}</dd>
      </dl>
      ${NF.trocar ? '' : '<button class="btn sec" data-acao="nf-trocar">Trocar o certificado</button>'}
    </div>${NF.trocar ? nfFormCertificado(true) : ''}` : nfFormCertificado(false);
  const buscaBloco = c ? `<div class="bloco"><p class="h2">Busca na Receita</p>
      <dl class="linhas"><dt>Última busca</dt><dd>${esc(nfTextoBusca(d.busca))}</dd>
      ${d.busca && d.busca.proxima_apos && Date.parse(d.busca.proxima_apos) > Date.now() ? `<dt>Pode buscar de novo</dt><dd>${esc(nfDiaHora(d.busca.proxima_apos))}</dd>` : ''}</dl>
      <button class="btn sec" data-acao="nf-buscar" ${NF.enviando ? 'disabled' : ''}>${I.atualizar}Buscar agora</button>
      ${rec && (rec.fase === 'nsu' || rec.fase === 'chave') ? `<p class="nota">📦 Buscando de volta na Receita as notas de ${esc(dtc(String(rec.de).slice(0, 10)))} a ${esc(dtc(String(rec.ate).slice(0, 10)))} (${rec.consultas} consulta${rec.consultas === 1 ? '' : 's'} até agora, uma a cada 4 minutos). No fim vem um aviso no Telegram.</p>`
        : rec && rec.fase === 'fim' && rec.terminada_em ? `<p class="nota">📦 Notas de ${esc(dtc(String(rec.de).slice(0, 10)))} a ${esc(dtc(String(rec.ate).slice(0, 10)))} buscadas de volta (terminou em ${esc(dtc(String(rec.terminada_em).slice(0, 10)))}).</p>` : ''}
      <p class="nota">O sistema busca sozinho às 7h17 e às 19h17 e avisa no Telegram quando chega nota nova. ${ie ? `Só é da fazenda a nota com a inscrição estadual ${esc(ie)}; ` : ''}a nota da fazenda vai para a pasta Notas fiscais do Drive (às 8h e às 20h), separada por ano e mês, para a contadora.</p>
    </div>` : '';
  const chipsMes = meses.length ? `<div class="chips nf-meses" role="group" aria-label="Mês">${meses.map((m) =>
    `<button class="chip" data-acao="nf-mes" data-valor="${esc(m)}" aria-pressed="${m === NF.mes}">${esc(nfMesCurto(m))}${todas.some((n) => nfMes(n) === m && nfParece(n)) ? ' ⚠️' : ''}</button>`).join('')}</div>` : '';
  const entBloco = c && ents.length ? `<div class="bloco nf-entregas"><p class="h2">🚚 Entrega futura</p>
      <p class="nota">A nota mãe é a que se paga; a mercadoria chega nas remessas, que não somam de novo no gasto.</p>
      ${ents.map(nfEntregaHTML).join('')}</div>` : '';
  const lista = c ? `${chipsMes}<div class="bloco-h"><p class="h2">${esc(nfNomeMes(NF.mes).replace(/^./, (x) => x.toUpperCase()))} (${principais.length})</p>${daFazenda.length ? `<span class="nota">${esc(totalTexto)}</span>` : ''}</div>
    ${aParte ? `<p class="nota nf-aparte">${esc(aParte)} (não somam no gasto)</p>` : ''}
    ${parece.length ? `<div class="dica nf-parece"><b>⚠️ ${parece.length} ${parece.length === 1 ? 'nota sem a inscrição da fazenda parece' : 'notas sem a inscrição da fazenda parecem'} ser da fazenda</b><span>Abra e diga se é ou não é.</span></div>` : ''}
    ${principais.length ? nfLista(principais) : '<p class="vazio">Nenhuma nota ainda.</p>'}
    ${fora.length ? `<button class="btn sec" data-acao="nf-ver-fora">${NF.verFora ? 'Esconder' : 'Ver'} ${fora.length === 1 ? 'a nota' : `as ${fora.length} notas`} fora da fazenda (sem a inscrição)</button>
      ${NF.verFora ? nfLista(fora) : ''}` : ''}` : '';
  return `<section class="pagina">
    <button class="voltar" data-acao="voltar">${I.voltar}Voltar</button>
    <h1 class="h1">Notas fiscais</h1>
    ${navigator.onLine ? '' : '<div class="dica"><b>Sem internet</b><span>Mostrando a última lista vista neste aparelho. Para mandar o certificado ou buscar, precisa de sinal.</span></div>'}
    ${NF.msg ? `<div class="dica nf-msg ${NF.msg.ok ? 'nf-ok' : ''}"><b>${esc(NF.msg.titulo)}</b><span>${esc(NF.msg.texto)}</span></div>` : ''}
    ${NF.erro ? `<p class="aviso-t">${esc(NF.erro)}</p>` : ''}
    ${!d && NF.carregando ? '<p class="vazio">Buscando…</p>' : ''}
    ${!d && !NF.carregando && !navigator.onLine ? '<p class="vazio">Ainda não há nada guardado neste aparelho.</p>' : ''}
    ${d || NF.erro ? certBloco : ''}${d ? buscaBloco + entBloco + lista : ''}
  </section>`;
}

// uma nota mãe de entrega futura: valor, remessas que chegaram e o saldo; sem valor (veio antes dos 90 dias da Receita) → informar
function nfEntregaHTML(e) {
  const k = `${nfRaiz(e.emitente_doc)}|${e.numero ?? ''}`;
  const nome = (e.emitente_nome || 'vendedor').split(/\s+/).slice(0, 2).join(' ');
  const sem = e.valor === null || e.valor === undefined;
  const pil = sem ? '<span class="pilula atencao">falta o valor</span>' : e.saldo <= 0 ? '<span class="pilula ok">entregue</span>'
    : `<span class="pilula neutro">falta ${esc(brl(e.saldo))}</span>`;
  const editar = e.numero && (sem || NF.maeForm === k);
  const valorAtual = sem ? '' : Number(e.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const form = editar ? `<div class="nf-mae-form">
      <label class="campo"><span>Valor total da nota mãe ${esc(e.numero)}</span><input class="nf-mae-valor" inputmode="decimal" autocomplete="off" placeholder="ex.: 7.544,52" value="${esc(valorAtual)}"></label>
      <label class="campo"><span>Data da nota mãe (se souber)</span><input class="nf-mae-data" type="date" value="${esc(e.data_emissao || '')}"></label>
      <button class="btn" data-acao="nf-mae-guardar" data-doc="${esc(e.emitente_doc || '')}" data-num="${esc(e.numero)}" ${NF.enviando ? 'disabled' : ''}>Guardar a nota mãe</button>
      ${NF.maeForm === k ? '<button class="btn sec" data-acao="nf-mae-cancelar">Cancelar</button>' : ''}</div>` : '';
  return `<div class="nf-entrega">
      <div class="bloco-h"><p><b>${esc(nome)}</b> · nota mãe ${e.numero ? esc(e.numero) : 'sem número'}${e.data_emissao ? ` de ${esc(dt(e.data_emissao))}` : ''}${sem ? '' : ` · ${esc(brl(e.valor))}`}</p>${pil}</div>
      <p class="nota">${esc(nfSaldoTexto(e).replace(/^./, (x) => x.toUpperCase()))}.${e.origem === 'informada' ? ' (valor informado por você)' : ''}</p>
      ${(e.remessas || []).map((r) => `<p class="nf-linha"><span>${esc(dt(r.data_emissao || ''))} · remessa nº ${esc(r.numero ?? '—')}</span><b>${esc(brl(r.valor || 0))}</b></p>`).join('')}
      ${!e.numero ? '<p class="nota">A remessa não diz o número da nota mãe; veja nas observações da nota.</p>' : ''}
      ${form}
      ${e.origem === 'informada' && !editar ? `<button class="btn sec" data-acao="nf-mae-corrigir" data-k="${esc(k)}">Corrigir o valor</button>
        <button class="btn sec" data-acao="nf-mae-tirar" data-doc="${esc(e.emitente_doc || '')}" data-num="${esc(e.numero)}">Tirar esta nota mãe</button>` : ''}
    </div>`;
}

// "7.544,52", "7544,52", "7544.52" ou "R$ 7.544" → 7544.52 / 7544
function nfValorBr(v) {
  const t = String(v || '').replace(/[R$\s]/g, '');
  if (/,/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  return Number(t);
}

async function nfMaeEnviar(corpo, ok) {
  if (!navigator.onLine) { NF.msg = { titulo: 'Sem internet', texto: 'Para guardar a nota mãe, precisa de sinal.' }; return nfRedesenhar(); }
  NF.enviando = true; nfRedesenhar();
  try {
    const { j } = await nfPedir({ acao: 'nota_mae', ...corpo }, 25000);
    if (j.ok) { nfGuardar(j); NF.maeForm = null; NF.msg = { ok: true, titulo: ok, texto: 'O saldo da entrega futura já está atualizado.' }; }
    else NF.msg = { titulo: 'Não guardei', texto: j.texto || 'Tente de novo.' };
  } catch { NF.msg = { titulo: 'Sem resposta', texto: 'Tente de novo.' }; }
  NF.enviando = false;
  nfRedesenhar();
}

function nfMaeGuardar(b) {
  const caixa = b.closest('.nf-entrega');
  const valor = nfValorBr(caixa.querySelector('.nf-mae-valor').value);
  const data = caixa.querySelector('.nf-mae-data').value || null;
  if (!(valor > 0)) { NF.msg = { titulo: 'Falta o valor', texto: 'Digite o valor total da nota mãe (ex.: 7.544,52).' }; return nfRedesenhar(); }
  nfMaeEnviar({ emitente_doc: b.dataset.doc, numero: Number(b.dataset.num), valor: Math.round(valor * 100) / 100, data }, 'Nota mãe guardada ✅');
}

async function nfBase64(arquivo) {
  const b = new Uint8Array(await arquivo.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

function nfResumoBusca(b) {
  if (!b) return 'A busca não respondeu; o sistema tenta de novo no próximo horário.';
  if (b.ok) return b.novas ? `${b.novas} nota${b.novas === 1 ? '' : 's'} nova${b.novas === 1 ? '' : 's'}${b.avisadas ? ' (aviso mandado no Telegram)' : ''}.` : 'Nenhuma nota nova.';
  return b.texto || 'A Receita não respondeu agora.';
}

async function nfEnviar() {
  const arq = ($('#nf-arquivo') && $('#nf-arquivo').files[0]) || NF.arquivo;
  const senha = $('#nf-senha') ? $('#nf-senha').value : '';
  if (!navigator.onLine) { NF.msg = { titulo: 'Sem internet', texto: 'Para mandar o certificado, precisa de sinal.' }; return nfRedesenhar(); }
  if (!arq) { NF.msg = { titulo: 'Falta o arquivo', texto: 'Escolha o arquivo do certificado (.pfx ou .p12).' }; return nfRedesenhar(); }
  if (!senha) { NF.msg = { titulo: 'Falta a senha', texto: 'Digite a senha do certificado.' }; return nfRedesenhar(); }
  if (arq.size > 200000) { NF.msg = { titulo: 'Arquivo grande demais', texto: 'Esse arquivo não parece um certificado A1 (.pfx ou .p12).' }; return nfRedesenhar(); }
  NF.enviando = true; NF.msg = null; nfRedesenhar();
  try {
    const pfx = await nfBase64(arq);
    const { j } = await nfPedir({ acao: 'certificado', pfx, senha }, 120000);
    if (j.ok) {
      nfGuardar(j); NF.trocar = false; NF.arquivo = null;
      NF.msg = { ok: true, titulo: 'Certificado guardado no cofre ✅', texto: `Primeira busca: ${nfResumoBusca(j.primeira_busca)}` };
    } else NF.msg = { titulo: 'Não guardei', texto: j.texto || 'Não consegui guardar o certificado. Tente de novo.' };
  } catch { NF.msg = { titulo: 'Sem resposta', texto: 'O sistema não respondeu. Confira a internet e tente de novo.' }; }
  NF.enviando = false;
  nfRedesenhar();
}

async function nfBuscar() {
  if (!navigator.onLine) { NF.msg = { titulo: 'Sem internet', texto: 'Para buscar na Receita, precisa de sinal.' }; return nfRedesenhar(); }
  NF.enviando = true; NF.msg = null; nfRedesenhar();
  try {
    const { j } = await nfPedir({ acao: 'buscar' }, 120000);
    if (j.ok) nfGuardar(j);
    const b = j.busca_agora;
    NF.msg = { ok: !!(b && b.ok), titulo: b && b.ok ? 'Busca feita' : 'Busca não feita', texto: nfResumoBusca(b) };
  } catch { NF.msg = { titulo: 'Sem resposta', texto: 'O sistema não respondeu. Tente de novo.' }; }
  NF.enviando = false;
  nfRedesenhar();
}

async function nfMarcar(id, status) {
  if (!navigator.onLine) { NF.msg = { titulo: 'Sem internet', texto: 'Para mudar a nota, precisa de sinal.' }; return nfRedesenhar(); }
  try {
    const { j } = await nfPedir({ acao: 'marcar', id, status }, 25000);
    if (j.ok) { nfGuardar(j); NF.msg = null; } else NF.msg = { titulo: 'Não mudei', texto: j.texto || 'Tente de novo.' };
  } catch { NF.msg = { titulo: 'Sem resposta', texto: 'Tente de novo.' }; }
  nfRedesenhar();
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-acao^="nf-"]');
  if (!b) return;
  const acao = b.dataset.acao;
  if (acao === 'nf-enviar') nfEnviar();
  else if (acao === 'nf-buscar') nfBuscar();
  else if (acao === 'nf-trocar') { NF.trocar = true; NF.msg = null; nfRedesenhar(); }
  else if (acao === 'nf-cancelar-troca') { NF.trocar = false; NF.arquivo = null; nfRedesenhar(); }
  else if (acao === 'nf-abrir') { const id = Number(b.dataset.id); NF.aberta = NF.aberta === id ? null : id; nfRedesenhar(); }
  else if (acao === 'nf-marcar') nfMarcar(Number(b.dataset.id), b.dataset.valor);
  else if (acao === 'nf-ver-fora') { NF.verFora = !NF.verFora; nfRedesenhar(); }
  else if (acao === 'nf-mes') { NF.mes = b.dataset.valor; NF.aberta = null; NF.verFora = false; nfRedesenhar(); }
  else if (acao === 'nf-mae-guardar') nfMaeGuardar(b);
  else if (acao === 'nf-mae-corrigir') { NF.maeForm = b.dataset.k; NF.msg = null; nfRedesenhar(); }
  else if (acao === 'nf-mae-cancelar') { NF.maeForm = null; nfRedesenhar(); }
  else if (acao === 'nf-mae-tirar') nfMaeEnviar({ emitente_doc: b.dataset.doc, numero: Number(b.dataset.num), cancelar: true }, 'Nota mãe tirada');
});
document.addEventListener('change', (ev) => {
  if (ev.target.id !== 'nf-arquivo') return;
  const f = ev.target.files[0];
  NF.arquivo = f || null;
  const rot = $('#nf-arquivo-nome');
  if (rot) rot.textContent = f ? `📎 ${f.name}` : 'Escolher o arquivo do certificado';
});
