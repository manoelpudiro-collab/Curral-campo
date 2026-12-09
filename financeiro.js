// Curral Digital — financeiro e comparação com a referência (etapa 6 do plano do app, app 2.11).
// 1) No painel Financeiro (só o dono): tabela 3C × MD × as duas juntas × referência das fazendas top, montada com a cópia
//    do celular (app_financeiro, migração 027): funciona sem internet. O que ainda não dá para calcular aparece como "—"
//    e a lista "Para a conta ficar certa" diz o que falta lançar. Nada de número inventado.
// 2) Lançar "Despesa da fazenda" (mão de obra, combustível, energia, manutenção…): vai para a fila como os outros
//    lançamentos; "Nas duas" o sistema divide pelas cabeças de cada fazenda. Compra de produto continua pelo Claude (estoque).
// Carregado depois do lancar.js, do dg.js e do desempenho.js e antes do app.js.
'use strict';

const ITENS_DESP = [
  ['mao_de_obra', 'Mão de obra', 'diária, encargos, empreita (o salário de quem está em Salários entra sozinho todo dia 1: não lance aqui)'],
  ['combustivel', 'Combustível', 'diesel, gasolina'],
  ['energia', 'Energia', 'luz, bomba d’água'],
  ['manutencao', 'Manutenção', 'cerca, curral, máquina'],
  ['pastagem', 'Pastagem', 'adubo, calcário, semente'],
  ['administrativo', 'Impostos e administrativo', 'ITR, contador, telefone'],
  ['outra', 'Outra despesa', 'escreva o que foi'],
];
// referência das fazendas top (docs/referencia-fazenda-top.md: Inttegra "top rentáveis" e Embrapa).
// Valor em R$ não tem referência: muda com o preço da arroba; ali a comparação é 3C × MD.
const TOP = {
  margem: { alvo: 36.4, tipo: 'min', txt: '36,4%' },
  prenhez: { alvo: 83, tipo: 'min', txt: '83%' },
  natalidade: { alvo: 80, tipo: 'min', txt: '80%' },
  mortalidade: { alvo: 2, tipo: 'max', txt: 'até 2%' },
  desmama: { alvo: 75, tipo: 'min', txt: '75%' },
  p205: { alvo: 200, tipo: 'min', txt: '200 kg' },
  kgvaca: { alvo: 150, tipo: 'min', txt: '150 kg' },
  desfrute: { alvo: 37.6, tipo: 'min', txt: '37,6%' },
};
const FIN = () => (S.dados && S.dados.financeiro) || null;
// "1.250,50", "1250,5", "1250.50", "R$ 3.000" → número
function lerReais(t) {
  let s = String(t ?? '').replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = Number(s);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
}

// ------------------------------------------------------------------ números de cada fazenda
const SOMAR = ['ha', 'cab', 'vacas', 'ua', 'gasto', 'fixas', 'n_fixas', 'receita', 'vendidos', 'kg_vend', 'desm', 'kg_desm',
  'nasc', 'mortes', 'expostas', 'com_dg', 'prenhas'];
