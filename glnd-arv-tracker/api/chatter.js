// Message-board chatter. /api/chatter?sym=GLND (Stocktwits) or /api/chatter?sym=ARV (Stockhouse bullboard for ARTTF)
const UA = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
};
const STOCKHOUSE = 'https://stockhouse.com/companies/bullboard?symbol=arttf';

function decode(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
function text(s) {
  return decode(String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
function first(re, s) {
  const m = s.match(re);
  return m ? m[1] : '';
}

function parseStockhouse(html) {
  const out = [];
  const parts = html.split('class="cobbpostcontent"').slice(1);
  for (const part of parts) {
    const id = first(/id="post(\d+)"/, part);
    if (!id) continue;
    const user = text(first(/class="cobbusername">([\s\S]*?)<\/span>/, part));
    const when = text(first(/<\/span>\s*on\s+([^<]+)<\/div>/, part));
    const subject = text(first(/class="cobbpostsubject"[^>]*>([\s\S]*?)<\/h3>/, part));
    const body = text(first(/class="cobbtopicbody">([\s\S]*?)<\/div>/, part));
    out.push({
      user: user || 'unknown',
      body: subject && body && subject !== body ? subject + ': ' + body : subject || body,
      time: Date.parse(when) || Date.parse(when.replace(/\d{1,2}:\d{2}\s*[ap]m/i, '')) || null,
      sentiment: null,
      link: 'https://stockhouse.com/companies/bullboard?symbol=arttf&postid=' + id,
    });
  }
  return out;
}

async function stockhouse() {
  const r = await fetch(STOCKHOUSE, { headers: UA });
  if (!r.ok) throw new Error('Stockhouse returned ' + r.status);
  const messages = parseStockhouse(await r.text()).slice(0, 20);
  if (!messages.length) throw new Error('Could not read posts from the Stockhouse bullboard');
  return { messages, watchers: null, source: 'Stockhouse bullboard (ARTTF)', boardUrl: STOCKHOUSE };
}

async function stocktwits(ticker) {
  const r = await fetch('https://api.stocktwits.com/api/2/streams/symbol/' + encodeURIComponent(ticker) + '.json', { headers: UA });
  if (!r.ok) throw new Error('Stocktwits returned ' + r.status);
  const j = await r.json();
  const messages = (j.messages || []).slice(0, 20).map((m) => ({
    user: m.user && m.user.username,
    body: decode(m.body),
    time: Date.parse(m.created_at) || null,
    sentiment: m.entities && m.entities.sentiment ? m.entities.sentiment.basic : null,
    link: m.user ? 'https://stocktwits.com/' + m.user.username + '/message/' + m.id : null,
  }));
  return { messages, watchers: j.symbol && j.symbol.watchlist_count, source: 'Stocktwits' };
}

module.exports = async (req, res) => {
  const sym = String(req.query.sym || '').toUpperCase();
  if (sym !== 'GLND' && sym !== 'ARV') {
    res.status(400).json({ error: 'unknown symbol' });
    return;
  }
  try {
    const data = sym === 'ARV' ? await stockhouse() : await stocktwits('GLND');
    res.setHeader('Cache-Control', 's-maxage=' + (sym === 'ARV' ? 600 : 60) + ', stale-while-revalidate=120');
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};

module.exports.parseStockhouse = parseStockhouse;
