import { useEffect, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
  type HTMLMotionProps,
} from 'motion/react';

export function useBidirectionalScroll() {
  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 480,
    damping: 28,
    restDelta: 0.001,
  });

  const scrollVelocity = useVelocity(scrollY);
  const rawSkew = useTransform(scrollVelocity, [-1100, 0, 1100], [-3.2, 0, 3.2]);
  const velocitySkew = useSpring(rawSkew, { stiffness: 580, damping: 24 });

  const rawParallaxY = useTransform(scrollY, [0, 650], [0, -108]);
  const parallaxSlowY = useSpring(rawParallaxY, { stiffness: 460, damping: 26 });

  const rawReverseY = useTransform(scrollY, [0, 650], [0, 96]);
  const parallaxReverseY = useSpring(rawReverseY, { stiffness: 460, damping: 26 });

  const rawHeroScale = useTransform(scrollY, [0, 480], [1, 0.94]);
  const heroScale = useSpring(rawHeroScale, { stiffness: 480, damping: 28 });

  const rawWaveY = useTransform(scrollY, (v) => Math.sin(v * 0.024) * 12);
  const scrollWaveY = useSpring(rawWaveY, { stiffness: 560, damping: 22 });

  const rawWaveYAlt = useTransform(scrollY, (v) => Math.cos(v * 0.024) * 12);
  const scrollWaveYAlt = useSpring(rawWaveYAlt, { stiffness: 560, damping: 22 });

  const rawBurstY = useTransform(scrollVelocity, [-1200, 0, 1200], [15, 0, -15]);
  const scrollBurstY = useSpring(rawBurstY, { stiffness: 620, damping: 22 });

  const rawPulseRotate = useTransform(scrollY, (v) => Math.sin(v * 0.018) * 3.5);
  const scrollPulseRotate = useSpring(rawPulseRotate, { stiffness: 520, damping: 24 });

  const [scrollDir, setScrollDir] = useState<'down' | 'up'>('down');

  useMotionValueEvent(scrollY, 'change', (latest) => {
    const prev = scrollY.getPrevious() ?? latest;
    if (latest > prev + 1) {
      setScrollDir('down');
    } else if (latest < prev - 1) {
      setScrollDir('up');
    }
  });

  return {
    scrollY,
    scrollYProgress,
    smoothProgress,
    scrollDir,
    velocitySkew,
    parallaxSlowY,
    parallaxReverseY,
    heroScale,
    scrollWaveY,
    scrollWaveYAlt,
    scrollBurstY,
    scrollPulseRotate,
  };
}

interface ScrollRevealCardProps extends HTMLMotionProps<'div'> {
  delay?: number;
  distance?: number;
}

export function ScrollRevealCard({
  children,
  delay = 0,
  distance = 36,
  className = '',
  ...rest
}: ScrollRevealCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: distance, scale: 0.92 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: false, amount: 0.1, margin: '-20px 0px -20px 0px' }}
      transition={{
        duration: 0.22,
        delay: Math.min(delay, 0.08),
        type: 'spring',
        stiffness: 380,
        damping: 24,
      }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

interface AnimatedProgressBarProps {
  percent: number;
  trackColor?: string;
  fillColor?: string;
  heightClass?: string;
  roundedClass?: string;
  origin?: 'left' | 'right';
}

export function AnimatedProgressBar({
  percent,
  trackColor = 'rgba(148,163,184,0.2)',
  fillColor = 'var(--store-accent, #10b981)',
  heightClass = 'h-2',
  roundedClass = 'rounded-full',
  origin = 'right',
}: AnimatedProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div
      className={`w-full overflow-hidden relative ${heightClass} ${roundedClass}`}
      style={{ backgroundColor: trackColor }}
    >
      <motion.div
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: clamped / 100 }}
        viewport={{ once: false, amount: 0.15, margin: '-20px 0px -20px 0px' }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className={`h-full w-full relative overflow-hidden ${roundedClass}`}
        style={{
          transformOrigin: origin === 'left' ? 'left center' : 'right center',
          backgroundColor: fillColor,
        }}
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 w-12 bg-white/35 blur-[1px] animate-cta-shimmer pointer-events-none"
        />
      </motion.div>
    </div>
  );
}

interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  className?: string;
}

export function AnimatedCounter({ value, suffix = '', className = '' }: AnimatedCounterProps) {
  const springVal = useSpring(value, { stiffness: 380, damping: 24 });
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    springVal.set(value);
  }, [value, springVal]);

  useMotionValueEvent(springVal, 'change', (latest) => {
    setDisplay(Math.round(latest));
  });

  return (
    <span className={`font-mono-num tabular-nums ${className}`}>
      {display}
      {suffix}
    </span>
  );
}
