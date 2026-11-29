import { useEffect, useMemo, useRef, useState } from "react";
import { Play, SkipForward, Volume2, VolumeX } from "lucide-react";
import type { Player, PlayerRole, Team } from "@/lib/lol/types";
import { ensureRoster, pickStarters, playerOverall } from "@/lib/lol/players";
import { getPlayerPhoto } from "@/lib/lol/player-photos";
import { TeamLogo } from "./team-logo";

export type EliteKind = "worlds" | "msi" | "regional";

const ROLE_ORDER: Record<PlayerRole, number> = { top: 0, jungle: 1, mid: 2, adc: 3, support: 4 };
const ROLE_LABEL: Record<PlayerRole, string> = {
  top: "TOP",
  jungle: "JG",
  mid: "MID",
  adc: "ADC",
  support: "SUP",
};

// ---------------------------------------------------------------------------
// Troféu oficial em alta definição:
// - worlds: troféu oficial enviado pelo usuário (PNG transparente)
// - msi: troféu 3D titânio/dourado/ciano (fundo preto com mix-blend-screen)
// - regional: troféu 3D gunmetal/ouro fundido para ligas locais e outros torneios
// ---------------------------------------------------------------------------
export function TrophyArt({
  kind = "worlds",
  className = "",
}: {
  kind?: EliteKind;
  className?: string;
}) {
  if (kind === "worlds") {
    return (
      <img
        src="/trophies/worlds-trophy.png"
        alt="Troféu Campeão Mundial"
        className={`select-none object-contain drop-shadow-[0_0_28px_rgba(56,189,248,0.75)] ${className}`}
      />
    );
  }
  if (kind === "msi") {
    return (
      <img
        src="/trophies/msi-trophy.jpg"
        alt="Troféu MSI"
        className={`select-none object-contain mix-blend-screen drop-shadow-[0_0_24px_rgba(125,211,252,0.65)] ${className}`}
      />
    );
  }
  return (
    <img
      src="/trophies/regional-trophy.jpg"
      alt="Troféu do Campeonato"
      className={`select-none object-contain mix-blend-screen drop-shadow-[0_0_20px_rgba(245,158,11,0.55)] ${className}`}
    />
  );
}

// ---------------------------------------------------------------------------
// Trilha sonora épica 100% sintetizada (WebAudio) — sem arquivos externos
// ---------------------------------------------------------------------------
interface Score {
  ctx: AudioContext;
  setMuted: (m: boolean) => void;
  stop: () => void;
}

