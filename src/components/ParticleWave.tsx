import React, { useEffect, useRef } from 'react';

interface ParticleWaveProps {
  type: 'white-to-black' | 'black-to-grey' | 'ambient-blue' | 'hero-particles';
  height?: string;
  particleCount?: number;
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  baseY: number;
  size: number;
  speedX: number;
  speedY: number;
  opacity: number;
  baseOpacity: number;
  freq: number;
  amplitude: number;
  phase: number;
  layer: number;
  color: string;
}

export const ParticleWave: React.FC<ParticleWaveProps> = ({
  type,
  height = '320px',
  particleCount = 750,
  className = ''
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const mousePosRef = useRef<{ x: number; y: number; active: boolean }>({ x: -1000, y: -1000, active: false });
  const isVisibleRef = useRef<boolean>(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let heightPx = 0;
    let particles: Particle[] = [];
    let time = 0;

    const checkReducedMotion = () => {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    };
    const isReduced = checkReducedMotion();

    // Adjust particle count for screen size and performance
    const getAdjustedCount = () => {
      const screenW = window.innerWidth;
      if (screenW < 640) return Math.min(particleCount, 260);
      if (screenW < 1024) return Math.min(particleCount, 450);
      return particleCount;
    };

    // Color palette based on electric blue signature
    const colors = {
      electricBlue: '#1749ED',
      brightBlue: '#255BF7',
      skyBlue: '#60A5FA',
      cyanGlow: '#93C5FD',
      white: '#FFFFFF'
    };

    const colorChoices = [
      colors.electricBlue,
      colors.brightBlue,
      colors.brightBlue,
      colors.skyBlue,
      colors.cyanGlow,
      colors.white
    ];

    const initParticles = () => {
      const count = getAdjustedCount();
      particles = [];

      for (let i = 0; i < count; i++) {
        const layer = Math.random(); // 0 (far) to 1 (close)
        const size = (0.7 + layer * 2.2); // 0.7px to 2.9px
        
        // Horizontal distribution across width
        const x = Math.random() * width;
        
        // Vertical distribution: cluster around the center wave line
        // Gaussian-like concentration in the middle 60% of the canvas
        const norm = (Math.random() + Math.random() + Math.random()) / 3; // bell curve ~ 0.5
        const baseY = norm * heightPx;

        // Wave characteristics
        const freq = 0.0018 + (1 - layer) * 0.0015;
        const amplitude = (15 + layer * 35);
        const speedX = (0.25 + layer * 0.75) * (isReduced ? 0.05 : 1);
        const speedY = (0.1 + layer * 0.3) * (isReduced ? 0.05 : 1);
        const phase = Math.random() * Math.PI * 2;
        
        const baseOpacity = 0.25 + layer * 0.7;
        const color = colorChoices[Math.floor(Math.random() * colorChoices.length)];

        particles.push({
          x,
          y: baseY,
          baseY,
          size,
          speedX,
          speedY,
          opacity: baseOpacity,
          baseOpacity,
          freq,
          amplitude,
          phase,
          layer,
          color
        });
      }
    };

    const handleResize = () => {
      if (!canvas || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      
      width = rect.width;
      heightPx = rect.height;

      canvas.width = width * dpr;
      canvas.height = heightPx * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${heightPx}px`;

      ctx.scale(dpr, dpr);
      initParticles();
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    // Mouse tracking for subtle organic flow interaction
    const handleMouseMove = (e: MouseEvent) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      mousePosRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        active: true
      };
    };

    const handleMouseLeave = () => {
      mousePosRef.current.active = false;
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);

    // Visibility observer to halt animation when off-screen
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

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    // Main animation loop
    const render = () => {
      if (!isVisibleRef.current) {
        animationFrameRef.current = null;
        return;
      }

      time += isReduced ? 0.003 : 0.014;
      ctx.clearRect(0, 0, width, heightPx);

      // Background backdrop gradient depending on transition type
      if (type === 'white-to-black') {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, heightPx);
        bgGrad.addColorStop(0, '#FFFFFF');
        bgGrad.addColorStop(0.3, '#EAF0FC');
        bgGrad.addColorStop(0.5, '#0E1736');
        bgGrad.addColorStop(0.85, '#111111');
        bgGrad.addColorStop(1, '#111111');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, heightPx);
      } else if (type === 'black-to-grey') {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, heightPx);
        bgGrad.addColorStop(0, '#111111');
        bgGrad.addColorStop(0.2, '#111111');
        bgGrad.addColorStop(0.5, '#142045');
        bgGrad.addColorStop(0.85, '#E2E6EF');
        bgGrad.addColorStop(1, '#F3F3F3');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, heightPx);
      } else if (type === 'ambient-blue') {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, heightPx);
        bgGrad.addColorStop(0, '#1749ED');
        bgGrad.addColorStop(1, '#0C32A8');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, heightPx);
      }

      // Draw flowing connection threads or telemetry lines between select close particles
      // To give that "digital signal traveling through space" aesthetic
      const drawConnections = type !== 'ambient-blue';
      if (drawConnections && particles.length > 0) {
        ctx.lineWidth = 0.5;
        // Sample a subset for performance
        const step = 8;
        for (let i = 0; i < particles.length; i += step) {
          const p1 = particles[i];
          for (let j = i + 1; j < Math.min(i + 14, particles.length); j++) {
            const p2 = particles[j];
            const dx = p1.x - p2.x;
            const dy = p1.y - p2.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 3200) { // ~56px
              const dist = Math.sqrt(distSq);
              const alpha = (1 - dist / 56) * 0.14 * p1.opacity;
              ctx.strokeStyle = `rgba(37, 91, 247, ${alpha})`;
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.stroke();
            }
          }
        }
      }

      // Update and draw particles
      const mouse = mousePosRef.current;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Horizontal motion
        p.x += p.speedX;
        if (p.x > width + 20) p.x = -20;
        if (p.x < -20) p.x = width + 20;

        // Harmonic Wave formulation: multi-frequency sinusoidal wave
        const wave1 = Math.sin(p.x * p.freq + time * 1.5 + p.phase) * p.amplitude;
        const wave2 = Math.cos(p.x * (p.freq * 2.1) - time * 0.8 + p.phase) * (p.amplitude * 0.35);
        
        let targetY = p.baseY + wave1 + wave2;

        // Subtle mouse displacement
        if (mouse.active) {
          const mdx = p.x - mouse.x;
          const mdy = targetY - mouse.y;
          const mDist = Math.sqrt(mdx * mdx + mdy * mdy);
          if (mDist < 120) {
            const force = (1 - mDist / 120) * 18;
            targetY += (mdy / mDist) * force;
          }
        }

        p.y += (targetY - p.y) * 0.12;

        // Render particle
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        
        // Enhanced glow for larger foreground particles
        if (p.layer > 0.75) {
          ctx.shadowBlur = 8;
          ctx.shadowColor = 'rgba(37, 91, 247, 0.85)';
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.opacity;
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;

      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      window.removeEventListener('resize', handleResize);
      if (canvas) {
        canvas.removeEventListener('mousemove', handleMouseMove);
        canvas.removeEventListener('mouseleave', handleMouseLeave);
      }
      observer.disconnect();
    };
  }, [type, particleCount]);

  return (
    <div 
      ref={containerRef} 
      className={`relative w-full overflow-hidden select-none pointer-events-auto ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      <canvas 
        ref={canvasRef} 
        className="block w-full h-full"
      />
    </div>
  );
};
