/* ============================================================
   Vanilla Weather - front-end logic (no jQuery)
   Renders the forecast UI from /weather/:city responses.
   ============================================================ */
(() => {
  'use strict';

  const qs = s => document.querySelector(s);
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  const QUICK_PICKS = [
    { city: 'Cairo', flag: '\u25F1' },      /* placeholder - see note */
  ];
  // Real quick picks (flags kept simple and safe):
  QUICK_PICKS.length = 0;
  QUICK_PICKS.push({ city: 'Cairo', emoji: '\uD83C\uDDF7' });          /* Egypt   */
  QUICK_PICKS.push({ city: 'London', emoji: '\uD83C\uDDEC\uD83C\uDDE7' }); /* United Kingdom */
  QUICK_PICKS.push({ city: 'New York', emoji: '\uD83C\uDDFA\uD83C\uDDE6' }); /* USA     */
  QUICK_PICKS.push({ city: 'Tokyo', emoji: '\uD83C\uDDEF\uD83C\uDDF5' });   /* Japan    */
  QUICK_PICKS.push({ city: 'Berlin', emoji: '\uD83C\uDDE9\uD83C\uDDEA' });   /* Germany  */
  QUICK_PICKS.push({ city: 'Paris', emoji: '\uD83C\uDDEB\uD83C\uDDF7' });     /* France   */

  const MAX_SAVED = 8;

  let lastData = null;      /* cache so unit toggle can re-render */
  let busy = false;

  /* ---------- tiny helpers ---------- */
  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const round = n => Math.round(Number(n));

  /* ---------- condition detection & fallback icons ---------- */
  function condKey(text) {
    const t = String(text || '').toLowerCase();
    if (/thunder|storm/i.test(t)) return 'thunder';
    if (/snow|sleet|blizzard|ice|flurries/i.test(t)) return 'snow';
    if (/rain|drizzle|shower/i.test(t)) return 'rain';
    if (/fog|haze|mist/i.test(t)) return 'fog';
    if (/cloud|overcast/i.test(t)) return 'cloudy';
    return 'clear';
  }

  const EMOJI = { clear: '\u2604', thunder: '\u26A1', snow: '\u2744', rain: '\uD83C\uDF27', fog: '\uD83C\uDF2B', cloudy: '\u2601' };

  function iconHTML(iconUrl, small) {
    const cls = 'wicon-wrap' + (small ? ' sm' : '');
    const fb = EMOJI[iconHtmlFallbackKey()] || '';
    if (!iconUrl) return `<span class="${cls}" title="Weather icon"><span class="wicon-fallback">${fb}</span></span>`;
    return `<span class="${cls}"><img src="${esc(iconUrl)}" alt="" loading="lazy"
      onerror="this.closest('.wicon-wrap').classList.add('no-img')"><span class="wicon-fallback">${fb}</span></span>`;
  }

  /* fallback emoji depends on current theme cond + day/night */
  function iconHtmlFallbackKey() { return window.__vwCond || 'clear'; }
  function iconFor(entry, small) {
    const key = condKey(entry && entry.condition && entry.condition.text);
    if (window.__vwNight) key = (key === 'clear' ? 'clear-night' : key);
    return iconHTML(entry && entry.condition && entry.condition.icon, small);
  }

  /* ---------- temperature unit ---------- */
  function fmtT(cVal, fVal) {
    const u = store.get('vw-unit', 'C');
    if (u === 'F') return round(fVal);
    return round(cVal);
  }

  function syncUnitButton() {
    const btn = qs('#unitToggle');
    if (!btn) return;
    btn.innerHTML = '&#176;' + store.get('vw-unit', 'C');
  }

  /* ---------- theming ---------- */
  function applyTheme(data) {
    const body = document.body;
    let key = condKey(data && data.current && data.current.condition && data.current.condition.text);
    if (key === 'clear') {
      const hour = localHour(data && data.location && data.location.localtime);
      key = (hour >= 6 && hour < 19) ? 'clear-day' : 'clear-night';
    }
    window.__vwCond = key;
    window.__vwNight = key === 'clear-night';
    body.dataset.cond = key;
    document.title = `Vanilla Weather - ${(data && data.location && data.location.name) || 'Forecast'} \u00B7 ${fmtT(data && data.current && data.current.temp_c, data && data.current && data.current.temp_f)}\u00B0`;
  }

  function localHour(localtime) {
    if (!localtime) return 12;
    const s = String(localtime).trim().replace(/(\d{4}-\d{2}-\d{2}) /, '$1T');
    const d = new Date(s);
    return isNaN(d.getTime()) ? 12 : d.getHours();
  }

  /* ---------- rendering ---------- */
  function render(data) {
    lastData = data;
    applyTheme(data);
    const loc = data.location || {};
    const cur = data.current || {};
    const hours = (data.forecast && data.forecast.forecastday && data.forecast.forecastday[0] && data.forecast.forecastday[0].hour) || [];
    const days = (data.forecast && data.forecast.forecastday) || [];

    let html = '';

    /* Hero card */
    const stats = buildStats(cur);
    html += `
      <div class="hero glass rise-in">
        <div class="hero-main">
          ${iconFor(cur)}
          <div class="temp-block">
            <span class="temp">${fmtT(cur.temp_c, cur.temp_f)}</span>
            <span class="deg">&deg;${store.get('vw-unit', 'C')}</span>
          </div>
        </div>
        <div class="hero-side">
          <h1><span class="country-flag">${esc(loc.countryFlag || '')}</span>${esc(loc.name || 'Unknown city')}, ${esc(loc.country || '')}</h1>
          <p class="cond-line">${esc(cur.condition && cur.condition.text) || '--'}</p>
          ${loc.localtime ? `<div class="time-chip">\u{1F552} Local time: ${esc(fmtLocalTime(loc.localtime))}</div>` : ''}
        </div>
      </div>`;

    if (stats.length) {
      html += `
      <div class="stats-grid">
        ${stats.map(s => `<div class="stat"><div class="stat-label">${esc(s.label)}</div><div class="stat-value">${esc(s.value)}</div></div>`).join('')}
      </div>`;
    }

    /* Hourly strip */
    if (hours.length) {
      const picked = pickHours(hours, loc.localtime);
      html += `
      <section class="hours-card glass rise-in">
        <h2 class="section-title">Hourly forecast</h2>
        <div class="hours-strip">
          ${picked.map(h => `<div class="hour"><div class="hour-label">${esc((h.time || '').slice(0, 5))}</div><div class="hour-icon">${iconFor(h, true)}</div><div class="hour-temp">${fmtT(h.temp_c, h.temp_f)}\u00B0</div></div>`).join('')}
        </div>
      </section>`;
    }

    /* Daily forecast */
    if (days.length) {
      const shown = days.slice(0, 7);
      let gmin = Math.min(...shown.map(d => d.day.mintemp_c));
      let gmax = Math.max(...shown.map(d => d.day.maxtemp_c));
      html += `
      <section class="days-card glass rise-in">
        <h2 class="section-title">${shown.length > 1 ? 'Forecast' : 'Today&rsquo;s range'} &middot; ${esc(loc.country || '')}</h2>
        <div class="days-grid">
          ${shown.map((d, i) => {
            const mn = Number(d.day.mintemp_c), mx = Number(d.day.maxtemp_c);
            const span = Math.max(gmax - gmin, 1);
            const leftPct = ((mn - gmin) / span * 100).toFixed(1);
            const wPct = Math.min((mx - mn) / span * 100, 100).toFixed(1);
            return `
            <div class="day-card">
              <div class="day-name">${i === 0 ? 'Today' : esc(dayName(d.date))}</div>
              <div class="day-icon">${iconFor(d, true)}</div>
              <div class="range-track"><div class="range-fill" style="left:${leftPct}%;min-width:6px;width:${wPct}%"></div></div>
              <div class="day-temps"><span class="day-tmax">${fmtT(d.day.maxtemp_c, d.day.maxtemp_f)}\u00B0</span><span class="day-tmin">${fmtT(d.day.mintemp_c, d.day.mintemp_f)}\u00B0</span></div>
            </div>`;
          }).join('')}
        </div>
      </section>`;
    }

    if (!hours.length && !days.length) {
      html += `<div class="loading-card glass"><p>We only got the current conditions for <strong>${esc(loc.name || 'this city')}</strong>. Future weather coming soon.</p></div>`;
    }

    qs('#content').innerHTML = html;
  }

  function buildStats(cur) {
    const u = store.get('vw-unit', 'C');
    const stats = [];
    if (cur.humidity != null) stats.push({ label: 'Humidity', value: round(cur.humidity) + '%' });
    if (cur.wind_kph != null) {
      const dir = cur.wind_dir ? ` ${esc(String(cur.wind_dir).toUpperCase())}` : '';
      stats.push({ label: 'Wind', value: (u === 'F' ? round(Number(cur.wind_kph) / 1.60934) + ' mph' : round(cur.wind_kph) + ' km/h') + dir });
    }
    if (cur.feelslike_c != null || cur.feelslike_f != null) stats.push({ label: 'Feels like', value: fmtT(cur.feelslike_c, cur.feelslike_f) + '\u00B0' });
    if (cur.pressure_mb != null) stats.push({ label: 'Pressure', value: round(cur.pressure_mb) + ' hPa' });
    else if (cur.cloud_cover != null) stats.push({ label: 'Cloud cover', value: round(cur.cloud_cover) + '%' });
    return stats.slice(0, 4);
  }

  function fmtLocalTime(localtime) {
    const s = String(localtime).trim().replace(/(\d{4}-\d{2}-\d{2}) /, '$1T');
    const d = new Date(s);
    if (isNaN(d.getTime())) return localtime;
    const h = String(d.getHours()).padStart(2, '0'), m = String(d.getMinutes()).padStart(2, '0');
    const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
    return `${wd} ${h}:${m}`;
  }

  function dayName(dateStr) {
    try { return new Date(dateStr + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' }); }
    catch (e) { return dateStr; }
  }

  function pickHours(hours, localtime) {
    let startIdx = -1;
    const s = String(localtime || '').trim().replace(/(\d{4}-\d{2}-\d{2}) /, '$1T');
    const now = new Date(s);
    if (!isNaN(now.getTime())) {
      const h = Math.floor(now.getHours());
      startIdx = hours.findIndex(e => (e.time || '').slice(0, 2) === String(h).padStart(2, '0'));
      if (startIdx < 0) startIdx = 0;
    } else {
      startIdx = 9; // fallback: show the day starting at 09:00
    }
    const picked = [];
    for (let i = 0; i < 12 && startIdx + i < hours.length; i++) picked.push(hours[startIdx + i]);
    return picked;
  }

  /* ---------- places / chips ---------- */
  function renderPicks() {
    const savedWrap = qs('#savedPicks');
    const quickWrap = qs('#quickPicks');
    if (!savedWrap || !quickWrap) return;

    const saved = store.get('vw-saved', []);
    savedWrap.innerHTML = saved.length
      ? saved.map(p => `<button type="button" class="place-chip" data-city="${esc(p.city)}">${esc(p.emoji)} ${esc(p.city)} <span class="x" title="Remove">\u2715</span></button>`).join('')
      : '<span style="color:var(--faint);font-size:13.5px">Nothing saved yet &mdash; tap a quick pick to pin it here.</span>';

    quickWrap.innerHTML = QUICK_PICKS.map(p =>
      `<button type="button" class="place-chip" data-city="${esc(p.city)}">${p.emoji} ${esc(p.city)}</button>`).join('');

    [savedWrap, quickWrap].forEach(w => {
      w.querySelectorAll('.place-chip').forEach(chip => {
        chip.addEventListener('click', e => {
          const city = chip.dataset.city;
          if (!city) return;
          if (e.target.closest && e.target.closest('.x')) { removeSaved(city); renderPicks(); return; }
          qs('#city').value = city;
          searchCity(city);
        });
      });
    });
  }

  function toggleSaved(city) {
    let saved = store.get('vw-saved', []);
    const existing = saved.find(s => s.city.toLowerCase() === city.toLowerCase());
    if (existing) return;
    const pick = QUICK_PICKS.find(p => p.city.toLowerCase() === city.toLowerCase()) || { emoji: '\uD83D\uDCCD' };
    saved.unshift({ city: city, emoji: pick.emoji });
    saved = saved.slice(0, MAX_SAVED);
    store.set('vw-saved', saved);
  }

  function removeSaved(city) {
    let saved = store.get('vw-saved', []);
    saved = saved.filter(s => s.city.toLowerCase() !== city.toLowerCase());
    store.set('vw-saved', saved);
  }

  /* ---------- search / fetch ---------- */
  function showLoading(msg) {
    qs('#content').innerHTML = `
      <div class="loading-card glass rise-in">
        <div class="loading-dots"><span></span><span></span><span></span></div>
        <p>${msg}</p>
      </div>`;
  }

  function showError(city) {
    qs('#content').innerHTML = `
      <div class="error-card glass rise-in">
        <div class="emoji">\uD83C\uDF2A\uFE0F</div>
        <p>The weather service couldn&rsquo;t find or fetch data for <strong>&ldquo;${esc(city)}&rdquo;</strong>. Check the spelling and try again.</p>
        <button type="button" class="retry-btn" id="retryBtn">Try again</button>
      </div>`;
    const btn = qs('#retryBtn');
    if (btn) btn.addEventListener('click', () => searchCity(city));
  }

  function searchCity(city) {
    city = String(city || '').trim();
    if (!city || busy) return;
    busy = true;
    showLoading('Fetching the skies for <strong>' + esc(city) + '</strong>&hellip;');
    fetch('/weather/' + encodeURIComponent(city))
      .then(res => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(data => {
        if (!data || !data.location) throw new Error('Bad payload');
        render(data);
        qs('#city').value = city;
        toggleSaved(city);
        renderPicks();
        qs('#content').classList.remove('rise-in'); /* keep animation simple */
      })
      .catch(err => {
        console.error('Weather fetch failed:', err);
        showError(city);
      })
      .finally(() => { busy = false; });
  }

  /* ---------- init ---------- */
  function init() {
    syncUnitButton();
    renderPicks();

    const form = qs('#searchForm');
    if (form) form.addEventListener('submit', e => {
      e.preventDefault();
      searchCity(qs('#city').value);
    });

    const unitBtn = qs('#unitToggle');
    if (unitBtn) unitBtn.addEventListener('click', () => {
      const cur = store.get('vw-unit', 'C');
      store.set('vw-unit', cur === 'C' ? 'F' : 'C');
      syncUnitButton();
      if (lastData) render(lastData);
    });

    /* auto-load the most recently saved city, like a real app remembers */
    const saved = store.get('vw-saved', []);
    if (saved.length) {
      const first = saved[0];
      qs('#city').value = first.city;
      searchCity(first.city);
    } else {
      qs('#content').innerHTML = `
        <div class="state-card glass rise-in">
          <div class="emoji"><img src="/logo.svg" alt="Vanilla Weather logo"></div>
          <h2>Welcome to Vanilla Weather</h2>
          <p>Type a city in the search bar above, or tap one of the quick picks below, and your forecast will appear here.</p>
        </div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
