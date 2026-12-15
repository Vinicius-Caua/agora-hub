/** Cliente da API do painel. Erros viram Error com a mensagem do servidor. */
async function request(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

async function text(path) {
  const res = await fetch(path);
  if (res.ok) return res.text();
  const data = await res.json().catch(() => ({}));
  throw new Error(data.error || `Erro ${res.status}`);
}

const post = (path) => request(path, { method: 'POST' });

export const api = {
  feed: () => request('/api/feed?hours=72'),
  tags: () => request('/api/tags'),
  sources: () => request('/api/sources'),
  favorites: () => request('/api/favorites'),
  refresh: () => post('/api/refresh'),
  article: (id) => request(`/api/article/${id}`),
  translateArticle: (id, upto) => post(`/api/article/${id}/translate?ate=${upto}`),
  markRead: (ids) => request('/api/reads', { method: 'PUT', body: JSON.stringify({ ids }) }),
  unmarkRead: (id) => request(`/api/reads/${id}`, { method: 'DELETE' }),
  quotes: () => request('/api/quotes'),
  estudos: () => request('/api/estudos/feed'),
  estudosRefresh: () => post('/api/estudos/refresh'),
  estudosIa: () => request('/api/estudos/ia'),
  iaUso: () => request('/api/ia/uso'),
  licao: (id, refazer = false) => post(`/api/estudos/licao/${id}${refazer ? '?refazer=1' : ''}`),
  licaoStatus: (id) => request(`/api/estudos/licao/${id}`),
  guardar: (id, body) => request(`/api/estudos/guardados/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  desguardar: (id) => request(`/api/estudos/guardados/${id}`, { method: 'DELETE' }),
  guardados: () => request('/api/estudos/guardados'),
  fontesSugeridas: () => request('/api/estudos/fontes-sugeridas'),
  fontesBuscar: () => post('/api/estudos/fontes-sugeridas/buscar'),
  fonteAprovar: (id) => post(`/api/estudos/fontes-sugeridas/${id}/aprovar`),
  fonteRecusar: (id) => request(`/api/estudos/fontes-sugeridas/${id}`, { method: 'DELETE' }),
  bibliotecaDocs: () => request('/api/biblioteca/docs'),
  bibliotecaInstalar: (slug) => post(`/api/biblioteca/docs/${encodeURIComponent(slug)}`),
  bibliotecaRemover: (slug) => request(`/api/biblioteca/docs/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
  bibliotecaBusca: (q, tipos) => request(`/api/biblioteca/busca?q=${encodeURIComponent(q)}${tipos ? `&tipos=${tipos}` : ''}`),
  /** HTML da página, já sanitizado pelo servidor. */
  bibliotecaPagina: (slug, path) => text(`/api/biblioteca/docs/${encodeURIComponent(slug)}/pagina?path=${encodeURIComponent(path)}`),
  setFavorite: (id, on) => request(`/api/favorites/${id}`, { method: on ? 'PUT' : 'DELETE' }),
};
