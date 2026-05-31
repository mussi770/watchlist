// Runs in GitHub Actions (Node.js 20) — fetches Yahoo Finance server-side, no CORS issues
const https = require('https');
const fs    = require('fs');

const TICKERS = [
  '5140561.TA',
  '5134549.TA',
  '1168723.TA',
  '5109889.TA',
  '1159250.TA',
];

function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
      timeout: 10000,
    }, res => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        res.resume();
        return;
      }
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => resolve(body));
    });
    req.on('error',   reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

async function fetchQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=2d&includePrePost=false`;
  const body = await get(url);
  const json = JSON.parse(body);
  const meta = json?.chart?.result?.[0]?.meta;
  if (!meta?.regularMarketPrice) throw new Error('no price in response');

  const price     = meta.regularMarketPrice;
  const prevClose = meta.chartPreviousClose ?? meta.regularMarketPreviousClose ?? price;
  const change    = price - prevClose;
  const pct       = prevClose ? (change / prevClose) * 100 : 0;

  return { price, prevClose, change, pct };
}

async function main() {
  const stocks = {};
  let errors = 0;

  await Promise.all(TICKERS.map(async symbol => {
    try {
      stocks[symbol] = await fetchQuote(symbol);
      console.log(`✓ ${symbol}: ${stocks[symbol].price} (${stocks[symbol].pct.toFixed(2)}%)`);
    } catch (e) {
      console.error(`✗ ${symbol}: ${e.message}`);
      stocks[symbol] = { error: true };
      errors++;
    }
  }));

  const output = {
    updated: new Date().toISOString(),
    stocks,
  };

  fs.writeFileSync('data.json', JSON.stringify(output, null, 2));
  console.log(`\nWrote data.json — ${TICKERS.length - errors}/${TICKERS.length} OK`);

  if (errors === TICKERS.length) {
    process.exit(1); // fail the action if everything broke
  }
}

main().catch(e => { console.error(e); process.exit(1); });
