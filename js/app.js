var WeatherApp = (function () {
  'use strict';

  var SEARCH_DELAY = 350;
  var MIN_QUERY_LENGTH = 2;
  var MAX_LOCATIONS = 3;
  var GEOLOCATION_TIMEOUT = 10000;

  var requestController = null;
  var locations = [];
  var activeId = null;
  var geoRequestActive = false;

  var searchController = null;
  var searchTimer = null;
  var searchResults = [];
  var searchQuery = '';
  var activeSuggestion = -1;
  var selectedCity = null;
  var isSubmitting = false;

  function init() {
    WeatherUI.init();
    bindEvents();
    restoreState();
  }

  function restoreState() {
    var saved = WeatherStorage.loadState();

    if (saved && saved.locations.length) {
      locations = saved.locations;
      activeId = saved.activeId;
      renderLocations();
      loadForecast(false);
      return;
    }

    renderLocations();
    startFirstRun();
  }

  /* Геолокация */

  function startFirstRun() {
    if (!window.isSecureContext) {
      showManualFallback('Геолокация доступна только по HTTPS или на localhost. Выберите город вручную.');
      return;
    }

    if (!('geolocation' in navigator)) {
      showManualFallback('Браузер не поддерживает геолокацию. Выберите город вручную.');
      return;
    }

    WeatherUI.showLocating();
    WeatherUI.setRefreshLoading(true);
    geoRequestActive = true;

    try {
      navigator.geolocation.getCurrentPosition(onGeolocationSuccess, onGeolocationError, {
        enableHighAccuracy: false,
        timeout: GEOLOCATION_TIMEOUT,
        maximumAge: 0
      });
    } catch (error) {
      geoRequestActive = false;
      WeatherUI.setRefreshLoading(false);
      showManualFallback('Не удалось запросить геолокацию. Выберите город вручную.');
    }
  }

  function onGeolocationSuccess(position) {
    if (!geoRequestActive) {
      return;
    }
    geoRequestActive = false;
    WeatherUI.setRefreshLoading(false);

    var coords = position && position.coords;
    if (!coords || !isValidCoordinates(coords.latitude, coords.longitude)) {
      showManualFallback('Не удалось определить координаты. Выберите город вручную.');
      return;
    }

    if (!getLocationById('geo')) {
      locations.unshift({
        id: 'geo',
        kind: 'geo',
        name: 'Текущее местоположение',
        country: '',
        admin1: '',
        latitude: coords.latitude,
        longitude: coords.longitude
      });
    }

    activeId = 'geo';
    persist();
    renderLocations();
    loadForecast(false);
  }

  function onGeolocationError(error) {
    if (!geoRequestActive) {
      return;
    }
    geoRequestActive = false;
    WeatherUI.setRefreshLoading(false);

    if (error && error.code === 1) {
      WeatherUI.showEmpty();
      openCityDialog('Без доступа к геопозиции выберите город вручную.');
      return;
    }

    WeatherUI.showError(
      'Не удалось определить местоположение. Разрешите геолокацию и нажмите «Повторить» или добавьте город вручную.'
    );
  }

  function showManualFallback(message) {
    WeatherUI.showEmpty();
    openCityDialog(message);
  }

  function isValidCoordinates(latitude, longitude) {
    return typeof latitude === 'number' && isFinite(latitude)
      && latitude >= -90 && latitude <= 90
      && typeof longitude === 'number' && isFinite(longitude)
      && longitude >= -180 && longitude <= 180;
  }

  function persist() {
    var saved = WeatherStorage.saveState({
      locations: locations,
      activeId: activeId
    });

    if (saved === false) {
      WeatherUI.showNotification(
        'Не удалось сохранить локации. Изменения пропадут после перезагрузки страницы.'
      );
    }
  }

  function renderLocations() {
    WeatherUI.renderLocations(locations, activeId);
  }

  function getActiveLocation() {
    return getLocationById(activeId);
  }

  function getLocationById(id) {
    for (var i = 0; i < locations.length; i += 1) {
      if (locations[i].id === id) {
        return locations[i];
      }
    }
    return null;
  }

  function bindEvents() {
    addListener('refresh-button', 'click', refresh);
    addListener('retry-button', 'click', retry);

    ['add-city-button', 'locations-add-button', 'empty-add-city-button', 'error-add-city-button']
      .forEach(function (id) {
        addListener(id, 'click', function () {
          openCityDialog('');
        });
      });

    var cityForm = document.getElementById('city-form');
    if (cityForm) {
      cityForm.addEventListener('submit', onSubmit);
    }

    addListener('city-cancel', 'click', WeatherUI.closeCityDialog);
    addListener('city-dialog-close', 'click', WeatherUI.closeCityDialog);

    var cityInput = WeatherUI.getCityInput();
    if (cityInput) {
      cityInput.addEventListener('input', onSearchInput);
      cityInput.addEventListener('keydown', onInputKeydown);
    }

    var suggestions = WeatherUI.getCitySuggestions();
    if (suggestions) {
      suggestions.addEventListener('mousedown', onSuggestionsMouseDown);
    }

    var dialog = document.getElementById('city-dialog');
    if (dialog) {
      dialog.addEventListener('close', onDialogClose);
    }

    var locationsList = document.getElementById('locations-list');
    if (locationsList) {
      locationsList.addEventListener('click', onLocationsClick);
    }

    document.addEventListener('click', onDocumentClick);
  }

  function addListener(id, type, handler) {
    var element = document.getElementById(id);
    if (element) {
      element.addEventListener(type, handler);
    }
  }

  function openCityDialog(hint) {
    geoRequestActive = false;
    WeatherUI.setRefreshLoading(false);
    resetSearch();
    selectedCity = null;
    isSubmitting = false;
    WeatherUI.openCityDialog(hint);
  }

  function refresh() {
    if (getActiveLocation()) {
      loadForecast(true);
    } else {
      openCityDialog('Выберите город, чтобы увидеть прогноз погоды.');
    }
  }

  function retry() {
    if (getActiveLocation()) {
      loadForecast(false);
    } else {
      startFirstRun();
    }
  }

  /* Локации */

  function onLocationsClick(event) {
    var target = event.target;
    if (!target || typeof target.closest !== 'function') {
      return;
    }

    var removeButton = target.closest('.location__remove');
    if (removeButton) {
      removeLocation(removeButton.getAttribute('data-remove-id'));
      return;
    }

    var selectButton = target.closest('.location__select');
    if (selectButton) {
      setActiveLocation(selectButton.getAttribute('data-location-id'));
    }
  }

  function setActiveLocation(id) {
    if (id === activeId || !getLocationById(id)) {
      return;
    }

    activeId = id;
    persist();
    renderLocations();
    loadForecast(false);
  }

  function removeLocation(id) {
    var index = -1;
    for (var i = 0; i < locations.length; i += 1) {
      if (locations[i].id === id) {
        index = i;
        break;
      }
    }

    if (index === -1) {
      return;
    }

    var wasActive = locations[index].id === activeId;
    locations.splice(index, 1);

    if (wasActive) {
      activeId = locations.length ? locations[0].id : null;
    }

    persist();
    renderLocations();

    if (!wasActive) {
      return;
    }

    if (getActiveLocation()) {
      loadForecast(false);
    } else {
      WeatherUI.showEmpty();
      openCityDialog('Выберите город, чтобы увидеть прогноз погоды.');
    }
  }

  /* Поиск города */

  function onSearchInput() {
    selectedCity = null;
    isSubmitting = false;
    activeSuggestion = -1;
    WeatherUI.clearCityError();
    WeatherUI.clearSuggestions();
    WeatherUI.setSearchLoading(false);
    cancelSearch();

    var query = WeatherUI.getCityQuery().trim();
    searchQuery = query;

    if (query.length < MIN_QUERY_LENGTH) {
      searchResults = [];
      return;
    }

    WeatherUI.setSearchLoading(true);
    searchTimer = setTimeout(function () {
      searchTimer = null;
      performSearch(query);
    }, SEARCH_DELAY);
  }

  function performSearch(query, options) {
    options = options || {};
    closeSearchController();

    var controller = new AbortController();
    searchController = controller;

    WeatherAPI.searchCities(query, { signal: controller.signal })
      .then(function (cities) {
        if (searchController !== controller) {
          return;
        }

        searchResults = cities;
        activeSuggestion = -1;

        if (!cities.length) {
          WeatherUI.clearSuggestions();
          WeatherUI.setCityError('Город не найден. Проверьте написание.');
          return;
        }

        WeatherUI.renderSuggestions(cities);
        if (options.requireSelection) {
          WeatherUI.setCityError('Выберите город из списка подсказок.');
        } else {
          WeatherUI.clearCityError();
        }
      })
      .catch(function (error) {
        if (searchController !== controller || (error && error.type === 'aborted')) {
          return;
        }
        searchResults = [];
        WeatherUI.clearSuggestions();
        WeatherUI.setCityError('Не удалось загрузить список городов. Попробуйте ещё раз.');
      })
      .finally(function () {
        if (searchController !== controller) {
          return;
        }
        searchController = null;
        WeatherUI.setSearchLoading(false);
        if (options.onDone) {
          options.onDone();
        }
      });
  }

  function cancelSearch() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    closeSearchController();
  }

  function closeSearchController() {
    if (searchController) {
      searchController.abort();
      searchController = null;
    }
  }

  function resetSearch() {
    cancelSearch();
    searchResults = [];
    searchQuery = '';
    activeSuggestion = -1;
    WeatherUI.setSearchLoading(false);
  }

  function onInputKeydown(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!searchResults.length) {
        return;
      }

      event.preventDefault();

      if (!WeatherUI.isSuggestionsOpen()) {
        WeatherUI.renderSuggestions(searchResults);
        activeSuggestion = -1;
      }

      var step = event.key === 'ArrowDown' ? 1 : -1;
      activeSuggestion = (activeSuggestion + step + searchResults.length) % searchResults.length;
      WeatherUI.setActiveSuggestion(activeSuggestion);
      return;
    }

    if (event.key === 'Enter' && activeSuggestion >= 0 && searchResults[activeSuggestion]) {
      event.preventDefault();
      selectSuggestion(activeSuggestion);
      return;
    }

    if (event.key === 'Escape' && WeatherUI.isSuggestionsOpen()) {
      event.preventDefault();
      event.stopPropagation();
      WeatherUI.clearSuggestions();
      activeSuggestion = -1;
    }
  }

  function onSuggestionsMouseDown(event) {
    var item = event.target && event.target.closest
      ? event.target.closest('.suggestion')
      : null;

    if (!item) {
      return;
    }

    event.preventDefault();
    selectSuggestion(Number(item.getAttribute('data-index')));
  }

  function onDocumentClick(event) {
    if (!WeatherUI.isSuggestionsOpen()) {
      return;
    }

    var suggestions = WeatherUI.getCitySuggestions();
    var input = WeatherUI.getCityInput();
    var target = event.target;

    if (suggestions && typeof suggestions.contains === 'function' && suggestions.contains(target)) {
      return;
    }
    if (input && typeof input.contains === 'function' && input.contains(target)) {
      return;
    }

    WeatherUI.clearSuggestions();
    activeSuggestion = -1;
  }

  function selectSuggestion(index) {
    var city = searchResults[index];
    if (!city) {
      return;
    }

    selectedCity = city;
    activeSuggestion = -1;
    WeatherUI.setCityQuery(WeatherUI.formatCityLabel(city));
    WeatherUI.clearCityError();
    WeatherUI.clearSuggestions();
    WeatherUI.focusCityInput();
  }

  function onSubmit(event) {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    if (selectedCity) {
      addCity(selectedCity);
      return;
    }

    var query = WeatherUI.getCityQuery().trim();

    if (!query) {
      WeatherUI.setCityError('Введите название города.');
      WeatherUI.focusCityInput();
      return;
    }

    if (query.length < MIN_QUERY_LENGTH) {
      WeatherUI.setCityError('Введите хотя бы 2 символа.');
      WeatherUI.focusCityInput();
      return;
    }

    if (searchResults.length && searchQuery === query) {
      WeatherUI.renderSuggestions(searchResults);
      WeatherUI.setCityError('Выберите город из списка подсказок.');
      return;
    }

    isSubmitting = true;
    performSearch(query, {
      requireSelection: true,
      onDone: function () {
        isSubmitting = false;
      }
    });
  }

  function addCity(city) {
    var locationId = 'city:' + city.id;

    geoRequestActive = false;

    if (getLocationById(locationId)) {
      WeatherUI.setCityError('Этот город уже добавлен.');
      return;
    }

    if (locations.length >= MAX_LOCATIONS) {
      WeatherUI.setCityError('Можно добавить не больше ' + MAX_LOCATIONS + ' локаций.');
      return;
    }

    locations.push({
      id: locationId,
      kind: 'city',
      name: city.name,
      country: city.country,
      admin1: city.admin1,
      latitude: city.latitude,
      longitude: city.longitude
    });
    activeId = locationId;

    selectedCity = null;
    persist();
    renderLocations();
    WeatherUI.closeCityDialog();
    loadForecast(false);
  }

  function onDialogClose() {
    resetSearch();
    selectedCity = null;
    isSubmitting = false;
    WeatherUI.clearCityError();
  }

  /* Прогноз */

  function loadForecast(noCache) {
    var location = getActiveLocation();
    if (!location) {
      return;
    }

    if (requestController) {
      requestController.abort();
    }

    var controller = new AbortController();
    requestController = controller;

    WeatherUI.showLoading();
    WeatherUI.setRefreshLoading(true);

    WeatherAPI.getForecast(location, {
      signal: controller.signal,
      noCache: noCache
    })
      .then(function (forecast) {
        if (requestController !== controller || activeId !== location.id) {
          return;
        }
        WeatherUI.renderForecast(location, forecast);
      })
      .catch(function (error) {
        if (requestController !== controller || (error && error.type === 'aborted')) {
          return;
        }
        if (!error || !error.type) {
          console.error('Не удалось отобразить прогноз:', error);
          WeatherUI.showError('Не удалось отобразить прогноз. Обновите страницу.');
          return;
        }
        WeatherUI.showError(WeatherUI.describeError(error));
      })
      .finally(function () {
        if (requestController !== controller) {
          return;
        }
        requestController = null;
        WeatherUI.setRefreshLoading(false);
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    init: init
  };
})();