function juntas(fs, semFazenda) {
  const o = { cod: 'Juntas', id: null };
  for (const k of SOMAR) o[k] = fs.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  o.gasto += Number(semFazenda) || 0;
  return o;
}
// desmama da safra mais nova com bezerro pesado (as mesmas contas da aba Desempenho)
function desmamaDe(fid) {
  if (typeof dadosDesmama !== 'function') return null;
  const dd = dadosDesmama().filter((x) => fid === null || x.a.f === fid);
  if (!dd.length) return null;
  const ano = Math.max(...dd.map((x) => x.safra));
  const xs = dd.filter((x) => x.safra === ano);
  const fids = fid === null ? S.dados.fazendas.map((f) => f.id) : [fid];
  const exp = fids.reduce((s, id) => s + (expostasDaSafra(id, ano) || 0), 0) || null;
  const soma = xs.reduce((s, x) => s + x.r.peso, 0);
  return { ano, n: xs.length, exp, p205: Math.round(xs.reduce((s, x) => s + x.r.v, 0) / xs.length),
    pct: exp ? (100 * xs.length) / exp : null, kgv: exp ? soma / exp : null };
}
function indicadores(x, F0) {
  const dias = Number(F0.dias) || 1, meses = dias / 30.44, ano = dias >= 360;
  const div = (a, b) => (Number(b) > 0 && a != null ? Number(a) / Number(b) : null);
  const dm = desmamaDe(x.id);
  return {
    gasto: Number(x.gasto),
    cabMes: div(x.gasto, x.cab * meses),
    ha: div(x.gasto, x.ha),
    cabAno: ano ? div(x.gasto, x.cab) : null,
    bezerro: ano && x.desm ? x.gasto / x.desm : null,
    arroba: ano && x.kg_desm ? x.gasto / (x.kg_desm / 30) : null,
    receita: Number(x.receita) > 0 ? Number(x.receita) : null,
    margem: Number(x.receita) > 0 ? (100 * (x.receita - x.gasto)) / x.receita : null,
    lotacao: div(x.ua, x.ha),
    prenhez: x.com_dg ? (100 * x.prenhas) / x.expostas : null,
    natalidade: div(100 * x.nasc, x.vacas),
    mortalidade: div(100 * x.mortes, Number(x.cab) + Number(x.mortes)),
    desmama: dm && dm.pct,
    p205: dm && dm.p205,
    kgvaca: dm && dm.kgv,
    kgha: ano && x.kg_desm ? div(x.kg_desm, x.ha) : null,
    desfrute: x.vendidos ? div(100 * x.vendidos, x.cab) : null,
  };
}
const brl2 = (v) => F.brl(v);
function linhasFin(F0) {
  const ano = Number(F0.dias) >= 360;
  const ate = ano ? 'no ano' : 'até agora';
  return [
    ['g', ano ? 'Dinheiro · últimos 12 meses' : `Dinheiro · desde ${dtc(F0.ini)} (${F.dec(Number(F0.dias) / 30.44, 1)} meses)`],
    ['gasto', `Gasto ${ate}`, F.brl0],
    ['cabMes', 'Gasto por cabeça por mês', brl2],
    ['ha', `Gasto por hectare ${ate}`, F.brl0],
    ['cabAno', 'Custo por cabeça no ano', F.brl0],
    ['bezerro', 'Custo por bezerro desmamado', F.brl0],
    ['arroba', 'Custo por @ produzida', F.brl0],
    ['receita', `Receitas ${ate}`, F.brl0],
    ['margem', 'Margem sobre a venda', F.pct, 'margem'],
    ['g', 'Produção · últimos 12 meses'],
    ['lotacao', 'Lotação (UA por hectare)', (v) => F.dec(v, 2)],
    ['prenhez', 'Prenhez da estação', F.pct, 'prenhez'],
    ['natalidade', 'Natalidade', F.pct, 'natalidade'],
    ['mortalidade', 'Mortalidade', F.pct, 'mortalidade'],
    ['desmama', 'Taxa de desmama', F.pct, 'desmama'],
    ['p205', 'Peso aos 205 dias', F.kg, 'p205'],
    ['kgvaca', 'Kg desmamado por vaca exposta', F.kg, 'kgvaca'],
    ['kgha', 'Kg desmamado por hectare', F.kg],
    ['desfrute', 'Desfrute', F.pct, 'desfrute'],
  ];
}
function corTop(chave, v) {
  const m = TOP[chave];
  if (!m || v == null) return '';
  if (chave === 'natalidade' && v > 100) return 'neutro';
  return (m.tipo === 'min' ? v >= m.alvo : v <= m.alvo) ? 'ok' : 'atencao';
}
const arred = (v) => (v == null ? null : Math.round(v * 10) / 10);

