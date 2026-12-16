import { useState } from "react";

const COUNTRY_NAMES_PT: Record<string, string> = {
  KR: "Coreia do Sul",
  CN: "China",
  BR: "Brasil",
  US: "Estados Unidos",
  CA: "Canadá",
  BE: "Bélgica",
  DK: "Dinamarca",
  DE: "Alemanha",
  FR: "França",
  ES: "Espanha",
  PL: "Polônia",
  SE: "Suécia",
  NL: "Holanda",
  GB: "Reino Unido",
  UK: "Reino Unido",
  CZ: "República Tcheca",
  SI: "Eslovênia",
  HR: "Croácia",
  RO: "Romênia",
  GR: "Grécia",
  TR: "Turquia",
  TW: "Taiwan",
  HK: "Hong Kong",
  VN: "Vietnã",
  JP: "Japão",
  AU: "Austrália",
  NZ: "Nova Zelândia",
  AR: "Argentina",
  CL: "Chile",
  PE: "Peru",
  MX: "México",
  CO: "Colômbia",
  EU: "Europa",
  PCS: "Pacífico (PCS/LCP)",
  LCP: "Pacífico (PCS/LCP)",
  APAC: "Pacífico (PCS/LCP)",
};

function EuFlagSvg({ className, label }: { className: string; label: string }) {
  // 12 estrelas douradas em círculo sobre azul oficial da União Europeia (#003399)
  const stars = Array.from({ length: 12 }, (_, idx) => {
    const angle = (idx * 30 - 90) * (Math.PI / 180);
    const cx = 18 + Math.cos(angle) * 7.2;
    const cy = 12 + Math.sin(angle) * 7.2;
    return { cx, cy };
  });
  return (
    <svg
      viewBox="0 0 36 24"
      role="img"
      aria-label={label}
      className={`${className} shrink-0 rounded-[2px] border border-white/15 shadow-sm`}
    >
      <rect width="36" height="24" fill="#003399" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.cx} cy={s.cy} r="1.25" fill="#FFCC00" />
      ))}
    </svg>
  );
}

function PcsGlobalFlagSvg({ className, label }: { className: string; label: string }) {
  // Bandeira global do Pacífico (PCS / LCP / APAC): oceano azul-petróleo + globo com meridianos e estrelas
  return (
    <svg
      viewBox="0 0 36 24"
      role="img"
      aria-label={label}
      className={`${className} shrink-0 rounded-[2px] border border-white/15 shadow-sm`}
    >
      <defs>
        <linearGradient id="pcsOcean" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#072a4f" />
          <stop offset="100%" stopColor="#0e6ba8" />
        </linearGradient>
      </defs>
      <rect width="36" height="24" fill="url(#pcsOcean)" />
      {/* Globo central */}
      <circle cx="18" cy="12" r="7.5" fill="none" stroke="#67e8f9" strokeWidth="1.2" />
      <ellipse cx="18" cy="12" rx="3.8" ry="7.5" fill="none" stroke="#67e8f9" strokeWidth="1" />
      <line x1="10.5" y1="12" x2="25.5" y2="12" stroke="#67e8f9" strokeWidth="1" />
      <path d="M12 8.2 Q18 10 24 8.2" fill="none" stroke="#67e8f9" strokeWidth="0.9" />
      <path d="M12 15.8 Q18 14 24 15.8" fill="none" stroke="#67e8f9" strokeWidth="0.9" />
      {/* Estrelas do Pacífico */}
      <circle cx="6" cy="6" r="1.1" fill="#fde047" />
      <circle cx="30" cy="6" r="1.1" fill="#fde047" />
      <circle cx="30" cy="18" r="1.1" fill="#fde047" />
      <circle cx="6" cy="18" r="1.1" fill="#fde047" />
    </svg>
  );
}

function normalizeIso(code: string): string {
  const up = code.trim().toUpperCase();
  if (up === "UK") return "gb";
  if (up === "USA") return "us";
  return up.toLowerCase();
}

export function CountryFlag({
  code,
  size = "sm",
  showCode = false,
}: {
  code?: string | null;
  size?: "xs" | "sm" | "md";
  showCode?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!code || !code.trim()) return null;

  const upper = code.trim().toUpperCase();
  const iso = normalizeIso(upper);
  const label = COUNTRY_NAMES_PT[upper] ?? upper;
  const dims =
    size === "xs"
      ? "h-3 w-4"
      : size === "md"
        ? "h-4 w-6"
        : "h-3.5 w-5";

  if (upper === "EU" || upper === "LEC" || upper === "EMEA") {
    return (
      <span className="inline-flex items-center gap-1" title={label}>
        <EuFlagSvg className={dims} label={label} />
        {showCode ? (
          <span className="font-mono text-[10px] font-semibold uppercase text-muted-foreground">
            EU
          </span>
        ) : null}
      </span>
    );
  }

  if (upper === "PCS" || upper === "LCP" || upper === "APAC") {
    return (
      <span className="inline-flex items-center gap-1" title={label}>
        <PcsGlobalFlagSvg className={dims} label={label} />
        {showCode ? (
          <span className="font-mono text-[10px] font-semibold uppercase text-muted-foreground">
            PCS
          </span>
        ) : null}
      </span>
    );
  }

  if (failed || iso.length !== 2) {
    return (
      <span
        title={label}
        className="inline-flex items-center rounded border border-border/70 bg-black/50 px-1 py-0.5 font-mono text-[9px] font-bold uppercase leading-none text-muted-foreground"
      >
        {upper}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1" title={label}>
      <img
        src={`https://flagcdn.com/w40/${iso}.png`}
        alt={label}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${dims} shrink-0 rounded-[2px] border border-white/15 object-cover shadow-sm`}
      />
      {showCode ? (
        <span className="font-mono text-[10px] font-semibold uppercase text-muted-foreground">
          {upper}
        </span>
      ) : null}
    </span>
  );
}
