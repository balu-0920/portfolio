const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Hide any image that is missing, so no broken icons show */
$$('img').forEach((img) => {
  const drop = () => img.remove();
  if (img.complete && !img.naturalWidth) drop();
  else img.addEventListener('error', drop);
});

/* Theme */
const themeBtn = $('#theme-toggle');
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
  themeBtn.setAttribute('aria-label', `Switch to ${themeBtn.textContent.toLowerCase()} theme`);
  try { localStorage.setItem('theme', theme); } catch {}
}
let saved;
try { saved = localStorage.getItem('theme'); } catch {}
setTheme(saved || 'dark');
const toggleTheme = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
themeBtn.addEventListener('click', toggleTheme);

/* Navigation */
const menuBtn = $('#menu-btn');
const navList = $('#nav-links');
const setMenu = (open) => { navList.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); };
menuBtn.addEventListener('click', () => setMenu(!navList.classList.contains('open')));
navList.addEventListener('click', () => setMenu(false));

const spy = new IntersectionObserver((entries) => {
  entries.filter((e) => e.isIntersecting).forEach((e) => {
    $$('a', navList).forEach((a) => {
      if (a.hash === `#${e.target.id}`) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  });
}, { rootMargin: '-35% 0px -60% 0px' });
$$('#about, section[id]').forEach((s) => spy.observe(s));

/* Order book: same matching rules as TradeX's OrderBook.h.
   Best price first, oldest first; limit trades print at the sell order's price. */
const book = { BUY: new Map(), SELL: new Map() };   // price -> FIFO queue

const best = (side) => {
  const prices = [...book[side].keys()];
  if (!prices.length) return null;
  return side === 'BUY' ? Math.max(...prices) : Math.min(...prices);
};

function submit(side, price, qty, market = false) {
  const other = side === 'BUY' ? 'SELL' : 'BUY';
  const fills = [];
  let left = qty;
  while (left > 0) {
    const p = best(other);
    if (p === null || (!market && (side === 'BUY' ? p > price : p < price))) break;
    const queue = book[other].get(p);
    const take = Math.min(left, queue[0]);
    queue[0] -= take;
    left -= take;
    fills.push({ qty: take, price: market || side === 'BUY' ? p : price, level: p, side });
    if (!queue[0]) queue.shift();
    if (!queue.length) book[other].delete(p);
  }
  if (left > 0 && !market) {
    if (!book[side].has(price)) book[side].set(price, []);
    book[side].get(price).push(left);
  }
  fills.forEach(logTrade);
  return { fills, left };
}

function logTrade(f) {
  const li = document.createElement('li');
  li.innerHTML = `<span style="color:var(--${f.side === 'BUY' ? 'buy' : 'sell'})">${f.side === 'BUY' ? 'Buy' : 'Sell'} ${f.qty}</span><b>at ${f.price}</b>`;
  const tape = $('#tape');
  tape.querySelector('.empty')?.remove();
  tape.prepend(li);
  while (tape.children.length > 6) tape.lastChild.remove();
}

function render(touched) {
  const levels = (side) => [...book[side]].sort((a, b) => b[0] - a[0]);
  const asks = levels('SELL').slice(-5);
  const bids = levels('BUY').slice(0, 5);
  const sum = (q) => q.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...[...asks, ...bids].map(([, q]) => sum(q)));
  const row = ([p, q]) => `<li data-price="${p}" class="${p === touched ? 'hit' : ''}" style="--depth:${(sum(q) / max) * 100}%"><span>${p}</span><span>${sum(q)}</span><span>${q.length}</span></li>`;
  $('#asks').innerHTML = asks.map(row).join('');
  $('#bids').innerHTML = bids.map(row).join('');
  const b = best('BUY'), a = best('SELL');
  $('#spread').textContent = a !== null && b !== null ? `Spread ${a - b}` : 'One side is empty';
}

[[101, 20], [100, 35], [99, 25], [98, 50], [97, 30]].forEach(([p, q]) => submit('BUY', p, q));
[[103, 25], [104, 40], [105, 30], [106, 20], [107, 45]].forEach(([p, q]) => submit('SELL', p, q));
render();
$('#tape').innerHTML = '<li class="empty">No trades yet.</li>';
$('#t-market').addEventListener('change', (e) => { $('#t-price').disabled = e.target.checked; });

$('#ticket').addEventListener('submit', (e) => {
  e.preventDefault();
  const side = e.submitter?.value || 'BUY';
  const price = Number($('#t-price').value);
  const qty = Number($('#t-qty').value);
  const market = $('#t-market').checked;
  if (!(qty > 0) || (!market && !(price > 0))) return;
  const { fills, left } = submit(side, price, qty, market);
  const done = fills.map((f) => `${f.qty} at ${f.price}`).join(', ');
  $('#ex-log').textContent = fills.length
    ? `Filled ${done}.${left ? (market ? ` ${left} cancelled, no more orders to take.` : ` ${left} left waiting at ${price}.`) : ''}`
    : market ? 'Nothing to take on the other side, so the order was cancelled.' : `No match yet. ${side === 'BUY' ? 'Buy' : 'Sell'} ${qty} is waiting at ${price}.`;
  render(fills.length ? fills[fills.length - 1].level : price);
});

['#asks', '#bids'].forEach((id) => $(id).addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (li) $('#t-price').value = li.dataset.price;
}));

