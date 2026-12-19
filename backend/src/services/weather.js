// Open-Meteo se city ke coordinates aur aaj ka weather laao.
// Open-Meteo ke WMO codes ko aasaan description mein badlo.
const conditions = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Heavy drizzle",
  56: "Light freezing drizzle",
  57: "Heavy freezing drizzle",
  61: "Light rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Light snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light showers",
  81: "Moderate showers",
  82: "Intense showers",
  85: "Light snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with light hail",
  97: "Severe thunderstorm",
  99: "Thunderstorm with heavy hail",
};

// Coordinates aur JSON reader se weather readings banao.
async function forecast({ name, country, latitude, longitude }, read) {
  // Coordinates se local time ke hisaab se forecast lo.
  const url = new URL(process.env.FORECAST_URL);
  url.search = new URLSearchParams({
    latitude,
    longitude,
    timezone: "auto",
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  });
  const { current, daily } = await read(url);
  const readings = {
    temperatureC: current.temperature_2m,
    feelsLikeC: current.apparent_temperature,
    humidityPercent: current.relative_humidity_2m,
    windKmh: current.wind_speed_10m,
    todayMinC: daily.temperature_2m_min[0],
    todayMaxC: daily.temperature_2m_max[0],
    rainChancePercent: daily.precipitation_probability_max[0],
  };
  if (!Object.values(readings).every(Number.isFinite)) throw new Error("Incomplete weather data");
  return {
    city: name,
    country,
    ...readings,
    description: conditions[current.weather_code] ?? "Conditions unavailable",
  };
}

// City se pehli matching location ya undefined laao.
async function findCity(city, read) {
  // Pehla matching city aur uske coordinates dhoondo.
  const geo = new URL(process.env.GEOCODING_URL);
  geo.searchParams.set("name", city.trim());
  geo.searchParams.set("count", "1");
  const location = await read(geo);
  if (location.error) throw new Error("Geocoding failed");
  return location.results?.[0];
}

// City ke naam se aaj ka weather ya clear error do.
export async function getWeather(city, fetchData = fetch, cancel) {
  if (typeof city !== "string" || !city.trim() || city.length > 150)
    return { error: "Please specify a city for the weather lookup." };

  // Dono requests aur unke response ko padhne ke liye kul paanch second hain.
  const timeout = AbortSignal.timeout(5000);
  const signal = cancel ? AbortSignal.any([cancel, timeout]) : timeout;
  // URL se JSON lo aur HTTP failure par error do.
  async function read(url) {
    const response = await fetchData(url, { signal });
    if (!response.ok) throw new Error("Open-Meteo request failed");
    return response.json();
  }

  try {
    const place = await findCity(city, read);
    if (!place) return { error: "City not found. Check the spelling or try a nearby city." };
    const { name, latitude, longitude } = place;
    if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude))
      throw new Error("Incomplete location");
    return await forecast(place, read);
  } catch (err) {
    cancel?.throwIfAborted();
    if (signal.aborted || err.name === "TimeoutError")
      return { error: "Weather lookup timed out after 5 seconds. Please try again." };
    return { error: "Open-Meteo weather data is unavailable. Please try again later." };
  }
}