function faltasFin(F0, tot) {
  const l = [];
  if (!tot.n_fixas) l.push(['Despesas da fazenda', 'nenhuma lançada (salário, diesel, energia, manutenção). Sem elas o gasto fica só com remédio, sal e protocolo.', '#lancar/despesa', 'Lançar despesa']);
  if (!(Number(tot.receita) > 0)) l.push(['Vendas', 'nenhuma lançada. Sem elas não sai margem nem desfrute.', '#lancar/venda', 'Lançar venda']);
  if (!tot.desm) l.push(['Desmama', 'nenhum bezerro pesado na desmama nos últimos 12 meses. Na pesagem, escolha “Desmama (apartação)”.']);
  if (Number(F0.dias) < 360) {
    l.push(['12 meses de gasto', `custo por cabeça no ano, por bezerro e por @ fecham com um ano inteiro de gasto anotado: a partir de ${dt(somarDias(F0.ini, 365))}.`]);
  }
  if (tot.expostas && !tot.com_dg) l.push(['DG da estação', `a prenhez sai no diagnóstico das ${F.int(tot.expostas)} expostas (Manejo › Diagnóstico de gestação).`]);
  if (Number(F0.sem_fazenda) > 0) l.push(['Gasto sem fazenda', `${F.brl(F0.sem_fazenda)} entram só na coluna das duas juntas.`]);
  return l;
}

function blocoComparacao() {
  const F0 = FIN();
  if (!F0 || !(F0.fazendas || []).length) return '';
  const cols = F0.fazendas.map((x) => ({ x, i: indicadores(x, F0) }));
  const tot = juntas(F0.fazendas, F0.sem_fazenda);
  cols.push({ x: tot, i: indicadores(tot, F0) });
  const cab = `<div class="cmp-cab"><span>${cols.map((c) => esc(c.x.cod === 'Juntas' ? 'As duas' : c.x.cod)).join('</span><span>')}</span><span>Top</span></div>`;
  const linhas = linhasFin(F0).map(([k, rot, fmt, top]) => {
    if (k === 'g') return `<p class="cmp-g">${esc(rot)}</p>${cab}`;   // cabeçalho repetido em cada grupo (a tabela é comprida)
    const cel = cols.map((c) => {
      const v = c.i[k];
      const cl = v == null ? 'sem' : corTop(top, arred(v));
      return `<span class="cmp-v ${cl}">${esc(v == null ? '—' : fmt(v))}</span>`;
    }).join('');
    return `<div class="cmp-l" data-k="${k}"><span class="cmp-n">${esc(rot)}</span>${cel}<span class="cmp-t">${esc(top ? TOP[top].txt : '—')}</span></div>`;
  }).join('');
  const faltas = faltasFin(F0, tot);
  const natAlta = cols.some((c) => c.i.natalidade > 100);
  return `${bloco('3C × MD × fazenda top', 'verde: na meta das fazendas top · amarelo: fora da meta', `<div class="cmp">${linhas}</div>
      ${natAlta ? '<p class="nota">Natalidade acima de 100%: faltam vacas no cadastro dessa fazenda.</p>' : ''}
      <p class="nota">Gasto = remédio, sal e hormônio usados (saída do estoque), etapas dos protocolos e despesas lançadas. Custo por @ = gasto ÷ (kg de bezerro desmamado ÷ 30). Lotação: 450 kg = 1 UA, pelo último peso ou o peso padrão da categoria. Prenhez = prenhas no DG ÷ fêmeas que estavam na IATF. Desfrute = vendidos em 12 meses ÷ rebanho de hoje. Valor em R$ não tem meta: muda com o preço da arroba.</p>`)}
    ${faltas.length ? bloco('Para a conta ficar certa', 'o que ainda falta lançar', `<ul class="faltas">${faltas.map(([t, s, ir, b]) => `<li><b>${esc(t)}:</b> ${esc(s)}${ir ? ` <button class="link" data-ir="${esc(ir)}">${esc(b)}</button>` : ''}</li>`).join('')}</ul>`) : ''}`;
}
// gasto por cabeça por mês das duas fazendas (cartão de cima do Financeiro)
function kpiGastoCabMes() {
  const F0 = FIN();
  if (!F0) return null;
  const tot = juntas(F0.fazendas || [], F0.sem_fazenda);
  const i = indicadores(tot, F0);
  return kpi('Gasto por cabeça por mês', F.brl(i.cabMes), esc(`desde ${dtc(F0.ini)} (${F.dec(Number(F0.dias) / 30.44, 1)} meses) · ${F.int(tot.cab)} cabeças nas duas fazendas`));
}

