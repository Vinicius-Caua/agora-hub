/*
 * Uso da IA (feira `ia`, ID IA-USO) e o selo do topo (IA-HOJE): pedidos, tokens, custo estimado e
 * recusas por cota do Gemini. Puros: recebem o resumo de /api/ia/uso (domain/ia-usage.js no servidor).
 * O Ágora só vê o que ele mesmo pediu; a cota do Google é do projeto e soma os outros apps do Vinicius.
 */
import { hhmm } from '../core/format.js';
import { esc, safeHref, when } from '../core/html.js';

const USAGE_URL = 'https://aistudio.google.com/usage';
const LIMITS_URL = 'https://aistudio.google.com/rate-limit';
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const int = new Intl.NumberFormat('pt-BR');
const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const TIPOS = { licao: 'lições', curadoria: 'curadoria', descoberta: 'descoberta', outro: 'outros' };

export const tokens = (v) => compact.format(v || 0);
export const money = (v) => (v === null || v === undefined ? '—' : usd.format(v));
const dayLabel = (dia) => dia.split('-').reverse().slice(0, 2).join('/');
const link = (url, text) => `<a href="${esc(safeHref(url))}" target="_blank" rel="noopener">${esc(text)}</a>`;

/** Nível mais grave dos alertas: '' | 'aviso' | 'erro'. */
export function alertLevel(uso) {
  const levels = (uso?.alertas || []).map((a) => a.nivel);
  if (levels.includes('erro')) return 'erro';
  return levels.includes('aviso') ? 'aviso' : '';
}

const ROLE_NAMES = { principal: 'Lições e fontes', reserva: 'Reserva', leve: 'Curadoria' };
const LEVEL = {
  ok: { icon: '✓', label: 'com folga' },
  aviso: { icon: '⚠', label: 'perto do limite' },
  esgotado: { icon: '✕', label: 'esgotado' },
};

/** Papéis de cada modelo que o `ia` usa: { 'gemini-3.5-flash-lite': ['Reserva', 'Curadoria'] }. */
function rolesOf(status) {
  const roles = {};
  for (const [role, modelo] of Object.entries(status?.modelos || {})) {
    if (modelo) (roles[modelo] ||= []).push(ROLE_NAMES[role] || role);
  }
  return roles;
}

/** Cota que importa: os modelos que o `ia` usa (na ordem principal, reserva, leve) e os que tiveram uso hoje. */
export function quotaList(uso) {
  const roles = rolesOf(uso?.status);
  const order = Object.keys(roles);
  const rows = (uso?.cota || []).filter((q) => roles[q.modelo] || q.usados > 0);
  const rank = (q) => (order.includes(q.modelo) ? order.indexOf(q.modelo) : order.length);
  return rows.sort((a, b) => rank(a) - rank(b)).map((q) => ({ ...q, papeis: roles[q.modelo] || ['Fora do uso atual'] }));
}

/** Selo do topo: quanto resta hoje no modelo principal (barrinha), colorido pelo alerta mais grave. */
export function AiUsageChip(uso) {
  if (!uso || uso.erro) return '';
  if (uso.status && !uso.status.pronto) return '<span class="ia-chip-dot"></span>IA desligada';
  const [main] = quotaList(uso);
  if (main?.limite) return `<span class="ia-chip-dot"></span>IA: restam ${int.format(main.restam)} de ${int.format(main.limite)} hoje<span class="ia-chip-bar ${esc(main.nivel)}"><i style="width:${main.pct}%"></i></span>`;
  const t = uso.hoje?.total || {};
  return `<span class="ia-chip-dot"></span>IA hoje: ${int.format(t.pedidos || 0)} ${t.pedidos === 1 ? 'pedido' : 'pedidos'} · ${tokens(t.tokens)} tokens`;
}

