import { ref } from 'vue';
import type { Coordinates } from '../domain/business';

export function useGeolocation() {
  const locating = ref(false);
  const locationError = ref<string | null>(null);

  function locate(onFound: (coordinates: Coordinates) => void) {
    locationError.value = null;
    if (!('geolocation' in navigator)) {
      locationError.value = 'Tu navegador no permite obtener la ubicación.';
      return;
    }
    locating.value = true;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locating.value = false;
        onFound({ lat: coords.latitude, lng: coords.longitude });
      },
      (error) => {
        locating.value = false;
        locationError.value =
          error.code === error.PERMISSION_DENIED
            ? 'Has denegado el permiso de ubicación. Actívalo en el navegador o haz clic en el mapa.'
            : 'No se ha podido obtener tu ubicación. Haz clic en el mapa o escribe una dirección.';
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return { locating, locationError, locate };
}
