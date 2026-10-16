export const AREAS = [
  { id: 'tecnologia', nome: 'Tecnologia & IA', sigla: 'TEC' },
  { id: 'geral', nome: 'Geral & Política', sigla: 'GER' },
  { id: 'mercado', nome: 'Mercado', sigla: 'MER' },
];
export const TAB_SIGLA = { nacional: 'NAC', global: 'GLO', favoritos: 'FAV' };
/** Quantos cards cada seção mostra antes do "Mostrar mais". */
export const PAGE = 8;
export const DEFAULT_FILTERS = () => ({ q: '', hours: 24, source: '', tags: new Set() });
