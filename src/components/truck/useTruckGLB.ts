import { useState, useEffect } from 'react';
import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface LoadedAssets {
  tractorGltf: GLTF | null;
  trailerGltf: GLTF | null;
  loading: boolean;
  error: string | null;
}

let cachedTractor: GLTF | null = null;
let cachedTrailer: GLTF | null = null;
let fetchPromise: Promise<void> | null = null;

export function useTruckGLB(): LoadedAssets {
  const [state, setState] = useState<LoadedAssets>({
    tractorGltf: cachedTractor,
    trailerGltf: cachedTrailer,
    loading: !cachedTractor || !cachedTrailer,
    error: null,
  });

  useEffect(() => {
    if (cachedTractor && cachedTrailer) {
      setState({
        tractorGltf: cachedTractor,
        trailerGltf: cachedTrailer,
        loading: false,
        error: null,
      });
      return;
    }

    if (!fetchPromise) {
      const loader = new GLTFLoader();
      fetchPromise = Promise.all([
        new Promise<GLTF>((resolve, reject) => {
          loader.load(
            '/models/semi-tractor.glb',
            (gltf) => resolve(gltf),
            undefined,
            (err) => reject(new Error('Failed to load semi-tractor.glb: ' + err))
          );
        }),
        new Promise<GLTF>((resolve, reject) => {
          loader.load(
            '/models/box-trailer.glb',
            (gltf) => resolve(gltf),
            undefined,
            (err) => reject(new Error('Failed to load box-trailer.glb: ' + err))
          );
        }),
      ])
        .then(([tractor, trailer]) => {
          cachedTractor = tractor;
          cachedTrailer = trailer;
        })
        .catch((err) => {
          console.error('Error loading truck GLB models:', err);
          throw err;
        });
    }

    fetchPromise
      .then(() => {
        setState({
          tractorGltf: cachedTractor,
          trailerGltf: cachedTrailer,
          loading: false,
          error: null,
        });
      })
      .catch((err) => {
        setState({
          tractorGltf: null,
          trailerGltf: null,
          loading: false,
          error: err.message || 'Failed to load GLB assets',
        });
      });
  }, []);

  return state;
}
