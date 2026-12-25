// Météo via Open-Meteo (gratuit, sans clé). https://open-meteo.com

const WMO = {
  0: ['Ciel dégagé', 'clear'],
  1: ['Plutôt dégagé', 'clear'],
  2: ['Éclaircies', 'partly'],
  3: ['Couvert', 'cloudy'],
  45: ['Brouillard', 'fog'],
  48: ['Brouillard givrant', 'fog'],
  51: ['Bruine légère', 'drizzle'],
  53: ['Bruine', 'drizzle'],
  55: ['Bruine dense', 'drizzle'],
  56: ['Bruine verglaçante', 'drizzle'],
  57: ['Bruine verglaçante', 'drizzle'],
  61: ['Pluie faible', 'rain'],
  63: ['Pluie', 'rain'],
  65: ['Forte pluie', 'rain'],
  66: ['Pluie verglaçante', 'rain'],
  67: ['Pluie verglaçante', 'rain'],
  71: ['Neige faible', 'snow'],
  73: ['Neige', 'snow'],
  75: ['Forte neige', 'snow'],
  77: ['Grésil', 'snow'],
  80: ['Averses', 'rain'],
  81: ['Averses', 'rain'],
  82: ['Fortes averses', 'rain'],
  85: ['Averses de neige', 'snow'],
  86: ['Averses de neige', 'snow'],
  95: ['Orage', 'storm'],
  96: ['Orage et grêle', 'storm'],
  99: ['Orage et grêle', 'storm'],
};

export function describeCode(code) {
  const [label, sky] = WMO[code] || ['Variable', 'partly'];
  return { label, sky };
}

/** Icône (nom d'icône de l'interface) pour un ciel. */
export function skyIcon(sky, isDay = true) {
  return (
    {
      clear: isDay ? 'sun' : 'moonstars',
      partly: isDay ? 'cloudsun' : 'cloudmoon',
      cloudy: 'cloud',
      fog: 'fog',
      drizzle: 'drizzle',
      rain: 'rain',
      snow: 'snow',
      storm: 'bolt',
    }[sky] || 'cloud'
  );
}