// ------------------------------------------------------------------ lançar: despesa da fazenda
TIPOS_L.despesa = { t: 'Despesa da fazenda', ic: 'dinheiro' };
function cabecasPorFazenda() {
  return S.dados.fazendas.map((f) => ({ f, n: S.dados.animais.filter((a) => a.st === 'ativo' && a.f === f.id).length }));
}
const fDesp = (r) => r.f || 'ambas';   // sem escolher, vale "Nas duas"
function textoDivisao(r) {
  if (fDesp(r) !== 'ambas') return '';
  const cs = cabecasPorFazenda(), tot = cs.reduce((s, c) => s + c.n, 0) || 1;
  const v = lerReais(r.valorTxt);
  return `Divide pelas cabeças: ${cs.map((c) => `${c.f.codigo} ${c.n} (${Math.round((100 * c.n) / tot)}%)${v ? ` ${F.brl((v * c.n) / tot)}` : ''}`).join(' · ')}`;
}
FORMS.despesa = function (r) {
  const it = ITENS_DESP.find((x) => x[0] === r.item);
  return `${cabForm('despesa')}${campoData(r)}
    <div class="campo"><span>O que foi</span><div class="chips quebra">${ITENS_DESP.map(([k, t]) => `<button class="chip" data-acao="l-item" data-valor="${k}" aria-pressed="${r.item === k}">${esc(t)}</button>`).join('')}</div>
      ${it ? `<p class="nota">${esc(it[2])}</p>` : ''}</div>
    <label class="campo"><span>Valor (R$)</span><input id="l-valor" class="num-grande" inputmode="decimal" autocomplete="off" value="${esc(r.valorTxt || '')}" placeholder="0,00"></label>
    <label class="campo"><span>${r.item === 'outra' ? 'O que foi a despesa' : 'Detalhe'}</span><input id="l-desc" maxlength="120" autocomplete="off" value="${esc(r.desc || '')}"
      placeholder="${r.item === 'outra' ? 'obrigatório' : 'opcional (ex.: diária da vacinação)'}"></label>
    <div class="campo"><span>De qual fazenda</span><div class="chips">${S.dados.fazendas.map((x) => `<button class="chip" data-acao="l-faz" data-valor="${x.id}" aria-pressed="${fDesp(r) === x.id}">${esc(x.codigo)}</button>`).join('')}
      <button class="chip" data-acao="l-faz" data-valor="ambas" aria-pressed="${fDesp(r) === 'ambas'}">Nas duas</button></div>
      <p class="nota" id="l-divide">${esc(textoDivisao(r))}</p></div>
    <p class="nota">Compra de sal, vacina ou hormônio é pela conversa com o Claude, para entrar no estoque.</p>
    <button class="btn" data-acao="l-revisar" ${PRONTO.despesa(r) ? '' : 'disabled'}>Revisar e confirmar</button>`;
};
PRONTO.despesa = (r) => !!(r.item && (lerReais(r.valorTxt) || 0) > 0 && (r.item !== 'outra' || (r.desc || '').trim()));
MONTAR.despesa = function (r) {
  const it = ITENS_DESP.find((x) => x[0] === r.item);
  const v = lerReais(r.valorTxt), desc = (r.desc || '').trim();
  const f = fDesp(r), onde = f === 'ambas' ? 'nas duas' : faz(f).codigo;
  return {
    dados: { data: r.data, item: r.item, f, valor: v, ...(desc ? { desc } : {}) },
    resumo: `Despesa ${dtc(r.data)}: ${it[1]} ${F.brl(v)} (${onde})`,
    linhas: [`${it[1]}${desc ? `: ${desc}` : ''}`, `Valor: ${F.brl(v)}`,
      f === 'ambas' ? textoDivisao(r) : `Fazenda: ${faz(f).codigo}`, `Data: ${dt(r.data)}`],
  };
};

