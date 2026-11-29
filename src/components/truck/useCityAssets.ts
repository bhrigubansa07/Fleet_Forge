import { useState, useEffect } from 'react';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface CityAssets {
  warehouse: GLTF | null;
  factory: GLTF | null;
  workshop: GLTF | null;
  pineTree: GLTF | null;
  yellowTree: GLTF | null;
  bush: GLTF | null;
  streetlight: GLTF | null;
  trafficLight: GLTF | null;
  serviceTruck: GLTF | null;
  loaded: boolean;
}

let cachedAssets: CityAssets | null = null;
let assetPromise: Promise<void> | null = null;

export function useCityAssets(): CityAssets {
  const [assets, setAssets] = useState<CityAssets>(
    cachedAssets || {
      warehouse: null,
      factory: null,
      workshop: null,
      pineTree: null,
      yellowTree: null,
      bush: null,
      streetlight: null,
      trafficLight: null,
      serviceTruck: null,
      loaded: false,
    }
  );

  useEffect(() => {
    if (cachedAssets) {
      setAssets(cachedAssets);
      return;
    }

    if (!assetPromise) {
      const loader = new GLTFLoader();
      const load = (path: string) =>
        new Promise<GLTF>((resolve) => {
          loader.load(
            path,
            (gltf) => resolve(gltf),
            undefined,
            (err) => {
              console.warn(`Could not load ${path}, fallback will be used:`, err);
              resolve({ scene: null } as unknown as GLTF);
            }
          );
        });

      assetPromise = Promise.all([
        load('/models/city/galpao.glb'),
        load('/models/city/fabrica.glb'),
        load('/models/city/oficina.glb'),
        load('/models/city/araucaria.glb'),
        load('/models/city/ipe_amarelo.glb'),
        load('/models/city/arbustos.glb'),
        load('/models/city/poste_luz.glb'),
        load('/models/city/semaforo.glb'),
        load('/models/city/caminhao.glb'),
      ]).then(
        ([
          warehouse,
          factory,
          workshop,
          pineTree,
          yellowTree,
          bush,
          streetlight,
          trafficLight,
          serviceTruck,
        ]) => {
          cachedAssets = {
            warehouse,
            factory,
            workshop,
            pineTree,
            yellowTree,
            bush,
            streetlight,
            trafficLight,
            serviceTruck,
            loaded: true,
          };
        }
      );
    }

    assetPromise.then(() => {
      if (cachedAssets) setAssets(cachedAssets);
    });
  }, []);

  return assets;
}