function QuotaRow(q, reset) {
  const lvl = LEVEL[q.nivel] || LEVEL.ok;
  const name = `<span class="ia-q-name"><b>${esc(q.papeis.join(' e '))}</b><code>${esc(q.modelo)}</code></span>`;
  if (!q.limite) {
    return `<li class="ia-q"><div class="ia-q-head">${name}<span class="ia-q-left"><b class="ia-q-big">${int.format(q.usados)}</b> usados hoje</span></div>
      <p class="ia-sub">Sem limite cadastrado em <code>config/ia.json</code>.</p></li>`;
  }
  const detail = `${int.format(q.usados)} de ${int.format(q.limite)} pedidos usados hoje (${q.pct}%)`;
  const left = q.restam ? `<b class="ia-q-big">${int.format(q.restam)}</b> ${q.restam === 1 ? 'restante' : 'restantes'}` : `<b class="ia-q-big">0</b> até ${esc(hhmm(reset))}`;
  return `<li class="ia-q ${esc(q.nivel)}">
    <div class="ia-q-head">${name}<span class="ia-q-left">${left}</span></div>
    <div class="ia-meter" role="meter" aria-valuemin="0" aria-valuemax="${q.limite}" aria-valuenow="${q.usados}" aria-label="${esc(`${q.modelo}: ${detail}`)}" title="${esc(detail)}"><i style="width:${q.pct}%"></i></div>
    <div class="ia-q-foot"><span class="ia-q-status">${lvl.icon} ${lvl.label}</span><span>${detail}${q.limiteMinuto ? ` · até ${int.format(q.limiteMinuto)} por minuto` : ''}</span></div>
  </li>`;
}

function Quota(uso) {
  const list = quotaList(uso);
  if (!list.length) return '';
  return `<section class="ia-block">
    <h3>Cota de hoje <span class="uid">IA-COTA</span></h3>
    <p class="ia-hint">Pedidos por dia de cada modelo no seu plano. Zera às ${esc(hhmm(uso.hoje.reiniciaEm))}. Pedido que dá erro também conta.</p>
    <ul class="ia-quota">${list.map((q) => QuotaRow(q, uso.hoje.reiniciaEm)).join('')}</ul>
  </section>`;
}

function Bar(used, max) {
  if (!max) return '';
  const pct = Math.min(100, Math.round((used / max) * 100));
  const level = pct >= 100 ? 'erro' : pct >= 80 ? 'aviso' : '';
  return `<span class="ia-bar ${level}" title="${pct}%"><i style="width:${pct}%"></i></span>`;
}

const Alert = (a) => `<li class="ia-alert ${esc(a.nivel)}">${when(a.em, () => `<b>${esc(hhmm(a.em))}</b> `)}${esc(a.texto)}</li>`;

const byTipo = (porTipo = {}) =>
  Object.entries(porTipo)
    .map(([k, v]) => `${int.format(v)} ${esc(TIPOS[k] || k)}`)
    .join(', ');

function ModelRow(m) {
  return `<tr>
    <td><code>${esc(m.modelo)}</code><div class="ia-sub">${byTipo(m.porTipo)}</div></td>
    <td>${int.format(m.usados)}${m.limite ? ` de ${int.format(m.limite)}` : ''}${Bar(m.usados, m.limite)}${when(m.erros, () => `<div class="ia-sub">${int.format(m.erros)} com erro${m.cota ? `, ${int.format(m.cota)} por cota` : ''}</div>`)}</td>
    <td>${tokens(m.entrada + m.ferramenta)}${when(m.ferramenta, () => `<div class="ia-sub">${tokens(m.ferramenta)} lendo links</div>`)}</td>
    <td>${tokens(m.saida + m.pensamento)}${when(m.pensamento, () => `<div class="ia-sub">${tokens(m.pensamento)} raciocínio</div>`)}</td>
    <td>${int.format(m.buscas)}</td>
    <td>${money(m.custo)}</td>
  </tr>`;
}

function Today({ hoje, plano }) {
  const rows = hoje.modelos;
  return `<section class="ia-block">
    <h3>Tokens e custo de hoje <span class="uid">IA-HOJE</span></h3>
    <p class="ia-hint">Dia do Pacífico, como a cota do Google: zera às ${esc(hhmm(hoje.reiniciaEm))} (seu horário).${plano === 'gratuito' ? ' No plano gratuito o custo é o que seria cobrado no pago; você não paga nada.' : ''}</p>
    ${
      rows.length
        ? `<div class="bib-table"><table>
      <thead><tr><th>Modelo</th><th>Pedidos</th><th>Entrada</th><th>Saída</th><th>Buscas</th><th>Custo</th></tr></thead>
      <tbody>${rows.map(ModelRow).join('')}</tbody>
      <tfoot><tr><td>Total</td><td>${int.format(hoje.total.pedidos)}</td><td>${tokens(hoje.total.entrada)}</td><td>${tokens(hoje.total.saida)}</td><td>${int.format(hoje.total.buscas)}</td><td>${money(hoje.total.custo)}</td></tr></tfoot>
    </table></div>`
        : '<p class="ia-empty">Nenhum pedido à IA hoje.</p>'
    }
  </section>`;
}

