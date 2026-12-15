/*
 * Uso da IA (Gemini): soma os registros que o container `ia` devolve no cabeçalho X-IA-Uso e monta o
 * resumo do painel IA-USO (hoje, mês, últimos dias, recusas por cota e alertas). Puro: relógio e
 * configuração (preços e limites de config/ia.json) entram por parâmetro.
 *
 * O dia é o do Pacífico (America/Los_Angeles): é quando a cota diária do Gemini (RPD) volta a zero.
 * Entrada = prompt + o que as ferramentas leram (contexto de URL); saída = resposta + raciocínio
 * (o Google cobra o raciocínio como saída). Preço em US$ por 1 milhão de tokens.
 */
const TZ = 'America/Los_Angeles';
const KEEP_DAYS = 62; // o mês atual inteiro e o anterior
const KEEP_REFUSALS = 10;
const SHOW_DAYS = 14;
const TIPOS = ['licao', 'curadoria', 'descoberta'];
const MODEL_RE = /^[\w.-]{1,80}$/;
const EMPTY = Object.freeze({ pedidos: 0, erros: 0, cota: 0, entrada: 0, saida: 0, pensamento: 0, ferramenta: 0, buscas: 0, porTipo: {} });

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const intFmt = new Intl.NumberFormat('pt-BR');
const usdFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

/** 'AAAA-MM-DD' no fuso do Pacífico. */
export const pacificDay = (date) => dayFmt.format(date);

/** Próxima meia-noite do Pacífico: quando a cota diária zera. */
export function nextReset(now) {
  const [h, m, s] = timeFmt.format(now).split(':').map(Number);
  return new Date(now.getTime() + ((24 - h) * 3600 - m * 60 - s) * 1000 - (now.getTime() % 1000));
}

const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
const valid = (r) => r && typeof r.modelo === 'string' && MODEL_RE.test(r.modelo) && !Number.isNaN(Date.parse(r.em));

function addRecord(m = EMPTY, r) {
  const tipo = TIPOS.includes(r.tipo) ? r.tipo : 'outro';
  return {
    pedidos: m.pedidos + 1,
    erros: m.erros + (r.ok ? 0 : 1),
    cota: m.cota + (r.cota ? 1 : 0),
    entrada: m.entrada + n(r.entrada),
    saida: m.saida + n(r.saida),
    pensamento: m.pensamento + n(r.pensamento),
    ferramenta: m.ferramenta + n(r.ferramenta),
    buscas: m.buscas + n(r.buscas),
    porTipo: { ...m.porTipo, [tipo]: (m.porTipo?.[tipo] || 0) + 1 },
  };
}

/** Os `count` dias (AAAA-MM-DD) que terminam em `last`, do mais antigo ao mais novo (aritmética de data, sem fuso). */
export function dayRange(last, count) {
  const [y, m, d] = last.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - 1, d - (count - 1 - i))).toISOString().slice(0, 10));
}

const trimDays = (dias) => Object.fromEntries(Object.entries(dias).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, KEEP_DAYS));

/** Ledger novo com os registros somados: { dias: { dia: { modelo: totais } }, recusas: [{ em, modelo, erro }] }. */
export function addRecords(ledger, records) {
  const dias = { ...(ledger?.dias || {}) };
  let recusas = ledger?.recusas || [];
  for (const r of (Array.isArray(records) ? records : []).filter(valid)) {
    const dia = pacificDay(new Date(r.em));
    const day = { ...(dias[dia] || {}) };
    day[r.modelo] = addRecord(Object.hasOwn(day, r.modelo) ? day[r.modelo] : undefined, r);
    dias[dia] = day;
    if (r.cota) recusas = [{ em: r.em, modelo: r.modelo, erro: String(r.erro || '').slice(0, 300) }, ...recusas].slice(0, KEEP_REFUSALS);
  }
  return { dias: trimDays(dias), recusas };
}

/** Preço vigente no dia: a entrada de `precos` com o maior `desde` que já começou. */
export function priceOn(modelCfg, day) {
  const list = (modelCfg?.precos || []).filter((p) => p.desde <= day && Number.isFinite(p.entrada) && Number.isFinite(p.saida));
  return list.sort((a, b) => (a.desde < b.desde ? 1 : -1))[0] || null;
}

const tokenCost = (m, price) => (price ? ((m.entrada + m.ferramenta) * price.entrada + (m.saida + m.pensamento) * price.saida) / 1e6 : null);
const modelCfgOf = (cfg, modelo) => (Object.hasOwn(cfg.modelos || {}, modelo) ? cfg.modelos[modelo] : null);

function modelRow(cfg, dia, modelo, m) {
  const mc = modelCfgOf(cfg, modelo);
  return {
    modelo,
    ...m,
    tokens: m.entrada + m.ferramenta + m.saida + m.pensamento,
    usados: m.pedidos - m.cota, // pedido recusado por cota não conta no limite do dia
    limite: Number.isFinite(mc?.limitePedidosDia) && mc.limitePedidosDia > 0 ? mc.limitePedidosDia : null,
    custo: tokenCost(m, priceOn(mc, dia)),
  };
}

const dayRows = (ledger, cfg, dia) => Object.entries(ledger?.dias?.[dia] || {}).map(([modelo, m]) => modelRow(cfg, dia, modelo, m));
const sum = (rows, key) => rows.reduce((acc, r) => acc + (r[key] || 0), 0);