export async function fetchWeather(lat, lon) {
  const params = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation,is_day',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,weather_code',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_probability_max,precipitation_sum,uv_index_max,wind_speed_10m_max,sunrise,sunset',
    timezone: 'auto',
    forecast_days: '8',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Météo indisponible (${res.status})`);
  const data = await res.json();
  return summarize(data);
}

/**
 * Résume la journée « habillable » (8 h – 20 h) : c'est ce qui compte pour choisir une tenue.
 * Si la journée est déjà bien entamée (après 20 h), on regarde demain.
 */
export function summarize(data, now = new Date()) {
  const d = data.daily || {};
  const dayIndex = now.getHours() >= 20 && d.time && d.time.length > 1 ? 1 : 0;
  const main = summarizeDay(data, dayIndex);
  // demain (jour calendaire suivant) : pour préparer la tenue de demain à l'avance
  if (d.time && d.time.length > 1) {
    const t = summarizeDay(data, 1);
    delete t.hours;
    main.tomorrow = { ...t, date: d.time[1] };
    // les 7 prochains jours : pour préparer la semaine
    main.days = d.time.slice(1, 8).map((date, i) => {
      const { hours, ...day } = summarizeDay(data, i + 1);
      return { ...day, date };
    }).filter((x) => Number.isFinite(x.dressTemp) && Number.isFinite(x.max));
  }
  return main;
}

function summarizeDay(data, dayIndex) {
  const cur = data.current || {};
  const h = data.hourly || {};
  const d = data.daily || {};
  const dayStr = (d.time || [])[dayIndex];
  const pts = [];
  (h.time || []).forEach((t, i) => {
    if (!dayStr || !t.startsWith(dayStr)) return;
    const hr = Number(t.slice(11, 13));
    if (hr >= 8 && hr <= 20) {
      pts.push({
        hr,
        temp: h.temperature_2m?.[i],
        feels: h.apparent_temperature?.[i],
        pop: h.precipitation_probability?.[i] ?? 0,
        code: h.weather_code?.[i],
      });
    }
  });
  const feelsArr = pts.map((p) => p.feels).filter((v) => typeof v === 'number');
  const tempArr = pts.map((p) => p.temp).filter((v) => typeof v === 'number');
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const min = d.temperature_2m_min?.[dayIndex];
  const max = d.temperature_2m_max?.[dayIndex];
  const feelsMin = feelsArr.length ? Math.min(...feelsArr) : d.apparent_temperature_min?.[dayIndex];
  const feelsMax = feelsArr.length ? Math.max(...feelsArr) : d.apparent_temperature_max?.[dayIndex];
  const feelsAvg = avg(feelsArr) ?? ((feelsMin ?? 10) + (feelsMax ?? 15)) / 2;
  // Température « d'habillage » : on penche vers le moment le plus frais (on part le matin).
  const dressTemp = feelsMin != null ? feelsAvg * 0.6 + feelsMin * 0.4 : feelsAvg;
  const rainProb = Math.max(d.precipitation_probability_max?.[dayIndex] ?? 0, ...pts.map((p) => p.pop || 0));
  const rainSum = d.precipitation_sum?.[dayIndex] ?? 0;
  const dayCode = d.weather_code?.[dayIndex] ?? cur.weather_code ?? 2;
  const { label, sky } = describeCode(dayIndex === 0 && cur.weather_code != null ? cur.weather_code : dayCode);
  const daySky = describeCode(dayCode).sky;
  const rainy = ['rain', 'drizzle', 'storm'].includes(daySky) || rainProb >= 50 || rainSum >= 2;
  const snowy = daySky === 'snow';
  const wind = Math.max(dayIndex > 1 ? 0 : cur.wind_speed_10m ?? 0, d.wind_speed_10m_max?.[dayIndex] ?? 0);
  return {
    at: Date.now(),
    forTomorrow: dayIndex === 1,
    temp: dayIndex === 0 ? cur.temperature_2m ?? avg(tempArr) : avg(tempArr) ?? max,
    feels: dayIndex === 0 ? cur.apparent_temperature ?? feelsAvg : feelsAvg,
    min,
    max,
    feelsMin,
    feelsMax,
    dressTemp,
    rainProb,
    rainSum,
    rain: rainy,
    snow: snowy,
    wind,
    uv: d.uv_index_max?.[dayIndex] ?? 0,
    code: dayCode,
    label: dayIndex === 0 ? label : describeCode(dayCode).label,
    sky: dayIndex === 0 ? sky : daySky,
    daySky,
    isDay: dayIndex === 0 ? cur.is_day !== 0 : true,
    hours: pts.filter((p) => [8, 12, 16, 20].includes(p.hr)),
  };
}

/** Météo saisie à la main (hors connexion ou pour tester une autre journée). */
export function manualWeather(preset) {
  const P = {
    hot: { temp: 29, sky: 'clear', label: 'Chaud et ensoleillé' },
    warm: { temp: 22, sky: 'clear', label: 'Doux et ensoleillé' },
    mild: { temp: 16, sky: 'partly', label: 'Doux' },
    cool: { temp: 10, sky: 'cloudy', label: 'Frais' },
    cold: { temp: 3, sky: 'cloudy', label: 'Froid' },
    freezing: { temp: -3, sky: 'snow', label: 'Glacial' },
    rain: { temp: 11, sky: 'rain', label: 'Pluvieux' },
  }[preset] || { temp: 15, sky: 'partly', label: 'Doux' };
  const rain = P.sky === 'rain';
  return {
    at: Date.now(),
    manual: preset,
    temp: P.temp,
    feels: P.temp - (P.temp < 12 ? 2 : 0),
    min: P.temp - 4,
    max: P.temp + 3,
    feelsMin: P.temp - 5,
    feelsMax: P.temp + 2,
    dressTemp: P.temp - 2,
    rainProb: rain ? 80 : 10,
    rainSum: rain ? 5 : 0,
    rain,
    snow: P.sky === 'snow',
    wind: 10,
    uv: P.sky === 'clear' ? 6 : 2,
    code: 2,
    label: P.label,
    sky: P.sky,
    daySky: P.sky,
    isDay: true,
    hours: [],
  };
}

export async function searchCity(q) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: q, count: '6', language: 'fr', format: 'json' })}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Recherche impossible');
  const data = await res.json();
  return (data.results || []).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export function geolocate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Géolocalisation indisponible'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Autorisation refusée' : 'Position introuvable')),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 3600_000 },
    );
  });
}

/** Phrase courte sur la météo pour l'habillage. */
export function weatherAdvice(w) {
  if (!w) return '';
  const t = Math.round(w.dressTemp);
  const parts = [];
  if (t <= 0) parts.push('Grand froid : superpose les couches');
  else if (t <= 6) parts.push('Froid : couche chaude et manteau');
  else if (t <= 12) parts.push('Frais : prévois une veste');
  else if (t <= 17) parts.push('Doux : une couche légère suffit');
  else if (t <= 23) parts.push('Agréable : tenue légère');
  else parts.push('Chaud : matières légères et respirantes');
  if (w.rain) parts.push(`pluie ${w.rainProb >= 70 ? 'très probable' : 'possible'}`);
  if (w.snow) parts.push('neige');
  if (w.wind >= 35) parts.push('vent fort');
  if (w.uv >= 6 && !w.rain) parts.push('UV forts');
  return parts.join(' · ');
}

/**
 * Météo d'un jour passé (pour noter une tenue ajoutée après coup).
 * Jusqu'à 3 mois : prévisions archivées d'Open-Meteo ; au-delà : archives (gratuites aussi).
 */
export async function fetchDayWeather(lat, lon, date) {
  const base = {
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    hourly: 'temperature_2m,apparent_temperature,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,wind_speed_10m_max',
    timezone: 'auto',
    start_date: date,
    end_date: date,
  };
  const ageDays = (Date.now() - new Date(date + 'T12:00:00').getTime()) / 86400000;
  const hosts = ageDays < 85 ? ['https://api.open-meteo.com/v1/forecast', 'https://archive-api.open-meteo.com/v1/archive'] : ['https://archive-api.open-meteo.com/v1/archive'];
  let lastErr = null;
  for (const host of hosts) {
    try {
      const res = await fetch(`${host}?${new URLSearchParams(base)}`);
      if (!res.ok) throw new Error(`Météo indisponible (${res.status})`);
      const data = await res.json();
      if (!data.daily?.time?.length) throw new Error('Météo indisponible');
      return summarize({ ...data, current: {} }, new Date(date + 'T12:00:00'));
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('Météo indisponible');
}

/** Météo résumée, gardée avec une tenue portée (pour la noter plus tard, même hors ligne). */
export function compactWeather(w) {
  if (!w) return null;
  return {
    t: Math.round(w.dressTemp),
    dressTemp: Math.round(w.dressTemp * 10) / 10,
    min: w.min != null ? Math.round(w.min) : null,
    max: w.max != null ? Math.round(w.max) : null,
    rain: !!w.rain,
    rainProb: Math.round(w.rainProb || 0),
    snow: !!w.snow,
    wind: Math.round(w.wind || 0),
    uv: Math.round(w.uv || 0),
    sky: w.daySky || w.sky,
    daySky: w.daySky || w.sky,
    label: w.label || '',
  };
}

/** Inverse de compactWeather (accepte aussi les anciennes tenues qui n'ont que { t, sky, label }). */
export function weatherFromRecord(rw) {
  if (!rw || rw.t == null) return null;
  const sky = rw.daySky || rw.sky || 'cloudy';
  return {
    dressTemp: rw.dressTemp ?? rw.t,
    rain: rw.rain ?? ['rain', 'drizzle', 'storm'].includes(sky),
    rainProb: rw.rainProb ?? (['rain', 'drizzle', 'storm'].includes(sky) ? 70 : 0),
    snow: rw.snow ?? sky === 'snow',
    wind: rw.wind ?? 0,
    uv: rw.uv ?? 0,
    sky,
    daySky: sky,
    label: rw.label || '',
    min: rw.min,
    max: rw.max,
  };
}
