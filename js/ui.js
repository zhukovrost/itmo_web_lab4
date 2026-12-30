var WeatherUI = (function () {
  'use strict';

  var els = {};
  var toastTimer = null;
  var TOAST_DURATION = 4000;
  var PANELS = ['content', 'locating', 'loading', 'error', 'empty'];

  function init() {
    els.main = document.getElementById('main');
    els.content = document.getElementById('forecast-content');
    els.locating = document.getElementById('locating-state');
    els.loading = document.getElementById('loading-state');
    els.error = document.getElementById('error-state');
    els.empty = document.getElementById('empty-state');
    els.errorMessage = document.getElementById('error-message');
    els.refreshButton = document.getElementById('refresh-button');

    els.currentTitle = document.getElementById('current-title');
    els.currentUpdated = document.getElementById('current-updated');
    els.currentIcon = document.getElementById('current-icon');
    els.currentTemperature = document.getElementById('current-temperature');
    els.currentDescription = document.getElementById('current-description');
    els.currentFeels = document.getElementById('current-feels');
    els.currentHumidity = document.getElementById('current-humidity');
    els.currentWind = document.getElementById('current-wind');
    els.currentPrecipitation = document.getElementById('current-precipitation');
    els.daysList = document.getElementById('days-list');

    els.locationsNav = document.getElementById('locations');
    els.locationsList = document.getElementById('locations-list');

    els.cityDialog = document.getElementById('city-dialog');
    els.cityForm = document.getElementById('city-form');
    els.cityInput = document.getElementById('city-input');
    els.cityError = document.getElementById('city-error');
    els.citySuggestions = document.getElementById('city-suggestions');
    els.citySpinner = document.getElementById('city-spinner');
    els.cityHint = document.getElementById('city-dialog-hint');
    els.toast = document.getElementById('toast');
  }

  /* Состояния экрана */

  function showPanel(name) {
    PANELS.forEach(function (key) {
      if (els[key]) {
        els[key].hidden = key !== name;
      }
    });

    if (els.main) {
      var busy = name === 'loading' || name === 'locating';
      els.main.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
  }

  function showLocating() {
    showPanel('locating');
  }

  function showLoading() {
    showPanel('loading');
  }

  function showEmpty() {
    showPanel('empty');
  }

  function showError(message) {
    if (els.errorMessage) {
      els.errorMessage.textContent = message;
    }
    showPanel('error');
  }

  function setRefreshLoading(isLoading) {
    if (!els.refreshButton) {
      return;
    }
    els.refreshButton.disabled = isLoading;
    els.refreshButton.classList.toggle('is-loading', isLoading);
  }

  function renderForecast(location, forecast) {
    var current = forecast.current;
    var days = forecast.days.slice(0, 7);
    var today = days.length ? days[0] : null;

    els.currentTitle.textContent = formatLocationTitle(location);
    els.currentUpdated.textContent = 'Обновлено в ' + formatTime(new Date(), forecast.timezone);
    els.currentIcon.innerHTML = WeatherIcons.get(current.weatherCode, current.isDay);
    els.currentTemperature.textContent = formatTemperature(current.temperature);
    els.currentDescription.textContent = WeatherAPI.describeWeather(current.weatherCode);
    els.currentFeels.textContent = 'Ощущается как ' + formatTemperatureFull(current.apparent);
    els.currentHumidity.textContent = formatValue(current.humidity, ' %');
    els.currentWind.textContent = formatValue(current.wind, ' км/ч');
    els.currentPrecipitation.textContent = today
      ? formatValue(today.precipitationProbability, ' %')
      : '—';

    renderDays(days, forecast.timezone);
    showPanel('content');
  }

  function renderDays(days, timeZone) {
    var fragment = document.createDocumentFragment();
    var today = getTodayInZone(timeZone);
    var tomorrow = shiftDate(today, 1);

    days.forEach(function (day) {
      var date = parseDate(day.date);
      var name;
      if (day.date === today) {
        name = 'Сегодня';
      } else if (day.date === tomorrow) {
        name = 'Завтра';
      } else {
        name = formatWeekday(date);
      }

      var item = document.createElement('li');
      item.className = 'day-card';
      if (day.date === today) {
        item.classList.add('day-card--today');
      }

      item.appendChild(makeText('p', 'day-card__name', name));
      item.appendChild(makeText('p', 'day-card__date', formatShortDate(date)));

      var icon = document.createElement('span');
      icon.className = 'day-card__icon weather-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = WeatherIcons.get(day.weatherCode, true);
      item.appendChild(icon);

      item.appendChild(makeText('p', 'day-card__desc', WeatherAPI.describeWeather(day.weatherCode)));

      var temps = document.createElement('p');
      temps.className = 'day-card__temps';
      temps.appendChild(makeText('span', 'day-card__max', formatTemperatureFull(day.temperatureMax)));
      temps.appendChild(makeText('span', 'day-card__min', formatTemperatureFull(day.temperatureMin)));
      item.appendChild(temps);

      item.appendChild(makeText(
        'p',
        'day-card__precip',
        'Осадки ' + formatValue(day.precipitationProbability, ' %')
      ));

      fragment.appendChild(item);
    });

    els.daysList.textContent = '';
    els.daysList.appendChild(fragment);
  }

  /* Локации */

  function renderLocations(locations, activeId) {
    if (!els.locationsList || !els.locationsNav) {
      return;
    }

    els.locationsList.textContent = '';

    locations.forEach(function (location) {
      var isActive = location.id === activeId;

      var item = document.createElement('li');
      item.className = 'locations__item';

      var wrapper = document.createElement('div');
      wrapper.className = isActive ? 'location location--active' : 'location';

      var select = document.createElement('button');
      select.type = 'button';
      select.className = 'location__select';
      select.setAttribute('data-location-id', location.id);
      select.setAttribute('aria-label', 'Показать прогноз: ' + location.name);
      if (isActive) {
        select.setAttribute('aria-current', 'true');
      }
      if (location.kind === 'geo') {
        var pin = document.createElement('span');
        pin.className = 'location__icon';
        pin.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
          + '<path d="M12 21s-6-5.1-6-10a6 6 0 0 1 12 0c0 4.9-6 10-6 10Z" fill="none"'
          + ' stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path>'
          + '<circle cx="12" cy="11" r="2.2" fill="currentColor"></circle></svg>';
        select.appendChild(pin);
      }

      select.appendChild(makeText('span', 'location__label', location.name));
      wrapper.appendChild(select);

      if (location.kind !== 'geo') {
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'location__remove';
        remove.setAttribute('data-remove-id', location.id);
        remove.setAttribute('aria-label', 'Удалить город ' + location.name);
        remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
          + '<path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor"'
          + ' stroke-width="2" stroke-linecap="round"></path></svg>';
        wrapper.appendChild(remove);
      }

      item.appendChild(wrapper);
      els.locationsList.appendChild(item);
    });

    els.locationsNav.hidden = locations.length === 0;
  }

  function formatLocationTitle(location) {
    if (location.kind === 'city' && location.country) {
      return location.name + ', ' + location.country;
    }
    return location.name;
  }

  function describeError(error) {
    switch (error && error.type) {
      case 'timeout':
        return 'Сервер не ответил вовремя. Попробуйте ещё раз.';
      case 'http':
        return 'Сервис погоды временно недоступен (код ' + error.status + '). Попробуйте позже.';
      case 'data':
        return 'Не удалось прочитать ответ сервиса погоды.';
      case 'network':
        return 'Нет соединения. Проверьте интернет и попробуйте ещё раз.';
      default:
        return 'Не удалось загрузить прогноз. Попробуйте ещё раз.';
    }
  }

  /* Диалог добавления города */

  function openCityDialog(hint) {
    if (!els.cityDialog) {
      return;
    }

    if (els.cityHint) {
      els.cityHint.textContent = hint || '';
      els.cityHint.hidden = !hint;
    }

    setCityQuery('');
    clearCityError();
    clearSuggestions();
    setSearchLoading(false);

    if (typeof els.cityDialog.showModal === 'function') {
      if (!els.cityDialog.open) {
        els.cityDialog.showModal();
      }
    } else {
      els.cityDialog.setAttribute('open', '');
    }

    if (els.cityInput) {
      els.cityInput.focus();
    }
  }

  function closeCityDialog() {
    if (!els.cityDialog) {
      return;
    }
    if (typeof els.cityDialog.close === 'function' && els.cityDialog.open) {
      els.cityDialog.close();
    } else {
      els.cityDialog.removeAttribute('open');
    }
  }

  function isCityDialogOpen() {
    return Boolean(els.cityDialog && els.cityDialog.open);
  }

  function getCityQuery() {
    return els.cityInput ? els.cityInput.value : '';
  }

  function setCityQuery(value) {
    if (els.cityInput) {
      els.cityInput.value = value || '';
    }
  }

  function focusCityInput() {
    if (els.cityInput) {
      els.cityInput.focus();
    }
  }

  function setCityError(message) {
    if (!els.cityError || !els.cityInput) {
      return;
    }

    if (message) {
      els.cityError.textContent = message;
      els.cityError.hidden = false;
      els.cityInput.setAttribute('aria-invalid', 'true');
    } else {
      els.cityError.textContent = '';
      els.cityError.hidden = true;
      els.cityInput.removeAttribute('aria-invalid');
    }
  }

  function clearCityError() {
    setCityError('');
  }

  function setSearchLoading(isLoading) {
    if (els.citySpinner) {
      els.citySpinner.hidden = !isLoading;
    }
    if (els.cityInput) {
      els.cityInput.setAttribute('aria-busy', isLoading ? 'true' : 'false');
    }
  }

  function renderSuggestions(cities) {
    if (!els.citySuggestions || !els.cityInput) {
      return;
    }

    els.citySuggestions.textContent = '';

    cities.forEach(function (city, index) {
      var item = document.createElement('li');
      item.className = 'suggestion';
      item.id = 'city-option-' + index;
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', 'false');
      item.setAttribute('data-index', String(index));
      item.appendChild(makeText('span', 'suggestion__name', city.name));

      var meta = formatCityMeta(city);
      if (meta) {
        item.appendChild(makeText('span', 'suggestion__meta', meta));
      }

      els.citySuggestions.appendChild(item);
    });

    els.citySuggestions.hidden = false;
    els.cityInput.setAttribute('aria-expanded', 'true');
  }

  function clearSuggestions() {
    if (!els.citySuggestions) {
      return;
    }
    els.citySuggestions.textContent = '';
    els.citySuggestions.hidden = true;
    if (els.cityInput) {
      els.cityInput.setAttribute('aria-expanded', 'false');
      els.cityInput.removeAttribute('aria-activedescendant');
    }
  }

  function isSuggestionsOpen() {
    return Boolean(els.citySuggestions && !els.citySuggestions.hidden);
  }

  function setActiveSuggestion(index) {
    if (!els.citySuggestions || !els.cityInput) {
      return;
    }

    var items = els.citySuggestions.querySelectorAll('.suggestion');
    var activeId = '';

    Array.prototype.forEach.call(items, function (item, itemIndex) {
      var isActive = itemIndex === index;
      item.classList.toggle('suggestion--active', isActive);
      item.setAttribute('aria-selected', isActive ? 'true' : 'false');
      if (isActive) {
        activeId = item.id;
        if (typeof item.scrollIntoView === 'function') {
          item.scrollIntoView({ block: 'nearest' });
        }
      }
    });

    if (activeId) {
      els.cityInput.setAttribute('aria-activedescendant', activeId);
    } else {
      els.cityInput.removeAttribute('aria-activedescendant');
    }
  }

  function formatCityLabel(city) {
    return city.name + (city.country ? ', ' + city.country : '');
  }

  function formatCityMeta(city) {
    var parts = [];
    if (city.admin1 && city.admin1 !== city.name) {
      parts.push(city.admin1);
    }
    if (city.country) {
      parts.push(city.country);
    }
    return parts.join(', ');
  }

  function getCityInput() {
    return els.cityInput;
  }

  function getCitySuggestions() {
    return els.citySuggestions;
  }

  /* Уведомление */

  function showNotification(message) {
    if (!els.toast) {
      return;
    }

    if (toastTimer) {
      clearTimeout(toastTimer);
    }

    els.toast.textContent = message;
    els.toast.classList.add('toast--visible');

    toastTimer = setTimeout(function () {
      toastTimer = null;
      els.toast.classList.remove('toast--visible');
    }, TOAST_DURATION);
  }

  /* Утилиты */

  function makeText(tag, className, text) {
    var element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function formatValue(value, suffix) {
    if (value === null || value === undefined || !isFinite(value)) {
      return '—';
    }
    return Math.round(value) + suffix;
  }

  function formatTemperature(value) {
    if (value === null || value === undefined || !isFinite(value)) {
      return '—';
    }
    return String(Math.round(value)).replace('-', '−');
  }

  function formatTemperatureFull(value) {
    if (value === null || value === undefined || !isFinite(value)) {
      return '—';
    }
    return formatTemperature(value) + '°';
  }

  function formatTime(date, timeZone) {
    try {
      return new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: timeZone
      }).format(date);
    } catch (error) {
      return new Intl.DateTimeFormat('ru-RU', {
        hour: '2-digit',
        minute: '2-digit'
      }).format(date);
    }
  }

  function getTodayInZone(timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
    } catch (error) {
      return formatIsoDate(new Date());
    }
  }

  function shiftDate(value, days) {
    var date = parseDate(value);
    date.setDate(date.getDate() + days);
    return formatIsoDate(date);
  }

  function parseDate(value) {
    var parts = String(value).split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }

  function formatIsoDate(date) {
    var month = String(date.getMonth() + 1).padStart(2, '0');
    var day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
  }

  function formatWeekday(date) {
    var text = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function formatShortDate(date) {
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'short'
    }).format(date);
  }

  return {
    init: init,
    showLocating: showLocating,
    showLoading: showLoading,
    showEmpty: showEmpty,
    showError: showError,
    setRefreshLoading: setRefreshLoading,
    renderForecast: renderForecast,
    renderLocations: renderLocations,
    describeError: describeError,
    openCityDialog: openCityDialog,
    closeCityDialog: closeCityDialog,
    isCityDialogOpen: isCityDialogOpen,
    getCityQuery: getCityQuery,
    setCityQuery: setCityQuery,
    focusCityInput: focusCityInput,
    setCityError: setCityError,
    clearCityError: clearCityError,
    setSearchLoading: setSearchLoading,
    renderSuggestions: renderSuggestions,
    clearSuggestions: clearSuggestions,
    isSuggestionsOpen: isSuggestionsOpen,
    setActiveSuggestion: setActiveSuggestion,
    formatCityLabel: formatCityLabel,
    showNotification: showNotification,
    getCityInput: getCityInput,
    getCitySuggestions: getCitySuggestions
  };
})();
