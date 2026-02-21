/* =========================================
   TRADESIGNAL AI — Complete Bot Engine
   ========================================= */

// ── State ──────────────────────────────────
const STATE = {
  activeSymbol: null,
  activeType: 'crypto',
  signals: [],
  alerts: [],
  prices: {},
  candles: [],
  settings: { risk: 2, threshold: 65, apiKey: '', timeframe: '15min' },
  filter: 'all',
  logOpen: false,
  chartAnimFrame: null,
  scanInterval: null,
  priceInterval: null,
  chartCtx: null,
};

// ── Symbol Presets ─────────────────────────
const SYMBOLS = {
  crypto: [
    { ticker: 'BTC/USDT', name: 'Bitcoin', base: 84000 },
    { ticker: 'ETH/USDT', name: 'Ethereum', base: 3200 },
    { ticker: 'SOL/USDT', name: 'Solana', base: 145 },
    { ticker: 'BNB/USDT', name: 'Binance Coin', base: 580 },
    { ticker: 'XRP/USDT', name: 'Ripple', base: 0.62 },
    { ticker: 'ADA/USDT', name: 'Cardano', base: 0.48 },
  ],
  forex: [
    { ticker: 'EUR/USD', name: 'Euro / US Dollar', base: 1.085 },
    { ticker: 'GBP/USD', name: 'Pound / US Dollar', base: 1.262 },
    { ticker: 'USD/JPY', name: 'US Dollar / Yen', base: 149.5 },
    { ticker: 'AUD/USD', name: 'Australian / USD', base: 0.651 },
    { ticker: 'USD/CAD', name: 'US Dollar / CAD', base: 1.359 },
  ],
  stocks: [
    { ticker: 'AAPL', name: 'Apple Inc.', base: 224 },
    { ticker: 'NVDA', name: 'NVIDIA Corp.', base: 875 },
    { ticker: 'TSLA', name: 'Tesla Inc.', base: 248 },
    { ticker: 'MSFT', name: 'Microsoft Corp.', base: 415 },
    { ticker: 'AMZN', name: 'Amazon.com Inc.', base: 198 },
  ],
};

