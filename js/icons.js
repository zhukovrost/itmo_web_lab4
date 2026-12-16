var WeatherIcons = (function () {
  'use strict';

  var ICON_PATH = 'assets/icons/';

  var ICONS = {
    sun: 'sun.svg',
    moon: 'moon.svg',
    partlyDay: 'partly-day.svg',
    partlyNight: 'partly-night.svg',
    cloudy: 'cloudy.svg',
    fog: 'fog.svg',
    drizzle: 'drizzle.svg',
    rain: 'rain.svg',
    snow: 'snow.svg',
    thunder: 'thunder.svg'
  };

  function render(name) {
    var file = ICONS[name] || ICONS.cloudy;
    return '<img class="weather-icon__img" src="' + ICON_PATH + file + '"'
      + ' alt="" width="64" height="64" decoding="async">';
  }

  function get(code, isDay) {
    switch (code) {
      case 0:
        return isDay ? render('sun') : render('moon');
      case 1:
      case 2:
        return isDay ? render('partlyDay') : render('partlyNight');
      case 3:
        return render('cloudy');
      case 45:
      case 48:
        return render('fog');
      case 51:
      case 53:
      case 55:
      case 56:
      case 57:
        return render('drizzle');
      case 61:
      case 63:
      case 65:
      case 66:
      case 67:
      case 80:
      case 81:
      case 82:
        return render('rain');
      case 71:
      case 73:
      case 75:
      case 77:
      case 85:
      case 86:
        return render('snow');
      case 95:
      case 96:
      case 99:
        return render('thunder');
      default:
        return render('cloudy');
    }
  }

  return {
    get: get
  };
})();
