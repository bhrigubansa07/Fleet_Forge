import React, { useEffect, useState, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

interface CountUpNumberProps {
  value: number;
  duration?: number; // Duration in seconds
  delay?: number; // Delay in seconds
  formatter?: (val: number) => string;
  className?: string;
  animate?: boolean;
}

export const CountUpNumber: React.FC<CountUpNumberProps> = ({
  value,
  duration = 0.9,
  delay = 0,
  formatter = (val) => Math.round(val).toLocaleString('en-US'),
  className = '',
  animate = true,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const shouldAnimate = animate && !shouldReduceMotion;
  const [displayValue, setDisplayValue] = useState<number>(shouldAnimate ? 0 : value);
  const startTimeRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!shouldAnimate) {
      setDisplayValue(value);
      return;
    }

    let timeoutId: NodeJS.Timeout;

    const startCounting = () => {
      const startTime = performance.now();
      startTimeRef.current = startTime;
      const durationMs = duration * 1000;

      const step = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / durationMs, 1);
        
        // Premium cubic ease-out: 1 - (1 - t)^3
        const eased = 1 - Math.pow(1 - progress, 3);
        const currentVal = eased * value;

        setDisplayValue(currentVal);

        if (progress < 1) {
          frameRef.current = requestAnimationFrame(step);
        } else {
          setDisplayValue(value);
        }
      };

      frameRef.current = requestAnimationFrame(step);
    };

    if (delay > 0) {
      timeoutId = setTimeout(startCounting, delay * 1000);
    } else {
      startCounting();
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [value, duration, delay, shouldAnimate]);

  return <span className={className}>{formatter(displayValue)}</span>;
};