// ── Helpers ────────────────────────────────
const $ = id => document.getElementById(id);
const fmt = (n, d = 2) => n == null ? '--' : Number(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtPct = n => (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
const rand = (min, max) => Math.random() * (max - min) + min;
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const now = () => new Date().toLocaleTimeString('en-US', { hour12: false });

function log(msg, type = 'info') {
  const body = $('logBody');
  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.innerHTML = `<span class="log-time">${now()}</span><span class="log-msg ${type}">${msg}</span>`;
  body.prepend(entry);
  while (body.children.length > 40) body.lastChild.remove();
}

function toast(msg, type = 'info') {
  const c = $('toastContainer');
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${msg}</span>`;
  c.appendChild(t);
  setTimeout(() => { t.style.animation = 'fadeOut 0.4s ease forwards'; setTimeout(() => t.remove(), 400); }, 3500);
}

// ── Price Simulation ───────────────────────
function seedPrice(sym) {
  const info = getAllSymbols().find(s => s.ticker === sym);
  if (!info) return;
  if (!STATE.prices[sym]) {
    STATE.prices[sym] = {
      price: info.base * (1 + rand(-0.02, 0.02)),
      prev: info.base,
      base: info.base,
      drift: rand(-0.0003, 0.0003),
      vol: info.base < 1 ? 0.003 : info.base < 100 ? 0.002 : 0.0015,
    };
  }
}

function tickPrice(sym) {
  seedPrice(sym);
  const p = STATE.prices[sym];
  const move = p.price * (p.drift + rand(-p.vol, p.vol));
  p.prev = p.price;
  p.price = Math.max(p.price + move, p.base * 0.1);
  return p;
}

function getAllSymbols() {
  return [...SYMBOLS.crypto, ...SYMBOLS.forex, ...SYMBOLS.stocks];
}

// ── Candle Generation ──────────────────────
function generateCandles(sym, count = 120) {
  seedPrice(sym);
  const info = getAllSymbols().find(s => s.ticker === sym);
  const base = info ? info.base : 100;
  const candles = [];
  let close = base * (1 + rand(-0.05, 0.05));
  const vol = base < 1 ? 0.004 : base < 100 ? 0.003 : 0.002;

  for (let i = 0; i < count; i++) {
    const change = rand(-vol, vol);
    const open = close;
    close = Math.max(open * (1 + change), base * 0.05);
    const high = Math.max(open, close) * (1 + rand(0, vol * 0.6));
    const low = Math.min(open, close) * (1 - rand(0, vol * 0.6));
    const volume = rand(0.5, 3.0);
    const ts = Date.now() - (count - i) * 15 * 60 * 1000;
    candles.push({ open, high, low, close, volume, ts });
  }
  return candles;
}

// ── Technical Indicators ───────────────────
function calcSMA(data, period) {
  if (data.length < period) return null;
  return data.slice(-period).reduce((a, v) => a + v, 0) / period;
}

function calcEMA(data, period) {
  if (data.length < period) return null;
  const k = 2 / (period + 1);
  let ema = data.slice(0, period).reduce((a, v) => a + v, 0) / period;
  for (let i = period; i < data.length; i++) ema = data[i] * k + ema * (1 - k);
  return ema;
}

function calcRSI(closes, period = 14) {
  if (closes.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  const rs = gains / (losses || 0.001);
  return 100 - 100 / (1 + rs);
}

function calcMACD(closes) {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  if (!ema12 || !ema26) return { macd: 0, signal: 0, hist: 0 };
  const macd = ema12 - ema26;
  const signalLine = calcEMA(closes.slice(-9).map((_, i) => {
    const s = closes.slice(0, closes.length - 9 + i + 1);
    const e12 = calcEMA(s, 12); const e26 = calcEMA(s, 26);
    return e12 && e26 ? e12 - e26 : 0;
  }), 9) || macd * 0.9;
  return { macd, signal: signalLine, hist: macd - signalLine };
}

function calcBollinger(closes, period = 20) {
  const sma = calcSMA(closes, period);
  if (!sma) return null;
  const slice = closes.slice(-period);
  const variance = slice.reduce((a, v) => a + Math.pow(v - sma, 2), 0) / period;
  const std = Math.sqrt(variance);
  return { upper: sma + 2 * std, middle: sma, lower: sma - 2 * std, std };
}

function calcStochastic(candles, period = 14) {
  if (candles.length < period) return { k: 50, d: 50 };
  const slice = candles.slice(-period);
  const high = Math.max(...slice.map(c => c.high));
  const low = Math.min(...slice.map(c => c.low));
  const close = candles[candles.length - 1].close;
  const k = ((close - low) / (high - low || 1)) * 100;
  const d = k * 0.8 + 50 * 0.2; // simplified
  return { k, d };
}

function calcATR(candles, period = 14) {
  if (candles.length < period + 1) return 0;
  const trs = candles.slice(-period).map((c, i, arr) => {
    if (i === 0) return c.high - c.low;
    const prev = arr[i - 1];
    return Math.max(c.high - c.low, Math.abs(c.high - prev.close), Math.abs(c.low - prev.close));
  });
  return trs.reduce((a, v) => a + v, 0) / period;
}

function calcSupportResistance(candles) {
  const highs = candles.map(c => c.high).sort((a, b) => b - a);
  const lows  = candles.map(c => c.low).sort((a, b) => a - b);
  const price = candles[candles.length - 1].close;

  const cluster = (arr, n, key) => {
    const pts = [];
    for (let ix = 0; ix < Math.min(arr.length, 30); ix++) {
      const v = arr[ix];
      if (!pts.find(p => Math.abs(p.price - v) / v < 0.005)) pts.push({ price: v, type: key, strength: 'Strong' });
      if (pts.length >= n) break;
    }
    return pts;
  };

  const resistances = cluster(highs.filter(h => h > price), 3, 'resistance');
  const supports    = cluster(lows.filter(l => l < price), 3, 'support');
  return [...resistances, ...supports].sort((a, b) => b.price - a.price);
}

// ── Signal Engine ──────────────────────────
function analyzeSignal(sym, candles) {
  const closes  = candles.map(c => c.close);
  const vols    = candles.map(c => c.volume);
  const price   = closes[closes.length - 1];

  const rsi     = calcRSI(closes);
  const macd    = calcMACD(closes);
  const bb      = calcBollinger(closes);
  const stoch   = calcStochastic(candles);
  const atr     = calcATR(candles);
  const ma20    = calcSMA(closes, 20);
  const ma50    = calcSMA(closes, 50);
  const ema12   = calcEMA(closes, 12);
  const avgVol  = calcSMA(vols, 20) || 1;
  const curVol  = vols[vols.length - 1];

  // Score system
  let bullScore = 0, bearScore = 0;
  const reasons = [];

  // RSI
  if (rsi < 30) { bullScore += 25; reasons.push({ text: 'RSI Oversold', cls: 'bullish' }); }
  else if (rsi < 45) { bullScore += 12; reasons.push({ text: 'RSI Bullish Zone', cls: 'bullish' }); }
  else if (rsi > 70) { bearScore += 25; reasons.push({ text: 'RSI Overbought', cls: 'bearish' }); }
  else if (rsi > 55) { bearScore += 12; reasons.push({ text: 'RSI Bearish Zone', cls: 'bearish' }); }

  // MACD
  if (macd.hist > 0 && macd.macd > macd.signal) { bullScore += 20; reasons.push({ text: 'MACD Bullish Cross', cls: 'bullish' }); }
  else if (macd.hist < 0 && macd.macd < macd.signal) { bearScore += 20; reasons.push({ text: 'MACD Bearish Cross', cls: 'bearish' }); }

  // Moving Averages
  if (ma20 && ma50) {
    if (price > ma20 && price > ma50) { bullScore += 15; reasons.push({ text: 'Above MA20/MA50', cls: 'bullish' }); }
    else if (price < ma20 && price < ma50) { bearScore += 15; reasons.push({ text: 'Below MA20/MA50', cls: 'bearish' }); }
    if (ma20 > ma50) { bullScore += 10; reasons.push({ text: 'Golden Cross', cls: 'bullish' }); }
    else { bearScore += 10; reasons.push({ text: 'Death Cross', cls: 'bearish' }); }
  }

  // Bollinger Bands
  if (bb) {
    if (price <= bb.lower) { bullScore += 20; reasons.push({ text: 'BB Lower Band Bounce', cls: 'bullish' }); }
    else if (price >= bb.upper) { bearScore += 20; reasons.push({ text: 'BB Upper Band Reject', cls: 'bearish' }); }
    else { reasons.push({ text: 'BB Mid-Range', cls: 'neutral' }); }
  }

  // Stochastic
  if (stoch.k < 20) { bullScore += 15; reasons.push({ text: 'Stoch Oversold', cls: 'bullish' }); }
  else if (stoch.k > 80) { bearScore += 15; reasons.push({ text: 'Stoch Overbought', cls: 'bearish' }); }

  // Volume confirmation
  if (curVol > avgVol * 1.5) { reasons.push({ text: 'High Volume Confirm', cls: bullScore >= bearScore ? 'bullish' : 'bearish' }); bullScore > bearScore ? bullScore += 10 : bearScore += 10; }

  const totalScore = bullScore + bearScore;
  const strength = totalScore > 0 ? Math.round((Math.max(bullScore, bearScore) / totalScore) * 100) : 50;
  const isBuy = bullScore > bearScore;
  const threshold = STATE.settings.threshold;

  if (strength < threshold) return null;

  // Price levels
  const slPct   = isBuy ? 0.018 : 0.018;
  const tp1Pct  = isBuy ? 0.012 : 0.012;
  const tp2Pct  = isBuy ? 0.025 : 0.025;
  const tp3Pct  = isBuy ? 0.045 : 0.045;
  const slMulti = (atr / price) * 2.5 || slPct;

  const entry = price;
  const sl    = isBuy ? Math.max(entry * (1 - slMulti), entry * (1 - slPct * 1.5))
                      : Math.min(entry * (1 + slMulti), entry * (1 + slPct * 1.5));
  const tp1   = isBuy ? entry * (1 + tp1Pct) : entry * (1 - tp1Pct);
  const tp2   = isBuy ? entry * (1 + tp2Pct) : entry * (1 - tp2Pct);
  const tp3   = isBuy ? entry * (1 + tp3Pct) : entry * (1 - tp3Pct);
  const rr    = (Math.abs(tp2 - entry) / Math.abs(sl - entry)).toFixed(1);
  const rrDisplay = '1:' + rr;

  return {
    id: Date.now(),
    sym,
    direction: isBuy ? 'buy' : 'sell',
    entry, sl, tp1, tp2, tp3,
    rr: rrDisplay,
    strength,
    reasons,
    rsi, macd, bb, stoch, atr, ma20, ma50, ema12,
    bullScore, bearScore,
    time: now(),
    candles,
  };
}

// ── Chart Renderer ─────────────────────────
function renderChart(candles, signal) {
  const canvas = $('mainChart');
  const container = canvas.parentElement;
  canvas.width  = container.clientWidth;
  canvas.height = container.clientHeight;
  const ctx = canvas.getContext('2d');
  STATE.chartCtx = ctx;

  if (!candles || candles.length === 0) return;

  const W = canvas.width, H = canvas.height;
  const pad = { top: 20, right: 80, bottom: 30, left: 10 };
  const chartW = W - pad.left - pad.right;
  const chartH = H - pad.top - pad.bottom;

  // Price range
  const prices = candles.flatMap(c => [c.high, c.low]);
  let minP = Math.min(...prices), maxP = Math.max(...prices);
  const range = maxP - minP;
  minP -= range * 0.05; maxP += range * 0.1;

  const xScale = i => pad.left + (i / (candles.length - 1)) * chartW;
  const yScale = p => pad.top + chartH - ((p - minP) / (maxP - minP)) * chartH;

  // Background grid
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#070b0f';
  ctx.fillRect(0, 0, W, H);

  // Grid lines
  const gridCount = 6;
  for (let i = 0; i <= gridCount; i++) {
    const y = pad.top + (i / gridCount) * chartH;
    const p = maxP - (i / gridCount) * (maxP - minP);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    ctx.fillStyle = 'rgba(122,139,154,0.7)';
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(fmt(p, getDecimals(candles[0].close)), W - pad.right + 4, y + 4);
  }

  // MA lines
  const closes = candles.map(c => c.close);
  drawMALine(ctx, candles, closes, 20, '#00d4ff', xScale, yScale, 0.6);
  drawMALine(ctx, candles, closes, 50, '#ffaa00', xScale, yScale, 0.6);

  // Bollinger Bands
  drawBollingerBands(ctx, candles, closes, xScale, yScale, chartW, chartH, pad);

  // Candlesticks
  const candleW = Math.max(2, chartW / candles.length * 0.65);
  candles.forEach((c, i) => {
    const x = xScale(i);
    const yHigh = yScale(c.high);
    const yLow  = yScale(c.low);
    const yOpen = yScale(c.open);
    const yClose= yScale(c.close);
    const isGreen = c.close >= c.open;
    const color = isGreen ? '#00ff88' : '#ff4466';

    // Wick
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, yHigh); ctx.lineTo(x, yLow); ctx.stroke();

    // Body
    const bodyTop = Math.min(yOpen, yClose);
    const bodyH   = Math.max(1, Math.abs(yClose - yOpen));
    ctx.fillStyle = isGreen ? 'rgba(0,255,136,0.85)' : 'rgba(255,68,102,0.85)';
    ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);
  });

  // Signal lines
  if (signal) {
    const lineX1 = pad.left, lineX2 = W - pad.right;
    const drawLine = (price, color, label, dash = []) => {
      const y = yScale(price);
      if (y < pad.top || y > H - pad.bottom) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dash);
      ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(lineX1, y); ctx.lineTo(lineX2 - 4, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${label} ${fmt(price, getDecimals(price))}`, lineX2 - pad.right + 4, y + 4);
    };
    drawLine(signal.entry, '#00d4ff',  'ENTRY', [4, 4]);
    drawLine(signal.sl,    '#ff4466',  'SL   ', [3, 3]);
    drawLine(signal.tp1,   '#00ff88',  'TP1  ', [5, 3]);
    drawLine(signal.tp2,   '#00ff88',  'TP2  ', [5, 3]);
    drawLine(signal.tp3,   '#00c96b',  'TP3  ', [5, 3]);

    // Entry arrow
    const entryY = yScale(signal.entry);
    const lastX  = xScale(candles.length - 1);
    ctx.save();
    ctx.fillStyle = signal.direction === 'buy' ? '#00ff88' : '#ff4466';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(signal.direction === 'buy' ? '▲' : '▼', lastX, entryY + (signal.direction === 'buy' ? 6 : -2));
    ctx.restore();
  }

  // Current price line
  const lastPrice = candles[candles.length - 1].close;
  const yLast = yScale(lastPrice);
  ctx.strokeStyle = 'rgba(0,212,255,0.6)';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 4]);
  ctx.beginPath(); ctx.moveTo(pad.left, yLast); ctx.lineTo(W - pad.right, yLast); ctx.stroke();
  ctx.setLineDash([]);
}

