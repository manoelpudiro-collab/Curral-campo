// Curral Digital — bezerros mês a mês (app 2.23, 07/12/2026, pedido do produtor: "os bezerros do mês 9, machos e fêmeas de tal fazenda, quantos").
// Rebanho › Bezerros mês a mês (também no Início › Painéis, no painel Rebanho e na lista Bezerros e bezerras). Só o dono: a cópia do vaqueiro não traz o nascimento.
// Conta pelo mês de nascimento, com a cópia do celular (funciona sem internet): machos, fêmeas e total de cada mês;
// fazenda 3C, MD ou as duas juntas; um mês ou vários juntos; só machos ou só fêmeas; vivos no rebanho ou todos que nasceram.
// Entra como cria: bezerro/bezerra com data de nascimento, ou animal ligado à mãe e nascido há até 2 anos (para não sumir da conta quando mudar de categoria;
// animal comprado não tem mãe no cadastro e fica fora).
'use strict';

const BZ = { meses: [], sexo: '', todos: false };
const bzSexo = (a) => (a.s === 'M' || a.s === 'F' ? a.s : a.c === 'bezerro' ? 'M' : a.c === 'bezerra' ? 'F' : '');
const bzMes = (a) => a.nasc.slice(0, 7);
const bzRotMes = (ym) => `${mesCurto(ym)}/${ym.slice(2, 4)}`;
const bzNumMes = (ym) => Number(ym.slice(5, 7));
const bzPl = (n, um, varios) => `${F.int(n)} ${n === 1 ? um : varios}`;

function bzCrias() {
  const h = hojeISO();
  return S.dados.animais.filter((a) => a.nasc && bzSexo(a) && (a.c === 'bezerro' || a.c === 'bezerra' || (a.mae && diasEntre(a.nasc, h) <= 730)));
}
// conta de uma lista: total, por sexo e por fazenda
function bzContar(lista) {
  const c = { T: 0, M: 0, F: 0, faz: new Map() };
  for (const a of lista) {
    const s = bzSexo(a), cod = faz(a.f).codigo;
    c.T++; c[s]++;
    if (!c.faz.has(cod)) c.faz.set(cod, { T: 0, M: 0, F: 0 });
    const cf = c.faz.get(cod); cf.T++; cf[s]++;
  }
  return c;
}
const bzDaFaz = (c, cod, s) => { const cf = c.faz.get(cod); return cf ? cf[s || 'T'] : 0; };

function bzChips(rotulo, acao, ops, atual) {
  return `<div class="chips filtro quebra" role="group" aria-label="${esc(rotulo)}"><span class="chips-t">${esc(rotulo)}</span>
    ${ops.map(([v, t]) => `<button class="chip" data-acao="${acao}" data-valor="${esc(v)}" aria-pressed="${atual === v}">${t}</button>`).join('')}</div>`;
}

