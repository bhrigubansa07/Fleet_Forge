import React, { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { CanvasSequenceScroller } from './truck/CanvasSequenceScroller';

gsap.registerPlugin(ScrollTrigger);

export const TruckJourneySection: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinSectionRef = useRef<HTMLDivElement | null>(null);
  const scrollTriggerRef = useRef<ScrollTrigger | null>(null);

  // Decoupled scroll progress ref: 0ms React re-render overhead during high-speed scrolling
  const scrollProgressRef = useRef<number>(0);

  useEffect(() => {
    const ctx = gsap.context(() => {
      if (!pinSectionRef.current || !containerRef.current) return;

      const trigger = ScrollTrigger.create({
        trigger: pinSectionRef.current,
        start: 'top top',
        end: '+=6400', // Expanded scroll distance for silky, cinematic pacing
        pin: true,
        pinSpacing: true,
        scrub: true, // Directly tracks Lenis smooth inertial velocity with zero double-lag
        anticipatePin: 1,
        onUpdate: (self) => {
          scrollProgressRef.current = self.progress;
        },
      });

      scrollTriggerRef.current = trigger;
    }, containerRef);

    return () => ctx.revert();
  }, []);

  return (
    <div
      ref={containerRef}
      id="problem-section"
      className="relative bg-[#0A0B0E] text-white overflow-hidden"
    >
      {/* 
        PINNED SHOWCASE SECTION:
        Minimal premium dark website framing around the animation video.
      */}
      <section
        ref={pinSectionRef}
        aria-label="3D Connected Logistics World: Truck Animation Video"
        className="relative w-full min-h-screen bg-[#0A0B0E] flex flex-col justify-center items-center px-3 sm:px-6 md:px-10 lg:px-14 xl:px-16 py-4 sm:py-8"
      >
        {/* 
          ANIMATION VIDEO CONTAINER:
          Houses the Scroll-Scrubbed Video animation with zero overlay containers.
        */}
        <div className="relative w-full max-w-[1440px] h-[84vh] min-h-[600px] max-h-[880px] rounded-3xl sm:rounded-[36px] bg-[#0A0B0E] overflow-hidden shadow-2xl shadow-black/40 border border-neutral-800">
          <CanvasSequenceScroller
            progressRef={scrollProgressRef}
          />
        </div>
      </section>
    </div>
  );
};
