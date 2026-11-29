const TOTAL_TRUCK_PHOTOS = 24;

const decodedTruckUrls = new Set<string>();
const inflightTruckLoads = new Map<string, Promise<void>>();
let allPreloadStarted = false;

/**
 * Deterministically maps any vehicle ID (across all 80 fleet vehicles)
 * to one of the 24 truck photos in /public/vehicles/truck-01.png .. truck-24.png.
 */
export function getVehiclePhotoUrl(vehicleId?: string | null): string {
  if (!vehicleId) {
    return '/vehicles/truck-01.png';
  }
  const match = vehicleId.match(/\d+/);
  let indexNum: number;
  if (match) {
    indexNum = parseInt(match[0], 10);
  } else {
    let hash = 2166136261;
    for (let i = 0; i < vehicleId.length; i++) {
      hash ^= vehicleId.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    indexNum = hash >>> 0;
  }
  const photoIndex = (Math.abs(indexNum) % TOTAL_TRUCK_PHOTOS) + 1;
  return `/vehicles/truck-${String(photoIndex).padStart(2, '0')}.png`;
}

export function isTruckPhotoReady(url: string): boolean {
  return decodedTruckUrls.has(url);
}

/**
 * Preloads and decodes a single truck image once, caching readiness in memory
 * so revisiting shipments never re-fetches or re-decodes unchanged URLs.
 */
export function ensureTruckPhotoReady(url: string): Promise<void> {
  if (!url || decodedTruckUrls.has(url)) {
    return Promise.resolve();
  }
  const existing = inflightTruckLoads.get(url);
  if (existing) {
    return existing;
  }

  const promise = new Promise<void>((resolve) => {
    if (typeof Image === 'undefined') {
      decodedTruckUrls.add(url);
      resolve();
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    const finish = () => {
      decodedTruckUrls.add(url);
      inflightTruckLoads.delete(url);
      resolve();
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish).catch(finish);
      } else {
        finish();
      }
    };
    img.onerror = finish;
    img.src = url;
  });

  inflightTruckLoads.set(url, promise);
  return promise;
}

/**
 * Preloads all 24 unique truck photos used across the 80 fleet vehicles
 * in the background without blocking UI rendering or API requests.
 */
export function preloadAllTruckPhotos(): void {
  if (allPreloadStarted || typeof window === 'undefined') return;
  allPreloadStarted = true;

  for (let i = 1; i <= TOTAL_TRUCK_PHOTOS; i++) {
    const url = `/vehicles/truck-${String(i).padStart(2, '0')}.png`;
    void ensureTruckPhotoReady(url);
  }
}
