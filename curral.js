// Curral Digital — modo Curral (etapa 2B do plano do app): a sessão do tronco.
// Escolhe o manejo do dia (ex.: D8 da IATF das novilhas), passa animal por animal pelo número, marca o que foi feito em
// cada um (e o peso, se pesar junto) e no fim mostra o resumo para o "Confirmar". Funciona sem internet: a sessão inteira
// fica guardada no celular (rascunho) e vai para o sistema como um lançamento só, quando pegar sinal.
// Animal fora do protocolo não entra (pôr no protocolo é pelo D0 da IATF, d0.js). Diagnóstico de gestação tem tela própria (dg.js).
// Dia da IATF (etapa 3): a sessão pede o sêmen (ou touro) e o inseminador; vale para todas, e cada vaca pode levar outro sêmen.
// Desde o app 2.17 (pedido do produtor, 28/11): cada vaca leva também a partida do sêmen (fica a mesma para as próximas;
// mudou numa vaca, as seguintes seguem a nova), se deu cio (sim/não) e se tomou GnRH (marcado sozinho: sem cio → sim; com cio → não).
// Desde o app 2.22 (pedido do produtor, 02/12, para o D8 de 03/12): na etapa eCG cada animal leva o produto escolhido
// (FOLI-REC, o do manejo, ou ECEGON, sobra da estação passada; os produtos com função eCG no cadastro). O produto segue para
// os próximos até trocar (como a partida do sêmen); a dose vem pelo produto e pela categoria (vaca/novilha) e muda à mão só no animal.
'use strict';

const ORDEM_ETAPA = ['inducao', 'implante', 'retirada_implante', 'cipionato', 'prostaglandina', 'eCG', 'aplicacao', 'inseminacao', 'repasse', 'outro'];
const capital = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
// nome da etapa sempre com o produto (ex.: "eCG · LUTEGLAN"), como na agenda: no D0 o Luteglan aparecia só como "eCG"
const nomeEtapaC = (m) => (m.etapa === 'aplicacao' && m.prod ? capital(m.prod)
  : `${NOME_ETAPA[m.etapa] || m.etapa}${m.prod && m.prod !== 'IATF' ? ` · ${m.prod}` : ''}`);

// cópia do celular com mais de 6 horas: etapa criada depois não aparece (foi o que aconteceu no D0 de 25/11)
function avisoCopiaVelha() {
  if (!S.quando || Date.now() - Date.parse(S.quando) < 6 * 3600000) return '';
  return `<p class="achado aviso-t">⚠️ A cópia do celular é de ${esc(horaDe(S.quando))}. Etapa marcada depois disso não aparece aqui. Se puder, atualize com internet antes de ir para o curral.</p>`;
}
// sessão aberta com cópia antiga: quando a cópia nova chega, as etapas novas do mesmo manejo entram sozinhas
// (se ninguém passou ainda); se já tem animal na lista, ficam avisadas e continuam previstas
function juntarEtapasNovas(r) {
  const g = gruposCurral().find((x) => x.k === r.g);
  const novas = g ? g.mjs.map((m) => m.id).filter((id) => !r.mjs.includes(id)) : [];
  if (!novas.length) return r.avisoNovas || [];
  const ordem = g.mjs.map((m) => m.id);
  r.mjs = ordem.filter((id) => r.mjs.includes(id) || novas.includes(id)).concat(r.mjs.filter((id) => !ordem.includes(id)));
  if ((r.itens || []).length) r.avisoNovas = [...(r.avisoNovas || []), ...novas];
  else r.on = r.mjs.filter((id) => r.on.includes(id) || novas.includes(id));
  guardarRasc('curral', r);
  return r.avisoNovas || [];
}

// etapas previstas juntas: mesmo protocolo (ou lote), mesma fazenda, mesmo dia previsto
function gruposCurral() {
  const h = hojeISO();
  const grupos = new Map();
  for (const m of S.dados.manejos) {
    if (m.st !== 'previsto' || !m.prev || m.etapa === 'dg') continue;
    const k = `${m.prot ? `p${m.prot}` : m.lote ? `l${m.lote}` : `m${m.id}`}|${m.f}|${m.prev}`;
    if (!grupos.has(k)) grupos.set(k, { k, f: m.f, prot: m.prot || null, lote: m.lote || null, prev: m.prev, mjs: [] });
    grupos.get(k).mjs.push(m);
  }
  const lista = [...grupos.values()];
  for (const g of lista) {
    g.mjs.sort((x, y) => ORDEM_ETAPA.indexOf(x.etapa) - ORDEM_ETAPA.indexOf(y.etapa) || x.id - y.id);
    const ids = new Set(g.mjs.map((m) => m.id));
    const todos = new Set(), pend = new Set();
    for (const r of S.dados.aplicacoes) if (ids.has(r[0])) { todos.add(r[1]); if (r[2] === 'previsto') pend.add(r[1]); }
    g.n = todos.size; g.pend = pend.size; g.pendIds = [...pend];
    g.dist = Math.abs(diasEntre(h, g.prev));
  }
  return lista.sort((a, b) => a.dist - b.dist || a.prev.localeCompare(b.prev));
}
// protocolo pronto e ainda sem nenhum animal (ex.: a 2ª IATF preparada em 05/12, protocolos 10–12): o D0 é que põe as vacas
function protVazio(id) {
  if (!id || !S.dados) return false;
  const ms = new Set(S.dados.manejos.filter((m) => m.prot === id).map((m) => m.id));
  return !S.dados.aplicacoes.some((r) => ms.has(r[0]));
}
const numerosDe = (ids) => ids.map((id) => S.idx.porId.get(id)).filter(Boolean).map((a) => a.n)
  .sort((x, y) => x.localeCompare(y, 'pt-BR', { numeric: true }));
// as etapas seguintes de um protocolo pronto, em texto (ex.: "D8 12/01 · IATF 14/01")
function proximasDoProt(p) {
  const dias = new Map();
  for (const m of S.dados.manejos) {
    if (m.prot !== p.id || !m.prev || m.st === 'cancelado' || m.etapa === 'dg' || m.prev <= p.d0) continue;
    if (!dias.has(m.prev)) dias.set(m.prev, false);
    if (m.etapa === 'inseminacao') dias.set(m.prev, true);
  }
  return [...dias.entries()].sort((x, y) => x[0].localeCompare(y[0]))
    .map(([d, ia]) => `${ia ? 'IATF' : `D${diasEntre(p.d0, d)}`} ${dtc(d)}`).join(' · ');
}
function tituloGrupo(g) {
  const p = g.prot ? S.idx.prot.get(g.prot) : null;
  const l = g.lote ? S.idx.lotes.get(g.lote) : null;
  const d = p ? diaProt(p, g.prev) : null;
  return `${d !== null ? `${rotuloDia(d)} · ` : ''}${p ? p.nome : l ? `lote ${l.nome}` : 'Manejo'}`;
}

