/**
 * Catálogo de vulnerabilidades exploradas da CISA (KEV, JSON): as mais novas viram entradas
 * no formato do leitor de RSS, com o link da página do CVE no NVD.
 */
const LIMIT = 40; // o catálogo inteiro tem milhares; o Radar só quer as recentes

const toEntry = (v) => ({
  title: `${v.cveID}: ${v.vulnerabilityName}`,
  link: `https://nvd.nist.gov/vuln/detail/${v.cveID}`,
  summary: v.shortDescription || '',
  date: new Date(`${v.dateAdded}T00:00:00Z`).toISOString(),
});

export function createCisaKevReader({ fetchText }) {
  return {
    async read(url) {
      const { text } = await fetchText(url, { accept: 'application/json' });
      const vulns = JSON.parse(text).vulnerabilities || [];
      return [...vulns].sort((a, b) => b.dateAdded.localeCompare(a.dateAdded)).slice(0, LIMIT).map(toEntry);
    },
  };
}
