var WeatherStorage = (function () {
  'use strict';

  var STATE_KEY = 'weather-app:state:v1';
  var VERSION = 1;
  var MAX_LOCATIONS = 3;
  var MAX_NAME_LENGTH = 120;

  var storageChecked = false;
  var availableStorage = null;

  function getStorage() {
    if (storageChecked) {
      return availableStorage;
    }
    storageChecked = true;

    try {
      if (typeof window === 'undefined' || !window.localStorage) {
        return null;
      }

      var testKey = '__weather_storage_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      availableStorage = window.localStorage;
    } catch (error) {
      availableStorage = null;
      console.warn('localStorage недоступен, состояние не будет сохраняться:', error);
    }

    return availableStorage;
  }

  function safeGet(key) {
    var storage = getStorage();
    if (!storage) {
      return null;
    }
    try {
      return storage.getItem(key);
    } catch (error) {
      console.warn('Не удалось прочитать состояние из localStorage:', error);
      return null;
    }
  }

  function safeSet(key, value) {
    var storage = getStorage();
    if (!storage) {
      return false;
    }
    try {
      storage.setItem(key, value);
      return true;
    } catch (error) {
      console.warn('Не удалось сохранить состояние в localStorage:', error);
      return false;
    }
  }

  function safeRemove(key) {
    var storage = getStorage();
    if (!storage) {
      return;
    }
    try {
      storage.removeItem(key);
    } catch (error) {
      console.warn('Не удалось удалить ключ из localStorage:', error);
    }
  }

  function loadState() {
    var raw = safeGet(STATE_KEY);
    if (!raw) {
      return null;
    }

    var data;
    try {
      data = JSON.parse(raw);
    } catch (error) {
      safeRemove(STATE_KEY);
      return null;
    }

    if (!data || data.version !== VERSION || !Array.isArray(data.locations)) {
      safeRemove(STATE_KEY);
      return null;
    }

    var locations = normalizeLocations(data.locations);
    if (!locations.length) {
      safeRemove(STATE_KEY);
      return null;
    }

    var activeId = typeof data.activeId === 'string' ? data.activeId : '';
    if (!findLocation(locations, activeId)) {
      activeId = locations[0].id;
    }

    return {
      locations: locations,
      activeId: activeId
    };
  }

  function saveState(state) {
    if (!state || !Array.isArray(state.locations)) {
      return true;
    }

    var locations = normalizeLocations(state.locations);
    if (!locations.length) {
      safeRemove(STATE_KEY);
      return true;
    }

    var activeId = findLocation(locations, state.activeId)
      ? state.activeId
      : locations[0].id;

    return safeSet(STATE_KEY, JSON.stringify({
      version: VERSION,
      locations: locations,
      activeId: activeId,
      updatedAt: Date.now()
    }));
  }

  function clearState() {
    safeRemove(STATE_KEY);
  }

  function normalizeLocations(list) {
    var result = [];
    var seen = {};
    var hasGeo = false;

    for (var i = 0; i < list.length && result.length < MAX_LOCATIONS; i += 1) {
      var item = list[i];
      if (!item || typeof item !== 'object') {
        continue;
      }
      if (item.kind !== 'city' && item.kind !== 'geo') {
        continue;
      }
      if (typeof item.id !== 'string' || !item.id) {
        continue;
      }
      if (seen[item.id]) {
        continue;
      }
      if (typeof item.name !== 'string' || !item.name.trim()) {
        continue;
      }
      if (!isValidCoordinate(item.latitude, -90, 90) || !isValidCoordinate(item.longitude, -180, 180)) {
        continue;
      }
      if (item.kind === 'geo') {
        if (hasGeo) {
          continue;
        }
        hasGeo = true;
      }

      seen[item.id] = true;
      result.push({
        id: item.id,
        kind: item.kind,
        name: item.name.slice(0, MAX_NAME_LENGTH),
        country: typeof item.country === 'string' ? item.country : '',
        admin1: typeof item.admin1 === 'string' ? item.admin1 : '',
        latitude: item.latitude,
        longitude: item.longitude
      });
    }

    return result;
  }

  function isValidCoordinate(value, min, max) {
    return typeof value === 'number' && isFinite(value) && value >= min && value <= max;
  }

  function findLocation(locations, id) {
    for (var i = 0; i < locations.length; i += 1) {
      if (locations[i].id === id) {
        return locations[i];
      }
    }
    return null;
  }

  return {
    loadState: loadState,
    saveState: saveState,
    clearState: clearState
  };
})();
