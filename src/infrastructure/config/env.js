import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const num = (value, fallback) => (value === undefined || value === '' || Number.isNaN(Number(value)) ? fallback : Number(value));
/** URL de serviço opcional: variável vazia desliga; sem variável usa o padrão do docker-compose. */
const serviceUrl = (value, fallback) => (value ?? fallback).replace(/\/$/, '');
/** Chave liga/desliga: 1, true, sim ou on liga; qualquer outro valor desliga; sem variável usa o padrão. */
const flag = (value, fallback) => (value === undefined ? fallback : ['1', 'true', 'sim', 'on'].includes(value.trim().toLowerCase()));
const env = process.env;

export const config = {
  root: ROOT,
  publicDir: path.join(ROOT, 'public'),
  port: num(env.PORT, 8787),
  timezone: env.TZ || 'America/Sao_Paulo',
  // Horário da edição da manhã (HH:MM, fuso acima)
  editionTime: env.EDITION_TIME || '06:00',
  // Intervalo do "Ao vivo" enquanto o painel está aberto
  liveIntervalMin: num(env.LIVE_INTERVAL_MIN, 5),
  // Quantos dias de notícias manter (favoritos nunca são apagados)
  retentionDays: num(env.RETENTION_DAYS, 3),
  // LibreTranslate (deixe vazio para desligar a tradução)
  ltUrl: serviceUrl(env.LT_URL, 'http://translate:5000'),
  ltApiKey: env.LT_API_KEY || '',
  ltTarget: env.LT_TARGET || 'pt',
  // Voz local (Piper) para o leitor em voz alta (deixe vazio para usar só as vozes do navegador)
  vozUrl: serviceUrl(env.VOZ_URL, 'http://voz:5000'),
  // Cotações do topo (Yahoo Finance; deixe vazio para desligar) e por quantos minutos guardar
  cotacoesUrl: serviceUrl(env.COTACOES_URL, 'https://query1.finance.yahoo.com'),
  cotacoesCacheMin: num(env.COTACOES_CACHE_MIN, 2),
  // IA (container `ia`, API do Gemini) para lições, curadoria e descoberta da Feira de Estudos (IA_URL vazio desliga)
  iaCuradoria: env.IA_CURADORIA === undefined || !['', '0'].includes(env.IA_CURADORIA.trim()), // desliga só a curadoria automática
  iaCuradoriaMaxDia: num(env.IA_CURADORIA_MAX_DIA, 8), // chamadas do curador por dia (lotes de até 20 itens)
  iaCuradoriaLoteMin: num(env.IA_CURADORIA_LOTE_MIN, 5), // espera juntar isso (ou 12 h) antes de chamar a IA
  iaDescoberta: flag(env.IA_DESCOBERTA, false), // descoberta semanal automática; desligada, só o botão "Procurar fontes novas"
  // Hosts locais aceitos nas sugestões de fonte (só para os testes; o padrão recusa rede local e containers)
  descobertaHostsPermitidos: (env.DESCOBERTA_HOSTS_PERMITIDOS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  iaUrl: serviceUrl(env.IA_URL, 'http://ia:5000'),
  // Feira de Estudos: fontes próprias e dias guardados (o intervalo é de cada fonte, no catálogo)
  estudosFontesFile: env.ESTUDOS_FONTES_FILE || path.join(ROOT, 'config', 'estudos-fontes.json'),
  perfilFile: env.PERFIL_FILE || path.join(ROOT, 'config', 'perfil.json'),
  iaFile: env.IA_FILE || path.join(ROOT, 'config', 'ia.json'), // preços e limites do painel Uso da IA
  estudosRetentionDays: num(env.ESTUDOS_RETENTION_DAYS, 14),
  // Biblioteca (DevDocs offline). BIBLIOTECA_PRESELECAO: lista separada por vírgula; vazia desliga o download automático
  devdocsUrl: serviceUrl(env.DEVDOCS_URL, 'https://devdocs.io'),
  devdocsDocsUrl: serviceUrl(env.DEVDOCS_DOCS_URL, 'https://documents.devdocs.io'),
  bibliotecaPreselecao: (env.BIBLIOTECA_PRESELECAO ?? 'php,laravel~5.6,laravel,javascript,node,http,git,docker,postgresql,mysql,typescript,bash,nginx,redis').split(',').map((s) => s.trim()).filter(Boolean),
  dataDir: env.DATA_DIR || path.join(ROOT, 'data'),
  fontesFile: env.FONTES_FILE || path.join(ROOT, 'config', 'fontes.json'),
  tagsFile: env.TAGS_FILE || path.join(ROOT, 'config', 'tags.json'),
  filtrosFile: env.FILTROS_FILE || path.join(ROOT, 'config', 'filtros.json'),
  cotacoesFile: env.COTACOES_FILE || path.join(ROOT, 'config', 'cotacoes.json'),
  fetchConcurrency: num(env.FETCH_CONCURRENCY, 6),
  fetchTimeoutMs: num(env.FETCH_TIMEOUT_MS, 15000),
  userAgent: env.USER_AGENT || 'Mozilla/5.0 (X11; Linux x86_64) Agora/0.2 (leitor pessoal de RSS)',
};
