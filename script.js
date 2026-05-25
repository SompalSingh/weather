/* ===================================================
   WeatherSphere — Complete JavaScript
   Vanilla JS | Async/Await | Fetch API | Service Worker
   =================================================== */

'use strict';

// ─── CONFIG ─────────────────────────────────────────────────────────────────
const CONFIG = {
  // TODO: Replace with your OpenWeatherMap API key from https://openweathermap.org/api
  API_KEY: 'a1c01035a1db61d7b1c347299b540469',
  BASE_URL: 'https://api.openweathermap.org/data/2.5',
  GEO_URL:  'https://api.openweathermap.org/geo/1.0',
  AQI_URL:  'https://api.openweathermap.org/data/2.5/air_pollution',
  ICON_URL: 'https://openweathermap.org/img/wn',
  MAX_RECENT: 6,
  PLACEHOLDER_TEXTS: [
    'Search for a city...',
    'Try "New York"...',
    'Try "London"...',
    'Try "Tokyo"...',
    'Try "Sydney"...',
    'Try "Paris"...',
  ],
};

// ─── APP STATE ───────────────────────────────────────────────────────────────
const state = {
  unit: 'metric',       // 'metric' (°C) or 'imperial' (°F)
  theme: 'light',       // 'light' | 'dark'
  currentCity: '',
  currentCoords: null,  // { lat, lon }
  recentSearches: JSON.parse(localStorage.getItem('weatherRecentSearches') || '[]'),
  sliderOffset: 0,
};

// ─── DOM REFS ─────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const DOM = {
  body:           document.body,
  searchInput:    $('searchInput'),
  searchBtn:      $('searchBtn'),
  themeToggle:    $('themeToggle'),
  themeIcon:      $('themeIcon'),
  unitToggle:     $('unitToggle'),
  unitC:          $('unitC'),
  unitF:          $('unitF'),
  locationBtn:    $('locationBtn'),
  loader:         $('loader'),
  errorMessage:   $('errorMessage'),
  errorTitle:     $('errorTitle'),
  errorDesc:      $('errorDesc'),
  retryBtn:       $('retryBtn'),
  weatherContent: $('weatherContent'),
  recentSearches: $('recentSearches'),
  recentList:     $('recentList'),
  clearHistory:   $('clearHistory'),
  offlineBanner:  $('offlineBanner'),
  particles:      $('particles'),
  hourlySlider:   $('hourlySlider'),
  sliderPrev:     $('sliderPrev'),
  sliderNext:     $('sliderNext'),
  // Weather display fields
  cityName:       $('cityName'),
  countryDate:    $('countryDate'),
  weatherIcon:    $('weatherIcon'),
  temperature:    $('temperature'),
  tempUnitDisplay:$('tempUnitDisplay'),
  weatherDesc:    $('weatherDesc'),
  feelsLike:      $('feelsLike'),
  humidity:       $('humidity'),
  windSpeed:      $('windSpeed'),
  pressure:       $('pressure'),
  visibility:     $('visibility'),
  sunrise:        $('sunrise'),
  sunset:         $('sunset'),
  forecastGrid:   $('forecastGrid'),
  aqiValue:       $('aqiValue'),
  aqiCircle:      $('aqiCircle'),
  aqiStatus:      $('aqiStatus'),
  aqiDesc:        $('aqiDesc'),
  aqiPollutants:  $('aqiPollutants'),
};

// ─── UTILITY: Convert Kelvin / raw temp to display value ─────────────────────
function formatTemp(kelvin) {
  // API returns metric (°C) when unit=metric, imperial (°F) when unit=imperial
  return Math.round(kelvin);
}

// Build unit symbol string
function unitSymbol() {
  return state.unit === 'metric' ? '°C' : '°F';
}

// Wind speed unit string
function windUnit() {
  return state.unit === 'metric' ? 'm/s' : 'mph';
}

