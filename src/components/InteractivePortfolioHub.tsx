import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { ArrowUpRight, Shield } from 'lucide-react';
import { APP_REGISTRY, type AppId } from '../shared/catalog';
import { SafeImage } from './ui/Primitives';

interface ShowcaseMeta {
  id: AppId;
  architectureLabel: string;
  typography: string;
  shapeLanguage: string;
  surface: string;
  glow: string;
  borderHover: string;
  wireframe: 'chamfer' | 'arch' | 'constellation' | 'split' | 'menu';
}

const SHOWCASE_STYLES: Record<AppId, ShowcaseMeta> = {
  electrova: {
    id: 'electrova',
    architectureLabel: 'Interactive Hardware Lab',
    typography: 'Outfit + JetBrains Mono',
    shapeLanguage: 'Chamfered Angular Grid',
    surface: 'bg-[#061018]',
    glow: 'rgba(34, 211, 238, 0.24)',
    borderHover: 'hover:border-cyan-400/50',
    wireframe: 'chamfer',
  },
  bookify: {
    id: 'bookify',
    architectureLabel: 'Timeline Sanctuary',
    typography: 'Cormorant Garamond',
    shapeLanguage: 'Organic Curved Archways',
    surface: 'bg-[#17120b]',
    glow: 'rgba(229, 178, 93, 0.26)',
    borderHover: 'hover:border-amber-300/50',
    wireframe: 'arch',
  },
  nexora: {
    id: 'nexora',
    architectureLabel: 'Orbital Track Observatory',
    typography: 'Syne + Plus Jakarta',
    shapeLanguage: 'Connected Constellation Map',
    surface: 'bg-[#0d0e28]',
    glow: 'rgba(165, 180, 252, 0.28)',
    borderHover: 'hover:border-indigo-300/50',
    wireframe: 'constellation',
  },
  careerly: {
    id: 'careerly',
    architectureLabel: 'Dual-Pane Blueprint Matrix',
    typography: 'Outfit + Mono Ledger',
    shapeLanguage: 'Split Preview Terminal',
    surface: 'bg-[#081511]',
    glow: 'rgba(52, 211, 153, 0.24)',
    borderHover: 'hover:border-emerald-400/50',
    wireframe: 'split',
  },
  bite: {
    id: 'bite',
    architectureLabel: 'Culinary Tasting Theater',
    typography: 'Cormorant Garamond',
    shapeLanguage: 'Chaptered Dotted Menu',
    surface: 'bg-[#180f0c]',
    glow: 'rgba(240, 132, 78, 0.26)',
    borderHover: 'hover:border-orange-400/50',
    wireframe: 'menu',
  },
};

