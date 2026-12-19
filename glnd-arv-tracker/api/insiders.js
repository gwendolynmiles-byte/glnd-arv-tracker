// Insider / director activity.
//  GLND -> SEC EDGAR Form 4 filings (buys and sells parsed from the filing XML)
//  ARV  -> ASX announcements (company filings, director interest notices flagged)
const SEC_UA = process.env.SEC_UA || 'StockTracker personal-dashboard contact@example.com';
const GLND_CIK = '2093507';

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}>\\s*(?:<value>)?\\s*([^<]*?)\\s*(?:</value>)?\\s*</${name}>`));
  return m ? m[1].trim() : '';
}

function parseForm4(xml) {
  const owner = tag(xml, 'rptOwnerName');
  const rel = [];
  if (tag(xml, 'isDirector') === '1' || tag(xml, 'isDirector') === 'true') rel.push('Director');
  if (tag(xml, 'isOfficer') === '1' || tag(xml, 'isOfficer') === 'true') rel.push(tag(xml, 'officerTitle') || 'Officer');
  if (tag(xml, 'isTenPercentOwner') === '1' || tag(xml, 'isTenPercentOwner') === 'true') rel.push('10% owner');
  const out = [];
  const re = /<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const code = tag(b, 'transactionCode');
    const ad = tag(b, 'transactionAcquiredDisposedCode');
    out.push({
      owner,
      role: rel.join(', '),
      date: tag(b, 'transactionDate'),
      code,
      side: code === 'P' ? 'BUY' : code === 'S' ? 'SELL' : ad === 'A' ? 'ACQ' : 'DISP',
      shares: Number(tag(b, 'transactionShares')) || 0,
      price: Number(tag(b, 'transactionPricePerShare')) || 0,
      after: Number(tag(b, 'sharesOwnedFollowingTransaction')) || 0,
    });
  }
  return out;
}

async function glnd() {
  const h = { 'User-Agent': SEC_UA, Accept: 'application/json' };
  const r = await fetch(`https://data.sec.gov/submissions/CIK${GLND_CIK.padStart(10, '0')}.json`, { headers: h });
  if (!r.ok) throw new Error('SEC returned ' + r.status);
  const j = await r.json();
  const f = j.filings.recent;
  const filings = [];
  for (let i = 0; i < f.form.length && filings.length < 14; i++) {
    if (f.form[i] === '4') {
      filings.push({
        acc: f.accessionNumber[i],
        filed: f.filingDate[i],
        doc: (f.primaryDocument[i] || '').replace(/^xsl[^/]*\//, ''),
      });
    }
  }
  const rows = await Promise.all(
    filings.map(async (x) => {
      const url = `https://www.sec.gov/Archives/edgar/data/${GLND_CIK}/${x.acc.replace(/-/g, '')}/${x.doc}`;
      try {
        const rr = await fetch(url, { headers: { 'User-Agent': SEC_UA } });
        if (!rr.ok) throw new Error(String(rr.status));
        const trades = parseForm4(await rr.text());
        return trades.map((t) => ({ ...t, filed: x.filed, link: url }));
      } catch (e) {
        return [];
      }
    })
  );
  const trades = rows.flat().filter((t) => t.code === 'P' || t.code === 'S' || t.code === 'A' || t.code === 'M');
  trades.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return {
    source: 'SEC EDGAR Form 4',
    moreUrl: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${GLND_CIK}&type=4&dateb=&owner=include&count=40`,
    trades: trades.slice(0, 25),
  };
}

async function arv() {
  const r = await fetch('https://asx.api.markitdigital.com/asx-research/1.0/companies/arv/announcements', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StockTracker/1.0)', Accept: 'application/json' },
  });
  if (!r.ok) throw new Error('ASX feed returned ' + r.status);
  const j = await r.json();
  const items = (j.data && j.data.items) || [];
  const mapped = items.map((it) => ({
    headline: it.headline,
    time: Date.parse(it.date) || null,
    sensitive: !!it.isPriceSensitive,
    link: it.url || (it.documentKey ? `https://announcements.asx.com.au/asxpdf/${it.documentKey}` : 'https://www.asx.com.au/markets/trade-our-cash-market/overview/equities/ARV'),
  }));
  const directorRe = /appendix 3[xyz]|director'?s? interest|substantial holder|change of interest|initial director|final director|becoming a substantial|ceasing to be a substantial/i;
  return {
    source: 'ASX announcements',
    moreUrl: 'https://www.asx.com.au/markets/trade-our-cash-market/overview/equities/ARV',
    directorNotices: mapped.filter((m) => directorRe.test(m.headline)).slice(0, 15),
    announcements: mapped.slice(0, 15),
  };
}

module.exports = async (req, res) => {
  const sym = String(req.query.sym || '').toUpperCase();
  try {
    if (sym !== 'GLND' && sym !== 'ARV') {
      res.status(400).json({ error: 'unknown symbol' });
      return;
    }
    const data = sym === 'GLND' ? await glnd() : await arv();
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=1200');
    res.status(200).json(data);
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};

module.exports.parseForm4 = parseForm4;
