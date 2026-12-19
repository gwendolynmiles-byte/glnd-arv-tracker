// News headlines from Google News RSS. /api/news?sym=GLND
const QUERIES = {
  GLND: '"Greenland Energy" GLND',
  ARV: '"Artemis Resources" ASX ARV',
};

function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, '')
    .trim();
}

function parseRss(xml) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml))) {
    const block = m[1];
    const get = (tag) => {
      const mm = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      return mm ? decode(mm[1]) : '';
    };
    items.push({
      title: get('title'),
      link: get('link'),
      source: get('source'),
      time: Date.parse(get('pubDate')) || null,
    });
  }
  return items;
}

module.exports = async (req, res) => {
  const sym = String(req.query.sym || '').toUpperCase();
  if (!QUERIES[sym]) {
    res.status(400).json({ error: 'unknown symbol' });
    return;
  }
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(QUERIES[sym] + ' when:30d')}&hl=en-US&gl=US&ceid=US:en`;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockTracker/1.0)' } });
    if (!r.ok) throw new Error('News feed returned ' + r.status);
    const items = parseRss(await r.text())
      .sort((a, b) => (b.time || 0) - (a.time || 0))
      .slice(0, 15);
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.status(200).json({ items });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};

module.exports.parseRss = parseRss;