// ------------------------------------------------------------------ salários (migração 046, pedido do produtor 09/12)
// Entram sozinhos no Financeiro todo dia 1 (mão de obra) e chegam no aviso das 5h do Telegram com ↩️ Desfazer.
// No painel Financeiro: quem ganha quanto, quanto entra no próximo dia 1 e os últimos meses. Em Manejo › Salários:
// mudar o valor, pôr funcionário novo ou parar o de quem saiu (vale a partir do próximo salário; vai pela fila, como os
// outros lançamentos, e tem Desfazer). Só o dono: a cópia do vaqueiro não leva salário.
TIPOS_L.salario = { t: 'Salários', ic: 'dinheiro' };
const SAL = () => (S.dados && S.dados.salarios) || null;
const MESES_EXT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesExt = (iso) => { const [a, m] = String(iso || '').split('-'); return m ? `${MESES_EXT[Number(m) - 1]}/${a}` : ''; };
const reaisCampo = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mesQueVem = () => { const [a, m] = hojeISO().split('-').map(Number); return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, '0')}-01`; };
const mesAntes = (iso) => { const [a, m] = iso.split('-').map(Number); return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`; };
// mês em que a mudança passa a valer: o banco diz (vale = o de agora, se o salário dele ainda não entrou ou foi desfeito;
// senão o que vem). Cópia de um mês que já passou: o mês que vem (o deste já entrou no dia 1). O banco confere de novo.
const valeSal = () => { const s = SAL(); return s && s.vale && String(s.hoje || '').slice(0, 7) === hojeISO().slice(0, 7) ? s.vale : mesQueVem(); };
const ultSal = () => mesAntes(valeSal());   // último salário de quem para
// "Lançar os salários do mês" depois do Desfazer: some enquanto o pedido está na fila
const refazerSal = () => { const s = SAL(); return s && s.refazer && String(s.hoje || '').slice(0, 7) === hojeISO().slice(0, 7)
  && !fila().some((x) => x.tipo === 'salario' && x.dados && x.dados.acao === 'lancar_mes') ? s.refazer : null; };
// o de agora (ainda não entrou ou foi desfeito) entra pelo botão "Lançar os salários de …"; o que vem entra sozinho
const textoVale = (vem) => vem > hojeISO() ? `Vale a partir do salário de ${mesExt(vem)} (entra sozinho em ${dt(vem)}).`
  : `Vale já para o salário de ${mesExt(vem)}, que ainda não entrou${refazerSal() ? ': depois toque em "Lançar os salários de ' + mesExt(vem) + '"' : ''}.`;
function botaoRefazer() {
  const z = refazerSal();
  return z ? `<p class="nota aviso-nat"><b>Os salários de ${esc(mesExt(z.mes))} foram desfeitos e ainda não entraram de novo (faltam ${esc(F.brl(z.total))}).</b> Acerte o que precisar e toque no botão:</p>
    <button class="btn" data-acao="sal-refazer">Lançar os salários de ${esc(mesExt(z.mes))}</button>` : '';
}
const valeNoMes = (x, mes) => x.desde <= mes && (!x.ate || x.ate >= mes);

// uma pessoa pode ganhar nas duas fazendas (uma linha em cada)
function pessoasSal() {
  const s = SAL();
  if (!s) return [];
  const m = new Map();
  for (const x of s.pessoas || []) {
    const k = x.nome.toLowerCase();
    if (!m.has(k)) m.set(k, { nome: x.nome, funcao: x.funcao || '', fs: [] });
    const p = m.get(k);
    p.fs.push(x);
    if (x.funcao && !x.ate) p.funcao = x.funcao;
  }
  return [...m.values()].map((p) => {
    const ativos = p.fs.filter((x) => !x.ate);
    return { ...p, ativos, total: ativos.reduce((t, x) => t + Number(x.valor), 0) };
  }).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
}
const linhaSal = (p, fid) => p.fs.find((x) => x.f === fid && !x.ate) || p.fs.find((x) => x.f === fid) || null;