function createScore(compact = false): Score | null {
  if (typeof window === "undefined") return null;
  const AC: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  void ctx.resume().catch(() => undefined);

  const impactAt = compact ? 4.9 : 9.45;
  const out = ctx.createGain();
  out.gain.value = compact ? 0.72 : 1;
  const master = ctx.createGain();
  master.gain.value = 0.0001;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp);
  comp.connect(out);
  out.connect(ctx.destination);

  // reverb sintético
  const rev = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * (compact ? 1.8 : 3));
  const irBuf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = irBuf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  rev.buffer = irBuf;
  const revGain = ctx.createGain();
  revGain.gain.value = compact ? 0.35 : 0.5;
  rev.connect(revGain);
  revGain.connect(master);
  const dry = ctx.createGain();
  dry.gain.value = 0.85;
  dry.connect(master);
  const bus = ctx.createGain();
  bus.connect(dry);
  bus.connect(rev);

  const t0 = ctx.currentTime + 0.05;
  master.gain.setValueAtTime(0.0001, t0);
  master.gain.exponentialRampToValueAtTime(compact ? 0.75 : 0.9, t0 + (compact ? 1.4 : 3));

  const sources: AudioScheduledSourceNode[] = [];

  // ruído branco reutilizável
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  {
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const noise = (start: number, dur: number, vol: number, filterType: BiquadFilterType, f0: number, f1?: number) => {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(f0, start);
    if (f1) filt.frequency.exponentialRampToValueAtTime(f1, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.02, dur / 2));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(bus);
    src.start(start);
    src.stop(start + dur + 0.05);
    sources.push(src);
  };

  // 1) Drone grave que "abre" o filtro
  const droneFilter = ctx.createBiquadFilter();
  droneFilter.type = "lowpass";
  droneFilter.frequency.setValueAtTime(compact ? 240 : 180, t0);
  droneFilter.frequency.exponentialRampToValueAtTime(1500, t0 + impactAt);
  droneFilter.connect(bus);
  [55, 55.45, 110].forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.value = (i === 2 ? 0.045 : 0.085) * (compact ? 0.75 : 1);
    o.connect(g);
    g.connect(droneFilter);
    o.start(t0);
    o.stop(t0 + (compact ? 25 : 45));
    sources.push(o);
  });

  // 2) Progressão de acordes (Am – F – C – G) crescendo
  const chords: number[][] = [
    [220, 261.63, 329.63],
    [174.61, 220, 261.63],
    [261.63, 329.63, 392],
    [196, 246.94, 293.66],
  ];
  const chordStep = compact ? 1.6 : 2.4;
  for (let k = 0; k < (compact ? 10 : 14); k++) {
    const start = t0 + (compact ? 0.6 : 1.4) + k * chordStep;
    const chord = chords[k % 4];
    const amp = Math.min(0.055, 0.018 + k * 0.006);
    chord.forEach((freq) => {
      [-7, 7].forEach((det) => {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = freq;
        o.detune.value = det;
        const f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 1100 + k * 90;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(amp, start + (compact ? 0.5 : 0.9));
        g.gain.exponentialRampToValueAtTime(0.0001, start + chordStep + 0.3);
        o.connect(f);
        f.connect(g);
        g.connect(bus);
        o.start(start);
        o.stop(start + chordStep + 0.4);
        sources.push(o);
      });
    });
  }

  // 3) Coração/bumbo crescente
  const kick = (start: number, vol: number) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(130, start);
    o.frequency.exponentialRampToValueAtTime(38, start + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
    o.connect(g);
    g.connect(bus);
    o.start(start);
    o.stop(start + 0.45);
    sources.push(o);
  };
  const kickStart = compact ? 1.5 : 3.4;
  for (let t = kickStart; t < impactAt - 0.2; t += compact ? 0.65 : 0.8) {
    kick(t0 + t, 0.26 + ((t - kickStart) / (impactAt - kickStart)) * 0.45);
  }
  for (let t = impactAt + 0.6; t < (compact ? 22 : 40); t += 0.6) {
    kick(t0 + t, compact ? 0.55 : 0.7);
    if (Math.round(t / 0.6) % 2 === 0) noise(t0 + t + 0.3, 0.14, 0.1, "highpass", 5000);
  }

  // 4) Rufar de caixa acelerando + varredura ascendente
  let rollT = compact ? 3.5 : 7.2;
  let step = 0.15;
  while (rollT < impactAt - 0.05) {
    const prog = (rollT - (compact ? 3.5 : 7.2)) / (impactAt - (compact ? 3.5 : 7.2));
    noise(t0 + rollT, 0.09, 0.08 + prog * 0.25, "highpass", 2500);
    rollT += step;
    step = Math.max(0.045, step * 0.93);
  }
  const sweepStart = compact ? 3.0 : 6.2;
  noise(t0 + sweepStart, impactAt - sweepStart, compact ? 0.16 : 0.22, "bandpass", 300, 7000);

  // 5) IMPACTO: sub-boom + crash + acorde brilhante
  {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(75, t0 + impactAt);
    o.frequency.exponentialRampToValueAtTime(28, t0 + impactAt + (compact ? 1.5 : 2.2));
    const g = ctx.createGain();
    g.gain.setValueAtTime(compact ? 0.75 : 1, t0 + impactAt);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + impactAt + (compact ? 1.8 : 2.6));
    o.connect(g);
    g.connect(bus);
    o.start(t0 + impactAt);
    o.stop(t0 + impactAt + 2.7);
    sources.push(o);
    noise(t0 + impactAt, compact ? 2 : 3, compact ? 0.38 : 0.55, "highpass", 1800);
    [220, 329.63, 440, 523.25, 659.25].forEach((freq) => {
      const s = ctx.createOscillator();
      s.type = "sawtooth";
      s.frequency.value = freq;
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 3200;
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(0.0001, t0 + impactAt);
      gg.gain.exponentialRampToValueAtTime(0.065, t0 + impactAt + 0.04);
      gg.gain.exponentialRampToValueAtTime(0.0001, t0 + impactAt + 2.8);
      s.connect(f);
      f.connect(gg);
      gg.connect(bus);
      s.start(t0 + impactAt);
      s.stop(t0 + impactAt + 3.0);
      sources.push(s);
    });
  }

  let stopped = false;
  return {
    ctx,
    setMuted: (m: boolean) => {
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.08);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
      } catch {
        /* noop */
      }
      window.setTimeout(() => {
        sources.forEach((s) => {
          try {
            s.stop();
          } catch {
            /* já parado */
          }
        });
        void ctx.close().catch(() => undefined);
      }, 1800);
    },
  };
}