/* Simulated background orders */
let flowing = !calm;
let onScreen = true;
const flowBtn = $('#ex-flow');
const paintFlow = () => {
  flowBtn.textContent = flowing ? 'Pause market' : 'Run market';
  flowBtn.setAttribute('aria-pressed', flowing);
};
paintFlow();
flowBtn.addEventListener('click', () => { flowing = !flowing; paintFlow(); });
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe($('#asks').closest('.card'));

setInterval(() => {
  if (!flowing || !onScreen || document.hidden) return;
  const side = Math.random() < 0.5 ? 'BUY' : 'SELL';
  const offset = Math.floor(Math.random() * 5) - 1;
  const price = side === 'BUY' ? 102 - offset : 102 + offset;
  const { fills } = submit(side, price, 5 + Math.floor(Math.random() * 20));
  // keep the book small
  ['BUY', 'SELL'].forEach((s) => {
    const keys = [...book[s].keys()].sort((a, b) => (s === 'BUY' ? b - a : a - b));
    keys.slice(5).forEach((k) => book[s].delete(k));
    keys.forEach((k) => { const q = book[s].get(k); if (q?.length > 4) q.pop(); });
  });
  render(fills.length ? fills[0].level : price);
}, 1400);

/* Count-up figures, once */
if (!calm) {
  $$('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count);
    const digits = Number(el.dataset.decimals || 0);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 1100);
      el.textContent = (end * (1 - (1 - t) ** 3)).toFixed(digits) + (el.dataset.suffix || '');
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/* Crowd grid: same thresholds as crowd_detection.py (busiest cell decides) */
const grid = $('#crowd');
const counts = new Array(40).fill(0);
const cells = counts.map((_, i) => {
  const cell = grid.appendChild(document.createElement('button'));
  cell.type = 'button';
  cell.addEventListener('click', () => { counts[i] = (counts[i] + 1) % 5; drawCrowd(); });
  return cell;
});
let highSince = null;
let history = new Array(60).fill(0);
function drawCrowd() {
  cells.forEach((cell, i) => {
    cell.dataset.n = counts[i];
    cell.textContent = '●'.repeat(counts[i]);
    cell.setAttribute('aria-label', `Cell ${i + 1}: ${counts[i]} people`);
  });
  const max = Math.max(...counts);
  const level = max <= 1 ? 'LOW' : max === 2 ? 'MEDIUM' : 'HIGH';
  const out = $('#crowd-level');
  out.textContent = `Density ${level}`;
  out.style.color = { LOW: 'var(--buy)', MEDIUM: 'var(--warn)', HIGH: 'var(--sell)' }[level];
  $('#crowd-total').textContent = counts.reduce((a, b) => a + b, 0);
  if (level !== 'HIGH') highSince = null;
  else highSince ??= Date.now();
}
function seedCrowd() {
  counts.fill(0);
  [3, 10, 11, 19, 28, 33].forEach((i) => { counts[i] += 1; });
  counts[11] += 1;
  drawCrowd();
}
seedCrowd();
let walking = false;
$('#crowd-walk').addEventListener('click', (e) => {
  walking = !walking;
  e.currentTarget.setAttribute('aria-pressed', walking);
});
$('#crowd-surge').addEventListener('click', () => {
  const i = Math.floor(Math.random() * 40);
  counts[i] = 4;
  counts[(i + 1) % 40] = Math.max(counts[(i + 1) % 40], 2);
  drawCrowd();
});
$('#crowd-clear').addEventListener('click', () => { counts.fill(0); drawCrowd(); });
setInterval(() => {
  if ($('#panel-crowd').hidden || document.hidden) return;
  if (walking) {
    const full = counts.map((n, i) => (n ? i : -1)).filter((i) => i >= 0);
    for (let k = 0; k < 3 && full.length; k++) {
      const from = full[Math.floor(Math.random() * full.length)];
      const to = from + [-1, 1, -8, 8][Math.floor(Math.random() * 4)];
      if (counts[from] && to >= 0 && to < 40 && counts[to] < 4) { counts[from]--; counts[to]++; }
    }
    drawCrowd();
  }
  history = [...history.slice(1), counts.reduce((a, b) => a + b, 0)];
  const top = Math.max(10, ...history);
  $('#crowd-chart polyline').setAttribute('points', history.map((v, i) => `${(i / 59) * 300},${88 - (v / top) * 84}`).join(' '));
  if (highSince && Date.now() - highSince >= 5000) {
    const list = $('#alerts');
    if (!list.dataset.used) { list.innerHTML = ''; list.dataset.used = 1; }
    const li = document.createElement('li');
    li.innerHTML = `<span style="color:var(--sell)">SMS alert: high density</span><b>${new Date().toLocaleTimeString()}</b>`;
    list.prepend(li);
    while (list.children.length > 4) list.lastChild.remove();
    highSince = Date.now();
  }
}, 1000);

/* Crop explorer: Gaussian estimate from per-crop mean and spread of the dataset */
const CROPS = {"rice":[[351.05,47.58,112.33,23.69,82.27,6.43,236.18],[49.06,7.87,7.75,2.02,1.41,0.76,34.12]],"maize":[[342.18,48.44,59.1,22.39,65.09,6.25,84.77],[49.17,7.97,7.81,2.67,5.42,0.41,15.47]],"chickpea":[[186.04,67.79,218.49,18.87,16.86,7.34,80.06],[50.06,7.46,8.55,1.16,1.7,0.8,7.9]],"kidneybeans":[[105.99,67.54,59.81,20.12,21.61,5.75,105.92],[44.66,7.53,8.27,2.59,2.16,0.14,25.98]],"pigeonpeas":[[105.86,67.73,60.41,27.74,48.06,5.79,149.46],[48.88,7.26,7.46,5.69,10.91,0.83,32.82]],"mothbeans":[[108.82,48.01,60.28,28.19,53.16,6.83,51.2],[46.78,7.51,8.1,2.2,6.96,1.85,13.68]],"mungbean":[[106.94,47.28,59.3,28.53,85.5,6.72,48.4],[47.44,7.83,8.38,0.84,2.84,0.29,7.08]],"blackgram":[[185.78,67.47,57.59,29.97,65.12,7.13,67.88],[52.13,7.12,8.49,2.67,2.78,0.37,4.16]],"lentil":[[97.76,68.36,58.07,24.51,64.8,6.93,45.68],[50.32,7.3,7.9,3.3,2.92,0.55,5.6]],"pomegranate":[[98.22,18.75,113.23,21.84,90.13,6.43,107.53],[52.04,7.35,7.96,2.2,2.81,0.49,2.88]],"banana":[[435.23,82.01,139.36,27.38,80.36,5.98,104.63],[45.82,7.65,8.84,1.42,2.79,0.27,9.35]],"mango":[[103.16,27.18,86.14,31.21,50.16,5.77,94.7],[50.82,7.63,8.23,2.64,2.74,0.7,3.32]],"grapes":[[116.06,132.53,537.04,23.85,81.88,6.03,69.61],[51.43,7.58,8.51,9.69,1.17,0.3,2.94]],"watermelon":[[431.92,17.0,139.82,25.59,85.16,6.5,50.79],[51.76,7.5,8.54,0.85,2.94,0.28,5.84]],"muskmelon":[[435.63,17.72,139.5,28.66,92.34,6.36,24.69],[50.16,7.15,8.47,0.86,1.5,0.23,2.76]],"apple":[[106.14,134.22,536.43,22.63,92.33,5.93,112.65],[48.95,8.1,8.71,0.82,1.45,0.27,7.07]],"orange":[[101.18,16.55,33.32,22.77,92.17,7.02,110.47],[49.23,7.65,7.98,7.31,1.42,0.57,5.69]],"papaya":[[226.65,59.05,139.38,33.72,92.4,6.74,142.63],[50.38,7.02,8.16,6.23,1.41,0.15,64.07]],"coconut":[[111.01,16.93,87.97,27.41,94.84,5.98,175.69],[48.53,8.32,7.97,1.38,2.67,0.29,29.32]],"cotton":[[507.88,46.24,58.45,23.99,79.84,6.91,80.4],[47.95,7.31,8.44,1.13,3.04,0.62,11.18]],"jute":[[344.86,46.86,112.73,24.96,79.64,6.73,174.79],[45.18,7.16,8.69,1.18,5.48,0.44,15.0]],"coffee":[[439.26,28.74,86.18,25.54,58.87,6.79,158.07],[50.93,7.24,8.64,1.5,5.81,0.42,25.57]]};
const NAMES = ['Nitrogen', 'Phosphorus', 'Potassium', 'Temperature', 'Humidity', 'pH', 'Rainfall'];
const soil = $$('.soil');
function recommend() {
  const x = soil.map((s) => Number(s.value));
  soil.forEach((s) => { $('b', s.parentElement).textContent = s.value; });
  const scored = Object.entries(CROPS).map(([name, [mean, sd]]) => ({
    name, mean, sd,
    log: x.reduce((sum, v, i) => sum - 0.5 * ((v - mean[i]) / sd[i]) ** 2 - Math.log(sd[i]), 0),
  })).sort((a, b) => b.log - a.log);
  const peak = scored[0].log;
  const total = scored.reduce((a, c) => a + Math.exp((c.log - peak) / 8), 0);
  $('#crop-results').innerHTML = scored.slice(0, 3).map((c) => {
    const pct = (Math.exp((c.log - peak) / 8) / total) * 100;
    return `<li><div><span>${c.name}</span><span>${pct.toFixed(pct < 10 ? 1 : 0)}%</span></div><i style="--w:${pct}%"></i></li>`;
  }).join('');
  const first = scored[0];
  $('#crop-why').innerHTML = x.map((v, i) => {
    const z = (v - first.mean[i]) / first.sd[i];
    const [word, tone] = Math.abs(z) <= 2 ? ['fits', 'buy'] : [z > 0 ? 'too high' : 'too low', 'sell'];
    return `<li><span>${NAMES[i]}</span><b style="color:var(--${tone})">${word}</b></li>`;
  }).join('');
}
['rice', 'coffee', 'cotton', 'apple', 'chickpea', 'watermelon'].filter((n) => CROPS[n]).forEach((name) => {
  const b = $('#presets').appendChild(document.createElement('button'));
  b.type = 'button';
  b.className = 'chip';
  b.textContent = `${name[0].toUpperCase()}${name.slice(1)} field`;
  b.addEventListener('click', () => { soil.forEach((s, i) => { s.value = CROPS[name][0][i]; }); recommend(); });
});
soil.forEach((s) => s.addEventListener('input', recommend));
recommend();

/* Attendance planner: same 75% formulas as the tracker */
const startSubjects = () => [['Operating Systems', 32, 40], ['Computer Networks', 27, 38], ['DBMS', 30, 33]]
  .map(([name, present, total]) => ({ name, present, total }));
let subjects = startSubjects();
let marks = [];
function drawAttendance() {
  $('#att-subjects').innerHTML = subjects.map((s, i) => {
    const pct = s.total ? (s.present / s.total) * 100 : 0;
    const safe = pct >= 75;
    const n = safe ? Math.floor(s.present / 0.75 - s.total) : Math.ceil((0.75 * s.total - s.present) / 0.25);
    const word = n === 1 ? 'class' : 'classes';
    return `<div class="subject" style="--tone:var(--${safe ? 'buy' : 'sell'})"><h5>${s.name}</h5>
      <div class="ring" style="--p:${pct}%"><b>${pct.toFixed(1)}%</b></div>
      <p>${safe ? `You can skip ${n} ${word}` : `Attend the next ${n} ${word}`}</p>
      <span class="note">${s.present} of ${s.total} attended</span>
      <div class="buttons"><button type="button" class="chip" data-i="${i}" data-p="1">Attended</button><button type="button" class="chip" data-i="${i}" data-p="0">Missed</button></div></div>`;
  }).join('');
  const p = subjects.reduce((a, s) => a + s.present, 0);
  const t = subjects.reduce((a, s) => a + s.total, 0);
  $('#att-overall').textContent = `${((p / t) * 100).toFixed(1)}% overall`;
}
$('#att-subjects').addEventListener('click', (e) => {
  const b = e.target.closest('[data-i]');
  if (!b) return;
  const { i, p } = b.dataset;
  subjects[i].total++;
  subjects[i].present += Number(p);
  marks.push([i, Number(p)]);
  drawAttendance();
  $(`#att-subjects [data-i="${i}"][data-p="${p}"]`).focus();
});
$('#att-undo').addEventListener('click', () => {
  const last = marks.pop();
  if (!last) return;
  subjects[last[0]].total--;
  subjects[last[0]].present -= last[1];
  drawAttendance();
});
$('#att-reset').addEventListener('click', () => { subjects = startSubjects(); marks = []; drawAttendance(); });
drawAttendance();

/* Weather: live conditions from Open-Meteo (no API key needed) */
let weather = null;
let fahrenheit = false;
let recent = [];
let latest = 0;
const sky = (code) => {
  if (code === 0) return ['Clear sky', 'rgb(224 164 76 / .35)'];
  if (code <= 3) return ['Partly cloudy', 'rgb(130 150 180 / .32)'];
  if (code <= 48) return ['Fog', 'rgb(150 150 150 / .32)'];
  if (code <= 67 || (code >= 80 && code <= 82)) return ['Rain', 'rgb(70 120 200 / .35)'];
  if (code <= 86) return ['Snow', 'rgb(170 210 235 / .35)'];
  return ['Thunderstorm', 'rgb(130 90 190 / .38)'];
};
function drawWeather() {
  if (!weather) return;
  const { place, now } = weather;
  const deg = (c) => `${Math.round(fahrenheit ? (c * 9) / 5 + 32 : c)}°${fahrenheit ? 'F' : 'C'}`;
  const [label, tone] = sky(now.weather_code);
  $('#sky').style.setProperty('--sky', tone);
  $('#w-place').textContent = place;
  $('#w-temp').textContent = deg(now.temperature_2m);
  $('#w-desc').textContent = label;
  $('#w-stats').innerHTML = [['Feels like', deg(now.apparent_temperature)], ['Humidity', `${now.relative_humidity_2m}%`], ['Wind', `${now.wind_speed_10m} km/h`], ['Pressure', `${Math.round(now.pressure_msl)} hPa`]]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}
function weatherMessage(text) {
  weather = null;
  $('#w-place').textContent = text;
  $('#w-temp').textContent = '';
  $('#w-desc').textContent = '';
  $('#w-stats').innerHTML = '';
}
async function lookUp(city) {
  const request = ++latest;   // ignore replies from older searches
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); };
  weatherMessage(`Loading ${city}...`);
  try {
    const hit = (await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`)).results?.[0];
    if (request !== latest) return;
    if (!hit) return weatherMessage(`No city found for "${city}". Check the spelling.`);
    const data = await get(`https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,pressure_msl`);
    if (request !== latest) return;
    weather = { place: [hit.name, hit.country].filter(Boolean).join(', '), now: data.current };
    drawWeather();
    recent = [hit.name, ...recent.filter((r) => r !== hit.name)].slice(0, 5);
    drawRecent();
  } catch {
    if (request === latest) weatherMessage('Weather did not load. Check your connection and search again.');
  }
}
function drawRecent() {
  const names = [...new Set([...recent, 'Jabalpur', 'Bengaluru', 'Hyderabad'])].slice(0, 5);
  $('#w-recent').replaceChildren(...names.map((name) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = name;
    b.addEventListener('click', () => lookUp(name));
    return b;
  }));
}
drawRecent();
$('#w-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const city = $('#w-city').value.trim();
  if (city) lookUp(city);
});
$('#w-unit').addEventListener('click', (e) => {
  fahrenheit = !fahrenheit;
  e.currentTarget.textContent = fahrenheit ? 'Show °C' : 'Show °F';
  drawWeather();
});

/* Project selector */
const projects = $$('.project');
const tabs = $$('.tabs button');
const filterBtns = $$('[data-filter]');
const skillBtns = $$('.skills button');
const status = $('#filter-status');
const panelOf = (tab) => $(`#${tab.getAttribute('aria-controls')}`);

function select(tab) {
  tabs.forEach((t) => { t.setAttribute('aria-selected', t === tab); t.tabIndex = t === tab ? 0 : -1; });
  projects.forEach((p) => { p.hidden = p !== panelOf(tab); });
  if (tab.id === 'tab-weather' && !weather) lookUp('Jabalpur');
}
tabs.forEach((tab) => {
  tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
  tab.addEventListener('click', () => select(tab));
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const visible = tabs.filter((t) => !t.hidden);
    const next = visible[(visible.indexOf(tab) + step + visible.length) % visible.length];
    select(next);
    next.focus();
  });
});

