import React, { useEffect, useRef, useState, useCallback } from 'react';

interface CanvasSequenceScrollerProps {
  progressRef?: React.MutableRefObject<number>;
  progress?: number;
  totalFrames?: number;
  framePrefix?: string;
}

/**
 * CanvasSequenceScroller:
 * Apple-style high-performance WebP Image Sequence Canvas Scroller.
 * 
 * - Instantaneous seeking with 0ms decoder lag.
 * - Works natively on all devices (including iOS Safari in Low Power Mode).
 * - Pre-buffers frames progressively with instant first-frame display.
 * - Automatically adapts to Retina / HiDPI screen pixel ratio.
 */
export const CanvasSequenceScroller: React.FC<CanvasSequenceScrollerProps> = ({
  progressRef,
  progress = 0,
  totalFrames = 100,
  framePrefix = '/sequence/frame_',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<HTMLImageElement[]>([]);
  const [loadedCount, setLoadedCount] = useState<number>(0);
  const [isFirstFrameReady, setIsFirstFrameReady] = useState<boolean>(false);
  const lastDrawnIndexRef = useRef<number>(-1);
  const rafIdRef = useRef<number | null>(null);

  // Pad frame numbers: 0 -> "000", 99 -> "099"
  const getFrameUrl = useCallback(
    (index: number) => {
      const pad = String(index).padStart(3, '0');
      return `${framePrefix}${pad}.webp`;
    },
    [framePrefix]
  );

  // Preload frames progressively
  useEffect(() => {
    let isCancelled = false;
    const images: HTMLImageElement[] = new Array(totalFrames);
    imagesRef.current = images;

    // 1. Immediately load frame 0 for zero-latency initial render
    const frame0 = new Image();
    frame0.src = getFrameUrl(0);
    frame0.onload = () => {
      if (isCancelled) return;
      images[0] = frame0;
      setIsFirstFrameReady(true);
      setLoadedCount((prev) => prev + 1);
    };

    // 2. Preload remaining frames only when approaching viewport (or after 2.5s idle)
    // so initial Vercel load never contends with 11 MB of sequence images.
    let nextIdx = 1;
    let batchTimer: ReturnType<typeof setTimeout> | null = null;
    let started = false;
    const loadNextBatch = () => {
      if (isCancelled || nextIdx >= totalFrames) return;
      const end = Math.min(totalFrames, nextIdx + 8);
      let pending = end - nextIdx;
      for (let i = nextIdx; i < end; i++) {
        const img = new Image();
        img.decoding = 'async';
        const done = () => {
          pending -= 1;
          if (pending <= 0 && !isCancelled) {
            batchTimer = setTimeout(loadNextBatch, 20);
          }
        };
        img.onload = () => {
          if (isCancelled) return;
          images[i] = img;
          setLoadedCount((prev) => prev + 1);
          done();
        };
        img.onerror = done;
        img.src = getFrameUrl(i);
      }
      nextIdx = end;
    };

    const startPreload = () => {
      if (started || isCancelled) return;
      started = true;
      loadNextBatch();
    };

    let observer: IntersectionObserver | null = null;
    if (canvasRef.current && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            startPreload();
            observer?.disconnect();
          }
        },
        { rootMargin: '1200px 0px' }
      );
      observer.observe(canvasRef.current);
    }

    const startTimer = setTimeout(startPreload, 2500);

    return () => {
      isCancelled = true;
      observer?.disconnect();
      clearTimeout(startTimer);
      if (batchTimer) clearTimeout(batchTimer);
    };
  }, [totalFrames, getFrameUrl]);

  // High performance Canvas Draw routine
  const drawFrame = useCallback(
    (frameIndex: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const img = imagesRef.current[frameIndex] || imagesRef.current[0];
      if (!img || !img.complete || img.naturalWidth === 0) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // Ensure canvas internal resolution matches display DPR
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // Cover-fit math
      const imgRatio = img.naturalWidth / img.naturalHeight;
      const canvasRatio = canvas.width / canvas.height;

      let renderW = canvas.width;
      let renderH = canvas.height;
      let offsetX = 0;
      let offsetY = 0;

      if (canvasRatio > imgRatio) {
        renderH = canvas.width / imgRatio;
        offsetY = (canvas.height - renderH) / 2;
      } else {
        renderW = canvas.height * imgRatio;
        offsetX = (canvas.width - renderW) / 2;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, offsetX, offsetY, renderW, renderH);
      lastDrawnIndexRef.current = frameIndex;
    },
    []
  );

  // Sync scroll progress with canvas paint via 0ms-overhead rAF loop
  useEffect(() => {
    let mounted = true;
    const tick = () => {
      if (!mounted) return;
      const raw = progressRef ? progressRef.current : progress;
      const clampedProgress = Math.max(0, Math.min(1, raw));
      const targetIndex = Math.min(
        totalFrames - 1,
        Math.floor(clampedProgress * totalFrames)
      );

      if (targetIndex !== lastDrawnIndexRef.current || lastDrawnIndexRef.current < 0) {
        drawFrame(targetIndex);
      }

      if (progressRef) {
        rafIdRef.current = requestAnimationFrame(tick);
      }
    };

    rafIdRef.current = requestAnimationFrame(tick);

    return () => {
      mounted = false;
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    };
  }, [progress, progressRef, totalFrames, drawFrame, isFirstFrameReady, loadedCount]);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      if (lastDrawnIndexRef.current >= 0) {
        drawFrame(lastDrawnIndexRef.current);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [drawFrame]);

  return (
    <div className="absolute inset-0 w-full h-full select-none overflow-hidden bg-neutral-950 pointer-events-none">
      <canvas
        ref={canvasRef}
        className="w-full h-full object-cover transition-opacity duration-300 will-change-transform"
        style={{
          transform: 'translateZ(0)',
          backfaceVisibility: 'hidden',
          opacity: isFirstFrameReady ? 1 : 0.8,
        }}
      />

      {/* Buffering Indicator Pill for slow networks */}
      {loadedCount < totalFrames && (
        <div className="absolute bottom-4 right-4 z-20 pointer-events-none opacity-60 text-[10px] font-mono text-neutral-400 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/10">
          Buffering frames: {loadedCount}/{totalFrames}
        </div>
      )}

      {/* Subtle Cinematic Vignette Overlay */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/25 via-transparent to-black/15" />
      <div className="absolute inset-0 pointer-events-none ring-1 ring-inset ring-white/10 rounded-3xl sm:rounded-[36px]" />
    </div>
  );
};