// como cada etapa da sessão está para este animal: previsto / aplicado / nao_aplicado / (sem linha)
function linhasDo(a, r) {
  const st = new Map();
  for (const x of S.idx.aplic.get(a.id) || []) if (r.mjs.includes(x.m.id)) st.set(x.m.id, x.st);
  return st;
}
function noProtocolo(a, r) {
  return (S.idx.aplic.get(a.id) || []).some((x) => r.mjs.includes(x.m.id) || (r.prot && x.m.prot === r.prot));
}
// IATF na sessão: sêmen e inseminador (sugestões = os já usados e os sêmens do cadastro de produtos)
const idIA = (r) => (r.on || []).find((id) => (S.idx.manejos.get(id) || {}).etapa === 'inseminacao') || null;
function sugestoesIA() {
  const sem = new Set((S.dados.produtos || []).filter((p) => p.cat === 'semen').map((p) => p.nome));
  const ins = new Set((S.dados.insem || []).map((i) => i.nome));
  for (const i of S.dados.ins || []) { if (i.sem) sem.add(i.sem); if (i.ins) ins.add(i.ins); }
  const op = (l) => [...l].sort((x, y) => x.localeCompare(y, 'pt-BR')).map((v) => `<option value="${esc(v)}">`).join('');
  return `<datalist id="c-sem-lista">${op(sem)}</datalist><datalist id="c-ins-lista">${op(ins)}</datalist>`;
}
// padrão ao abrir a IATF (pedido do produtor, 27/11): inseminador marcado como padrão no cadastro e o sêmen, se só houver um
const insPadrao = () => ((S.dados.insem || []).find((i) => i.padrao) || {}).nome || '';
function semPadrao() {
  const l = (S.dados.produtos || []).filter((p) => p.cat === 'semen');
  return l.length === 1 ? l[0].nome : '';
}
// partida: abre com a última usada (no outro dia de IATF continua a mesma; mude se trocou)
function parPadrao() {
  const l = (S.dados.ins || []).filter((i) => i.par).sort((x, y) => (x.d || '').localeCompare(y.d || '') || x.id - y.id);
  return l.length ? l[l.length - 1].par : '';
}
// botões para trocar o inseminador na hora (vale para as próximas vacas; as que já estão na lista ficam como estão)
function botoesIns(r) {
  const l = S.dados.insem || [];
  if (!l.length) return '';
  const atual = (r.insS || '').trim().toLowerCase();
  return `<div class="chips">${l.map((i) => `<button class="chip" data-acao="c-ins-op" data-valor="${esc(i.nome)}" aria-pressed="${i.nome.toLowerCase() === atual}">${esc(i.nome)}</button>`).join('')}</div>`;
}
function campoIA(r) {
  if (!idIA(r)) return '';
  return `<div class="bloco curral-ia"><h2 class="h2">${I.repro}Inseminação</h2>
    <label class="campo"><span>Sêmen (ou touro) desta sessão</span><input id="c-sem-s" list="c-sem-lista" autocomplete="off" autocapitalize="characters"
      enterkeyhint="next" value="${esc(r.semS || '')}" placeholder="nome do touro do sêmen"></label>
    <label class="campo"><span>Partida do sêmen</span><input id="c-par-s" autocomplete="off" autocapitalize="characters"
      enterkeyhint="next" value="${esc(r.parS || '')}" placeholder="número da partida"></label>
    <label class="campo"><span>Inseminador</span><input id="c-ins-s" list="c-ins-lista" autocomplete="off" enterkeyhint="done" value="${esc(r.insS || '')}" placeholder="quem inseminou"></label>
    ${botoesIns(r)}
    <p class="nota">Vale para todas. Se uma vaca levar outro sêmen, mude no cartão dela. Mudou a partida ou o inseminador no meio? Mude aqui ou no cartão da vaca: vale para as próximas (as que já passaram ficam como estão). Em cada vaca: deu cio? e GnRH (sem cio já vem GnRH sim).</p>${sugestoesIA()}</div>`;
}
// texto curto da IATF de uma vaca (lista, ficha e fila): sêmen, partida, cio e GnRH
function textoIA(ia) {
  if (!ia) return '';
  return [ia.sem ? `sêmen ${ia.sem}` : null, ia.par ? `partida ${ia.par}` : null,
    ia.cio === true ? 'deu cio' : ia.cio === false ? 'sem cio' : null,
    ia.gnrh === true ? 'GnRH' : ia.gnrh === false && ia.cio === false ? 'sem GnRH' : null].filter(Boolean).join(' · ');
}
// cartão da vaca no dia da IATF: sêmen dela, partida (segue para as próximas), deu cio e GnRH
function camposIAVaca(r, corrigindo) {
  const sn = (acao, atual) => ['sim', 'nao'].map((v) => `<button class="chip sn" data-acao="${acao}" data-valor="${v}"
    aria-pressed="${atual === (v === 'sim')}">${v === 'sim' ? 'Sim' : 'Não'}</button>`).join('');
  const par = corrigindo ? (r.parA != null ? r.parA : '') : (r.parS || '');
  return `<label class="campo"><span>Sêmen desta vaca</span><input id="c-sem" list="c-sem-lista"
      autocomplete="off" autocapitalize="characters" enterkeyhint="done" value="${esc(r.semA != null ? r.semA : r.semS || '')}" placeholder="sêmen (ou touro)"></label>
    <label class="campo"><span>Partida do sêmen${corrigindo ? ' (só desta vaca)' : ' (segue para as próximas)'}</span><input id="c-par" autocomplete="off"
      autocapitalize="characters" enterkeyhint="done" value="${esc(par)}" placeholder="número da partida"></label>
    <div class="campo"><span>Deu cio?</span><div class="chips">${sn('c-cio', r.cioA)}</div></div>
    <div class="campo"><span>Tomou GnRH?</span><div class="chips">${sn('c-gnrh', r.gnrhA)}</div>
      ${typeof r.cioA === 'boolean' ? `<small class="nota">${r.gnrhA === !r.cioA ? 'Marcado pelo cio' : 'Trocado à mão'}: toque para trocar.</small>` : ''}</div>`;
}
const padraoDo = (a, r) => { const st = linhasDo(a, r); return r.on.filter((id) => st.get(id) === 'previsto'); };