function WireframeGlyph({ kind }: { kind: ShowcaseMeta['wireframe'] }) {
  if (kind === 'chamfer') {
    return (
      <svg viewBox="0 0 80 32" className="w-20 h-8 text-cyan-300/80" aria-hidden="true">
        <polygon points="4,2 72,2 78,8 78,30 8,30 2,24" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <rect x="8" y="8" width="28" height="16" fill="currentColor" fillOpacity="0.18" />
        <line x1="42" y1="11" x2="70" y2="11" stroke="currentColor" strokeWidth="1.5" />
        <line x1="42" y1="17" x2="64" y2="17" stroke="currentColor" strokeOpacity="0.5" />
        <line x1="42" y1="22" x2="58" y2="22" stroke="currentColor" strokeOpacity="0.35" />
      </svg>
    );
  }
  if (kind === 'arch') {
    return (
      <svg viewBox="0 0 80 32" className="w-20 h-8 text-amber-300/80" aria-hidden="true">
        <path d="M8 29 V14 A14 14 0 0 1 36 14 V29 Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.2" />
        <line x1="44" y1="12" x2="72" y2="12" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="48" cy="21" r="2.2" fill="currentColor" />
        <circle cx="58" cy="21" r="2.2" fill="currentColor" fillOpacity="0.45" />
        <circle cx="68" cy="21" r="2.2" fill="currentColor" fillOpacity="0.25" />
      </svg>
    );
  }
  if (kind === 'constellation') {
    return (
      <svg viewBox="0 0 80 32" className="w-20 h-8 text-indigo-300/85" aria-hidden="true">
        <path d="M12 22 L32 9 L52 19 L70 8" fill="none" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.65" />
        <circle cx="12" cy="22" r="3" fill="currentColor" />
        <circle cx="32" cy="9" r="3.5" fill="currentColor" fillOpacity="0.3" stroke="currentColor" />
        <circle cx="52" cy="19" r="3" fill="currentColor" />
        <circle cx="70" cy="8" r="2.8" fill="currentColor" fillOpacity="0.55" />
      </svg>
    );
  }
  if (kind === 'split') {
    return (
      <svg viewBox="0 0 80 32" className="w-20 h-8 text-emerald-300/80" aria-hidden="true">
        <rect x="4" y="4" width="32" height="24" rx="2" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <rect x="42" y="4" width="34" height="24" rx="2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.2" />
        <line x1="9" y1="10" x2="29" y2="10" stroke="currentColor" strokeWidth="1.4" />
        <line x1="9" y1="16" x2="25" y2="16" stroke="currentColor" strokeOpacity="0.55" />
        <line x1="9" y1="22" x2="22" y2="22" stroke="currentColor" strokeOpacity="0.35" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 32" className="w-20 h-8 text-orange-300/85" aria-hidden="true">
      <circle cx="18" cy="16" r="10" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.2" />
      <line x1="35" y1="10" x2="72" y2="10" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 3" />
      <line x1="35" y1="16" x2="72" y2="16" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 3" />
      <line x1="35" y1="22" x2="64" y2="22" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 3" />
    </svg>
  );
}

function ReactiveFieldCanvas({ accent }: { accent: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const pointer = { x: window.innerWidth * 0.5, y: 240 };

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = Math.max(window.innerHeight, 900);
    };
    resize();

    const nodes = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 197) % 100) / 100,
      y: ((i * 313) % 100) / 100,
      vx: ((i % 7) - 3) * 0.00008,
      vy: (((i + 3) % 5) - 2) * 0.00008,
      r: 1.2 + (i % 3) * 0.7,
    }));

    const onMove = (ev: globalThis.MouseEvent) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY + window.scrollY;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMove);

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Soft cursor aura
      const grad = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 340);
      grad.addColorStop(0, `${accent}18`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Constellation nodes & subtle links
      for (let i = 0; i < nodes.length; i += 1) {
        const n = nodes[i];
        n.x = (n.x + n.vx + 1) % 1;
        n.y = (n.y + n.vy + 1) % 1;
        const px = n.x * canvas.width;
        const py = n.y * canvas.height;

        const distPtr = Math.hypot(px - pointer.x, py - pointer.y);
        if (distPtr < 210) {
          ctx.strokeStyle = `${accent}${Math.round((1 - distPtr / 210) * 55)
            .toString(16)
            .padStart(2, '0')}`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }

        for (let j = i + 1; j < nodes.length; j += 1) {
          const m = nodes[j];
          const mx = m.x * canvas.width;
          const my = m.y * canvas.height;
          const d = Math.hypot(px - mx, py - my);
          if (d < 150) {
            ctx.strokeStyle = `rgba(148,163,184,${(1 - d / 150) * 0.14})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(mx, my);
            ctx.stroke();
          }
        }

        ctx.fillStyle = `${accent}66`;
        ctx.beginPath();
        ctx.arc(px, py, n.r, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
    };
  }, [accent]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-80"
    />
  );
}

function MagneticPortalCard({
  app,
  meta,
  index,
  featured,
  onHover,
  onOpen,
}: {
  app: (typeof APP_REGISTRY)[number];
  meta: ShowcaseMeta;
  index: number;
  featured: boolean;
  onHover: () => void;
  onOpen: () => void;
}) {
  const [style, setStyle] = useState<CSSProperties>({});

  const handleMove = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rx = ((y / rect.height) - 0.5) * -5;
    const ry = ((x / rect.width) - 0.5) * 6;
    setStyle({
      '--mx': `${x}px`,
      '--my': `${y}px`,
      '--card-glow': meta.glow,
      transform: `perspective(1000px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-3px)`,
    } as CSSProperties);
  };

  const handleLeave = () => {
    setStyle({ '--card-glow': meta.glow } as CSSProperties);
  };

  return (
    <button
      type="button"
      onMouseEnter={onHover}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onClick={onOpen}
      style={style}
      className={`spotlight-card group text-left border border-white/10 ${meta.borderHover} ${meta.surface} overflow-hidden flex flex-col accent-ring ${
        featured ? 'lg:col-span-7 chamfer-card' : 'lg:col-span-5 rounded-3xl'
      } ${index === 2 ? 'lg:col-span-4 rounded-[28px]' : ''} ${
        index === 3 ? 'lg:col-span-4 rounded-xl' : ''
      } ${index === 4 ? 'lg:col-span-4 rounded-[32px]' : ''}`}
    >
      <div className={`relative w-full overflow-hidden ${featured ? 'h-72 sm:h-80' : 'h-52'}`}>
        <SafeImage
          src={app.heroImage}
          alt={`${app.name} — ${app.domainLabel}`}
          fallbackTitle={app.name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.06]"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to top, rgba(4,6,10,0.96) 5%, rgba(4,6,10,0.3) 55%, transparent 100%)`,
          }}
        />
        <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4">
          <WireframeGlyph kind={meta.wireframe} />
          <span className="text-xs font-mono text-white/70">0{index + 1}</span>
        </div>
      </div>

      <div className="relative z-10 p-6 flex-1 flex flex-col justify-between gap-5">
        <div className="space-y-2">
          <p className="text-xs text-slate-400">
            {meta.architectureLabel} · {meta.shapeLanguage}
          </p>
          <div className="flex items-center justify-between gap-3">
            <h2
              className={`text-2xl sm:text-3xl font-semibold text-white tracking-tight ${
                app.id === 'bookify' || app.id === 'bite'
                  ? 'font-serif-luxury text-3xl sm:text-4xl'
                  : app.id === 'nexora'
                    ? 'font-future'
                    : 'font-display'
              }`}
            >
              {app.name}
            </h2>
            <ArrowUpRight
              className="w-5 h-5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0"
              style={{ color: app.accentHex }}
            />
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">{app.description}</p>
        </div>
        <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
          <span>{meta.typography}</span>
          <span className="font-medium" style={{ color: app.accentHex }}>
            Enter Experience
          </span>
        </div>
      </div>
    </button>
  );
}

