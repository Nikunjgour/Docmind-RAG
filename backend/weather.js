// WMO weather codes from https://open-meteo.com/en/docs
const conditions = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Freezing fog",
  51: "Light drizzle", 53: "Moderate drizzle", 55: "Heavy drizzle",
  56: "Light freezing drizzle", 57: "Heavy freezing drizzle",
  61: "Light rain", 63: "Moderate rain", 65: "Heavy rain",
  66: "Light freezing rain", 67: "Heavy freezing rain",
  71: "Light snow", 73: "Moderate snow", 75: "Heavy snow", 77: "Snow grains",
  80: "Light showers", 81: "Moderate showers", 82: "Intense showers",
  85: "Light snow showers", 86: "Heavy snow showers",
  95: "Thunderstorm", 96: "Thunderstorm with light hail",
  97: "Severe thunderstorm", 99: "Thunderstorm with heavy hail",
};

export async function getWeather(city, fetchData = fetch) {
  if (typeof city !== "string" || !city.trim() || city.length > 150)
    return { error: "Please specify a city for the weather lookup." };

  // Both requests share one deadline, including reading the response bodies.
  const signal = AbortSignal.timeout(5000);
  async function read(url) {
    const response = await fetchData(url, { signal });
    if (!response.ok) throw new Error("Open-Meteo request failed");
    return response.json();
  }

  try {
    const geo = new URL("https://geocoding-api.open-meteo.com/v1/search");
    geo.searchParams.set("name", city.trim());
    geo.searchParams.set("count", "1");
    const location = await read(geo);
    if (location.error) throw new Error("Geocoding failed");
    const place = location.results?.[0];
    if (!place) return { error: "City not found. Check the spelling or try a nearby city." };
    const { name, country, latitude, longitude } = place;
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude))
      throw new Error("Incomplete location");

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude, longitude, timezone: "auto",
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
      daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    });
    const { current, daily } = await read(url);
    const readings = {
      temperatureC: current.temperature_2m, feelsLikeC: current.apparent_temperature,
      humidityPercent: current.relative_humidity_2m, windKmh: current.wind_speed_10m,
      todayMinC: daily.temperature_2m_min[0], todayMaxC: daily.temperature_2m_max[0],
      rainChancePercent: daily.precipitation_probability_max[0],
    };
    if (!Object.values(readings).every(Number.isFinite)) throw new Error("Incomplete weather data");
    return { city: name, country, ...readings,
      description: conditions[current.weather_code] ?? "Conditions unavailable" };
  } catch (err) {
    if (signal.aborted || err.name === "TimeoutError")
      return { error: "Weather lookup timed out after 5 seconds. Please try again." };
    return { error: "Open-Meteo weather data is unavailable. Please try again later." };
  }
}