// ------------------------------------------------------------------ eCG por animal (2.22)
const idECG = (r) => (r.on || []).find((id) => (S.idx.manejos.get(id) || {}).etapa === 'eCG') || null;
// opções: o produto do manejo primeiro, depois os do cadastro com função eCG
function opcoesProd(m, func) {
  const doManejo = String((m || {}).prod || '').toUpperCase();
  const l = (S.dados.produtos || []).filter((p) => p.func === func).map((p) => String(p.nome).toUpperCase());
  return [...new Set([doManejo, ...l].filter(Boolean))].sort((x, y) => (x === doManejo ? -1 : y === doManejo ? 1 : x.localeCompare(y, 'pt-BR')));
}
const opcoesECG = (r) => opcoesProd(S.idx.manejos.get(idECG(r)), 'eCG');
const ecgSessao = (r) => r.ecgS || opcoesECG(r)[0] || '';
const ehNovilha = (a) => !!a && a.c === 'novilha';
// dose pelo cadastro do produto ("vacas 1,5 ml · novilhas 1 ml"); se não achar, a dose do manejo
function doseECG(r, a, prod) {
  const m = S.idx.manejos.get(idECG(r)) || {};
  const p = (S.dados.produtos || []).find((x) => String(x.nome).toUpperCase() === prod) || {};
  const txt = String(p.dose || '');
  const x = txt.match(ehNovilha(a) ? /novilhas?\s*(\d+(?:[,.]\d+)?)\s*ml/i : /vacas?\s*(\d+(?:[,.]\d+)?)\s*ml/i)
    || (prod === String(m.prod || '').toUpperCase() && m.dose ? String(m.dose).match(/(\d+(?:[,.]\d+)?)/) : null)
    || txt.match(/(\d+(?:[,.]\d+)?)\s*ml/i);
  return x ? x[1].replace('.', ',') : '';
}
const mlBR = (n) => `${String(Math.round(n * 100) / 100).replace('.', ',')} ml`;
function campoECG(r) {
  if (!idECG(r)) return '';
  const ops = opcoesECG(r), p = ecgSessao(r);
  const doses = ops.map((o) => `${o}: vaca ${doseECG(r, { c: 'matriz' }, o) || '?'} ml · novilha ${doseECG(r, { c: 'novilha' }, o) || '?'} ml`).join('; ');
  return `<div class="bloco curral-ia"><h2 class="h2">${I.repro}eCG</h2>
    <div class="chips">${ops.map((o) => `<button class="chip" data-acao="c-ecg-s" data-valor="${esc(o)}" aria-pressed="${o === p}">${esc(o)}</button>`).join('')}</div>
    ${ops.length < 2 ? '<p class="nota aviso-t">Só tem um eCG na cópia do celular. Se for usar outro, atualize com internet.</p>' : ''}
    <p class="nota">O eCG escolhido vale para os próximos até trocar (aqui ou no cartão do animal). Dose: ${esc(doses)}. Dá para mudar a dose em cada animal.</p></div>`;
}
// cartão do animal: produto (segue para os próximos; na correção, só deste) e a dose dele
function camposECGVaca(r, a, corrigindo) {
  const ops = opcoesECG(r);
  const p = corrigindo && r.ecgA ? r.ecgA : ecgSessao(r);
  const dose = r.ecgDose != null ? r.ecgDose : doseECG(r, a, p);
  return `<div class="campo"><span>eCG${corrigindo ? ' (só deste animal)' : ' (segue para os próximos)'}</span><div class="chips">${ops.map((o) =>
      `<button class="chip" data-acao="c-ecg-op" data-valor="${esc(o)}" aria-pressed="${o === p}">${esc(o)}</button>`).join('')}</div></div>
    <label class="campo"><span>Dose do ${esc(p)} (ml) · ${ehNovilha(a) ? 'novilha' : 'vaca'}</span><input id="c-ecg-dose" inputmode="decimal" autocomplete="off"
      enterkeyhint="done" value="${esc(dose)}" placeholder="ml"></label>`;
}
const textoECG = (e) => (e ? `eCG ${e.p} ${e.d}` : '');
function naFila(id, r) {
  return fila().some((x) => x.tipo === 'curral' && (x.dados.manejos || []).some((m) => r.on.includes(m)) && (x.dados.itens || []).some((it) => it.a === id));
}
// quem ainda tem etapa prevista nesta sessão e não passou
function faltamCurral(r) {
  const passou = new Set((r.itens || []).map((x) => x.a));
  const ids = new Set();
  for (const x of S.dados.aplicacoes) if (r.on.includes(x[0]) && x[2] === 'previsto') ids.add(x[1]);
  return [...ids].filter((id) => !passou.has(id) && !naFila(id, r)).map((id) => S.idx.porId.get(id))
    .filter((a) => a && a.st === 'ativo').sort((a, b) => a.n.localeCompare(b.n, 'pt-BR', { numeric: true }));
}

