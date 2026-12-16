var WeatherAPI = (function () {
  'use strict';

  var GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
  var FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
  var SEARCH_TIMEOUT = 8000;
  var FORECAST_TIMEOUT = 10000;
  var FORECAST_DAYS = 7;

  var CURRENT_FIELDS = [
    'temperature_2m',
    'apparent_temperature',
    'relative_humidity_2m',
    'weather_code',
    'wind_speed_10m',
    'is_day'
  ].join(',');

  var DAILY_FIELDS = [
    'weather_code',
    'temperature_2m_max',
    'temperature_2m_min',
    'precipitation_probability_max',
    'wind_speed_10m_max'
  ].join(',');

  var WEATHER_CODES = {
    0: 'Ясно',
    1: 'Преимущественно ясно',
    2: 'Переменная облачность',
    3: 'Пасмурно',
    45: 'Туман',
    48: 'Изморозь и туман',
    51: 'Слабая морось',
    53: 'Морось',
    55: 'Сильная морось',
    56: 'Ледяная морось',
    57: 'Сильная ледяная морось',
    61: 'Небольшой дождь',
    63: 'Дождь',
    65: 'Сильный дождь',
    66: 'Ледяной дождь',
    67: 'Сильный ледяной дождь',
    71: 'Небольшой снег',
    73: 'Снег',
    75: 'Сильный снег',
    77: 'Снежные зёрна',
    80: 'Небольшие ливни',
    81: 'Ливни',
    82: 'Сильные ливни',
    85: 'Небольшие снегопады',
    86: 'Сильные снегопады',
    95: 'Гроза',
    96: 'Гроза с небольшим градом',
    99: 'Гроза с сильным градом'
  };

  function ApiError(type, status) {
    this.name = 'WeatherApiError';
    this.type = type;
    this.status = status || 0;
    this.message = 'Weather API error: ' + type + (status ? ' (' + status + ')' : '');
  }

  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  function request(url, options) {
    options = options || {};

    var controller = new AbortController();
    var externalSignal = options.signal;
    var timedOut = false;

    var timer = setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, options.timeout || FORECAST_TIMEOUT);

    function onExternalAbort() {
      controller.abort();
    }

    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    return fetch(url, {
      signal: controller.signal,
      cache: options.noCache ? 'no-store' : 'default'
    })
      .then(function (response) {
        if (!response.ok) {
          throw new ApiError('http', response.status);
        }
        return response.json().catch(function () {
          throw new ApiError('data');
        });
      })
      .catch(function (error) {
        if (error instanceof ApiError) {
          throw error;
        }
        if (error && error.name === 'AbortError') {
          if (timedOut) {
            throw new ApiError('timeout');
          }
          throw new ApiError('aborted');
        }
        throw new ApiError('network');
      })
      .finally(function () {
        clearTimeout(timer);
        if (externalSignal) {
          externalSignal.removeEventListener('abort', onExternalAbort);
        }
      });
  }

  function searchCities(query, options) {
    options = options || {};
    var url = GEOCODING_URL
      + '?name=' + encodeURIComponent(query)
      + '&count=8&language=ru&format=json';

    return request(url, {
      signal: options.signal,
      timeout: SEARCH_TIMEOUT
    }).then(function (data) {
      var results = data && Array.isArray(data.results) ? data.results : [];
      return results.map(function (item) {
        return {
          id: String(item.id),
          name: item.name,
          country: item.country || '',
          admin1: item.admin1 || '',
          latitude: item.latitude,
          longitude: item.longitude,
          timezone: item.timezone || ''
        };
      });
    });
  }

  function getForecast(location, options) {
    options = options || {};
    var url = FORECAST_URL
      + '?latitude=' + encodeURIComponent(location.latitude)
      + '&longitude=' + encodeURIComponent(location.longitude)
      + '&current=' + CURRENT_FIELDS
      + '&daily=' + DAILY_FIELDS
      + '&timezone=auto&forecast_days=' + FORECAST_DAYS;

    return request(url, {
      signal: options.signal,
      timeout: FORECAST_TIMEOUT,
      noCache: options.noCache
    }).then(normalizeForecast);
  }

  function normalizeForecast(data) {
    if (!data || !data.current || !data.daily || !Array.isArray(data.daily.time)) {
      throw new ApiError('data');
    }

    var daily = data.daily;
    var days = daily.time.map(function (date, index) {
      return {
        date: date,
        weatherCode: toNumber(daily.weather_code[index]),
        temperatureMax: toNumber(daily.temperature_2m_max[index]),
        temperatureMin: toNumber(daily.temperature_2m_min[index]),
        precipitationProbability: toNumber(daily.precipitation_probability_max[index]),
        windMax: toNumber(daily.wind_speed_10m_max[index])
      };
    }).filter(function (day) {
      return typeof day.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day.date);
    });

    if (!days.length) {
      throw new ApiError('data');
    }

    var current = data.current;
    return {
      timezone: data.timezone || '',
      current: {
        temperature: toNumber(current.temperature_2m),
        apparent: toNumber(current.apparent_temperature),
        humidity: toNumber(current.relative_humidity_2m),
        weatherCode: toNumber(current.weather_code),
        wind: toNumber(current.wind_speed_10m),
        isDay: current.is_day === 1
      },
      days: days
    };
  }

  function toNumber(value) {
    return typeof value === 'number' && isFinite(value) ? value : null;
  }

  function describeWeather(code) {
    return WEATHER_CODES[code] || 'Облачно';
  }

  return {
    searchCities: searchCities,
    getForecast: getForecast,
    describeWeather: describeWeather,
    ApiError: ApiError
  };
})();
