import React, { useEffect, useRef } from 'react';

interface AntigravityDotGridProps {
  className?: string;
  particleCount?: number;
  maxRadius?: number;
}

interface LocalizedParticle {
  // Base orbital parameters around the cursor center
  baseRadius: number;
  baseAngle: number;
  orbitSpeed: number;
  radialDriftPhase: number;
  radialDriftSpeed: number;

  // Real Cartesian position with inertia & spring physics
  x: number;
  y: number;
  vx: number;
  vy: number;

  // Particle shape and aesthetics
  width: number;
  height: number;
  angle: number;
  color: string;
  baseOpacity: number;
}

// FleetForge vibrant palette (Electric Blue, Cyan, Yellow, Orange, Pink/Coral)
const FLEETFORGE_COLORS = [
  '#1749ED', // Electric Blue
  '#255BF7', // Bright Blue
  '#00C9A7', // Cyan / Teal
  '#06B6D4', // Sky Cyan
  '#FBBC04', // Google Yellow
  '#F97316', // Orange
  '#FF6D00', // Deep Orange
  '#EA4335', // Google Red / Coral
  '#EC4899', // Pink / Magenta
  '#8B5CF6', // Violet
];

export const AntigravityDotGrid: React.FC<AntigravityDotGridProps> = ({
  className = '',
  particleCount = 115,
  maxRadius = 220,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const isVisibleRef = useRef<boolean>(true);

  // Mouse & halo state
  const mouseRef = useRef<{
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    clusterX: number;
    clusterY: number;
    active: boolean;
    hasInteracted: boolean;
    masterAlpha: number;
  }>({
    x: -2000,
    y: -2000,
    prevX: -2000,
    prevY: -2000,
    clusterX: -2000,
    clusterY: -2000,
    active: false,
    hasInteracted: false,
    masterAlpha: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let particles: LocalizedParticle[] = [];
    let time = 0;

    const checkReducedMotion = () => {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    };
    const isReduced = checkReducedMotion();

    const count = window.innerWidth < 768 ? Math.floor(particleCount * 0.65) : particleCount;

    const initParticles = () => {
      particles = [];

      for (let i = 0; i < count; i++) {
        // Soft radial distribution: golden-angle phyllotaxis with sublinear spacing
        // Ensures smooth density without clumping, tapering toward maxRadius (180–220px)
        const u = (i + 1) / count;
        // Inner clearance ~20px so cursor itself isn't occluded, spreading out to maxRadius
        const baseRadius = 24 + Math.pow(u, 0.78) * (maxRadius - 24);
        const baseAngle = i * 2.399963; // Golden angle in radians (137.508 deg)

        // Varied orbital rotation speeds
        const dir = i % 2 === 0 ? 1 : -1;
        const orbitSpeed = dir * (0.003 + (1 - u) * 0.007) * (isReduced ? 0.2 : 1);

        // Size variations: mix of tiny micro-dashes and prominent capsules
        const isAccent = i % 5 === 0;
        const baseWidth = isAccent ? 7.5 + Math.random() * 2.5 : 4.0 + Math.random() * 3.5;
        const baseHeight = isAccent ? 2.5 + Math.random() * 0.6 : 1.8 + Math.random() * 0.7;

        // Color sampled deterministically from FleetForge palette
        const color = FLEETFORGE_COLORS[i % FLEETFORGE_COLORS.length];
        const baseOpacity = 0.55 + Math.random() * 0.4;

        particles.push({
          baseRadius,
          baseAngle,
          orbitSpeed,
          radialDriftPhase: Math.random() * Math.PI * 2,
          radialDriftSpeed: 0.02 + Math.random() * 0.02,
          x: -2000,
          y: -2000,
          vx: 0,
          vy: 0,
          width: baseWidth,
          height: baseHeight,
          angle: baseAngle + Math.PI / 2,
          color,
          baseOpacity,
        });
      }
    };

    const handleResize = () => {
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      width = rect.width;
      height = rect.height;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.scale(dpr, dpr);
    };

    handleResize();
    initParticles();
    window.addEventListener('resize', handleResize);

    // Mouse movement listener on hero section bounds
    const handleMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const inX = e.clientX >= rect.left && e.clientX <= rect.right;
      const inY = e.clientY >= rect.top && e.clientY <= rect.bottom;

      if (inX && inY) {
        const targetX = e.clientX - rect.left;
        const targetY = e.clientY - rect.top;

        if (!mouseRef.current.hasInteracted) {
          // First mouse interaction: initialize cluster at current pointer
          mouseRef.current.hasInteracted = true;
          mouseRef.current.clusterX = targetX;
          mouseRef.current.clusterY = targetY;
          mouseRef.current.prevX = targetX;
          mouseRef.current.prevY = targetY;

          // Place particles around cursor immediately
          particles.forEach((p) => {
            p.x = targetX + Math.cos(p.baseAngle) * p.baseRadius;
            p.y = targetY + Math.sin(p.baseAngle) * p.baseRadius;
            p.vx = 0;
            p.vy = 0;
          });
        }

        mouseRef.current.prevX = mouseRef.current.x;
        mouseRef.current.prevY = mouseRef.current.y;
        mouseRef.current.x = targetX;
        mouseRef.current.y = targetY;
        mouseRef.current.active = true;
      } else {
        mouseRef.current.active = false;
      }
    };

    const handleMouseLeave = () => {
      mouseRef.current.active = false;
    };

    // Mobile / touch interactions
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        const rect = container.getBoundingClientRect();
        const touch = e.touches[0];
        const inX = touch.clientX >= rect.left && touch.clientX <= rect.right;
        const inY = touch.clientY >= rect.top && touch.clientY <= rect.bottom;

        if (inX && inY) {
          const targetX = touch.clientX - rect.left;
          const targetY = touch.clientY - rect.top;

          if (!mouseRef.current.hasInteracted) {
            mouseRef.current.hasInteracted = true;
            mouseRef.current.clusterX = targetX;
            mouseRef.current.clusterY = targetY;
            particles.forEach((p) => {
              p.x = targetX + Math.cos(p.baseAngle) * p.baseRadius;
              p.y = targetY + Math.sin(p.baseAngle) * p.baseRadius;
            });
          }

          mouseRef.current.prevX = mouseRef.current.x;
          mouseRef.current.prevY = mouseRef.current.y;
          mouseRef.current.x = targetX;
          mouseRef.current.y = targetY;
          mouseRef.current.active = true;
        } else {
          mouseRef.current.active = false;
        }
      }
    };

    const handleTouchEnd = () => {
      mouseRef.current.active = false;
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd);
    container.addEventListener('mouseleave', handleMouseLeave);

    // Visibility observer to halt loop when scrolled away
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

    // Main 60 FPS Render Loop
    const render = () => {
      if (!isVisibleRef.current) {
        animationFrameRef.current = null;
        return;
      }

      time += isReduced ? 0.005 : 0.018;
      const mouse = mouseRef.current;

      // Master Alpha Transition:
      // - Stays 0.0 on page load
      // - Fades in smoothly when mouse is active in hero section
      // - Fades out smoothly when mouse leaves
      if (mouse.active) {
        mouse.masterAlpha += (1 - mouse.masterAlpha) * 0.12;
      } else {
        mouse.masterAlpha += (0 - mouse.masterAlpha) * 0.07;
      }

      // If inactive and fully faded out, keep canvas completely clean pure white
      if (mouse.masterAlpha < 0.002) {
        ctx.clearRect(0, 0, width, height);
        animationFrameRef.current = requestAnimationFrame(render);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      // Smooth cluster center tracking with fluid inertia
      mouse.clusterX += (mouse.x - mouse.clusterX) * 0.18;
      mouse.clusterY += (mouse.y - mouse.clusterY) * 0.18;

      // Cursor movement velocity for dynamic trailing lag
      const velX = (mouse.x - mouse.prevX) * 0.8;
      const velY = (mouse.y - mouse.prevY) * 0.8;
      const cursorSpeed = Math.sqrt(velX * velX + velY * velY);

      // Render localized particles around cursor
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Orbit update: particles continuously float and revolve around cursor
        p.baseAngle += p.orbitSpeed;

        // Subtle organic radial drift breathing (sine wave)
        const drift = Math.sin(time * 2 + p.radialDriftPhase) * 6;
        const currentRadius = p.baseRadius + drift;

        // Target position relative to cluster center with trailing inertia
        const lagFactor = Math.min(cursorSpeed * 0.18, 12);
        const targetX = mouse.clusterX + Math.cos(p.baseAngle) * currentRadius - (velX / (cursorSpeed || 1)) * lagFactor;
        const targetY = mouse.clusterY + Math.sin(p.baseAngle) * currentRadius - (velY / (cursorSpeed || 1)) * lagFactor;

        // Damped spring physics toward orbital target
        const springK = isReduced ? 0.06 : 0.11;
        const friction = isReduced ? 0.78 : 0.82;

        p.vx = (p.vx + (targetX - p.x) * springK) * friction;
        p.vy = (p.vy + (targetY - p.y) * springK) * friction;

        p.x += p.vx;
        p.y += p.vy;

        // Orientation angle: tangent to circular orbit + subtle velocity tilt
        const tangentAngle = p.baseAngle + Math.PI / 2;
        let targetAngle = tangentAngle;

        if (cursorSpeed > 2) {
          const moveAngle = Math.atan2(velY, velX);
          targetAngle = tangentAngle * 0.7 + moveAngle * 0.3;
        }

        p.angle += (targetAngle - p.angle) * 0.12;

        // Distance from current cluster center for soft radial falloff
        const dx = p.x - mouse.clusterX;
        const dy = p.y - mouse.clusterY;
        const distFromCenter = Math.sqrt(dx * dx + dy * dy);

        // Soft radial feathering:
        // - Inner buffer (~20px)
        // - Peak visibility in 30px - 160px
        // - Soft Gaussian-like fade out toward maxRadius (180–220px)
        let radialAlpha = 1.0;
        if (distFromCenter < 24) {
          radialAlpha = distFromCenter / 24;
        } else if (distFromCenter > maxRadius - 60) {
          radialAlpha = Math.max(0, 1 - (distFromCenter - (maxRadius - 60)) / 60);
        }

        const finalOpacity = mouse.masterAlpha * p.baseOpacity * radialAlpha;

        if (finalOpacity <= 0.01) continue;

        // Draw elongated rounded pill / dash
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = finalOpacity;

        // Soft glow for larger accent dashes
        if (p.width > 7) {
          ctx.shadowBlur = 6;
          ctx.shadowColor = p.color;
        }

        ctx.fillStyle = p.color;

        const halfW = p.width / 2;
        const halfH = p.height / 2;
        const cornerR = halfH;

        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(-halfW, -halfH, p.width, p.height, cornerR);
        } else {
          ctx.arc(-halfW + cornerR, 0, cornerR, Math.PI / 2, (Math.PI * 3) / 2);
          ctx.arc(halfW - cornerR, 0, cornerR, -(Math.PI / 2), Math.PI / 2);
          ctx.closePath();
        }
        ctx.fill();

        ctx.restore();
      }

      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('mouseleave', handleMouseLeave);
      observer.disconnect();
    };
  }, [particleCount, maxRadius]);

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 overflow-hidden pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};