// ─── UTILITY: Format Unix timestamp to time string ────────────────────────────
function formatTime(unixTs, tzOffset = 0) {
  const date = new Date((unixTs + tzOffset) * 1000);
  const h = date.getUTCHours();
  const m = String(date.getUTCMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}:${m} ${ampm}`;
}

// ─── UTILITY: Format Unix timestamp to day name ──────────────────────────────
function formatDay(unixTs, tzOffset = 0) {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const date = new Date((unixTs + tzOffset) * 1000);
  return days[date.getUTCDay()];
}

// ─── UTILITY: Full date string ───────────────────────────────────────────────
function formatFullDate(tzOffset = 0) {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const local = new Date(utc + tzOffset * 1000);
  return local.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

// ─── UTILITY: Weather icon URL ───────────────────────────────────────────────
function iconUrl(code, size = '2x') {
  return `${CONFIG.ICON_URL}/${code}@${size}.png`;
}

// ─── UTILITY: Map OWM condition to background theme ──────────────────────────
function weatherTheme(main) {
  const map = {
    Clear: 'clear', Clouds: 'clouds', Rain: 'rain', Drizzle: 'drizzle',
    Snow: 'snow', Thunderstorm: 'thunderstorm',
    Mist: 'mist', Smoke: 'mist', Haze: 'mist',
    Dust: 'mist', Fog: 'mist', Sand: 'mist',
    Ash: 'mist', Squall: 'clouds', Tornado: 'thunderstorm',
  };
  return map[main] || 'clear';
}

// ─── UTILITY: AQI level metadata ─────────────────────────────────────────────
function aqiMeta(aqi) {
  const levels = [
    null,
    { label: 'Good',      cls: 'good',      desc: 'Air quality is satisfactory. Air pollution poses little or no risk.' },
    { label: 'Fair',      cls: 'fair',      desc: 'Air quality is acceptable. There may be some concern for very sensitive people.' },
    { label: 'Moderate',  cls: 'moderate',  desc: 'Sensitive groups may experience health effects. General public unlikely to be affected.' },
    { label: 'Poor',      cls: 'poor',      desc: 'Everyone may begin to experience health effects. Sensitive groups more serious effects.' },
    { label: 'Very Poor', cls: 'very-poor', desc: 'Health warnings of emergency conditions. Everyone likely to be affected.' },
  ];
  return levels[aqi] || levels[1];
}

// ─── SHOW / HIDE UI STATES ───────────────────────────────────────────────────
function showLoader() {
  DOM.loader.style.display = 'flex';
  DOM.errorMessage.style.display = 'none';
  DOM.weatherContent.style.display = 'none';
  const idle = document.getElementById('idleState');
  if (idle) idle.style.display = 'none';
  const apiWarn = document.getElementById('apikeyWarning');
  if (apiWarn) apiWarn.style.display = 'none';
}

function showError(title = 'City Not Found', desc = 'Please check the city name and try again.') {
  DOM.loader.style.display = 'none';
  DOM.weatherContent.style.display = 'none';
  DOM.errorTitle.textContent = title;
  DOM.errorDesc.textContent  = desc;
  DOM.errorMessage.style.display = 'block';
}

function showWeather() {
  DOM.loader.style.display = 'none';
  DOM.errorMessage.style.display = 'none';
  DOM.weatherContent.style.display = 'block';
}

function hideAll() {
  DOM.loader.style.display = 'none';
  DOM.errorMessage.style.display = 'none';
  DOM.weatherContent.style.display = 'none';
}

// ─── API CALLS ───────────────────────────────────────────────────────────────

/**
 * Fetch current weather and 5-day forecast by city name
 */
async function fetchWeatherByCity(city) {
  const url = `${CONFIG.BASE_URL}/weather?q=${encodeURIComponent(city)}&units=${state.unit}&appid=${CONFIG.API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw { status: res.status, message: await res.text() };
  return res.json();
}

/**
 * Fetch current weather by geographic coordinates
 */
async function fetchWeatherByCoords(lat, lon) {
  const url = `${CONFIG.BASE_URL}/weather?lat=${lat}&lon=${lon}&units=${state.unit}&appid=${CONFIG.API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw { status: res.status, message: await res.text() };
  return res.json();
}

/**
 * Fetch 5-day / 3-hour forecast by coordinates
 */
async function fetchForecast(lat, lon) {
  const url = `${CONFIG.BASE_URL}/forecast?lat=${lat}&lon=${lon}&units=${state.unit}&appid=${CONFIG.API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) throw { status: res.status, message: await res.text() };
  return res.json();
}

/**
 * Fetch Air Quality Index by coordinates
 */
async function fetchAQI(lat, lon) {
  const url = `${CONFIG.AQI_URL}?lat=${lat}&lon=${lon}&appid=${CONFIG.API_KEY}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

// ─── RENDER FUNCTIONS ────────────────────────────────────────────────────────

/**
 * Render current weather card from API response
 */
function renderCurrentWeather(data) {
  const { name, sys, main, weather, wind, visibility, timezone } = data;
  const w = weather[0];

  // Location & date
  DOM.cityName.textContent = `${name}, ${sys.country}`;
  DOM.countryDate.innerHTML = `<i class="fas fa-calendar-day"></i> ${formatFullDate(timezone)}`;

  // Icon
  DOM.weatherIcon.src = iconUrl(w.icon, '4x');
  DOM.weatherIcon.alt = w.description;

  // Temperature
  DOM.temperature.textContent = formatTemp(main.temp);
  DOM.tempUnitDisplay.textContent = unitSymbol();
  DOM.weatherDesc.textContent = w.description;
  DOM.feelsLike.textContent = `${formatTemp(main.feels_like)}${unitSymbol()}`;

  // Stats
  DOM.humidity.textContent  = `${main.humidity}%`;
  DOM.windSpeed.textContent = `${Math.round(wind.speed)} ${windUnit()}`;
  DOM.pressure.textContent  = `${main.pressure} hPa`;
  DOM.visibility.textContent = visibility
    ? `${(visibility / 1000).toFixed(1)} km`
    : 'N/A';

  // Sun times
  DOM.sunrise.textContent = formatTime(sys.sunrise, timezone);
  DOM.sunset.textContent  = formatTime(sys.sunset, timezone);

  // Background theme
  DOM.body.dataset.theme = weatherTheme(w.main);

  // Store coords for subsequent calls
  state.currentCoords = { lat: data.coord.lat, lon: data.coord.lon };
  state.currentCity = name;
}

/**
 * Render hourly forecast (first 24 hours = 8 × 3h slots)
 */
function renderHourly(forecastData, tzOffset) {
  const items = forecastData.list.slice(0, 8);
  DOM.hourlySlider.innerHTML = items.map((item, idx) => {
    const w = item.weather[0];
    const label = idx === 0 ? 'Now' : formatTime(item.dt, tzOffset);
    return `
      <div class="hourly-item ${idx === 0 ? 'active' : ''}">
        <span class="hourly-time">${label}</span>
        <img class="hourly-icon" src="${iconUrl(w.icon)}" alt="${w.description}" />
        <span class="hourly-temp">${formatTemp(item.main.temp)}${unitSymbol()}</span>
      </div>
    `;
  }).join('');
}

/**
 * Render 5-day forecast (one entry per day at noon)
 */
function renderForecast(forecastData, tzOffset) {
  // Group by day and pick the midday entry
  const dayMap = {};
  forecastData.list.forEach(item => {
    const d = new Date((item.dt + tzOffset) * 1000);
    const key = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    const hour = d.getUTCHours();
    if (!dayMap[key] || Math.abs(hour - 12) < Math.abs(new Date((dayMap[key].dt + tzOffset) * 1000).getUTCHours() - 12)) {
      dayMap[key] = item;
    }
  });

  const days = Object.values(dayMap).slice(0, 5);

  DOM.forecastGrid.innerHTML = days.map(item => {
    const w = item.weather[0];
    const pop = Math.round((item.pop || 0) * 100);
    return `
      <div class="forecast-item">
        <div>
          <div class="forecast-day">${formatDay(item.dt, tzOffset)}</div>
          <div class="forecast-desc">${w.description}</div>
        </div>
        <img class="forecast-icon" src="${iconUrl(w.icon)}" alt="${w.description}" />
        <div class="forecast-pop">
          <i class="fas fa-droplet"></i>${pop}%
        </div>
        <div class="forecast-temps">
          <span class="forecast-high">${formatTemp(item.main.temp_max)}°</span>
          <span class="forecast-low">${formatTemp(item.main.temp_min)}°</span>
        </div>
      </div>
    `;
  }).join('');
}

/**
 * Render AQI section
 */
function renderAQI(aqiData) {
  if (!aqiData || !aqiData.list || !aqiData.list.length) {
    DOM.aqiValue.textContent = 'N/A';
    DOM.aqiStatus.textContent = 'Unavailable';
    DOM.aqiDesc.textContent   = 'AQI data not available for this location.';
    return;
  }

  const { main, components } = aqiData.list[0];
  const meta = aqiMeta(main.aqi);

  DOM.aqiValue.textContent  = main.aqi;
  DOM.aqiStatus.textContent = meta.label;
  DOM.aqiDesc.textContent   = meta.desc;

  // Remove old class, add new
  DOM.aqiCircle.className = `aqi-circle ${meta.cls}`;

  // Pollutants table
  const pollutants = [
    { name: 'PM2.5', value: components.pm2_5?.toFixed(1) },
    { name: 'PM10',  value: components.pm10?.toFixed(1) },
    { name: 'NO₂',   value: components.no2?.toFixed(1) },
    { name: 'O₃',    value: components.o3?.toFixed(1) },
    { name: 'SO₂',   value: components.so2?.toFixed(1) },
    { name: 'CO',    value: components.co?.toFixed(1) },
  ];

  DOM.aqiPollutants.innerHTML = pollutants.map(p => `
    <div class="pollutant-item">
      <span class="pollutant-name">${p.name}</span>
      <span class="pollutant-value">${p.value ?? '—'}</span>
    </div>
  `).join('');
}

// ─── MAIN FETCH ORCHESTRATOR ──────────────────────────────────────────────────

/**
 * Fetch all weather data for given coordinates and render UI
 */
async function loadWeatherByCoords(lat, lon) {
  showLoader();
  try {
    // Run current weather, forecast, and AQI in parallel for speed
    const [currentData, forecastData, aqiData] = await Promise.all([
      fetchWeatherByCoords(lat, lon),
      fetchForecast(lat, lon),
      fetchAQI(lat, lon),
    ]);

    renderCurrentWeather(currentData);
    renderHourly(forecastData, currentData.timezone);
    renderForecast(forecastData, currentData.timezone);
    renderAQI(aqiData);

    // Cache to localStorage for offline use
    localStorage.setItem('weatherLastData', JSON.stringify({
      current: currentData, forecast: forecastData, aqi: aqiData,
      ts: Date.now(),
    }));

    showWeather();
  } catch (err) {
    console.error('Weather fetch error:', err);
    handleError(err);
  }
}

/**
 * Fetch all weather data for a city name
 */
async function loadWeatherByCity(city) {
  showLoader();
  try {
    const currentData = await fetchWeatherByCity(city);
    const { lat, lon } = currentData.coord;

    const [forecastData, aqiData] = await Promise.all([
      fetchForecast(lat, lon),
      fetchAQI(lat, lon),
    ]);

    renderCurrentWeather(currentData);
    renderHourly(forecastData, currentData.timezone);
    renderForecast(forecastData, currentData.timezone);
    renderAQI(aqiData);

    // Persist last successful data
    localStorage.setItem('weatherLastData', JSON.stringify({
      current: currentData, forecast: forecastData, aqi: aqiData,
      ts: Date.now(),
    }));

    addToRecentSearches(currentData.name);
    showWeather();
  } catch (err) {
    console.error('Weather fetch error:', err);
    handleError(err);
  }
}

/**
 * Handle API errors gracefully with detailed messages
 */
function handleError(err) {
  if (!navigator.onLine) {
    loadFromCache();
    return;
  }
  if (err.status === 401) {
    showError(
      'API Key Error (401)',
      'Your API key may not be activated yet. New OpenWeatherMap keys take up to 2 hours to become active. If it\'s been less than 2 hours, please wait and try again.'
    );
  } else if (err.status === 404) {
    showError('City Not Found', 'We couldn\'t find that city. Please check the spelling and try again.');
  } else if (err.status === 429) {
    showError('Too Many Requests', 'API rate limit reached. Please wait a minute and try again.');
  } else if (err instanceof TypeError || (err.message && err.message.includes('fetch'))) {
    showError('Network Error', 'Could not reach the weather server. Check your internet connection or try disabling any browser extensions / ad blockers.');
  } else {
    showError(
      'Something Went Wrong',
      `Error ${err.status || 'unknown'}: ${err.message || 'Please try again.'}`
    );
  }
}

/**
 * Load last cached data when offline
 */
function loadFromCache() {
  const cached = localStorage.getItem('weatherLastData');
  if (cached) {
    try {
      const { current, forecast, aqi } = JSON.parse(cached);
      renderCurrentWeather(current);
      renderHourly(forecast, current.timezone);
      renderForecast(forecast, current.timezone);
      renderAQI(aqi);
      showWeather();
      DOM.offlineBanner.classList.add('show');
    } catch (e) {
      showError('Offline', 'No cached data available. Please connect to the internet.');
    }
  } else {
    showError('Offline', 'No cached data available. Please connect to the internet.');
  }
}

// ─── RECENT SEARCHES ─────────────────────────────────────────────────────────

function addToRecentSearches(city) {
  state.recentSearches = state.recentSearches.filter(c => c.toLowerCase() !== city.toLowerCase());
  state.recentSearches.unshift(city);
  if (state.recentSearches.length > CONFIG.MAX_RECENT) {
    state.recentSearches = state.recentSearches.slice(0, CONFIG.MAX_RECENT);
  }
  localStorage.setItem('weatherRecentSearches', JSON.stringify(state.recentSearches));
  renderRecentSearches();
}

function renderRecentSearches() {
  if (!state.recentSearches.length) {
    DOM.recentSearches.style.display = 'none';
    return;
  }
  DOM.recentList.innerHTML = state.recentSearches.map(city => `
    <li data-city="${city}">
      <i class="fas fa-clock"></i> ${city}
    </li>
  `).join('');
}

// ─── THEME TOGGLE ────────────────────────────────────────────────────────────

function toggleTheme() {
  const isDark = DOM.body.classList.toggle('dark-mode');
  DOM.body.classList.toggle('light-mode', !isDark);
  DOM.themeIcon.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
  state.theme = isDark ? 'dark' : 'light';
  localStorage.setItem('weatherTheme', state.theme);
}

function applyStoredTheme() {
  const stored = localStorage.getItem('weatherTheme');
  if (stored === 'dark') toggleTheme();
}

// ─── UNIT TOGGLE ─────────────────────────────────────────────────────────────

function toggleUnit() {
  state.unit = state.unit === 'metric' ? 'imperial' : 'metric';
  DOM.unitC.classList.toggle('active', state.unit === 'metric');
  DOM.unitF.classList.toggle('active', state.unit === 'imperial');
  localStorage.setItem('weatherUnit', state.unit);

  // Re-fetch with new unit if we have a current location
  if (state.currentCoords) {
    loadWeatherByCoords(state.currentCoords.lat, state.currentCoords.lon);
  }
}

function applyStoredUnit() {
  const stored = localStorage.getItem('weatherUnit');
  if (stored && stored !== state.unit) toggleUnit();
}

// ─── GEOLOCATION ─────────────────────────────────────────────────────────────

function getLocation() {
  if (!navigator.geolocation) {
    // No geolocation support — just show the idle search state, don't block UI
    showIdleState();
    return;
  }
  showLoader();
  navigator.geolocation.getCurrentPosition(
    pos => loadWeatherByCoords(pos.coords.latitude, pos.coords.longitude),
    err => {
      // Geolocation denied / unavailable — show idle state so user can search manually
      console.warn('Geolocation:', err.message);
      showIdleState();
    },
    { timeout: 8000 }
  );
}

/** Show a neutral idle state (not an error) when no city is loaded yet */
function showIdleState() {
  DOM.loader.style.display = 'none';
  DOM.errorMessage.style.display = 'none';
  DOM.weatherContent.style.display = 'none';
  const idle = document.getElementById('idleState');
  if (idle) idle.style.display = 'block';
  // Focus search box so the user can immediately type a city
  setTimeout(() => DOM.searchInput.focus(), 200);
}

function hideIdleState() {
  const idle = document.getElementById('idleState');
  if (idle) idle.style.display = 'none';
}

// ─── SEARCH ──────────────────────────────────────────────────────────────────

function handleSearch() {
  const city = DOM.searchInput.value.trim();
  if (!city) return;
  DOM.recentSearches.style.display = 'none';
  loadWeatherByCity(city);
  DOM.searchInput.blur();
}

// ─── PLACEHOLDER TYPING EFFECT ───────────────────────────────────────────────

let phIdx = 0, phCharIdx = 0, phForward = true;

function typePlaceholder() {
  const text = CONFIG.PLACEHOLDER_TEXTS[phIdx];
  DOM.searchInput.placeholder = text.slice(0, phCharIdx) + (phForward ? '|' : '');

  if (phForward) {
    if (phCharIdx < text.length) {
      phCharIdx++;
      setTimeout(typePlaceholder, 70);
    } else {
      phForward = false;
      setTimeout(typePlaceholder, 1800);
    }
  } else {
    if (phCharIdx > 0) {
      phCharIdx--;
      setTimeout(typePlaceholder, 40);
    } else {
      phForward = true;
      phIdx = (phIdx + 1) % CONFIG.PLACEHOLDER_TEXTS.length;
      setTimeout(typePlaceholder, 400);
    }
  }
}

// ─── PARTICLES ───────────────────────────────────────────────────────────────

function createParticles() {
  const count = window.innerWidth < 640 ? 12 : 20;
  DOM.particles.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 6 + 2;
    p.style.cssText = `
      width:  ${size}px;
      height: ${size}px;
      left:   ${Math.random() * 100}%;
      animation-duration:  ${Math.random() * 15 + 10}s;
      animation-delay:    -${Math.random() * 20}s;
      opacity: ${Math.random() * 0.5 + 0.1};
    `;
    DOM.particles.appendChild(p);
  }
}

// ─── HOURLY SLIDER CONTROLS ──────────────────────────────────────────────────

function slideHourly(dir) {
  const scrollAmount = 200;
  DOM.hourlySlider.scrollBy({ left: dir * scrollAmount, behavior: 'smooth' });
}

// ─── ONLINE / OFFLINE DETECTION ──────────────────────────────────────────────

function handleOnline() {
  DOM.offlineBanner.classList.remove('show');
  // Auto-refresh if we have a city
  if (state.currentCity) loadWeatherByCity(state.currentCity);
}

function handleOffline() {
  DOM.offlineBanner.classList.add('show');
}

// ─── SERVICE WORKER REGISTRATION ─────────────────────────────────────────────

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => {
      // SW is optional — don't crash if it fails
      console.log('SW registration skipped:', err.message);
    });
  }
}

// ─── EVENT LISTENERS ─────────────────────────────────────────────────────────

function bindEvents() {
  // Search button click
  DOM.searchBtn.addEventListener('click', handleSearch);

  // Enter key in search input
  DOM.searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') handleSearch();
  });

  // Show recent searches on focus
  DOM.searchInput.addEventListener('focus', () => {
    if (state.recentSearches.length) DOM.recentSearches.style.display = 'block';
  });

  // Hide recent when typing starts
  DOM.searchInput.addEventListener('input', () => {
    DOM.recentSearches.style.display = 'none';
  });

  // Click a recent search item
  DOM.recentList.addEventListener('click', e => {
    const li = e.target.closest('li');
    if (!li) return;
    DOM.searchInput.value = li.dataset.city;
    DOM.recentSearches.style.display = 'none';
    loadWeatherByCity(li.dataset.city);
  });

  // Clear history
  DOM.clearHistory.addEventListener('click', () => {
    state.recentSearches = [];
    localStorage.removeItem('weatherRecentSearches');
    DOM.recentSearches.style.display = 'none';
    DOM.recentList.innerHTML = '';
  });

  // Hide recent on outside click
  document.addEventListener('click', e => {
    if (!DOM.searchBtn.contains(e.target) && !DOM.searchInput.contains(e.target) && !DOM.recentSearches.contains(e.target)) {
      DOM.recentSearches.style.display = 'none';
    }
  });

  // Theme toggle
  DOM.themeToggle.addEventListener('click', toggleTheme);

  // Unit toggle
  DOM.unitToggle.addEventListener('click', toggleUnit);

  // Location button
  DOM.locationBtn.addEventListener('click', getLocation);

  // Retry button
  DOM.retryBtn.addEventListener('click', () => {
    hideAll();
    DOM.searchInput.focus();
  });

  // Hourly slider controls
  DOM.sliderPrev.addEventListener('click', () => slideHourly(-1));
  DOM.sliderNext.addEventListener('click', () => slideHourly(1));

  // Online / offline events
  window.addEventListener('online',  handleOnline);
  window.addEventListener('offline', handleOffline);
}

// ─── INITIALISE ──────────────────────────────────────────────────────────────

function init() {
  // Check if API key is still the placeholder
  if (!CONFIG.API_KEY || CONFIG.API_KEY === 'YOUR_API_KEY_HERE') {
    const warn = document.getElementById('apikeyWarning');
    if (warn) warn.style.display = 'block';
    return; // Stop here — nothing will work without a key
  }

  // Quick API key health check (silent, logs to console)
  fetch(`${CONFIG.BASE_URL}/weather?q=London&appid=${CONFIG.API_KEY}`)
    .then(r => {
      if (r.status === 401) console.error('❌ WeatherSphere: API key is invalid or not yet activated (401). New keys take up to 2 hours.');
      else if (r.ok)        console.log('✅ WeatherSphere: API key is active and working.');
      else                  console.warn(`⚠️ WeatherSphere: API responded with status ${r.status}`);
    })
    .catch(() => console.warn('⚠️ WeatherSphere: Could not reach OpenWeatherMap (network issue or CORS on file://)'));

  // Apply persisted preferences
  applyStoredTheme();
  applyStoredUnit();

  // Render recent searches list
  renderRecentSearches();

  // Create floating particles
  createParticles();

  // Bind all event listeners
  bindEvents();

  // Start placeholder typing animation
  typePlaceholder();

  // Register service worker for PWA / offline support
  registerServiceWorker();

  // Auto-load last city if available, else try geolocation
  const lastData = localStorage.getItem('weatherLastData');
  if (lastData) {
    try {
      const { current } = JSON.parse(lastData);
      if (current) {
        // Silently re-fetch fresh data using last known coords
        loadWeatherByCoords(current.coord.lat, current.coord.lon);
        return;
      }
    } catch (_) { /* ignore parse errors */ }
  }

  // Default: try geolocation on first load
  getLocation();
}

// ─── KICK OFF ────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