function telaBezerros() {
  const todas = bzCrias();
  const juntas = S.fazenda === 'todas';
  const codigos = S.dados.fazendas.map((f) => f.codigo);
  const temSaidos = todas.some((a) => a.st !== 'ativo');
  if (!temSaidos) BZ.todos = false;
  // meses com nascimento (os mesmos botões em qualquer filtro, para não pular de lugar)
  const meses = [...new Set(todas.map(bzMes))].sort();
  BZ.meses = BZ.meses.filter((m) => meses.includes(m));
  const semMes = (a) => naFazenda(a) && (BZ.todos || a.st === 'ativo') && (!BZ.sexo || bzSexo(a) === BZ.sexo);
  const base = todas.filter(semMes);
  const porMes = new Map(meses.map((m) => [m, []]));
  for (const a of base) porMes.get(bzMes(a)).push(a);
  const escolhidos = BZ.meses.length ? BZ.meses.slice().sort() : meses.filter((m) => porMes.get(m).length);
  const sel = escolhidos.flatMap((m) => porMes.get(m));
  const tot = bzContar(sel);

  // filtros
  const fFaz = `<div class="chips filtro quebra" role="group" aria-label="Fazenda"><span class="chips-t">Fazenda</span>
    ${[['todas', 'As duas juntas'], ...codigos.map((c) => [c, c])].map(([v, t]) =>
      `<button class="chip" data-acao="fazenda" data-valor="${esc(v)}" aria-pressed="${S.fazenda === v}">${esc(t)}</button>`).join('')}</div>`;
  const fSexo = bzChips('Sexo', 'bz-sexo', [['', 'Todos'], ['M', 'Machos'], ['F', 'Fêmeas']], BZ.sexo);
  const fTodos = temSaidos ? bzChips('Contar', 'bz-todos', [['', 'Vivos'], ['1', 'Todos que nasceram']], BZ.todos ? '1' : '') : '';
  const fMes = `<div class="chips filtro quebra bz-meses" role="group" aria-label="Mês"><span class="chips-t">Mês</span>
    <button class="chip" data-acao="bz-mes" data-valor="" aria-pressed="${!BZ.meses.length}">Todos</button>
    ${meses.map((m) => `<button class="chip" data-acao="bz-mes" data-valor="${esc(m)}" aria-pressed="${BZ.meses.includes(m)}">${esc(bzRotMes(m))} <small>${porMes.get(m).length}</small></button>`).join('')}</div>
    <p class="nota">Toque em vários meses para somar. Toque de novo para tirar.</p>`;

  // resumo do que foi escolhido
  const nomeSexo = BZ.sexo === 'M' ? 'machos' : BZ.sexo === 'F' ? 'fêmeas' : 'bezerros';
  const quais = BZ.meses.length ? escolhidos.map(bzRotMes).join(' + ') : 'todos os meses';
  const onde = juntas ? `${codigos.join(' e ')} juntas` : S.fazenda;
  const partes = BZ.sexo ? [] : [bzPl(tot.M, 'macho', 'machos'), bzPl(tot.F, 'fêmea', 'fêmeas')];
  const porFaz = juntas ? codigos.map((c) => `${c} ${F.int(bzDaFaz(tot, c, BZ.sexo))}`).join(' · ') : '';
  const resumoSel = `<div class="bloco bz-resumo"><p class="bz-n"><b>${F.int(tot.T)}</b> ${esc(nomeSexo)}</p>
    ${partes.length ? `<p class="bz-mf"><span class="bz-m">${esc(partes[0])}</span> · <span class="bz-f">${esc(partes[1])}</span></p>` : ''}
    <p class="nota">${esc(quais)} · ${esc(onde)}${porFaz ? ` (${esc(porFaz)})` : ''}${BZ.todos ? ' · com os mortos e vendidos' : ' · vivos no rebanho'}</p></div>`;

  // tabela mês a mês
  const cols = !BZ.sexo ? [['Machos', '', 'M'], ['Fêmeas', '', 'F'], ['Total', '', '']]
    : juntas ? [...codigos.map((c) => [c, c, BZ.sexo]), ['Total', '', BZ.sexo]] : [[BZ.sexo === 'M' ? 'Machos' : 'Fêmeas', '', BZ.sexo]];
  const valor = (c, [, cod, s]) => (cod ? bzDaFaz(c, cod, s) : c[s || 'T']);
  const detalheFaz = (c) => (juntas && !BZ.sexo && c.T ? `<span class="bz-d">${codigos.map((cod) => {
    const cf = c.faz.get(cod) || { T: 0, M: 0, F: 0 };
    return `${esc(cod)} ${F.int(cf.T)}${cf.T ? ` (${F.int(cf.M)} M · ${F.int(cf.F)} F)` : ''}`;
  }).join(' · ')}</span>` : '');
  const linha = (rot, c, cls = '') => `<div class="bz-l${cls}"><span class="bz-mes">${rot}</span>${cols.map((k) => `<span class="bz-v${k[0] === 'Total' ? ' t' : ''}">${F.int(valor(c, k))}</span>`).join('')}${detalheFaz(c)}</div>`;
  const grade = `bz-c${cols.length + 1}`;
  const tabela = escolhidos.length ? `<div class="bz-tab ${grade}"><div class="bz-cab"><span>Mês</span>${cols.map(([t, cod, sx]) => `<span${!cod && sx && t !== 'Total' ? ` class="bz-${sx === 'M' ? 'm' : 'f'}"` : ''}>${esc(t)}</span>`).join('')}</div>
    ${escolhidos.map((m) => linha(`<b>${esc(bzRotMes(m))}</b><small>mês ${bzNumMes(m)}</small>`, bzContar(porMes.get(m)))).join('')}
    ${escolhidos.length > 1 ? linha('<b>Total</b>', tot, ' soma') : ''}</div>` : '<p class="vazio">Nenhum nascimento com esses filtros.</p>';

  // lista dos animais
  const ord = sel.slice().sort((x, y) => (y.nasc || '').localeCompare(x.nasc || '') || x.n.localeCompare(y.n, 'pt-BR', { numeric: true }));
  const extra = (a) => {
    const m = a.mae ? S.idx.porId.get(a.mae) : null;
    return [bzSexo(a) === 'M' ? 'Macho' : 'Fêmea', `nasceu ${dt(a.nasc)}`, m ? `mãe ${m.n}` : null, juntas ? faz(a.f).codigo : null].filter(Boolean).join(' · ');
  };
  const lista = ord.length ? bloco(`Os ${bzPl(ord.length, 'animal', 'animais')}`, quais,
    largo() ? tabelaAnimais(ord, 'bezerros_mes') : `<div class="lista">${ord.map((a) => itemAnimal(a, extra(a))).join('')}</div>`, 'bloco-tab') : '';

  return `<section class="pagina"><button class="voltar" data-acao="voltar">${I.voltar}Voltar</button>
    <h1 class="h1">Bezerros mês a mês</h1>
    ${fFaz}${fSexo}${fTodos}${fMes}
    ${resumoSel}
    ${bloco('Mês a mês', 'pelo mês de nascimento', `${tabela}<p class="nota">Os partos informados só pelo mês entram no dia 15. Machos e fêmeas pelo sexo do cadastro.</p>`)}
    ${lista}
  </section>`;
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-acao^="bz-"]');
  if (!b) return;
  const acao = b.dataset.acao, v = b.dataset.valor;
  if (acao === 'bz-mes') {
    if (!v) BZ.meses = [];
    else BZ.meses = BZ.meses.includes(v) ? BZ.meses.filter((m) => m !== v) : [...BZ.meses, v];
  } else if (acao === 'bz-sexo') BZ.sexo = BZ.sexo === v ? '' : v;
  else if (acao === 'bz-todos') BZ.todos = v === '1';
  else return;
  const y = window.scrollY; desenhar(); window.scrollTo(0, y);
});
