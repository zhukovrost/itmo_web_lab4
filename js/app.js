var WeatherApp = (function () {
  'use strict';

  var SEARCH_DELAY = 350;
  var MIN_QUERY_LENGTH = 2;

  var requestController = null;
  var currentLocation = null;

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
    WeatherUI.showEmpty();
    openCityDialog('Выберите город, чтобы увидеть прогноз погоды.');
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

    document.addEventListener('click', onDocumentClick);
  }

  function addListener(id, type, handler) {
    var element = document.getElementById(id);
    if (element) {
      element.addEventListener(type, handler);
    }
  }

  function openCityDialog(hint) {
    resetSearch();
    selectedCity = null;
    isSubmitting = false;
    WeatherUI.openCityDialog(hint);
  }

  function refresh() {
    if (currentLocation) {
      loadForecast(true);
    } else {
      openCityDialog('Выберите город, чтобы увидеть прогноз погоды.');
    }
  }

  function retry() {
    if (currentLocation) {
      loadForecast(false);
    } else {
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

    if (currentLocation && currentLocation.id === locationId) {
      WeatherUI.setCityError('Этот город уже добавлен.');
      return;
    }

    currentLocation = {
      id: locationId,
      name: city.name,
      country: city.country,
      admin1: city.admin1,
      latitude: city.latitude,
      longitude: city.longitude
    };

    selectedCity = null;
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
    if (!currentLocation) {
      return;
    }

    if (requestController) {
      requestController.abort();
    }

    var controller = new AbortController();
    requestController = controller;

    WeatherUI.showLoading();
    WeatherUI.setRefreshLoading(true);

    WeatherAPI.getForecast(currentLocation, {
      signal: controller.signal,
      noCache: noCache
    })
      .then(function (forecast) {
        if (requestController !== controller) {
          return;
        }
        WeatherUI.renderForecast(currentLocation, forecast);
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