export function InteractivePortfolioHub({
  onLaunchApp,
  onOpenSecurity,
}: {
  onLaunchApp: (appId: AppId) => void;
  onOpenSecurity: () => void;
}) {
  const [spotlightId, setSpotlightId] = useState<AppId>('electrova');
  const spotlightApp = APP_REGISTRY.find((a) => a.id === spotlightId) ?? APP_REGISTRY[0];
  const spotlightMeta = SHOWCASE_STYLES[spotlightId];

  return (
    <div className="relative space-y-16 animate-enter">
      <ReactiveFieldCanvas accent={spotlightApp.accentHex} />

      {/* Interactive Orbital Hero Stage */}
      <section className="relative z-10 grid lg:grid-cols-12 gap-10 items-center pt-4 lg:pt-8">
        <div className="lg:col-span-7 space-y-7">
          <p className="text-xs font-medium tracking-wide" style={{ color: spotlightApp.accentHex }}>
            Interactive Portfolio Showcase · Five Distinct Design Languages
          </p>
          <h1 className="font-future text-4xl sm:text-6xl xl:text-[64px] font-bold leading-[1.02] tracking-tight text-white">
            Five worlds built for the next century.
          </h1>
          <p className="text-base sm:text-lg text-slate-400 leading-relaxed max-w-xl">
            Every product inside this portfolio runs its own custom architecture, typography, geometry, and interaction model — unified under one hardened Firebase and Express foundation.
          </p>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onLaunchApp(spotlightApp.id)}
              className="px-6 py-3 rounded-xl text-sm font-semibold text-slate-950 transition-all hover:scale-[1.02] active:scale-[0.99] accent-ring"
              style={{ backgroundColor: spotlightApp.accentHex }}
            >
              Launch {spotlightApp.name}
            </button>
            <button
              type="button"
              onClick={onOpenSecurity}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-white/15 bg-white/[0.03] text-sm text-slate-200 hover:bg-white/[0.08] transition-colors accent-ring"
            >
              <Shield className="w-4 h-4" style={{ color: spotlightApp.accentHex }} />
              <span>Security Console</span>
            </button>
          </div>

          {/* Interactive World Switcher */}
          <div className="pt-4">
            <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-white/[0.04] border border-white/10">
              {APP_REGISTRY.map((app) => {
                const isActive = app.id === spotlightId;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onMouseEnter={() => setSpotlightId(app.id)}
                    onClick={() => setSpotlightId(app.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                      isActive ? 'text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                    }`}
                    style={isActive ? { backgroundColor: app.accentHex } : undefined}
                  >
                    {app.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Morphing Preview Viewport */}
        <div className="lg:col-span-5 relative animate-float">
          <button
            type="button"
            onClick={() => onLaunchApp(spotlightApp.id)}
            className="group relative w-full text-left rounded-[32px] overflow-hidden border border-white/15 bg-[#090d16] shadow-2xl transition-all duration-300"
            style={{
              boxShadow: `0 24px 80px -24px ${spotlightMeta.glow}`,
            }}
          >
            <div className="relative h-72 sm:h-80 w-full overflow-hidden">
              <SafeImage
                key={spotlightApp.id}
                src={spotlightApp.heroImage}
                alt={spotlightApp.name}
                fallbackTitle={spotlightApp.name}
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090d16] via-[#090d16]/30 to-transparent" />
              <div className="absolute top-4 right-4 bg-black/45 backdrop-blur-md border border-white/10 rounded-full px-3 py-1 text-[11px] font-mono text-white/90">
                {spotlightMeta.shapeLanguage}
              </div>
            </div>
            <div className="p-6 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-400">{spotlightApp.domainLabel}</p>
                  <p
                    className={`text-2xl font-semibold text-white mt-0.5 ${
                      spotlightApp.id === 'bookify' || spotlightApp.id === 'bite'
                        ? 'font-serif-luxury text-3xl'
                        : spotlightApp.id === 'nexora'
                          ? 'font-future'
                          : 'font-display'
                    }`}
                  >
                    {spotlightApp.name}
                  </p>
                </div>
                <WireframeGlyph kind={spotlightMeta.wireframe} />
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{spotlightApp.tagline}</p>
            </div>
          </button>
        </div>
      </section>

      {/* Interactive 3D-Tilt Bento Showcase of All 5 Distinct Worlds */}
      <section className="relative z-10 space-y-6">
        <div className="flex items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-future text-2xl sm:text-3xl font-bold text-white">
              Explore Each Universe
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Move across any portal to inspect its geometry, typography, and launch its live full-stack app.
            </p>
          </div>
          <span className="hidden sm:block text-xs font-mono text-slate-500">05 / 05 LIVE</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {APP_REGISTRY.map((app, idx) => (
            <MagneticPortalCard
              key={app.id}
              app={app}
              meta={SHOWCASE_STYLES[app.id]}
              index={idx}
              featured={idx === 0}
              onHover={() => setSpotlightId(app.id)}
              onOpen={() => onLaunchApp(app.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
