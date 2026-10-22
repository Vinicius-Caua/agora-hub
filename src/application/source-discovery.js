import fs from 'node:fs';
import path from 'node:path';
import { hashId, normalizeLink } from '../domain/link.js';

const WEEK = 7 * 24 * 3600000;
const MAX_SUGGESTED = 30;
/** Conjuntos do catálogo (config/estudos-fontes.json): o que o Claude inventar fora deles cai no padrão. */
export const TEMAS = ['php', 'arquitetura', 'ia', 'azure', 'seguranca', 'web', 'dados', 'devops', 'carreira', 'geral'];
export const FAMILIAS = ['azure', 'comunidade', 'docs-oficiais', 'engenharia', 'ferramentas', 'gov-seguranca', 'ia', 'padroes-pesquisa', 'pt-br', 'video'];
const oneOf = (v, set, fallback) => (set.includes(v) ? v : fallback);
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isHttp = (u) => /^https?:\/\//i.test(u || '');

const PRIVATE_V4 = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
const isIpv6 = (host) => host.startsWith('[');
const hostOf = (url) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
};

/**
 * O app vai buscar a URL que o Claude sugeriu: nunca na rede local nem nos outros containers.
 * Recusa localhost, IP privado/loopback/link-local, IPv6 literal e nome sem ponto (serviço do Docker).
 */
export function isPublicHost(url, allowed = []) {
  const host = hostOf(url);
  if (allowed.includes(host)) return true;
  if (!host || !host.includes('.') || isIpv6(host)) return false;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) return false;
  return !PRIVATE_V4.some((re) => re.test(host));
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * Descobridor de fontes: o Claude propõe feeds nos temas do catálogo; o app valida cada um com o leitor
 * (precisa ler pelo menos 1 item) e guarda em fontes-sugeridas.json. Aprovar move para fontes-extras.json
 * (o catálogo do Radar já as junta); recusar remove e lembra a URL para não sugerir de novo.
 * `readSource(fonte)` é o leitor por tipo; `catalog()` as fontes atuais (com as extras).
 * `allowHosts`: exceções à regra de host público (só os testes usam, com o servidor falso em 127.0.0.1).
 * `auto` (IA_DESCOBERTA, desligada por padrão): sem ela, só o botão "Procurar fontes novas" chama o Claude.
 */
export function createSourceDiscovery({ ia, readSource, catalog, dir, auto = false, allowHosts = [], now = Date.now, log = console.log }) {
  const sugeridasFile = path.join(dir, 'fontes-sugeridas.json');
  const extrasFile = path.join(dir, 'fontes-extras.json');
  let current = null;
  fs.mkdirSync(dir, { recursive: true });

  const load = () => {
    const d = readJson(sugeridasFile, {});
    return { sugeridas: Array.isArray(d.sugeridas) ? d.sugeridas : [], recusadas: Array.isArray(d.recusadas) ? d.recusadas : [], ultimaBusca: d.ultimaBusca || null };
  };
  const save = (d) => fs.writeFileSync(sugeridasFile, JSON.stringify(d, null, 2));
  const list = () => {
    const { sugeridas, ultimaBusca } = load();
    return { sugeridas, ultimaBusca };
  };

  async function validate(raw, known) {
    const url = clip(raw?.url, 500);
    const nome = clip(raw?.nome, 120);
    if (!nome || !isHttp(url) || !isPublicHost(url, allowHosts) || known.has(normalizeLink(url))) return null;
    try {
      const items = await readSource({ url, tipo: 'rss' });
      if (!items?.length) return null;
    } catch {
      return null; // não é um feed legível: descartado em silêncio
    }
    known.add(normalizeLink(url));
    return { id: `ia-${hashId(url)}`, nome, url, tema: oneOf(raw.tema, TEMAS, 'geral'), familia: oneOf(raw.familia, FAMILIAS, 'engenharia'), idioma: oneOf(raw.idioma, ['pt', 'en'], 'en'), motivo: clip(raw.motivo, 300), sugeridaEm: new Date(now()).toISOString() };
  }

  async function work() {
    const data = load();
    data.ultimaBusca = new Date(now()).toISOString(); // a tentativa conta: falhar não faz o semanal insistir toda hora
    save(data);
    const fontes = catalog();
    const extras = readJson(extrasFile, {}).fontes || [];
    const known = new Set([...[...fontes, ...extras].map((f) => normalizeLink(f.url)), ...data.sugeridas.map((s) => normalizeLink(s.url)), ...data.recusadas.map(normalizeLink)]);
    const temas = [...new Set(fontes.map((f) => f.tema || f.area).filter(Boolean))];
    const res = await ia.discover({ temas, existentes: [...known] });
    const proposed = Array.isArray(res?.fontes) ? res.fontes : [];
    const added = [];
    for (const raw of proposed) {
      const ok = await validate(raw, known);
      if (ok) added.push(ok);
    }
    const fresh = load();
    fresh.sugeridas = [...fresh.sugeridas, ...added].slice(-MAX_SUGGESTED);
    save(fresh);
    log(`[estudos] descoberta de fontes: ${proposed.length} propostas, ${added.length} válidas`);
    return { adicionadas: added.length };
  }

  /** Procura agora; erro do Claude sobe (o botão mostra). Uma busca por vez. */
  function discover() {
    current ||= work().finally(() => (current = null));
    return current;
  }

  /** Para o relógio: busca só se a última tentativa foi há mais de 7 dias. */
  async function runIfDue() {
    try {
      if (!auto || !ia.enabled) return false;
      const last = Date.parse(load().ultimaBusca || '');
      if (Number.isFinite(last) && now() - last < WEEK) return false;
      await discover();
    } catch (err) {
      log(`[estudos] descoberta de fontes falhou: ${err.message}`);
    }
    return true;
  }

  function approve(id) {
    const data = load();
    const s = data.sugeridas.find((x) => x.id === id);
    if (!s) return null;
    const extras = readJson(extrasFile, { fontes: [] });
    const fonte = { id: s.id, nome: s.nome, familia: s.familia, tema: s.tema, tipo: 'rss', url: s.url, idioma: s.idioma || 'en', origem: 'claude' };
    fs.writeFileSync(extrasFile, JSON.stringify({ ...extras, fontes: [...(extras.fontes || []).filter((f) => f.id !== s.id), fonte] }, null, 2));
    data.sugeridas = data.sugeridas.filter((x) => x.id !== id);
    save(data);
    return fonte;
  }

  function reject(id) {
    const data = load();
    const s = data.sugeridas.find((x) => x.id === id);
    if (!s) return false;
    data.sugeridas = data.sugeridas.filter((x) => x.id !== id);
    data.recusadas = [...new Set([...data.recusadas, s.url])];
    save(data);
    return true;
  }

  return { list, discover, runIfDue, approve, reject };
}
