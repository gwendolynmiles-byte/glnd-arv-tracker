// Message-board chatter from Stocktwits. /api/chatter?sym=GLND
// ARV trades on the ASX, so try the tickers Stocktwits might use for it until one answers.
const MAP = { GLND: ['GLND'], ARV: ['ARV.AX', 'ARTTF', 'ARV'] };
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; StockTracker/1.0)' };

function decode(s) {
  return String(s || '')
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

module.exports = async (req, res) => {
  const sym = String(req.query.sym || '').toUpperCase();
  if (!MAP[sym]) {
    res.status(400).json({ error: 'unknown symbol' });
    return;
  }
  try {
    let j = null;
    let lastErr = '';
    for (const t of MAP[sym]) {
      const r = await fetch('https://api.stocktwits.com/api/2/streams/symbol/' + encodeURIComponent(t) + '.json', { headers: UA });
      if (r.ok) {
        j = await r.json();
        break;
      }
      lastErr = 'Stocktwits returned ' + r.status + ' for ' + t;
    }
    if (!j) throw new Error(lastErr || 'no data');
    const msgs = (j.messages || []).slice(0, 20).map((m) => ({
      user: m.user && m.user.username,
      body: decode(m.body),
      time: Date.parse(m.created_at) || null,
      sentiment: m.entities && m.entities.sentiment ? m.entities.sentiment.basic : null,
      link: m.user ? 'https://stocktwits.com/' + m.user.username + '/message/' + m.id : null,
    }));
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
    res.status(200).json({ messages: msgs, watchers: j.symbol && j.symbol.watchlist_count });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};