FORMS.curral = function (r) {
  if (!r.mjs) {
    const h = hojeISO();
    const gs = gruposCurral();
    // protocolo pronto sem animal não vira grupo de "0 animais": aparece uma vez só, como D0 a fazer
    const prontos = [...new Set(gs.filter((g) => g.prot && g.n === 0 && protVazio(g.prot)).map((g) => g.prot))]
      .map((id) => S.idx.prot.get(id)).filter((p) => p && p.d0).sort((x, y) => x.d0.localeCompare(y.d0) || x.id - y.id);
    const comGado = gs.filter((g) => !(g.prot && prontos.some((p) => p.id === g.prot)));
    const doDia = comGado.filter((g) => g.prev === h);
    const outros = comGado.filter((g) => g.prev !== h);
    const perto = outros.filter((g) => g.dist <= 15), longe = outros.filter((g) => g.dist > 15);
    const prontosPerto = prontos.filter((p) => Math.abs(diasEntre(h, p.d0)) <= 15), prontosLonge = prontos.filter((p) => !prontosPerto.includes(p));
    const item = (g) => {
      const atrasado = g.prev < h && g.pend > 0;
      const quem = g.pend && g.pend <= 3 ? `: ${numerosDe(g.pendIds).join(', ')}` : '';
      return `<button class="opcao${atrasado ? ' opcao-atrasada' : ''}" data-acao="c-grupo" data-valor="${esc(g.k)}" ${g.pend ? '' : 'disabled'}>
        <b>${esc(tituloGrupo(g))}</b>
        <small>${esc(faz(g.f).codigo)} · ${esc(dt(g.prev))} (${esc(relativo(g.prev))})</small>
        ${atrasado ? `<small class="aviso-t">⚠️ Ficou de ${esc(dtc(g.prev))}: não é o manejo de hoje</small>` : ''}
        <small>${esc(g.mjs.map(nomeEtapaC).join(', '))}</small>
        <small>${g.pend ? `${g.pend} ${g.pend === 1 ? 'animal' : 'animais'} por fazer${esc(quem)}` : 'nenhum animal no protocolo ainda: use D0 da IATF'}</small></button>`;
    };
    const itemPronto = (p, perto) => `<button class="opcao" data-acao="c-d0" data-valor="${p.id}" ${perto ? '' : 'disabled'}>
        <b>${typeof protDaPrimeira === 'function' && protDaPrimeira(p) ? 'DG + D0' : 'D0'} · ${esc(p.nome)}</b>
        <small>${esc(faz(p.f).codigo)} · D0 ${esc(dt(p.d0))} (${esc(relativo(p.d0))})${proximasDoProt(p) ? ` · ${esc(proximasDoProt(p))}` : ''}</small>
        ${typeof protDaPrimeira === 'function' && protDaPrimeira(p) ? `<small>DG da ${esc(protDaPrimeira(p).nome)} primeiro: prenha fica fora; vazia vai para a 2ª IATF, o touro ou o descarte</small>` : ''}
        <small>${perto ? 'Pronto, ainda sem animais: toque para fazer o D0 (pôr as vacas no protocolo)' : 'Pronto, ainda sem animais: o D0 abre aqui perto do dia'}</small></button>`;
    const nLonge = longe.length + prontosLonge.length;
    return `${cabForm('curral')}
      <p class="nota">Escolha o manejo. Depois é só digitar o número de cada animal que passar no tronco. Funciona sem internet.</p>
      ${avisoCopiaVelha()}
      ${doDia.length ? `<h2 class="h2 curral-h">Manejo de hoje · ${esc(dtc(h))}</h2><div class="opcoes">${doDia.map(item).join('')}</div>` : ''}
      ${prontosPerto.length ? `<h2 class="h2 curral-h">Protocolo pronto, sem animais ainda</h2><div class="opcoes">${prontosPerto.map((p) => itemPronto(p, true)).join('')}</div>` : ''}
      <div class="opcoes"><button class="opcao" data-ir="#lancar/d0"><b>D0 da IATF (pôr no protocolo)</b>
        <small>protocolo novo (ex.: 2ª IATF das vazias) ou mais animais num que já começou: o que tomou, ECC, ultrassom</small></button>
        <button class="opcao" data-ir="#lancar/desmama"><b>Desmama (apartação)</b>
        <small>bezerro por bezerro pelo número da mãe: peso, brinco novo, lote; a vaca passa a solteira</small></button></div>
      ${perto.length ? `<h2 class="h2 curral-h">${doDia.length ? 'Outros dias (não são de hoje)' : 'Manejos destes dias'}</h2><div class="opcoes">${perto.map(item).join('')}</div>`
        : doDia.length || prontosPerto.length ? '' : '<p class="vazio">Nenhum manejo previsto para estes dias.</p>'}
      ${nLonge ? `<details class="tempo-mais"><summary>Outros manejos previstos (${nLonge})</summary><div class="opcoes">${longe.map(item).join('')}${prontosLonge.map((p) => itemPronto(p, false)).join('')}</div></details>` : ''}`;
  }
  const novas = juntarEtapasNovas(r);
  const mjs = r.mjs.map((id) => S.idx.manejos.get(id)).filter(Boolean);
  const itens = r.itens || [];
  const fora = mjs.filter((m) => !r.on.includes(m.id) && m.st === 'previsto');
  const faltam = faltamCurral(r);
  const g = { prot: r.prot, lote: r.lote, prev: r.prev, f: r.f };
  const longe = r.prev && Math.abs(diasEntre(r.prev, r.data)) > 2;
  // grupo de outro dia (ex.: o D8 que ficou aberto por uma vaca só) aberto no dia de outro manejo da fazenda
  const h = hojeISO();
  const deHoje = r.prev && r.prev !== h ? gruposCurral().filter((x) => x.prev === h && x.f === r.f && x.pend > 0 && x.k !== r.g) : [];
  const hojeG = deHoje.find((x) => x.prot && x.prot === r.prot) || deHoje[0] || null;
  const nomes = new Map(mjs.map((m) => [m.id, nomeEtapaC(m)]));
  return `${cabForm('curral')}
    <div class="bloco curral-cab"><div><p class="curral-t">${esc(tituloGrupo(g))}</p>
      <p class="curral-s">${esc(faz(r.f).codigo)} · previsto para ${esc(dt(r.prev))}</p></div>
      <button class="link" data-acao="c-trocar">trocar</button></div>
    ${avisoCopiaVelha()}
    ${hojeG ? `<div class="achado aviso-t curral-outro-dia"><p>⚠️ Este grupo é de ${esc(dtc(r.prev))} (${esc(relativo(r.prev))}), não é o manejo de hoje. Hoje: <b>${esc(tituloGrupo(hojeG))}</b> (${esc(hojeG.mjs.map(nomeEtapaC).join(', '))}).</p>
      ${itens.length ? '<p>Para ir para o de hoje, toque em “trocar”.</p>' : `<button class="btn sec" data-acao="c-grupo" data-valor="${esc(hojeG.k)}">Abrir o manejo de hoje</button>`}</div>` : ''}
    ${novas.length ? `<p class="achado aviso-t">⚠️ Chegou etapa nova para este manejo: ${esc(novas.map((id) => nomeEtapaC(S.idx.manejos.get(id))).join(', '))}. Como já tem animal na lista, ela não entra nesta sessão: continua prevista (lance numa sessão depois desta).</p>` : ''}
    ${campoData(r)}
    ${longe ? `<p class="achado aviso-t">⚠️ Previsto para ${esc(dtc(r.prev))}; você está lançando em ${esc(dtc(r.data))}. Confere a data.</p>` : ''}
    <div class="campo"><span>Etapas desta sessão${itens.length ? ' (travadas: já tem animal na lista)' : ''}</span><div class="chips quebra">
      ${mjs.map((m) => `<button class="chip" data-acao="c-sessao" data-valor="${m.id}" aria-pressed="${r.on.includes(m.id)}" ${itens.length ? 'disabled' : ''}>${esc(nomes.get(m.id))}</button>`).join('')}
      <button class="chip" data-acao="c-pesar" aria-pressed="${!!r.pesar}">${I.balanca}Pesar também</button></div>
      ${fora.length ? `<p class="nota aviso-t">Fora desta sessão (continua prevista): ${esc(fora.map(nomeEtapaC).join(', '))}</p>` : ''}</div>
    ${campoIA(r)}
    ${campoECG(r)}
    <div class="curral-conta"><span><b>${itens.length}</b> ${itens.length === 1 ? 'passou' : 'passaram'}</span>
      <span>faltam <b>${faltam.length}</b>${faltam.length ? ` <button class="link" data-acao="c-faltam">${r.verFaltam ? 'esconder' : 'ver'}</button>` : ''}</span></div>
    ${r.verFaltam && faltam.length ? `<p class="nota">${esc(faltam.map((a) => a.n).join(', '))}</p>` : ''}
    <label class="campo"><span>Número do animal</span><input id="c-num" class="num-grande" inputmode="numeric" autocomplete="off" autocapitalize="characters"
      spellcheck="false" enterkeyhint="${r.pesar ? 'next' : 'done'}" value="${esc(r.num || '')}" placeholder="brinco"></label>
    <div id="c-cartao">${cartaoCurral(r)}</div>
    ${itens.length ? `<div class="bloco"><h2 class="h2">${I.ok}Passaram (${itens.length})</h2><div class="lista">${itens.slice().reverse().map((x) => {
      const a = S.idx.porId.get(x.a);
      const nao = (x.n || []).map((id) => nomes.get(id)).filter(Boolean);
      return `<div class="item item-fixo"><span><span class="item-t">${esc(a ? a.n : '?')} · ${x.m.length} de ${r.on.length} etapas${x.kg ? ` · ${esc(kg(x.kg))}` : ''}</span>
        <span class="item-m${nao.length || x.aviso ? ' aviso-t' : ''}">${esc([nao.length ? `⚠️ não fez: ${nao.join(', ')}` : null, x.aviso ? `⚠️ ${x.aviso}` : null,
          x.ia ? textoIA(x.ia) : null, x.ecg ? textoECG(x.ecg) : null, x.obs].filter(Boolean).join(' · ') || (a ? resumo(a) : ''))}</span></span>
        ${r.editando === x.a ? '<span class="acoes-item"><b class="aviso-t">✏️ corrigindo</b></span>'
          : `<span class="acoes-item"><button class="link" data-acao="c-corrigir" data-valor="${x.a}">corrigir</button>
        <button class="link perigo-t" data-acao="c-tirar" data-valor="${x.a}">tirar</button></span>`}</div>`; }).join('')}</div></div>` : ''}
    <button class="btn" data-acao="l-revisar" ${itens.length ? '' : 'disabled'}>Terminar e revisar</button>`;
};

