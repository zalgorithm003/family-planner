import type { WeatherDTO } from '@planner/shared';
import type { AppContext } from '../context.js';
import { getSettings } from './settings.js';

let cache: { key: string; at: number; data: WeatherDTO } | null = null;
const TTL_MS = 15 * 60 * 1000;

/** Open-Meteo (free, no API key). Results are cached for 15 minutes. */
export async function getWeather(ctx: AppContext): Promise<WeatherDTO> {
  const { weather } = getSettings(ctx);
  if (!weather.enabled) return { enabled: false };
  const key = `${weather.lat},${weather.lon}`;
  if (cache && cache.key === key && Date.now() - cache.at < TTL_MS)
    return { ...cache.data, label: weather.label };

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(weather.lat),
    longitude: String(weather.lon),
    current: 'temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
  }).toString();

  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`open-meteo HTTP ${res.status}`);
  const json = (await res.json()) as {
    current?: {
      temperature_2m: number;
      weather_code: number;
      relative_humidity_2m: number;
      wind_speed_10m: number;
    };
    daily?: { temperature_2m_max: number[]; temperature_2m_min: number[] };
  };
  const data: WeatherDTO = {
    enabled: true,
    label: weather.label,
    temperature: json.current?.temperature_2m,
    weatherCode: json.current?.weather_code,
    humidity: json.current?.relative_humidity_2m,
    windSpeed: json.current?.wind_speed_10m,
    max: json.daily?.temperature_2m_max[0],
    min: json.daily?.temperature_2m_min[0],
  };
  cache = { key, at: Date.now(), data };
  return data;
}

export async function checkOnline(): Promise<{ online: boolean }> {
  try {
    await fetch('https://1.1.1.1', { method: 'HEAD', signal: AbortSignal.timeout(3500) });
    return { online: true };
  } catch {
    return { online: false };
  }
}
