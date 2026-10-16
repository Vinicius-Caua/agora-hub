import Parser from 'rss-parser';

const parser = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

/** Lê um feed RSS/Atom e devolve os itens crus. */
export function createFeedReader({ fetchText }) {
  return {
    async read(url) {
      const { text } = await fetchText(url);
      const feed = await parser.parseString(text);
      return feed.items || [];
    },
  };
}