// ---------------------------------------------------------------------------
// Retrato de jogador (foto real quando existir)
// ---------------------------------------------------------------------------
function PlayerCard({
  player,
  accent,
  delay,
  isStar,
}: {
  player: Player;
  accent: string;
  delay: number;
  isStar: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const photo = getPlayerPhoto(player.ign);
  return (
    <div
      className="gfc-card relative h-32 w-[4.6rem] shrink-0 overflow-hidden rounded-md border-2 bg-black/70 sm:h-44 sm:w-24 lg:h-52 lg:w-28"
      style={{
        borderColor: accent,
        boxShadow: `0 0 22px -4px ${accent}`,
        animationDelay: `${delay}s`,
      }}
    >
      {photo && !failed ? (
        <img
          src={photo}
          alt={player.ign}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-white/10 to-black font-display text-3xl font-black uppercase text-white/60">
          {player.ign.slice(0, 2)}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-1 pb-1 pt-6 text-center">
        <div className="font-display text-[11px] font-black uppercase leading-none tracking-wide text-white sm:text-sm">
          {isStar ? <span className="text-yellow-300">★ </span> : null}
          {player.ign}
        </div>
        <div className="mt-0.5 font-mono text-[8px] font-bold tracking-widest sm:text-[9px]" style={{ color: accent }}>
          {ROLE_LABEL[player.role]}
        </div>
      </div>
    </div>
  );
}

function TeamBlock({
  team,
  side,
  show,
  accent,
  titles,
  seed,
}: {
  team: Team;
  side: "left" | "right";
  show: boolean;
  accent: string;
  titles: number;
  seed?: number | null;
}) {
  const starters = useMemo(
    () =>
      [...pickStarters(ensureRoster(team) ?? [])].sort(
        (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role],
      ),
    [team],
  );
  const star = useMemo(
    () => starters.reduce<Player | null>((best, p) => (!best || playerOverall(p) > playerOverall(best) ? p : best), null),
    [starters],
  );
  return (
    <div
      className={`flex flex-col items-center gap-2 ${show ? (side === "left" ? "gfc-left" : "gfc-right") : "opacity-0"}`}
    >
      <div className="flex items-center gap-3">
        <TeamLogo team={team} size={64} />
        <div className={side === "left" ? "text-left" : "text-left"}>
          <div className="font-display text-xl font-black uppercase leading-none tracking-wider text-white sm:text-3xl">
            {team.name}
          </div>
          <div className="mt-1 font-mono text-[10px] uppercase tracking-widest text-white/70">
            {team.region ?? team.tag}
            {seed ? ` · Seed #${seed}` : ""}
            {titles > 0 ? ` · 🏆 ×${titles}` : ""}
          </div>
        </div>
      </div>
      <div className="flex items-end justify-center gap-1.5 sm:gap-2">
        {starters.map((p, i) => (
          <PlayerCard
            key={p.id ?? p.ign}
            player={p}
            accent={accent}
            delay={show ? i * 0.16 : 0}
            isStar={star?.ign === p.ign}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cinemática principal
// ---------------------------------------------------------------------------
export function GrandFinalCinematic({
  kind,
  title,
  arenaUrl,
  arenaLabel,
  accentColor,
  bestOf,
  teamA,
  teamB,
  titlesA,
  titlesB,
  seedA,
  seedB,
  onEnter,
}: {
  kind: EliteKind;
  title: string;
  arenaUrl?: string;
  arenaLabel?: string;
  accentColor?: string;
  bestOf: number;
  teamA: Team;
  teamB: Team;
  titlesA: number;
  titlesB: number;
  seedA?: number | null;
  seedB?: number | null;
  onEnter: () => void;
}) {
  const isCompact = kind === "regional";
  const [stage, setStage] = useState(0);
  const [muted, setMuted] = useState(false);
  const [needsSound, setNeedsSound] = useState(false);
  const [runId, setRunId] = useState(0);
  const scoreRef = useRef<Score | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  useEffect(() => {
    setStage(0);
    let score: Score | null = null;
    let audio: HTMLAudioElement | null = null;

    if (kind === "worlds" && typeof window !== "undefined") {
      audio = new Audio("/audio/worlds-theme.mp3");
      audio.volume = 0.85;
      audio.muted = mutedRef.current;
      audioRef.current = audio;
      audio.play().catch(() => {
        setNeedsSound(true);
      });
    } else {
      score = createScore(isCompact);
      scoreRef.current = score;
      if (score) {
        score.setMuted(mutedRef.current);
        // Navegadores podem bloquear áudio sem gesto prévio.
        window.setTimeout(() => {
          if (score && score.ctx.state !== "running") setNeedsSound(true);
        }, 400);
      }
    }

    const marks: Array<[number, number]> = isCompact
      ? [
          [80, 1],
          [850, 2],
          [2000, 3],
          [3200, 4],
          [4900, 5],
          [6200, 6],
        ]
      : [
          [100, 1],
          [1500, 2],
          [3800, 3],
          [6200, 4],
          [9450, 5],
          [11600, 6],
        ];
    const timers = marks.map(([ms, s]) => window.setTimeout(() => setStage(s), ms));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      score?.stop();
      scoreRef.current = null;
      if (audio) {
        const a = audio;
        audioRef.current = null;
        // Fade-out suave ao sair da abertura
        const fade = window.setInterval(() => {
          if (a.volume > 0.08) {
            a.volume = Math.max(0, a.volume - 0.12);
          } else {
            window.clearInterval(fade);
            a.pause();
            a.currentTime = 0;
          }
        }, 60);
      }
    };
  }, [runId, isCompact, kind]);

  const accentA = teamA.color || "#38bdf8";
  const accentB = teamB.color || "#f43f5e";
  const gold =
    kind === "worlds"
      ? "#38bdf8"
      : kind === "msi"
        ? "#7dd3fc"
        : accentColor || "#f59e0b";

  const particles = useMemo(
    () =>
      Array.from({ length: isCompact ? 14 : 26 }, (_, i) => ({
        left: (i * 37) % 100,
        delay: (i * 0.53) % 7,
        dur: 6 + ((i * 7) % 6),
        size: 2 + (i % 3),
      })),
    [isCompact],
  );

  const beams = isCompact ? [-18, 18] : [-24, -12, 12, 24];

  return (
    <div
      className={`fixed inset-0 z-[120] overflow-hidden bg-black text-white ${!isCompact && stage === 5 ? "gfc-shake" : ""}`}
      key={runId}
    >
      <style>{`
        @keyframes gfc-rise{0%{opacity:0;transform:translateY(140px) scale(.55)}100%{opacity:1;transform:translateY(0) scale(1)}}
        @keyframes gfc-left{0%{opacity:0;transform:translateX(-140px)}100%{opacity:1;transform:none}}
        @keyframes gfc-right{0%{opacity:0;transform:translateX(140px)}100%{opacity:1;transform:none}}
        @keyframes gfc-card{0%{opacity:0;transform:translateY(40px) scale(.9)}100%{opacity:1;transform:none}}
        @keyframes gfc-pop{0%{opacity:0;transform:scale(3.2)}55%{opacity:1;transform:scale(.88)}100%{opacity:1;transform:scale(1)}}
        @keyframes gfc-flash{0%{opacity:.95}100%{opacity:0}}
        @keyframes gfc-shake{0%,100%{transform:translate(0)}15%{transform:translate(-10px,5px)}30%{transform:translate(9px,-6px)}45%{transform:translate(-7px,-4px)}60%{transform:translate(6px,6px)}80%{transform:translate(-3px,2px)}}
        @keyframes gfc-beam{0%,100%{opacity:.18}50%{opacity:.55}}
        @keyframes gfc-float{0%{transform:translateY(0);opacity:0}15%{opacity:.9}100%{transform:translateY(-110vh);opacity:0}}
        @keyframes gfc-glow{0%,100%{filter:drop-shadow(0 0 18px ${gold}88)}50%{filter:drop-shadow(0 0 46px ${gold})}}
        @keyframes gfc-fade{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        @keyframes gfc-rays{to{transform:translate(-50%,-50%) rotate(360deg)}}
        @keyframes gfc-title{0%{opacity:0;letter-spacing:.9em}100%{opacity:1;letter-spacing:.22em}}
        .gfc-rise{animation:gfc-rise 2.4s cubic-bezier(.2,.8,.2,1) both}
        .gfc-left{animation:gfc-left 1.1s cubic-bezier(.2,.8,.2,1) both}
        .gfc-right{animation:gfc-right 1.1s cubic-bezier(.2,.8,.2,1) both}
        .gfc-card{animation:gfc-card .8s cubic-bezier(.2,.8,.2,1) both}
        .gfc-pop{animation:gfc-pop .8s cubic-bezier(.2,.9,.3,1.2) both}
        .gfc-flash{animation:gfc-flash 1.1s ease-out both}
        .gfc-shake{animation:gfc-shake .6s ease-in-out 1}
        .gfc-fade{animation:gfc-fade .9s ease-out both}
        .gfc-title{animation:gfc-title 2.2s ease-out both}
      `}</style>

      {/* Arena ao fundo */}
      {arenaUrl ? (
        <img
          src={arenaUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-45"
          style={{
            background: `radial-gradient(circle at 50% 35%, ${gold}33 0%, transparent 55%), linear-gradient(135deg, ${accentA}22 0%, #050509 50%, ${accentB}22 100%)`,
          }}
        />
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.15)_0%,rgba(0,0,0,0.85)_70%,#000_100%)]" />
      <div
        className="absolute inset-y-0 left-0 w-1/3 opacity-50"
        style={{ background: `linear-gradient(90deg, ${accentA}55, transparent)` }}
      />
      <div
        className="absolute inset-y-0 right-0 w-1/3 opacity-50"
        style={{ background: `linear-gradient(270deg, ${accentB}55, transparent)` }}
      />

      {/* Feixes de luz */}
      {beams.map((r, i) => (
        <div
          key={r}
          className="pointer-events-none absolute -top-10 left-1/2 h-[120%] w-24 origin-top"
          style={{
            transform: `translateX(-50%) rotate(${r}deg)`,
            background: `linear-gradient(180deg, ${gold}66, transparent 75%)`,
            animation: `gfc-beam ${4 + i}s ease-in-out ${i * 0.6}s infinite`,
            filter: "blur(10px)",
            opacity: stage >= 1 ? undefined : 0,
          }}
        />
      ))}

      {/* Partículas douradas */}
      {particles.map((p, i) => (
        <span
          key={i}
          className="pointer-events-none absolute bottom-0 rounded-full"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            background: gold,
            boxShadow: `0 0 8px ${gold}`,
            animation: `gfc-float ${p.dur}s linear ${p.delay}s infinite`,
          }}
        />
      ))}

      {/* Controles */}
      <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            const next = !muted;
            setMuted(next);
            scoreRef.current?.setMuted(next);
            void scoreRef.current?.ctx.resume();
            if (audioRef.current) {
              audioRef.current.muted = next;
              if (!next && audioRef.current.paused) {
                void audioRef.current.play().catch(() => undefined);
              }
            }
          }}
          className="rounded border border-white/30 bg-black/60 p-2 text-white/80 hover:border-white hover:text-white"
          title={muted ? "Ligar som" : "Silenciar"}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={onEnter}
          className="inline-flex items-center gap-1.5 rounded border border-white/30 bg-black/60 px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-widest text-white/80 hover:border-white hover:text-white"
        >
          <SkipForward className="h-3.5 w-3.5" /> Pular
        </button>
      </div>

      {needsSound && !muted ? (
        <button
          type="button"
          onClick={() => {
            setNeedsSound(false);
            setRunId((n) => n + 1);
          }}
          className="absolute left-4 top-4 z-20 animate-pulse rounded border border-yellow-300/70 bg-black/70 px-3 py-2 font-mono text-[10px] font-bold uppercase tracking-widest text-yellow-200"
        >
          🔊 Toque para ativar o som e reiniciar
        </button>
      ) : null}

      {/* Conteúdo */}
      <div className="relative z-10 flex h-full flex-col items-center justify-between px-4 py-6 sm:py-8">
        {/* Título */}
        <div className="text-center">
          <div
            className={`font-mono text-[10px] font-bold uppercase tracking-[0.5em] sm:text-xs ${stage >= 1 ? "gfc-fade" : "opacity-0"}`}
            style={{ color: gold }}
          >
            Grande Final · Melhor de {bestOf}
          </div>
          <h1
            className={`mt-2 font-display text-4xl font-black uppercase leading-none text-white sm:text-6xl lg:text-7xl ${stage >= 1 ? "gfc-title" : "opacity-0"}`}
            style={{ textShadow: `0 0 40px ${gold}99, 0 4px 0 rgba(0,0,0,.6)` }}
          >
            {title}
          </h1>
          {arenaLabel ? (
            <div
              className={`mt-2 font-mono text-[10px] uppercase tracking-[0.35em] text-white/60 ${stage >= 1 ? "gfc-fade" : "opacity-0"}`}
              style={{ animationDelay: "1.2s" }}
            >
              {arenaLabel}
            </div>
          ) : null}
        </div>

        {/* Palco: time A · troféu · time B */}
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-4 lg:flex-row lg:gap-6">
          <div className="flex flex-1 justify-center lg:justify-end">
            <TeamBlock team={teamA} side="left" show={stage >= 3} accent={accentA} titles={titlesA} seed={seedA} />
          </div>

          <div className="relative flex h-44 w-40 shrink-0 items-center justify-center sm:h-60 sm:w-48 lg:h-80 lg:w-56">
            <div
              className="pointer-events-none absolute left-1/2 top-1/2 h-[140%] w-[140%] opacity-60"
              style={{
                background: `conic-gradient(from 0deg, transparent 0 8%, ${gold}55 10%, transparent 14% 33%, ${gold}44 36%, transparent 40% 66%, ${gold}55 69%, transparent 73%)`,
                borderRadius: "9999px",
                filter: "blur(6px)",
                animation: "gfc-rays 14s linear infinite",
                transform: "translate(-50%,-50%)",
                opacity: stage >= 2 ? 0.6 : 0,
                transition: "opacity 1.5s",
              }}
            />
            <div className={`relative h-full w-full ${stage >= 2 ? "gfc-rise" : "opacity-0"}`}>
              <TrophyArt
                kind={kind}
                className="h-full w-full"
              />
              <div className="pointer-events-none absolute inset-0" style={{ animation: stage >= 2 ? "gfc-glow 3s ease-in-out infinite" : undefined }} />
            </div>
            {stage >= 5 ? (
              <div
                className="gfc-pop absolute -bottom-2 left-1/2 -translate-x-1/2 font-display text-5xl font-black italic text-white sm:text-7xl"
                style={{ textShadow: `0 0 30px ${gold}, 0 0 60px ${gold}` }}
              >
                VS
              </div>
            ) : null}
          </div>

          <div className="flex flex-1 justify-center lg:justify-start">
            <TeamBlock team={teamB} side="right" show={stage >= 4} accent={accentB} titles={titlesB} seed={seedB} />
          </div>
        </div>

        {/* Rodapé */}
        <div className="flex min-h-[4.5rem] flex-col items-center justify-end gap-3 text-center">
          {stage >= 6 ? (
            <>
              <div className="gfc-fade font-display text-sm font-bold uppercase tracking-[0.35em] text-white/85 sm:text-lg">
                Apenas um levanta a taça
              </div>
              <button
                type="button"
                onClick={onEnter}
                className="gfc-fade inline-flex items-center gap-2 rounded-lg border-2 px-8 py-3 font-display text-sm font-black uppercase tracking-widest text-black transition-transform hover:scale-105"
                style={{ background: gold, borderColor: gold, boxShadow: `0 0 40px ${gold}99`, animationDelay: ".3s" }}
              >
                <Play className="h-4 w-4" /> Entrar no palco
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Flash do impacto */}
      {stage === 5 ? (
        <div
          className={`gfc-flash pointer-events-none absolute inset-0 bg-white ${isCompact ? "opacity-50" : ""}`}
        />
      ) : null}
    </div>
  );
}
