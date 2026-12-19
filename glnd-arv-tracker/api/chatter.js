// Message-board chatter from Stocktwits. /api/chatter?sym=GLND
const MAP = { GLND: 'GLND', ARV: 'ARTTF' }; // ARV trades on OTC in the US as ARTTF

module.exports = async (req, res) => {
  const sym = String(req.query.sym || '').toUpperCase();
  if (!MAP[sym]) {
    res.status(400).json({ error: 'unknown symbol' });
    return;
  }
  try {
    const r = await fetch(`https://api.stocktwits.com/api/2/streams/symbol/${MAP[sym]}.json`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockTracker/1.0)' },
    });
    if (!r.ok) throw new Error('Stocktwits returned ' + r.status);
    const j = await r.json();
    const msgs = (j.messages || []).slice(0, 20).map((m) => ({
      user: m.user && m.user.username,
      body: m.body,
      time: Date.parse(m.created_at) || null,
      sentiment: m.entities && m.entities.sentiment ? m.entities.sentiment.basic : null,
      link: m.user ? `https://stocktwits.com/${m.user.username}/message/${m.id}` : null,
    }));
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=120');
    res.status(200).json({ messages: msgs, watchers: j.symbol && j.symbol.watchlist_count });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};