function showOnly(test) {
  tabs.forEach((t) => { t.hidden = !test(t); });
  const current = tabs.find((t) => !t.hidden && t.getAttribute('aria-selected') === 'true');
  select(current || tabs.find((t) => !t.hidden));
  $$('.tags li').forEach((li) => li.classList.remove('match'));
}
function resetFilters(category = 'all') {
  showOnly((t) => category === 'all' || t.dataset.category.split(' ').includes(category));
  filterBtns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.filter === category));
  skillBtns.forEach((b) => b.setAttribute('aria-pressed', 'false'));
  status.textContent = '';
}
filterBtns.forEach((b) => b.addEventListener('click', () => resetFilters(b.dataset.filter)));

skillBtns.forEach((btn) => {
  btn.type = 'button';
  btn.setAttribute('aria-pressed', 'false');
  btn.addEventListener('click', () => {
    const skill = btn.textContent.trim();
    const uses = (t) => $$('.tags li', panelOf(t)).some((li) => li.textContent.trim() === skill);
    const count = tabs.filter(uses).length;
    resetFilters();
    btn.setAttribute('aria-pressed', 'true');
    if (!count) {
      status.textContent = `No project here is tagged ${skill} yet, so all are shown.`;
    } else {
      showOnly(uses);
      filterBtns.forEach((b) => b.setAttribute('aria-pressed', 'false'));
      $$('.tags li').forEach((li) => li.classList.toggle('match', li.textContent.trim() === skill));
      status.textContent = `${count} ${count === 1 ? 'project uses' : 'projects use'} ${skill}. Select All to reset.`;
    }
    $('#projects').scrollIntoView();
  });
});

