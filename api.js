async function getJSON(base, params, signal) {
  const url = new URL(base);
  url.search = new URLSearchParams(params);
  const timeout = AbortSignal.timeout(12000);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export async function findCities(name, signal) {
  const data = await getJSON("https://geocoding-api.open-meteo.com/v1/search", {
    name, count: 8, language: "en", format: "json"
  }, signal);
  return (data.results ?? []).map(({ id, name, country, country_code, admin1, latitude, longitude, timezone, population }) => ({
    id, name, country: country ?? "", code: country_code ?? "", region: admin1 ?? "",
    latitude, longitude, timezone: timezone ?? "", population: population ?? null
  }));
}

export async function readWeather(city, signal) {
  const data = await getJSON("https://api.open-meteo.com/v1/forecast", {
    latitude: city.latitude, longitude: city.longitude, timezone: "auto", forecast_days: 7,
    current: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset"
  }, signal);
  if (!data.current || !data.daily?.time?.length) throw new Error("Incomplete forecast");
  return data;
}

export async function readRate(from, to, signal) {
  const data = await getJSON("https://api.frankfurter.dev/v2/rates", { base: from, quotes: to }, signal);
  const match = data.find(item => item.base === from && item.quote === to);
  if (!match || !Number.isFinite(match.rate)) throw new Error("Rate unavailable");
  return match;
}