function Month({ mes }) {
  return `<section class="ia-block">
    <h3>Mês ${esc(mes.mes.split('-').reverse().join('/'))} <span class="uid">IA-MES</span></h3>
    <dl class="ia-stats">
      <div><dt>Pedidos</dt><dd>${int.format(mes.pedidos)}</dd></div>
      <div><dt>Tokens</dt><dd>${tokens(mes.tokens)}</dd></div>
      <div><dt>Custo dos tokens</dt><dd>${money(mes.custoTokens)}</dd></div>
      <div><dt>Buscas Google</dt><dd>${int.format(mes.buscas)}${mes.buscasGratis ? ` de ${int.format(mes.buscasGratis)} grátis` : ''}</dd></div>
      <div><dt>Custo das buscas</dt><dd>${money(mes.custoBuscas)}</dd></div>
      <div><dt>Total</dt><dd><b>${money(mes.custo)}</b>${when(mes.orcamento, () => ` de ${money(mes.orcamento)}${Bar(mes.custo, mes.orcamento)}`)}</dd></div>
    </dl>
  </section>`;
}

function Days({ dias }) {
  if (!dias.length) return '';
  const max = Math.max(...dias.map((d) => d.tokens), 1);
  return `<section class="ia-block">
    <h3>Últimos dias <span class="uid">IA-DIAS</span></h3>
    <div class="bib-table"><table>
      <thead><tr><th>Dia</th><th>Pedidos</th><th>Tokens</th><th>Custo</th></tr></thead>
      <tbody>${dias
        .map(
          (d) => `<tr><td>${esc(dayLabel(d.dia))}</td><td>${int.format(d.pedidos)}${when(d.cota, () => ` <span class="ia-sub">(${int.format(d.cota)} por cota)</span>`)}</td><td><span class="ia-spark"><i style="width:${Math.round((d.tokens / max) * 100)}%"></i></span>${tokens(d.tokens)}</td><td>${money(d.custo)}</td></tr>`,
        )
        .join('')}</tbody>
    </table></div>
  </section>`;
}

function Refusals({ recusas }) {
  if (!recusas.length) return '';
  return `<section class="ia-block">
    <h3>Recusas por cota <span class="uid">IA-RECUSAS</span></h3>
    <ul class="ia-refusals">${recusas.map((r) => `<li><b>${esc(new Date(r.em).toLocaleString('pt-BR'))}</b> <code>${esc(r.modelo)}</code> ${esc(r.erro)}</li>`).join('')}</ul>
  </section>`;
}

function Footer({ precos, semPreco }) {
  return `<p class="ia-hint">
    Preços e limites em <code>config/ia.json</code>${when(precos.conferidosEm, () => `, preços conferidos em ${esc(precos.conferidosEm.split('-').reverse().join('/'))}`)}${when(precos.fonte, () => ` (${link(precos.fonte, 'tabela do Google')})`)}.
    Limites de pedidos copiados de ${link(LIMITS_URL, 'aistudio.google.com/rate-limit')} (<code>limitePedidosDia</code>); se o Google mudar, atualize lá.
    ${when(semPreco.length, () => `Sem preço cadastrado: ${semPreco.map((m) => `<code>${esc(m)}</code>`).join(', ')}.`)}
  </p>`;
}

/** Painel da feira `ia`. props: { iaUso } (null = carregando; { erro } = falhou). */
export function AiUsage({ iaUso: uso }) {
  if (!uso) return '<section class="ia-usage"><p class="ia-empty">Carregando o uso da IA…</p></section>';
  if (uso.erro) return `<section class="ia-usage"><p class="notice">Não foi possível ler o uso da IA: ${esc(uso.erro)}</p></section>`;
  const st = uso.status || {};
  return `<section class="ia-usage">
    <header class="est-head">
      <div>
        <h2>Uso da IA</h2>
        <p class="dateline"><span class="est-ia ${st.pronto ? 'on' : ''}"><i></i>${esc(st.pronto ? st.versao || 'IA pronta' : `IA desligada: ${st.motivo || '?'}`)}</span> <span class="dot-sep"></span> plano ${esc(uso.plano)}</p>
      </div>
      <span class="uid">IA-USO</span>
    </header>
    <p class="notice">Aqui entra só o que o Ágora pediu. A cota do Google é do projeto da chave e soma seus outros apps: o total de verdade está em ${link(USAGE_URL, 'aistudio.google.com/usage')}.</p>
    ${when(uso.alertas.length, () => `<ul class="ia-alerts">${uso.alertas.map(Alert).join('')}</ul>`)}
    ${Quota(uso)}
    ${Today(uso)}
    ${Month(uso)}
    ${Days(uso)}
    ${Refusals(uso)}
    ${Footer(uso)}
  </section>`;
}