function totals(rows) {
  return {
    pedidos: sum(rows, 'pedidos'),
    erros: sum(rows, 'erros'),
    cota: sum(rows, 'cota'),
    entrada: sum(rows, 'entrada') + sum(rows, 'ferramenta'),
    saida: sum(rows, 'saida') + sum(rows, 'pensamento'),
    tokens: sum(rows, 'tokens'),
    buscas: sum(rows, 'buscas'),
    custo: sum(rows, 'custo'),
  };
}

const positive = (v) => (Number.isFinite(v) && v > 0 ? v : null);

/** Nível da cota: 'ok' abaixo de 80%, 'aviso' de 80% até antes do fim, 'esgotado' no limite. */
export const quotaLevel = (usados, limite) => {
  if (!limite) return 'ok';
  if (usados >= limite) return 'esgotado';
  return usados >= limite * 0.8 ? 'aviso' : 'ok';
};

/**
 * Cota de hoje, um item por modelo com limite em config/ia.json ou com uso hoje:
 * { modelo, usados, limite, restam, pct, limiteMinuto, nivel }. Sem limite: limite, restam e pct null.
 */
function quotaRows(cfg, hojeRows) {
  const used = Object.fromEntries(hojeRows.map((r) => [r.modelo, r.usados]));
  const names = [...new Set([...Object.keys(cfg.modelos || {}).filter((m) => positive(modelCfgOf(cfg, m)?.limitePedidosDia)), ...hojeRows.map((r) => r.modelo)])];
  return names.map((modelo) => {
    const mc = modelCfgOf(cfg, modelo);
    const limite = positive(mc?.limitePedidosDia);
    const usados = used[modelo] || 0;
    return {
      modelo,
      usados,
      limite,
      restam: limite ? Math.max(0, limite - usados) : null,
      pct: limite ? Math.min(100, Math.round((usados / limite) * 100)) : null,
      limiteMinuto: positive(mc?.limitePedidosMinuto),
      nivel: quotaLevel(usados, limite),
    };
  });
}

function limitAlerts(rows) {
  return rows
    .filter((r) => r.limite && r.usados >= r.limite * 0.8)
    .map((r) => ({
      nivel: r.usados >= r.limite ? 'erro' : 'aviso',
      texto: `${r.modelo}: ${intFmt.format(r.usados)} de ${intFmt.format(r.limite)} pedidos do dia (${Math.round((r.usados / r.limite) * 100)}%).`,
    }));
}

function budgetAlert(mes) {
  if (!mes.orcamento || mes.custo < mes.orcamento * 0.8) return [];
  const pct = Math.round((mes.custo / mes.orcamento) * 100);
  return [{ nivel: pct >= 100 ? 'erro' : 'aviso', texto: `Custo do mês em ${usdFmt.format(mes.custo)}, ${pct}% do orçamento de ${usdFmt.format(mes.orcamento)}.` }];
}

function quotaAlert(recusas, hoje) {
  const last = recusas[0];
  if (!last || pacificDay(new Date(last.em)) !== hoje) return [];
  return [{ nivel: 'erro', em: last.em, texto: `O Gemini recusou um pedido por cota (${last.modelo}). Pode ser a cota do dia, somada com seus outros projetos.` }];
}

/** Resumo do painel IA-USO. `cfg` = config/ia.json; `now` = agora. */
export function usageSummary(ledger, cfg = {}, now = new Date()) {
  const hoje = pacificDay(now);
  const mesId = hoje.slice(0, 7);
  const hojeRows = dayRows(ledger, cfg, hoje);
  const diasMes = Object.keys(ledger?.dias || {}).filter((d) => d.startsWith(mesId));
  const mesRows = diasMes.flatMap((d) => dayRows(ledger, cfg, d));
  const busca = cfg.busca || {};
  const buscasMes = sum(mesRows, 'buscas');
  const custoBuscas = (Math.max(0, buscasMes - n(busca.gratisPorMes)) * n(busca.precoPor1000)) / 1000;
  const tm = totals(mesRows);
  const orcamento = n(cfg.orcamentoMensalUsd) || null;
  const mes = { mes: mesId, ...tm, custoTokens: tm.custo, custoBuscas, custo: tm.custo + custoBuscas, buscasGratis: n(busca.gratisPorMes), orcamento };
  const recusas = ledger?.recusas || [];
  const dias = Object.keys(ledger?.dias || {})
    .sort((a, b) => (a < b ? 1 : -1))
    .slice(0, SHOW_DAYS)
    .map((dia) => ({ dia, ...totals(dayRows(ledger, cfg, dia)) }));
  const semPreco = [...new Set(mesRows.filter((r) => r.custo === null).map((r) => r.modelo))];
  return {
    plano: cfg.plano === 'pago' ? 'pago' : 'gratuito',
    hoje: { dia: hoje, reiniciaEm: nextReset(now).toISOString(), modelos: hojeRows, total: totals(hojeRows) },
    cota: quotaRows(cfg, hojeRows),
    mes,
    dias,
    // gráfico de tokens por dia: os últimos 14 dias seguidos, com zero nos dias sem uso
    serie: dayRange(hoje, SHOW_DAYS).map((dia) => ({ dia, ...totals(dayRows(ledger, cfg, dia)) })),
    recusas,
    semPreco,
    alertas: [...quotaAlert(recusas, hoje), ...limitAlerts(hojeRows), ...budgetAlert(mes)],
    precos: { conferidosEm: cfg.precosConferidosEm || null, fonte: cfg.fontePrecos || null },
  };
}
