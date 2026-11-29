import React, { useEffect, useRef } from 'react';
import chroma from 'chroma-js';

interface SeamlessTransitionWaveProps {
  height?: number; // in pixels
  className?: string;
}

interface TransitionParticle {
  x: number;
  y: number;
  baseY: number;
  speedX: number;
  amplitude: number;
  freq1: number;
  freq2: number;
  phase1: number;
  phase2: number;
  size: number;
  depth: number; // 0 (far) to 1 (near)
  baseOpacity: number;
}

// Continuous perceptual color scale in CIE-Lab space:
// Begins with deep Electric Blue and rich Cyan on white,
// transitions through bright Cobalt and Sky Blue in twilight,
// and dissolves into soft starlight white on near-black #111111.
const colorScale = chroma
  .scale([
    '#1340D8', // Deep Electric Blue (visible on white)
    '#009E8C', // Subtle Deep Cyan
    '#255BF7', // Luminous Electric Blue
    '#4E80EE', // Soft Azure
    '#93C5FD', // Sky Glow
    '#FFFFFF', // Starlight White (visible on dark)
  ])
  .domain([0, 0.2, 0.45, 0.65, 0.85, 1.0])
  .mode('lab');

// Hermite smoothstep interpolation
const smoothstep = (min: number, max: number, value: number) => {
  const x = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return x * x * (3 - 2 * x);
};

export const SeamlessTransitionWave: React.FC<SeamlessTransitionWaveProps> = ({
  height = 620,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const isVisibleRef = useRef<boolean>(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let particles: TransitionParticle[] = [];
    let time = 0;

    const checkReducedMotion = () => {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    };
    const isReduced = checkReducedMotion();

    const particleCount = window.innerWidth < 768 ? 130 : 260;

    const initParticles = () => {
      particles = [];

      for (let i = 0; i < particleCount; i++) {
        const depth = Math.random(); // 0 to 1
        
        // Vertical distribution: organic Gaussian-like dispersion across the transition zone
        const r1 = Math.random();
        const r2 = Math.random();
        const normY = (r1 + r2) / 2; // bell curve centered at 0.5
        const baseY = 40 + normY * (height - 120);

        // Size scaled by depth: 0.75px to 2.4px
        const size = 0.75 + depth * 1.65;
        const speedX = (0.15 + depth * 0.35) * (isReduced ? 0.05 : 1);
        const baseOpacity = 0.5 + depth * 0.45;

        particles.push({
          x: Math.random() * width,
          y: baseY,
          baseY,
          speedX,
          amplitude: 10 + depth * 20,
          freq1: 0.0016 + (1 - depth) * 0.0012,
          freq2: 0.0032 + (1 - depth) * 0.0018,
          phase1: Math.random() * Math.PI * 2,
          phase2: Math.random() * Math.PI * 2,
          size,
          depth,
          baseOpacity,
        });
      }
    };

    const handleResize = () => {
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      width = rect.width;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.scale(dpr, dpr);
      initParticles();
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          isVisibleRef.current = entry.isIntersecting;
          if (entry.isIntersecting && !animationFrameRef.current) {
            render();
          }
        });
      },
      { threshold: 0.05 }
    );

    observer.observe(container);

    const render = () => {
      if (!isVisibleRef.current) {
        animationFrameRef.current = null;
        return;
      }

      time += isReduced ? 0.002 : 0.011;
      ctx.clearRect(0, 0, width, height);

      // Render smooth particles with continuous perceptual color interpolation
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Horizontal continuous drift
        p.x += p.speedX;
        if (p.x > width + 20) p.x = -20;

        // Multi-frequency harmonic wave motion
        const wave1 = Math.sin(p.x * p.freq1 + time * 1.2 + p.phase1) * p.amplitude;
        const wave2 = Math.cos(p.x * p.freq2 - time * 0.7 + p.phase2) * (p.amplitude * 0.4);
        p.y = p.baseY + wave1 + wave2;

        const yProgress = Math.max(0, Math.min(1, p.y / height));

        // Ultra-smooth alpha envelope using Hermite curves:
        // - Ingress: 0 at y=0, smoothly climbing to 1.0 by y=90px
        // - Steady presence across the gradient core
        // - Egress: smoothly tapering to 0 between y=height-180 and y=height-50
        const fadeIn = smoothstep(0, 90, p.y);
        const fadeOut = smoothstep(height - 40, height - 190, p.y);
        const verticalEnvelope = fadeIn * fadeOut;

        const alpha = verticalEnvelope * p.baseOpacity;

        if (alpha <= 0.01) continue;

        // Perceptually uniform color calculation at exact particle depth
        const particleChroma = colorScale(yProgress);
        const fillRgba = particleChroma.alpha(alpha).css();

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);

        // Soft starlight glow in dark lower region for foreground particles
        if (yProgress > 0.52 && p.depth > 0.65) {
          ctx.shadowBlur = 6;
          ctx.shadowColor = particleChroma.alpha(alpha * 0.6).css();
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillStyle = fillRgba;
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      window.removeEventListener('resize', handleResize);
      observer.disconnect();
    };
  }, [height]);

  return (
    <div
      ref={containerRef}
      className={`absolute top-0 left-0 right-0 overflow-hidden pointer-events-none select-none ${className}`}
      style={{ height: `${height}px` }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