function getDecimals(price) {
  if (price < 0.01) return 6;
  if (price < 1) return 4;
  if (price < 100) return 3;
  return 2;
}

function drawMALine(ctx, candles, closes, period, color, xScale, yScale, alpha) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  let started = false;
  for (let i = period - 1; i < candles.length; i++) {
    const ma = closes.slice(i - period + 1, i + 1).reduce((a, v) => a + v, 0) / period;
    const x = xScale(i), y = yScale(ma);
    started ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    started = true;
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawBollingerBands(ctx, candles, closes, xScale, yScale, W, H, pad) {
  const period = 20;
  if (closes.length < period) return;
  ctx.globalAlpha = 0.15;
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 1;
  ctx.fillStyle = 'rgba(168,85,247,0.04)';
  ctx.beginPath();
  let startedU = false;
  for (let i = period - 1; i < candles.length; i++) {
    const sl = closes.slice(i - period + 1, i + 1);
    const sma = sl.reduce((a, v) => a + v, 0) / period;
    const std = Math.sqrt(sl.reduce((a, v) => a + (v - sma) ** 2, 0) / period);
    const upper = sma + 2 * std;
    const x = xScale(i), y = yScale(upper);
    startedU ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    startedU = true;
  }
  for (let i = candles.length - 1; i >= period - 1; i--) {
    const sl = closes.slice(i - period + 1, i + 1);
    const sma = sl.reduce((a, v) => a + v, 0) / period;
    const std = Math.sqrt(sl.reduce((a, v) => a + (v - sma) ** 2, 0) / period);
    const lower = sma - 2 * std;
    ctx.lineTo(xScale(i), yScale(lower));
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// ── UI Update Functions ────────────────────
function updateIndicatorPanel(signal) {
  if (!signal) return;
  const { rsi, macd, bb, stoch, atr, ma20, ma50, candles } = signal;
  const price = candles[candles.length - 1].close;
  const dec = getDecimals(price);

  updateInd('ind-rsi', fmt(rsi, 1),
    rsi < 30 ? 'OVERSOLD' : rsi > 70 ? 'OVERBOUGHT' : rsi < 45 ? 'BUY' : rsi > 55 ? 'SELL' : 'NEUTRAL',
    rsi < 30 ? 'oversold' : rsi > 70 ? 'overbought' : rsi < 45 ? 'buy' : rsi > 55 ? 'sell' : 'neutral');
  updateInd('ind-macd', fmt(macd.macd, 4),
    macd.hist > 0 ? 'BUY' : 'SELL', macd.hist > 0 ? 'buy' : 'sell');
  updateInd('ind-ma20', fmt(ma20, dec), price > ma20 ? 'BUY' : 'SELL', price > ma20 ? 'buy' : 'sell');
  updateInd('ind-ma50', fmt(ma50, dec), price > ma50 ? 'BUY' : 'SELL', price > ma50 ? 'buy' : 'sell');
  updateInd('ind-bb', bb ? fmt(bb.middle, dec) : '--',
    bb && price < bb.lower ? 'OVERSOLD' : bb && price > bb.upper ? 'OVERBOUGHT' : 'NEUTRAL',
    bb && price < bb.lower ? 'oversold' : bb && price > bb.upper ? 'overbought' : 'neutral');
  updateInd('ind-stoch', fmt(stoch.k, 1),
    stoch.k < 20 ? 'OVERSOLD' : stoch.k > 80 ? 'OVERBOUGHT' : 'NEUTRAL',
    stoch.k < 20 ? 'oversold' : stoch.k > 80 ? 'overbought' : 'neutral');
  updateInd('ind-atr', fmt(atr, dec), 'VOLATILITY', 'neutral');
  const vols = candles.map(c => c.volume);
  const avgV = calcSMA(vols, 20) || 1;
  const curV = vols[vols.length - 1];
  updateInd('ind-volume', fmt(curV, 2), curV > avgV * 1.3 ? 'HIGH' : curV < avgV * 0.7 ? 'LOW' : 'NORMAL', curV > avgV * 1.3 ? 'buy' : 'neutral');
}

function updateInd(id, val, sig, cls) {
  const el = $(id);
  if (!el) return;
  el.querySelector('.ind-value').textContent = val;
  const s = el.querySelector('.ind-signal');
  s.textContent = sig;
  s.className = `ind-signal ${cls}`;
}

function updateSentimentGauge(signal) {
  if (!signal) return;
  const { bullScore, bearScore } = signal;
  const total = bullScore + bearScore;
  const score = Math.round((bullScore / total) * 100);

  const canvas = $('sentimentGauge');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const cx = W / 2, cy = H - 10, r = 80;
  const startAngle = Math.PI, endAngle = 2 * Math.PI;
  const scoreAngle = startAngle + (score / 100) * Math.PI;

  // BG arc
  ctx.beginPath(); ctx.arc(cx, cy, r, startAngle, endAngle);
  const grd = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grd.addColorStop(0, '#ff4466'); grd.addColorStop(0.5, '#ffaa00'); grd.addColorStop(1, '#00ff88');
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.stroke();

  // Score arc
  ctx.beginPath(); ctx.arc(cx, cy, r, startAngle, scoreAngle);
  ctx.strokeStyle = score > 60 ? '#00ff88' : score > 40 ? '#ffaa00' : '#ff4466';
  ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.stroke();

  // Needle
  const angle = scoreAngle;
  ctx.save(); ctx.translate(cx, cy);
  ctx.rotate(angle - Math.PI);
  ctx.fillStyle = '#e8edf2';
  ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(0, -55); ctx.lineTo(4, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 2 * Math.PI);
  ctx.fillStyle = '#e8edf2'; ctx.fill();

  $('gaugeScore').textContent = score;
  $('gaugeScore').style.color = score > 60 ? 'var(--green)' : score > 40 ? 'var(--orange)' : 'var(--red)';
  $('gaugeLabel').textContent = score > 75 ? 'STRONG BUY' : score > 60 ? 'BUY' : score > 45 ? 'NEUTRAL' : score > 30 ? 'SELL' : 'STRONG SELL';

  $('bullishCount').textContent = bullScore;
  $('bearishCount').textContent = bearScore;
  $('neutralCount').textContent = Math.max(0, 100 - bullScore - bearScore);
}

function updateSRLevels(candles) {
  const levels = calcSupportResistance(candles);
  const container = $('srLevels');
  const price = candles[candles.length - 1].close;
  const dec = getDecimals(price);
  container.innerHTML = levels.map(l => `
    <div class="sr-level ${l.type}">
      <span class="sr-type">${l.type === 'resistance' ? 'RES' : 'SUP'}</span>
      <span class="sr-price">${fmt(l.price, dec)}</span>
      <span class="sr-strength">${l.strength}</span>
    </div>`).join('');
}

function renderSignalCard(signal) {
  if (!signal) { $('signalCardMain').style.display = 'none'; return; }
  const card = $('signalCardMain');
  card.style.display = 'block';
  const dec = getDecimals(signal.entry);
  const isBuy = signal.direction === 'buy';

  $('signalArrow').textContent   = isBuy ? '🟢 ▲' : '🔴 ▼';
  $('signalLabel').textContent   = `${isBuy ? 'BUY' : 'SELL'} SIGNAL — ${signal.sym}`;
  $('signalLabel').style.color   = isBuy ? 'var(--green)' : 'var(--red)';
  $('entryPrice').textContent    = fmt(signal.entry, dec);
  $('stopLoss').textContent      = fmt(signal.sl, dec);
  $('takeProfit1').textContent   = fmt(signal.tp1, dec);
  $('takeProfit2').textContent   = fmt(signal.tp2, dec);
  $('takeProfit3').textContent   = fmt(signal.tp3, dec);
  $('riskReward').textContent    = signal.rr;

  const bar = $('strengthBar');
  bar.style.width = signal.strength + '%';
  bar.style.background = signal.strength > 80 ? 'linear-gradient(90deg,#00c96b,#00ff88)' : signal.strength > 65 ? 'linear-gradient(90deg,#ffaa00,#ffd000)' : 'linear-gradient(90deg,#cc3355,#ff4466)';
  $('strengthVal').textContent = signal.strength + '%';

  const pos = (STATE.settings.risk / 100) / (Math.abs(signal.entry - signal.sl) / signal.entry);
  $('positionSize').textContent = pos.toFixed(2) + 'x';

  $('signalReasons').innerHTML = signal.reasons.map(r =>
    `<span class="reason-tag ${r.cls}">${r.text}</span>`).join('');
}

function renderSignalsList() {
  const container = $('signalsList');
  const filtered  = STATE.filter === 'all' ? STATE.signals : STATE.signals.filter(s => s.direction === STATE.filter);
  if (filtered.length === 0) { container.innerHTML = '<div style="color:var(--text-muted);font-size:0.78rem;text-align:center;padding:16px;">No signals yet. Click Scan Markets.</div>'; return; }
  container.innerHTML = filtered.slice(0, 20).map(s => `
    <div class="signal-mini ${s.direction}" data-id="${s.id}">
      <span class="signal-mini-badge">${s.direction.toUpperCase()}</span>
      <div class="signal-mini-info">
        <div class="signal-mini-sym">${s.sym}</div>
        <div class="signal-mini-time">${s.time}</div>
      </div>
      <span class="signal-mini-str">${s.strength}%</span>
    </div>`).join('');

  container.querySelectorAll('.signal-mini').forEach(el => {
    el.addEventListener('click', () => {
      const id = parseInt(el.dataset.id);
      const sig = STATE.signals.find(s => s.id === id);
      if (sig) activateSignal(sig);
    });
  });
}

function renderSymbolList() {
  const list = SYMBOLS[STATE.activeType];
  const container = $('symbolList');
  container.innerHTML = list.map(s => {
    const pd = STATE.prices[s.ticker];
    const price = pd ? pd.price : s.base;
    const prev  = pd ? pd.prev  : s.base;
    const chg   = ((price - prev) / prev) * 100;
    const dec   = getDecimals(s.base);
    return `
      <div class="symbol-item ${STATE.activeSymbol === s.ticker ? 'active' : ''}" data-sym="${s.ticker}">
        <div class="symbol-item-left">
          <span class="symbol-ticker">${s.ticker}</span>
          <span class="symbol-full-name">${s.name}</span>
        </div>
        <div class="symbol-item-right">
          <div class="symbol-price-sm">${fmt(price, dec)}</div>
          <div class="symbol-change-sm ${chg >= 0 ? 'up' : 'down'}">${fmtPct(chg)}</div>
        </div>
      </div>`;
  }).join('');

  container.querySelectorAll('.symbol-item').forEach(el => {
    el.addEventListener('click', () => selectSymbol(el.dataset.sym));
  });
}

function updateTicker() {
  const all = getAllSymbols().slice(0, 8);
  const items = [...all, ...all].map(s => {
    const pd = STATE.prices[s.ticker];
    const p  = pd ? pd.price : s.base;
    const pv = pd ? pd.prev  : s.base;
    const chg = ((p - pv) / pv) * 100;
    return `<div class="ticker-item">
      <span class="ticker-symbol">${s.ticker}</span>
      <span class="ticker-price">${fmt(p, getDecimals(s.base))}</span>
      <span class="ticker-change ${chg >= 0 ? 'up' : 'down'}">${fmtPct(chg)}</span>
    </div>`;
  }).join('');
  $('marketTicker').innerHTML = items;
}

// ── Symbol Selection & Analysis ────────────
function selectSymbol(sym) {
  STATE.activeSymbol = sym;
  log(`Selecting ${sym} for analysis...`);
  $('chartOverlay').style.display = 'none';
  $('activeSymbolName').textContent = sym;

  seedPrice(sym);
  const pd = STATE.prices[sym];
  const dec = getDecimals(pd.price);
  $('activeSymbolPrice').textContent = fmt(pd.price, dec);
  $('activeSymbolPrice').style.color = 'var(--green)';

  const candles = generateCandles(sym, 100);
  STATE.candles = candles;

  const signal = analyzeSignal(sym, candles);

  renderChart(candles, signal);
  updateIndicatorPanel(signal || { rsi: calcRSI(candles.map(c => c.close)), macd: calcMACD(candles.map(c => c.close)), bb: calcBollinger(candles.map(c => c.close)), stoch: calcStochastic(candles), atr: calcATR(candles), ma20: calcSMA(candles.map(c => c.close), 20), ma50: calcSMA(candles.map(c => c.close), 50), candles });
  updateSentimentGauge(signal || { bullScore: 50, bearScore: 50 });
  updateSRLevels(candles);
  renderSignalCard(signal);
  renderSymbolList();

  if (signal) {
    STATE.signals.unshift(signal);
    renderSignalsList();
    log(`✅ ${signal.direction.toUpperCase()} signal on ${sym} — Strength: ${signal.strength}%`, 'success');
    toast(`${signal.direction === 'buy' ? '🟢' : '🔴'} ${signal.direction.toUpperCase()} Signal: ${sym} @ ${fmt(signal.entry, dec)}`, signal.direction === 'buy' ? 'success' : 'error');
  } else {
    log(`No strong signal detected for ${sym} at current threshold.`, 'warn');
    toast(`📊 ${sym} — No clear signal detected`, 'info');
  }
}

function activateSignal(sig) {
  STATE.activeSymbol = sig.sym;
  STATE.candles = sig.candles;
  renderer();
  renderChart(sig.candles, sig);
  renderSignalCard(sig);
  updateIndicatorPanel(sig);
  updateSentimentGauge(sig);
  updateSRLevels(sig.candles);
  const pd = STATE.prices[sig.sym];
  if (pd) $('activeSymbolPrice').textContent = fmt(pd.price, getDecimals(pd.price));
  $('activeSymbolName').textContent = sig.sym;
}

function scanAllMarkets() {
  const btn = $('scanMarketsBtn');
  btn.innerHTML = '<span class="spinner"></span> Scanning...';
  btn.disabled = true;
  log('Starting full market scan...', 'info');
  toast('🔍 Scanning all markets...', 'info');

  let i = 0;
  const allSyms = [...SYMBOLS.crypto, ...SYMBOLS.forex, ...SYMBOLS.stocks];
  const found = [];

  const scanNext = () => {
    if (i >= allSyms.length) {
      btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> Scan Markets';
      btn.disabled = false;
      log(`Scan complete. Found ${found.length} signals.`, found.length > 0 ? 'success' : 'warn');
      toast(`✅ Scan complete — ${found.length} signals found`, 'success');
      renderSignalsList();
      return;
    }
    const sym = allSyms[i].ticker;
    log(`Scanning ${sym}...`);
    seedPrice(sym);
    const candles = generateCandles(sym, 100);
    const signal = analyzeSignal(sym, candles);
    if (signal) { STATE.signals.unshift(signal); found.push(signal); }
    i++;
    setTimeout(scanNext, 120);
  };
  scanNext();
}

// ── Price Ticker Live Updates ──────────────
function startLivePrices() {
  getAllSymbols().forEach(s => seedPrice(s.ticker));
  STATE.priceInterval = setInterval(() => {
    getAllSymbols().forEach(s => tickPrice(s.ticker));
    if (STATE.activeSymbol) {
      const pd = STATE.prices[STATE.activeSymbol];
      if (pd) {
        const dec = getDecimals(pd.price);
        const chg = ((pd.price - pd.prev) / pd.prev) * 100;
        $('activeSymbolPrice').textContent = fmt(pd.price, dec);
        $('activeSymbolChange').textContent = fmtPct(chg);
        $('activeSymbolChange').className = `symbol-change ${chg >= 0 ? 'up' : 'down'}`;
        $('activeSymbolPrice').style.color = chg >= 0 ? 'var(--green)' : 'var(--red)';
        // Check alerts
        STATE.alerts.forEach(a => {
          if ((a.type === 'above' && pd.price >= a.price) || (a.type === 'below' && pd.price <= a.price)) {
            toast(`🔔 ALERT: ${a.sym} price ${a.type} ${fmt(a.price, dec)}!`, 'warn');
            log(`ALERT TRIGGERED: ${a.sym} @ ${fmt(pd.price, dec)}`, 'warn');
            STATE.alerts = STATE.alerts.filter(x => x !== a);
          }
        });
      }
    }
    renderSymbolList();
    updateTicker();
  }, 2000);
}

// ── Background Canvas Animation ────────────
function animateBG() {
  const canvas = $('bgCanvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const particles = Array.from({ length: 60 }, () => ({
    x: Math.random() * W, y: Math.random() * H,
    vx: (Math.random() - 0.5) * 0.4,
    vy: (Math.random() - 0.5) * 0.4,
    r: Math.random() * 1.5 + 0.5,
    a: Math.random(),
  }));

  function draw() {
    ctx.clearRect(0, 0, W, H);
    particles.forEach(p => {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
      if (p.y < 0) p.y = H; if (p.y > H) p.y = 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0,255,136,${p.a * 0.5})`;
      ctx.fill();
    });
    // Connecting lines
    for (let i = 0; i < particles.length; i++) {
      for (let j = i + 1; j < particles.length; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 100) {
          ctx.strokeStyle = `rgba(0,212,255,${0.04 * (1 - dist / 100)})`;
          ctx.lineWidth = 0.5;
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.stroke();
        }
      }
    }
    requestAnimationFrame(draw);
  }
  draw();
}

// ── Clock ──────────────────────────────────
function startClock() {
  const update = () => {
    const d = new Date();
    $('timeDisplay').textContent = d.toLocaleTimeString('en-US', { hour12: false });
  };
  update();
  setInterval(update, 1000);
}

function renderer() {
  if (STATE.candles.length) renderChart(STATE.candles, STATE.signals.find(s => s.sym === STATE.activeSymbol) || null);
}

// ── Event Bindings ─────────────────────────
function bindEvents() {
  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.activeType = btn.dataset.type;
      renderSymbolList();
    });
  });

  // Filters
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.filter = btn.dataset.filter;
      renderSignalsList();
    });
  });

  // Timeframes
  document.querySelectorAll('.tf-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tf-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      if (STATE.activeSymbol) { STATE.candles = generateCandles(STATE.activeSymbol, 100); renderer(); }
    });
  });

  // Scan
  $('scanMarketsBtn').addEventListener('click', scanAllMarkets);

  // Load BTC
  $('loadBTCBtn').addEventListener('click', () => selectSymbol('BTC/USDT'));

  // Refresh chart
  $('refreshChartBtn').addEventListener('click', () => {
    if (STATE.activeSymbol) { STATE.candles = generateCandles(STATE.activeSymbol, 100); renderer(); toast('Chart refreshed', 'info'); }
  });

  // Settings modal
  $('settingsBtn').addEventListener('click', () => $('settingsModal').classList.add('active'));
  $('closeSettings').addEventListener('click', () => $('settingsModal').classList.remove('active'));
  $('settingsModal').addEventListener('click', e => { if (e.target === $('settingsModal')) $('settingsModal').classList.remove('active'); });
  $('saveSettings').addEventListener('click', () => {
    STATE.settings.risk = parseFloat($('riskInput').value) || 2;
    STATE.settings.threshold = parseInt($('strengthThreshold').value) || 65;
    STATE.settings.apiKey = $('apiKeyInput').value;
    STATE.settings.timeframe = $('timeframeSelect').value;
    $('settingsModal').classList.remove('active');
    toast('Settings saved ✓', 'success');
  });
  $('strengthThreshold').addEventListener('input', e => $('thresholdValue').textContent = e.target.value + '%');

  // Alert modal
  $('setAlertBtn').addEventListener('click', () => {
    if (!STATE.activeSymbol) return;
    const pd = STATE.prices[STATE.activeSymbol];
    if (pd) $('alertPrice').value = pd.price.toFixed(getDecimals(pd.price));
    $('alertModal').classList.add('active');
  });
  $('closeAlert').addEventListener('click', () => $('alertModal').classList.remove('active'));
  $('confirmAlert').addEventListener('click', () => {
    const price = parseFloat($('alertPrice').value);
    const type  = $('alertType').value;
    if (isNaN(price)) { toast('Invalid price', 'error'); return; }
    STATE.alerts.push({ sym: STATE.activeSymbol, price, type });
    $('alertModal').classList.remove('active');
    toast(`🔔 Alert set: ${STATE.activeSymbol} price ${type} ${fmt(price, getDecimals(price))}`, 'info');
  });

  // Copy signal
  $('copySignalBtn').addEventListener('click', () => {
    const sig = STATE.signals.find(s => s.sym === STATE.activeSymbol);
    if (!sig) return;
    const dec = getDecimals(sig.entry);
    const text = `📊 TradeSignal AI\n${sig.direction.toUpperCase()} ${sig.sym}\nEntry: ${fmt(sig.entry, dec)}\nSL: ${fmt(sig.sl, dec)}\nTP1: ${fmt(sig.tp1, dec)}\nTP2: ${fmt(sig.tp2, dec)}\nTP3: ${fmt(sig.tp3, dec)}\nR:R ${sig.rr}\nStrength: ${sig.strength}%`;
    navigator.clipboard.writeText(text).then(() => toast('Signal copied to clipboard! ✓', 'success')).catch(() => toast('Copy failed', 'error'));
  });

  // Add symbol
  $('addSymbolBtn').addEventListener('click', () => {
    const val = $('symbolSearch').value.trim().toUpperCase();
    if (!val) return;
    if (!SYMBOLS[STATE.activeType].find(s => s.ticker === val)) {
      SYMBOLS[STATE.activeType].push({ ticker: val, name: val, base: 100 });
    }
    $('symbolSearch').value = '';
    renderSymbolList();
    toast(`Added ${val} to watchlist`, 'info');
  });
  $('symbolSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { selectSymbol($('symbolSearch').value.trim().toUpperCase() || 'BTC/USDT'); $('symbolSearch').value = ''; } });

  // Log toggle
  $('toggleLog').addEventListener('click', () => {
    STATE.logOpen = !STATE.logOpen;
    $('logBody').classList.toggle('open', STATE.logOpen);
    $('toggleLog').textContent = STATE.logOpen ? '▲' : '▼';
  });
  $('analysisLog').querySelector('.log-header').addEventListener('click', e => {
    if (e.target.tagName !== 'BUTTON') $('toggleLog').click();
  });

  // Resize
  window.addEventListener('resize', () => renderer());
}

// ── Bootstrap ──────────────────────────────
function init() {
  animateBG();
  startClock();
  getAllSymbols().forEach(s => seedPrice(s.ticker));
  renderSymbolList();
  renderSignalsList();
  updateTicker();
  startLivePrices();
  bindEvents();
  log('TradeSignal AI v2.0 initialized.', 'success');
  log('Ready to scan markets. Select a symbol or click Scan Markets.', 'info');

  // Auto-load BTC after 800ms for demo
  setTimeout(() => selectSymbol('BTC/USDT'), 800);
  // Auto-scan after 3s
  setTimeout(() => scanAllMarkets(), 3200);
}

document.addEventListener('DOMContentLoaded', init);