// o cartão do animal que acabou de ser digitado (redesenhado a cada número, sem fechar o teclado)
function cartaoCurral(r) {
  if (!r.num) return '<p class="achado">Digite o número e toque em <b>Pronto</b>. Os que já passaram ficam na lista abaixo.</p>';
  const a = acharAnimal(r.num);
  if (!a) return '<p class="achado nao">Não achei esse número no rebanho.</p>';
  if (a.f !== r.f) return `<p class="achado nao">A ${esc(a.n)} é da ${esc(faz(a.f).codigo)}. Este manejo é da ${esc(faz(r.f).codigo)}.</p>`;
  const corrigindo = r.editando === a.id && (r.itens || []).some((x) => x.a === a.id);
  if (!corrigindo && (r.itens || []).some((x) => x.a === a.id)) {
    return `<p class="achado aviso-t">A ${esc(a.n)} já passou nesta sessão. <button class="link" data-acao="c-corrigir" data-valor="${a.id}">corrigir</button></p>`;
  }
  if (naFila(a.id, r)) return `<p class="achado aviso-t">A ${esc(a.n)} já foi lançada numa sessão que está esperando envio.</p>`;
  if (!noProtocolo(a, r)) return `<p class="achado nao">A ${esc(a.n)} não está neste protocolo. Para pôr no protocolo, use Manejo › D0 da IATF.</p>`;
  const st = linhasDo(a, r);
  const abertas = r.on.filter((id) => st.get(id) !== 'aplicado');
  if (!abertas.length && !r.pesar) return `<p class="achado aviso-t">A ${esc(a.n)} já tem essas etapas lançadas.</p>`;
  const sel = r.sel && r.sel.a === a.id ? r.sel.m : padraoDo(a, r);
  const chips = r.on.map((id) => {
    const m = S.idx.manejos.get(id);
    const s = st.get(id);
    if (s === 'aplicado') return `<span class="chip feita">✓ ${esc(nomeEtapaC(m))} · já lançada</span>`;
    const extra = !s ? ' · não estava marcada' : s === 'nao_aplicado' ? ' · não feita antes' : '';
    return `<button class="chip cetapa" data-acao="c-etapa" data-valor="${id}" aria-pressed="${sel.includes(id)}">${esc(nomeEtapaC(m))}${esc(extra)}</button>`;
  }).join('');
  const nSel = sel.filter((id) => abertas.includes(id)).length;
  return `<div class="bloco curral-animal">
    ${corrigindo ? `<p class="achado aviso-t">✏️ Corrigindo a ${esc(a.n)}. Mude o que precisar e toque em <b>Pronto</b>. Se desistir, ela continua na lista como estava.</p>` : ''}
    <p class="achado sim"><b>${esc(a.n)}</b> · ${esc(resumo(a))}</p>
    <div class="chips quebra">${chips}</div>
    <p class="nota">${nSel === abertas.length ? 'Todas as etapas feitas. Se alguma não foi feita, toque nela para desmarcar.' : `⚠️ ${abertas.length - nSel} etapa(s) desmarcada(s): vai como não feita.`}</p>
    ${idIA(r) && sel.includes(idIA(r)) && abertas.includes(idIA(r)) ? camposIAVaca(r, corrigindo) : ''}
    ${idECG(r) && sel.includes(idECG(r)) && abertas.includes(idECG(r)) ? camposECGVaca(r, a, corrigindo) : ''}
    ${r.pesar ? `<label class="campo"><span>Peso (kg)</span><input id="c-kg" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(r.kgTxt || '')}" placeholder="kg"></label>` : ''}
    <label class="campo"><span>Observação</span><input id="c-obs" autocomplete="off" enterkeyhint="done" value="${esc(r.obsTxt || '')}" placeholder="opcional (ex.: perdeu o implante)"></label>
    <button class="btn" data-acao="c-add">${I.ok}${corrigindo ? 'Pronto · guardar a correção' : 'Pronto · próximo'}</button></div>`;
}

MONTAR.curral = function (r) {
  const mjs = r.on.map((id) => S.idx.manejos.get(id)).filter(Boolean);
  const itens = (r.itens || []).map((x) => ({ ...x, m: x.m.filter((id) => r.on.includes(id)), n: (x.n || []).filter((id) => r.on.includes(id)) }));
  const titulo = tituloGrupo({ prot: r.prot, lote: r.lote, prev: r.prev });
  const num = (id) => (S.idx.porId.get(id) || {}).n || '?';
  const linhas = [`${titulo} · ${faz(r.f).codigo} · ${dt(r.data)}`];
  for (const m of mjs) {
    const c = itens.filter((x) => x.m.includes(m.id)).length;
    // eCG: o total aqui; embaixo, quantos de cada produto
    linhas.push(`${m.etapa === 'eCG' ? 'eCG no total' : nomeEtapaC(m)}: ${c} ${c === 1 ? 'animal' : 'animais'}`);
  }
  // eCG (2.22): quantos de cada produto, com a dose; lista de quem tomou o que não é o do manejo; dose mudada à mão
  const idE = idECG(r);
  if (idE) {
    const mE = S.idx.manejos.get(idE) || {};
    const doManejo = String(mE.prod || 'eCG').toUpperCase();
    const porP = new Map();
    for (const x of itens.filter((y) => y.m.includes(idE))) {
      const k = x.ecg ? x.ecg.p : doManejo;
      const g = porP.get(k) || { n: 0, doses: new Map(), nums: [] };
      g.n++; g.nums.push(num(x.a));
      const d = x.ecg ? x.ecg.d : 'dose do manejo';
      g.doses.set(d, (g.doses.get(d) || 0) + 1);
      porP.set(k, g);
    }
    const ani = (n) => `${n} ${n === 1 ? 'animal' : 'animais'}`;
    for (const [k, g] of [...porP].sort((x, y) => (x[0] === doManejo ? -1 : y[0] === doManejo ? 1 : x[0].localeCompare(y[0])))) {
      linhas.push(`eCG ${k}: ${ani(g.n)} (${g.doses.size === 1 ? [...g.doses.keys()][0] : [...g.doses].map(([d, n]) => `${d}: ${n}`).join(' · ')})`);
      if (k !== doManejo) linhas.push(`${k}: ${g.nums.join(', ')}`);
    }
    const mao = itens.filter((x) => x.ecg && x.m.includes(idE) && x.ecg.d !== `${doseECG(r, S.idx.porId.get(x.a), x.ecg.p)} ml`);
    if (mao.length) linhas.push(`⚠️ Dose mudada à mão: ${mao.map((x) => `${num(x.a)} (${x.ecg.p} ${x.ecg.d})`).join(', ')}`);
  }
  const comIA = itens.filter((x) => x.ia && x.m.includes(idIA(r)));
  if (comIA.length) {
    const porSem = new Map(), porIns = new Map();
    for (const x of comIA) { porSem.set(x.ia.sem, (porSem.get(x.ia.sem) || 0) + 1); const k = x.ia.ins || 'não informado'; porIns.set(k, (porIns.get(k) || 0) + 1); }
    for (const [k, n] of porSem) linhas.push(`Sêmen ${k}: ${n} ${n === 1 ? 'vaca' : 'vacas'}`);
    // partida, cio e GnRH (034)
    const vc = (n) => `${n} ${n === 1 ? 'vaca' : 'vacas'}`;
    const porPar = new Map();
    for (const x of comIA) if (x.ia.par) porPar.set(x.ia.par, (porPar.get(x.ia.par) || 0) + 1);
    if (porPar.size) linhas.push(`Partida: ${[...porPar].map(([k, n]) => `${k} (${vc(n)})`).join(', ')}`);
    const semPar = comIA.filter((x) => !x.ia.par).length;
    if (semPar) linhas.push(`⚠️ Sem partida anotada: ${vc(semPar)}`);
    const cioS = comIA.filter((x) => x.ia.cio === true).length, cioN = comIA.filter((x) => x.ia.cio === false).length;
    if (cioS || cioN) linhas.push(`Deu cio: ${cioS} sim · ${cioN} não`);
    const gn = comIA.filter((x) => x.ia.gnrh === true).length;
    const foraRegra = comIA.filter((x) => typeof x.ia.cio === 'boolean' && x.ia.gnrh === x.ia.cio);
    linhas.push(`GnRH: ${vc(gn)}${gn ? " (o custo entra sozinho)" : ""}`);
    if (foraRegra.length) linhas.push(`⚠️ GnRH trocado à mão: ${foraRegra.map((x) => `${num(x.a)} (${x.ia.cio ? 'deu cio e tomou GnRH' : 'sem cio e sem GnRH'})`).join(', ')}`);
    linhas.push(`Inseminador: ${[...porIns].map(([k, n]) => (porIns.size > 1 ? `${k} (${n})` : k)).join(', ')}`);
    if (porIns.has('não informado')) linhas.push('⚠️ Inseminador não informado: o resultado por inseminador fica sem essas.');
  }
  for (const x of itens) {
    const nao = x.n.map((id) => nomeEtapaC(S.idx.manejos.get(id)));
    if (nao.length || x.obs) linhas.push(`${num(x.a)}: ${[nao.length ? `não fez ${nao.join(', ')}` : null, x.obs].filter(Boolean).join(' · ')}`);
  }
  const pes = itens.filter((x) => x.kg);
  if (pes.length) {
    const soma = pes.reduce((t, x) => t + x.kg, 0);
    linhas.push(`Pesados: ${pes.length} · média ${kg(Math.round(soma / pes.length))}`);
    for (const x of pes) if (x.aviso) linhas.push(`${num(x.a)}: ${kg(x.kg)} ⚠️ ${x.aviso}`);
  }
  const fora = r.mjs.map((id) => S.idx.manejos.get(id)).filter((m) => m && !r.on.includes(m.id) && m.st === 'previsto');
  if (fora.length) linhas.push(`⚠️ Fora desta sessão (continua prevista): ${fora.map(nomeEtapaC).join(', ')}`);
  const faltam = faltamCurral(r);
  if (faltam.length) linhas.push(`Não passaram (${faltam.length}): ${faltam.map((a) => a.n).join(', ')}. Ficam como previstas.`);
  if (r.prev && Math.abs(diasEntre(r.prev, r.data)) > 2) linhas.push(`⚠️ Previsto para ${dtc(r.prev)}, lançado em ${dtc(r.data)}.`);
  return {
    dados: { data: r.data, manejos: r.on, itens: itens.map((x) => ({ a: x.a, m: x.m, n: x.n, ...(x.kg ? { kg: x.kg } : {}), ...(x.obs ? { obs: x.obs } : {}),
      ...(x.ia && x.m.includes(idIA(r)) ? { ia: x.ia } : {}), ...(x.ecg && x.m.includes(idECG(r)) ? { ecg: x.ecg } : {}) })) },
    resumo: `Curral ${dtc(r.data)}: ${titulo} · ${itens.length} ${itens.length === 1 ? 'animal' : 'animais'}`,
    linhas,
    total: `${itens.length} ${itens.length === 1 ? 'animal passou' : 'animais passaram'}${faltam.length ? ` · ${faltam.length} não passaram` : ''}`,
  };
};

// ------------------------------------------------------------------ toques, digitação e Enter do modo Curral
function curralPorNaLista(r) {
  const a = acharAnimal(r.num || '');
  const corrigindo = a && r.editando === a.id;
  if (!a || a.f !== r.f || (!corrigindo && (r.itens || []).some((x) => x.a === a.id)) || naFila(a.id, r) || !noProtocolo(a, r)) {
    avisar(a ? 'Esse animal não pode entrar. Veja o aviso embaixo do número.' : 'Não achei esse número no rebanho.');
    return false;
  }
  const st = linhasDo(a, r);
  const sel = r.sel && r.sel.a === a.id ? r.sel.m : padraoDo(a, r);
  const m = sel.filter((id) => r.on.includes(id) && st.get(id) !== 'aplicado');
  const n = r.on.filter((id) => st.get(id) === 'previsto' && !sel.includes(id));
  let pkg = null;
  if (r.pesar && (r.kgTxt || '').trim()) {
    pkg = lerNum(r.kgTxt);
    if (pkg === null || pkg < 10 || pkg > 1500) { avisar('Peso fora do normal. Confere.'); return false; }
    pkg = Math.round(pkg * 10) / 10;
  }
  if (!m.length && !n.length && !pkg) { avisar('Nada para lançar nesse animal.'); return false; }
  let ia = null;
  if (idIA(r) && m.includes(idIA(r))) {
    const sem = String(r.semA != null ? r.semA : r.semS || '').trim().toUpperCase();
    if (!sem) { avisar('Falta o sêmen (ou o touro). Escreva lá em cima, em Inseminação, ou no cartão da vaca.'); return false; }
    if (typeof r.cioA !== 'boolean') { avisar(`Falta dizer se a ${a.n} deu cio (Sim ou Não).`); return false; }
    const par = String(corrigindo ? (r.parA || '') : (r.parS || '')).trim().toUpperCase();
    ia = { sem, ...((r.insS || '').trim() ? { ins: r.insS.trim() } : {}), ...(par ? { par } : {}), cio: r.cioA,
      gnrh: typeof r.gnrhA === 'boolean' ? r.gnrhA : !r.cioA };
  }
  let ecg = null;
  if (idECG(r) && m.includes(idECG(r))) {
    const p = corrigindo && r.ecgA ? r.ecgA : ecgSessao(r);
    const txt = r.ecgDose != null ? r.ecgDose : doseECG(r, a, p);
    const dz = lerNum(txt);
    if (!p) { avisar('Falta escolher o eCG.'); return false; }
    if (dz === null || dz <= 0 || dz > 10) { avisar(`Dose do ${p} fora do normal (${String(txt).trim() || 'vazia'}). Confere.`); return false; }
    ecg = { p, d: mlBR(dz) };
  }
  const novo = { a: a.id, m, n, ...(pkg ? { kg: pkg, aviso: avisoPeso(a, pkg, r.data) } : {}), ...((r.obsTxt || '').trim() ? { obs: r.obsTxt.trim() } : {}), ...(ia ? { ia } : {}), ...(ecg ? { ecg } : {}) };
  r.itens = corrigindo ? r.itens.map((x) => (x.a === a.id ? novo : x)) : [...(r.itens || []), novo];
  r.num = ''; r.kgTxt = ''; r.obsTxt = ''; r.sel = null; r.editando = null; delete r.semA; delete r.parA; r.cioA = null; r.gnrhA = null;
  r.ecgDose = null; delete r.ecgA;
  return true;
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-acao^="c-"]');
  if (!b || tipoAtual() !== 'curral') return;
  const acao = b.dataset.acao, v = b.dataset.valor;
  if (acao === 'c-grupo') {
    const g = gruposCurral().find((x) => x.k === v);
    if (!g) return;
    return mexer((r) => {
      Object.assign(r, { g: g.k, f: g.f, prot: g.prot, lote: g.lote, prev: g.prev, mjs: g.mjs.map((m) => m.id), on: g.mjs.map((m) => m.id),
        itens: [], num: '', sel: null, kgTxt: '', obsTxt: '', verFaltam: false, avisoNovas: [] });
      if (g.mjs.some((m) => m.etapa === 'inseminacao')) { r.semS = semPadrao(); r.insS = insPadrao(); r.parS = parPadrao(); r.cioA = null; r.gnrhA = null; }
      r.ecgS = null; r.ecgDose = null; delete r.ecgA;   // eCG: começa pelo produto do manejo (FOLI-REC)
      if (Math.abs(diasEntre(g.prev, hojeISO())) <= 2 && g.prev <= hojeISO()) r.data = g.prev;
      window.scrollTo(0, 0);
    });
  }
  if (acao === 'c-d0') {
    const p = S.idx.prot.get(Number(v));
    if (!p) return;
    const z = rasc('d0');
    if (!(z.ok && (z.itens || []).length)) {   // D0 começado com animal na lista fica como está
      Object.assign(z, { ok: false, f: p.f, data: hojeISO(), itens: [], num: '' });
      escolherProtD0(z, p.id);
      guardarRasc('d0', z);
    }
    location.hash = '#lancar/d0';
    return;
  }
  if (acao === 'c-trocar') {
    const r = rasc('curral');
    if ((r.itens || []).length) {
      abrirJanela(`<h2>Trocar de manejo?</h2><p>${r.itens.length} animal(is) já passaram nesta sessão. Se trocar, essa lista é apagada do celular (nada foi enviado ainda).</p>
        <button class="btn perigo" data-acao="c-trocar-sim">Sim, trocar</button>`);
      return;
    }
  }
  if (acao === 'c-trocar' || acao === 'c-trocar-sim') { $('.fundo')?.remove(); return mexer((r) => { r.mjs = null; r.itens = []; r.num = ''; r.sel = null; r.editando = null; }); }
  if (acao === 'c-sessao') return mexer((r) => {
    if ((r.itens || []).length) return;
    const id = Number(v);
    r.on = r.on.includes(id) ? r.on.filter((x) => x !== id) : r.mjs.filter((x) => x === id || r.on.includes(x));
    if (!r.on.length) { r.on = [id]; avisar('A sessão precisa de pelo menos uma etapa.'); }
    r.sel = null;
  });
  if (acao === 'c-pesar') return mexer((r) => { r.pesar = !r.pesar; });
  if (acao === 'c-faltam') return mexer((r) => { r.verFaltam = !r.verFaltam; });
  if (acao === 'c-etapa') return mexer((r) => {
    const a = acharAnimal(r.num || '');
    if (!a) return;
    const id = Number(v);
    const sel = r.sel && r.sel.a === a.id ? r.sel.m : padraoDo(a, r);
    r.sel = { a: a.id, m: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id] };
  });
  if (acao === 'c-ins-op') return mexer((r) => { r.insS = v; });
  // eCG: em cima vale para os próximos; no cartão também (na correção, só para o animal); trocar o produto volta a dose do cadastro
  if (acao === 'c-ecg-s') return mexer((r) => { r.ecgS = v; if (r.editando == null) r.ecgDose = null; });
  if (acao === 'c-ecg-op') return mexer((r) => { if (r.editando != null) r.ecgA = v; else r.ecgS = v; r.ecgDose = null; });
  // cio: o GnRH vem marcado pela regra (sem cio → GnRH sim; com cio → não); GnRH: troca à mão
  if (acao === 'c-cio') return mexer((r) => { r.cioA = v === 'sim'; r.gnrhA = !r.cioA; });
  if (acao === 'c-gnrh') return mexer((r) => { r.gnrhA = v === 'sim'; });
  if (acao === 'c-add') {
    let ok = false;
    mexer((r) => { ok = curralPorNaLista(r); });
    if (ok) setTimeout(() => $('#c-num')?.focus(), 30);
    return;
  }
  // trava (pedido do produtor, 25/11): "tirar" e "corrigir" só depois de confirmar, para um toque errado não mexer na lista
  if (acao === 'c-tirar' || acao === 'c-corrigir') {
    const a = S.idx.porId.get(Number(v));
    if (!a) return;
    const tirar = acao === 'c-tirar';
    abrirJanela(tirar
      ? `<h2>Tirar a ${esc(a.n)} da lista?</h2><p>Ela ainda não foi enviada. Se tirar, o que foi marcado nela nesta sessão sai do celular e ela volta para "faltam".</p>
        <button class="btn perigo" data-acao="c-tirar-sim" data-valor="${a.id}">Sim, tirar a ${esc(a.n)}</button>`
      : `<h2>Corrigir a ${esc(a.n)}?</h2><p>Ela continua na lista como está. Lá em cima você muda o que precisar e toca em <b>Pronto</b>: só então a correção vale.</p>
        <button class="btn" data-acao="c-corrigir-sim" data-valor="${a.id}">Sim, corrigir a ${esc(a.n)}</button>`, 'Não, manter como está');
    return;
  }
  if (acao === 'c-tirar-sim') {
    $('.fundo')?.remove();
    return mexer((r) => {
      r.itens = (r.itens || []).filter((x) => x.a !== Number(v));
      if (r.editando === Number(v)) { r.editando = null; r.num = ''; r.sel = null; r.kgTxt = ''; r.obsTxt = ''; delete r.semA; delete r.parA; r.cioA = null; r.gnrhA = null; r.ecgDose = null; delete r.ecgA; }
    });
  }
  if (acao === 'c-corrigir-sim') {
    $('.fundo')?.remove();
    mexer((r) => {
      const x = (r.itens || []).find((y) => y.a === Number(v));
      const a = S.idx.porId.get(Number(v));
      if (!x || !a) return;
      // o animal fica na lista; o cartão abre com o que estava marcado (as não feitas ficam desmarcadas)
      r.editando = a.id;
      r.num = a.n; r.sel = { a: a.id, m: x.m }; r.kgTxt = x.kg ? String(x.kg).replace('.', ',') : ''; r.obsTxt = x.obs || '';
      if (x.ia) r.semA = x.ia.sem; else delete r.semA;
      r.parA = x.ia && x.ia.par ? x.ia.par : '';
      r.cioA = x.ia && typeof x.ia.cio === 'boolean' ? x.ia.cio : null;
      r.gnrhA = x.ia && typeof x.ia.gnrh === 'boolean' ? x.ia.gnrh : null;
      if (x.ecg) { r.ecgA = x.ecg.p; r.ecgDose = x.ecg.d.replace(/\s*ml$/i, ''); } else { delete r.ecgA; r.ecgDose = null; }
      if (x.kg) r.pesar = true;
    });
    setTimeout(() => { $('#c-num')?.scrollIntoView({ block: 'center' }); }, 30);
  }
});

document.addEventListener('input', (ev) => {
  const el = ev.target;
  if (!el.id || !el.id.startsWith('c-') || tipoAtual() !== 'curral') return;
  mexer((r) => {
    if (el.id === 'c-num') {
      r.num = el.value; r.sel = null; delete r.semA;
      if (r.editando == null) { r.cioA = null; r.gnrhA = null; r.ecgDose = null; }
    }
    if (el.id === 'c-ecg-dose') r.ecgDose = el.value;
    if (el.id === 'c-par-s') r.parS = el.value;
    // partida no cartão: vale para as próximas (na correção, só para esta vaca)
    if (el.id === 'c-par') { if (r.editando != null) r.parA = el.value; else r.parS = el.value; }
    if (el.id === 'c-sem-s') r.semS = el.value;
    if (el.id === 'c-ins-s') r.insS = el.value;
    if (el.id === 'c-sem') r.semA = el.value;
    if (el.id === 'c-kg') r.kgTxt = el.value;
    if (el.id === 'c-obs') r.obsTxt = el.value;
  }, false);
  if (el.id === 'c-num') $('#c-cartao').innerHTML = cartaoCurral(rasc('curral'));
});

document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || !ev.target.id || !ev.target.id.startsWith('c-') || tipoAtual() !== 'curral') return;
  ev.preventDefault();
  if (ev.target.id === 'c-sem-s') { $('#c-par-s')?.focus(); return; }
  if (ev.target.id === 'c-par-s') { $('#c-ins-s')?.focus(); return; }
  if (ev.target.id === 'c-par') { ev.target.blur(); return; }
  if (ev.target.id === 'c-ins-s') { ev.target.blur(); return; }
  const r = rasc('curral');
  if (ev.target.id === 'c-num' && r.pesar && $('#c-kg')) { $('#c-kg').focus(); return; }
  const add = $('[data-acao="c-add"]');
  if (add) add.click(); else avisar(r.num ? 'Esse animal não pode entrar. Veja o aviso embaixo do número.' : 'Digite o número do animal.');
});