function blocoSalarios() {
  const s = SAL();
  if (!s) return '';
  const ps = pessoasSal();
  const itens = ps.map((p) => {
    const partes = p.fs.map((x) => `${faz(x.f).codigo} ${F.brl(x.valor)}${x.ate ? ` · sai (o último é o de ${mesExt(x.ate)})`
      : x.desde > s.mes ? ` · começa em ${mesExt(x.desde)}` : ''}`).join(' · ');
    return `<button class="item" data-ir="#lancar/salario/${encodeURIComponent(p.nome)}"><span>
      <span class="item-t">${esc(p.nome)}${p.funcao ? ` <small>${esc(p.funcao)}</small>` : ''}</span>
      <span class="item-m">${esc(partes)}</span></span><span class="item-v">${esc(p.ativos.length ? F.brl(p.total) : 'saiu')}</span>${I.seta}</button>`;
  }).join('');
  const prox = s.prox;
  const porFaz = S.dados.fazendas.map((f) => ({ f, v: (s.pessoas || []).filter((x) => x.f === f.id && valeNoMes(x, prox)).reduce((t, x) => t + Number(x.valor), 0) }))
    .filter((x) => x.v > 0);
  const meses = (s.meses || []).slice(0, 4).map((m) => `<div class="item item-fixo"><span><span class="item-t">${esc(mesExt(m.mes))}</span>
      <span class="item-m">${esc(m.st === 'desfeito' ? 'desfeito por você (não entra de novo sozinho)' : m.auto ? 'entrou sozinho no dia 1' : 'lançado à mão')}</span></span>
      <span class="item-v">${esc(m.st === 'desfeito' ? '—' : F.brl(m.total))}</span><span></span></div>`).join('');
  const proxTxt = Number(s.prox_total) > 0
    ? `<p class="nota"><b>Próximo: ${esc(dt(prox))} entra sozinho ${esc(F.brl(s.prox_total))}</b>${porFaz.length > 1 ? ` (${esc(porFaz.map((x) => `${x.f.codigo} ${F.brl(x.v)}`).join(' · '))})` : ''} e chega no aviso das 5h do Telegram, com ↩️ Desfazer.</p>`
    : '<p class="nota">Nenhum salário para entrar no próximo dia 1.</p>';
  return bloco('Salários', 'entram sozinhos no Financeiro todo dia 1 (mão de obra)', `
    ${botaoRefazer()}
    ${ps.length ? `<div class="lista">${itens}</div>` : '<p class="vazio">Nenhum salário cadastrado.</p>'}
    ${proxTxt}
    ${meses ? `<p class="nota"><b>Últimos meses</b></p><div class="lista">${meses}</div>` : ''}
    <div class="chips"><button class="chip" data-ir="#lancar/salario/novo">+ Funcionário novo</button></div>
    <p class="nota">Toque no nome para mudar o valor ou parar o salário de quem saiu. Vale a partir do salário de ${esc(mesExt(valeSal()))}.</p>`);
}

