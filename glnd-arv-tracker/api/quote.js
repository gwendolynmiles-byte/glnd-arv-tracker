// Price history from Yahoo Finance. /api/quote?sym=GLND&range=5d
const RANGES = {
  '1d': '5m',
  '5d': '30m',
  '1mo': '1d',
  '6mo': '1d',
  '1y': '1d',
};

module.exports = async (req, res) => {
  const sym = String(req.query.sym || '').toUpperCase();
  const range = RANGES[req.query.range] ? req.query.range : '5d';
  if (!['GLND', 'ARV.AX', 'USDCAD=X', 'AUDCAD=X'].includes(sym)) {
    res.status(400).json({ error: 'unknown symbol' });
    return;
  }
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=${RANGES[range]}&includePrePost=false`;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockTracker/1.0)' } });
    if (!r.ok) throw new Error('Yahoo returned ' + r.status);
    const j = await r.json();
    const result = j.chart && j.chart.result && j.chart.result[0];
    if (!result) throw new Error('No data');
    const q = (result.indicators.quote && result.indicators.quote[0]) || {};
    const points = [];
    (result.timestamp || []).forEach((t, i) => {
      if (q.close && q.close[i] != null) points.push({ t: t * 1000, c: q.close[i], v: q.volume ? q.volume[i] : null });
    });
    const m = result.meta || {};
    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
    res.status(200).json({
      symbol: sym,
      currency: m.currency,
      price: m.regularMarketPrice,
      prevClose: m.chartPreviousClose != null ? m.chartPreviousClose : m.previousClose,
      dayHigh: m.regularMarketDayHigh,
      dayLow: m.regularMarketDayLow,
      volume: m.regularMarketVolume,
      high52: m.fiftyTwoWeekHigh,
      low52: m.fiftyTwoWeekLow,
      marketTime: m.regularMarketTime ? m.regularMarketTime * 1000 : null,
      points,
    });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};