/* Case studies */
$$('[data-open]').forEach((b) => b.addEventListener('click', () => $(`#${b.dataset.open}`).showModal()));
$$('dialog').forEach((d) => {
  d.addEventListener('click', (e) => {
    const r = d.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target === d && outside) d.close();
  });
  $('.close', d)?.addEventListener('click', () => d.close());
});

/* Command palette */
const cmd = $('#cmd');
const cmdInput = $('#cmd-input');
const go = (id) => () => $(id).scrollIntoView();
const open = (id) => () => $(id).showModal();
const demo = (name) => () => { resetFilters(); select($(`#tab-${name}`)); $('#projects').scrollIntoView(); };
const commands = [
  ['Try the TradeX order book', demo('tradex')],
  ['Try the crowd density demo', demo('crowd')],
  ['Try the crop explorer', demo('agri')],
  ['Try the attendance planner', demo('attendance')],
  ['Try WeatherNow', demo('weather')],
  ['Go to projects', go('#projects')],
  ['Go to skills', go('#skills')],
  ['Go to coding journey and achievements', go('#profiles')],
  ['Go to education', go('#education')],
  ['Go to contact', go('#contact')],
  ['Case study: TradeX C++ matching engine', open('#modal-tradex')],
  ['Case study: crowd management', open('#modal-crowd')],
  ['Case study: smart agriculture', open('#modal-agri')],
  ['Case study: attendance tracker', open('#modal-attendance')],
  ['Case study: WeatherNow', open('#modal-weathernow')],
  ['Open GitHub profile', () => window.open('https://github.com/balu-0920', '_blank', 'noopener')],
  ['Switch light or dark theme', toggleTheme],
];
let selected = 0;
let matches = commands;
const run = (c) => { cmd.close(); c[1](); };
function drawCommands() {
  $('#cmd-list').replaceChildren(...matches.map((c, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c[0];
    b.className = i === selected ? 'selected' : '';
    b.addEventListener('click', () => run(c));
    li.appendChild(b);
    return li;
  }));
  $('#cmd-list .selected')?.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if ($('dialog[open]')) return;
  cmdInput.value = '';
  matches = commands;
  selected = 0;
  drawCommands();
  cmd.showModal();
}
$('#cmd-trigger').addEventListener('click', openPalette);
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (cmd.open) cmd.close(); else openPalette();
  }
});
cmdInput.addEventListener('input', () => {
  const q = cmdInput.value.toLowerCase().trim();
  matches = commands.filter((c) => c[0].toLowerCase().includes(q));
  selected = 0;
  drawCommands();
});
cmdInput.addEventListener('keydown', (e) => {
  if (!matches.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
    drawCommands();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    run(matches[selected]);
  }
});

/* Contact form (EmailJS) */
const form = $('#contact-form');
const send = $('#send');
const formStatus = $('#form-status');
const say = (text, color) => { formStatus.textContent = text; formStatus.style.color = `var(${color})`; };
window.emailjs?.init('a7PA4PTwAfktazLXG');

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!form.checkValidity()) return say('Enter your name, a valid email and a message.', '--sell');
  if (!window.emailjs) return say('The mail service did not load. Reload the page and try again.', '--sell');
  send.disabled = true;
  send.textContent = 'Sending...';
  emailjs.sendForm('service_61v557n', 'template_lt53pv8', form)
    .then(() => { say('Message sent.', '--buy'); form.reset(); })
    .catch((err) => { console.error(err); say('Message not sent. Please try again.', '--sell'); })
    .finally(() => { send.disabled = false; send.textContent = 'Send message'; });
});
