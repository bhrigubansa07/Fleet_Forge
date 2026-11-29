import { Variants } from 'framer-motion';

export const EASE_PREMIUM: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const fadeInUp = (delay: number = 0, duration: number = 0.5): Variants => ({
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration,
      delay,
      ease: EASE_PREMIUM,
    },
  },
});

export const fadeInLeft = (delay: number = 0, duration: number = 0.5): Variants => ({
  initial: { opacity: 0, x: -12 },
  animate: {
    opacity: 1,
    x: 0,
    transition: {
      duration,
      delay,
      ease: EASE_PREMIUM,
    },
  },
});

export const fadeInRight = (delay: number = 0, duration: number = 0.5): Variants => ({
  initial: { opacity: 0, x: 16 },
  animate: {
    opacity: 1,
    x: 0,
    transition: {
      duration,
      delay,
      ease: EASE_PREMIUM,
    },
  },
});

export const scaleIn = (delay: number = 0, duration: number = 0.6, fromScale: number = 0.94): Variants => ({
  initial: { opacity: 0, scale: fromScale },
  animate: {
    opacity: 1,
    scale: 1,
    transition: {
      duration,
      delay,
      ease: EASE_PREMIUM,
    },
  },
});

export const popIn = (delay: number = 0, duration: number = 0.4): Variants => ({
  initial: { opacity: 0, scale: 0.8 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: {
      duration,
      delay,
      ease: EASE_PREMIUM,
    },
  },
});

export const horizontalGrow = (delay: number = 0, duration: number = 0.6): Variants => ({
  initial: { scaleX: 0, opacity: 0, transformOrigin: 'left' },
  animate: {
    scaleX: 1,
    opacity: 1,
    transition: {
      duration,
      delay,
      ease: EASE_PREMIUM,
    },
  },
});