// o que mudou (para a revisão, o botão e o envio)
function mudancasSal(r) {
  const ps = pessoasSal();
  const novo = r.quem === '__novo';
  const p = !novo && r.quem ? ps.find((x) => x.nome.toLowerCase() === String(r.quem).toLowerCase()) : null;
  if (!novo && !p) return null;
  const nome = novo ? String(r.nome || '').trim().replace(/\s+/g, ' ') : p.nome;
  if (!nome) return null;
  if (novo && ps.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) return { erro: `${nome} já está nos salários: toque no nome dele.` };
  const fun = String(r.fun ?? (p ? p.funcao : '') ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const valores = {}, partes = [];
  let total = 0;
  for (const f of S.dados.fazendas) {
    const linha = p ? linhaSal(p, f.id) : null;
    const txt = r.parar ? '' : String((r.v || {})[f.id] ?? '').trim();
    const v = txt ? lerReais(txt) : null;
    if (txt && (v === null || v < 0)) return { erro: `Valor da ${f.codigo} não entendido.` };
    if (v !== null && v >= 100000) return { erro: `Salário fora do normal na ${f.codigo}.` };
    if (v > 0) {
      total += v;
      valores[f.id] = v;
      if (!linha) partes.push(novo ? `${f.codigo} ${F.brl(v)}` : `${f.codigo}: ${F.brl(v)} (começa)`);
      else if (Number(linha.valor) !== v) partes.push(`${f.codigo}: ${F.brl(linha.valor)} → ${F.brl(v)}`);
      else if (linha.ate) partes.push(`${f.codigo}: continua com ${F.brl(v)}`);
      else if (fun && fun !== String(linha.funcao || '').toLowerCase()) partes.push(`${f.codigo}: função → ${fun}`);
    } else if (linha && !linha.ate) {
      valores[f.id] = '';
      partes.push(linha.desde > ultSal() ? `${f.codigo}: não começa mais` : `${f.codigo}: para (o último é o de ${mesExt(ultSal())})`);
    }
  }
  if (novo && !total) return { erro: 'Falta o valor do salário.' };
  if (!partes.length) return { erro: r.parar ? `${nome} já saiu dos salários.` : 'Nada mudou.' };
  const sai = !novo && !total;
  return { ok: true, novo, nome, fun, valores, partes, total, sai };
}
PRONTO.salario = (r) => !!(mudancasSal(r) || {}).ok;

FORMS.salario = function (r) {
  if (!SAL()) return `${cabForm('salario')}<p class="vazio">Abra o app com internet uma vez para trazer os salários.</p>`;
  const ps = pessoasSal();
  const novo = r.quem === '__novo';
  const p = !novo && r.quem ? ps.find((x) => x.nome.toLowerCase() === String(r.quem).toLowerCase()) : null;
  const vem = valeSal();
  const quem = `<div class="campo"><span>Quem</span><div class="chips quebra">${ps.map((x) => `<button class="chip" data-acao="w-quem" data-valor="${esc(x.nome)}" aria-pressed="${!!p && p.nome === x.nome}">${esc(x.nome)}</button>`).join('')}
    <button class="chip" data-acao="w-quem" data-valor="__novo" aria-pressed="${novo}">+ Funcionário novo</button></div></div>`;
  if (!p && !novo) {
    return `${cabForm('salario')}${botaoRefazer()}${quem}<p class="nota">Os salários entram sozinhos no Financeiro todo dia 1 (mão de obra) e chegam no aviso das 5h do Telegram, com ↩️ Desfazer. Aqui você muda o valor, põe funcionário novo ou para o salário de quem saiu.</p>`;
  }
  const m = mudancasSal(r);
  const campos = r.parar ? `<p class="nota"><b>${esc(p.nome)} sai dos salários:</b> o último é o de ${esc(mesExt(ultSal()))}; a partir de ${esc(mesExt(vem))} não entra mais.</p>`
    : S.dados.fazendas.map((f) => `<label class="campo"><span>Salário por mês na ${esc(f.codigo)} (R$)</span>
        <input id="w-v-${f.id}" class="num-grande" inputmode="decimal" autocomplete="off" value="${esc((r.v || {})[f.id] ?? '')}" placeholder="vazio = não ganha nesta"></label>`).join('');
  return `${cabForm('salario')}${quem}
    ${novo ? `<label class="campo"><span>Nome</span><input id="w-nome" maxlength="40" autocomplete="off" value="${esc(r.nome || '')}" placeholder="ex.: João"></label>` : ''}
    <label class="campo"><span>Função</span><input id="w-fun" maxlength="40" autocomplete="off" value="${esc(r.fun ?? (p ? p.funcao : '') ?? '')}" placeholder="ex.: vaqueiro, cerqueiro, tratorista"></label>
    ${campos}
    ${p && p.ativos.length ? `<div class="chips"><button class="chip" data-acao="w-parar" aria-pressed="${!!r.parar}">Saiu da fazenda (parar o salário)</button></div>` : ''}
    <p class="nota">${esc(textoVale(vem))}${vem > hojeISO() ? ` Se o de ${esc(mesExt(hojeISO().slice(0, 8) + '01'))} já entrou com o valor errado: toque em ↩️ Desfazer no aviso do Telegram, acerte aqui e toque em "Lançar os salários de ${esc(mesExt(hojeISO().slice(0, 8) + '01'))}" (aparece no Financeiro e aqui em Salários). Não lance salário em Despesa da fazenda: sairia em dobro.` : ''}</p>
    <p class="nota aviso-t" id="w-erro">${esc(m && m.erro ? m.erro : '')}</p>
    <button class="btn" data-acao="l-revisar" ${m && m.ok ? '' : 'disabled'}>Revisar e confirmar</button>`;
};
MONTAR.salario = function (r) {
  const m = mudancasSal(r);
  if (!m || !m.ok) return null;
  const vem = valeSal();
  const quem = `${m.nome}${m.fun ? ` (${m.fun})` : ''}`;
  return {
    dados: { data: hojeISO(), nome: m.nome, funcao: m.fun || null, novo: m.novo, valores: m.valores },
    resumo: `Salário ${m.nome}: ${m.sai ? 'sai' : m.partes.join(' · ')}`,
    linhas: [m.novo ? `Funcionário novo: ${quem}` : `Funcionário: ${quem}`, ...m.partes,
      m.sai ? `Sai dos salários: o último é o de ${mesExt(ultSal())}; a partir de ${mesExt(vem)} não entra mais.`
        : `Por mês: ${F.brl(m.total)}`,
      m.sai ? null : textoVale(vem)].filter(Boolean),
  };
};

// toques e digitação da tela de salários
document.addEventListener('click', (ev) => {
  if (!ev.target.closest('[data-acao="sal-refazer"]')) return;
  const z = refazerSal();
  if (!z) return;
  const r0 = rascunhos().salario;   // mudança deixada pela metade em Salários continua lá
  confirmarLancamento('salario', { data: hojeISO(), acao: 'lancar_mes' }, `Salários de ${mesExt(z.mes)} lançados de novo: ${F.brl(z.total)}`);
  if (r0) guardarRasc('salario', r0);
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-acao^="w-"]');
  if (!b || tipoAtual() !== 'salario') return;
  const acao = b.dataset.acao, v = b.dataset.valor;
  if (acao === 'w-quem') {
    return mexer((r) => {
      const p = pessoasSal().find((x) => x.nome === v);
      Object.assign(r, { quem: v, parar: false, nome: '', revisar: false });
      r.fun = p ? p.funcao : '';
      r.v = {};
      if (p) for (const x of p.ativos) r.v[x.f] = reaisCampo(x.valor);
    });
  }
  if (acao === 'w-parar') return mexer((r) => { r.parar = !r.parar; });
});
document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (!el.id || !/^w-/.test(el.id) || tipoAtual() !== 'salario') return;
  mexer((r) => {
    if (el.id === 'w-nome') r.nome = el.value;
    if (el.id === 'w-fun') r.fun = el.value;
    if (el.id.startsWith('w-v-')) { r.v = r.v || {}; r.v[el.id.slice(4)] = el.value; }
  }, false);
  const m = mudancasSal(rasc('salario'));
  const btn = $('[data-acao="l-revisar"]');
  if (btn) btn.disabled = !(m && m.ok);
  const er = $('#w-erro');
  if (er) er.textContent = m && m.erro ? m.erro : '';
});
// "#lancar/salario/Gercino" abre já com a pessoa; "#lancar/salario/novo" abre o funcionário novo
function preSalario(r, pre) {
  const nome = decodeURIComponent(pre);
  if (nome === 'novo') { Object.assign(r, { quem: '__novo', nome: '', fun: '', v: {}, parar: false, revisar: false }); return; }
  const p = pessoasSal().find((x) => x.nome === nome);
  if (!p) return;
  Object.assign(r, { quem: p.nome, fun: p.funcao, parar: false, revisar: false, v: {} });
  for (const x of p.ativos) r.v[x.f] = reaisCampo(x.valor);
}
