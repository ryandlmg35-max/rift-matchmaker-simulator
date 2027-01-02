import type { CareerLedger, Championship, Team } from "./types";
import { normPlain } from "./cblol-applicants";

export type PartnerReviewSeverity = "critical" | "warning";

export interface UnderperformingPartnerRow {
  team: Team;
  conference: string;
  windowW: number;
  windowL: number;
  windowPlayed: number;
  splitsCount: number;
  badSplitsCount: number;
  winRatePct: number;
  curW: number;
  curL: number;
  curPlayed: number;
  curWinRatePct: number | null;
  severity: PartnerReviewSeverity;
  reason: string;
  windowScore: number;
}

/**
 * Avalia exclusivamente as Equipes Parceiras que estão realmente jogando mal
 * e merecendo revisão / perda da vaga de parceira (200M/ano).
 *
 * Regras anti-falso-positivo:
 * - Parceiras com poucos jogos (< 6 no split atual e < 10 na janela) nunca são marcadas.
 * - Parceiras em recuperação clara no split atual (>= 5 jogos e >= 55% WR) nunca são marcadas.
 * - Apenas parceiras com desempenho genuinamente ruim aparecem na lista.
 */
export function evaluateUnderperformingPartners(params: {
  championship: Championship;
  career: CareerLedger;
  conferenceOf: Map<string, string>;
}): UnderperformingPartnerRow[] {
  const { championship, career, conferenceOf } = params;
  const partnerSet = new Set(
    (championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()),
  );
  if (partnerSet.size === 0) return [];

  const gameKey = (championship.game ?? "lol") as "lol" | "cs2";
  const ledger = career[gameKey] ?? {};
  const ledgerEntries = Object.entries(ledger);

  const curWins = new Map<string, number>();
  const curLosses = new Map<string, number>();
  for (const p of championship.phases) {
    for (const m of p.matches) {
      if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
      const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      curWins.set(m.winnerId, (curWins.get(m.winnerId) ?? 0) + 1);
      curLosses.set(loserId, (curLosses.get(loserId) ?? 0) + 1);
    }
  }

  const historySnapshots = championship.splitHistory ?? [];
  const results: UnderperformingPartnerRow[] = [];

  for (const t of championship.teams) {
    const key = t.name.trim().toLowerCase();
    if (!partnerSet.has(key)) continue;

    const plainKey = normPlain(t.name);
    const tagKey = (t.tag ?? "").trim().toUpperCase();
    const entry =
      ledger[key] ??
      ledgerEntries.find(
        ([k, v]) =>
          normPlain(k) === plainKey ||
          (tagKey.length >= 2 &&
            (v.tag ?? "").trim().toUpperCase() === tagKey &&
            normPlain(v.name).includes(plainKey)),
      )?.[1];

    const cW = curWins.get(t.id) ?? 0;
    const cL = curLosses.get(t.id) ?? 0;
    const curPlayed = cW + cL;
    const curWinRatePct = curPlayed > 0 ? Math.round((cW / curPlayed) * 100) : null;

    // Parceira jogando bem no split atual (em boa fase ou recuperação clara) não deve ser marcada
    if (curPlayed >= 5 && curWinRatePct !== null && curWinRatePct >= 55) {
      continue;
    }

    const eligibleSnapshots =
      typeof t.joinedAtSplitCount === "number"
        ? historySnapshots.slice(0, Math.max(0, historySnapshots.length - t.joinedAtSplitCount))
        : historySnapshots;

    const teamSplits: Array<{ label: string; w: number; l: number }> = [];
    if (curPlayed > 0) {
      teamSplits.push({ label: championship.season || "Atual", w: cW, l: cL });
    }
    for (const snap of eligibleSnapshots) {
      if (teamSplits.length >= 4) break;
      let rec = snap.records[key];
      if (!rec) {
        const matchKey = Object.keys(snap.records).find((rk) => normPlain(rk) === plainKey);
        if (matchKey) rec = snap.records[matchKey];
      }
      if (rec && rec.w + rec.l > 0) {
        teamSplits.push({ label: snap.splitLabel, w: rec.w, l: rec.l });
      }
    }

    let splitsCount = teamSplits.length;
    let windowW = teamSplits.reduce((s, r) => s + r.w, 0);
    let windowL = teamSplits.reduce((s, r) => s + r.l, 0);
    const badSplitsCount = teamSplits.filter((s) => {
      const played = s.w + s.l;
      return played >= 4 && s.w < s.l && s.w / played < 0.45;
    }).length;

    const careerW = entry?.wins ?? 0;
    const careerL = entry?.losses ?? 0;
    const careerPlayed = careerW + careerL;
    const unrecordedCareerGames = Math.max(0, careerPlayed - (windowW + windowL));

    if (splitsCount < 4 && unrecordedCareerGames > 0) {
      const missingSplits = 4 - splitsCount;
      const estPriorSplits = Math.min(
        missingSplits,
        Math.max(1, Math.round(unrecordedCareerGames / 9)),
      );
      if (estPriorSplits > 0) {
        const estWr = careerPlayed > 0 ? careerW / careerPlayed : 0.5;
        const estGames = Math.min(unrecordedCareerGames, estPriorSplits * 10);
        const estW = Math.round(estGames * estWr);
        const estL = Math.max(0, estGames - estW);
        windowW += estW;
        windowL += estL;
        splitsCount = Math.min(4, splitsCount + estPriorSplits);
      }
    }

    const windowPlayed = windowW + windowL;
    const hasEnoughSample =
      windowPlayed >= 10 ||
      (splitsCount >= 2 && windowPlayed >= 8) ||
      (curPlayed >= 6 && curWinRatePct !== null && curWinRatePct <= 30);

    if (!hasEnoughSample || windowPlayed === 0) continue;

    const winRatePct = Math.round((windowW / windowPlayed) * 100);

    let severity: PartnerReviewSeverity | null = null;
    let reason = "";

    if (windowPlayed >= 10 && winRatePct < 36) {
      severity = "critical";
      reason = `Apenas ${winRatePct}% WR nos últimos ${splitsCount} splits (${windowW}V-${windowL}D) mesmo recebendo 200M/ano.`;
    } else if (splitsCount >= 3 && badSplitsCount >= 3 && winRatePct < 43) {
      severity = "critical";
      reason = `${badSplitsCount} splits negativos na janela (${winRatePct}% WR) — desempenho incompatível com vaga parceira.`;
    } else if (curPlayed >= 8 && curWinRatePct !== null && curWinRatePct <= 25 && winRatePct < 45) {
      severity = "critical";
      reason = `Campanha crítica no split atual (${cW}V-${cL}D · ${curWinRatePct}% WR).`;
    } else if (
      windowPlayed >= 10 &&
      winRatePct < 43 &&
      (curWinRatePct === null || curWinRatePct < 45)
    ) {
      severity = "warning";
      reason = `Abaixo do padrão de parceira (${winRatePct}% WR nos últimos ${splitsCount} splits · ${windowW}V-${windowL}D).`;
    } else if (
      curPlayed >= 6 &&
      curWinRatePct !== null &&
      curWinRatePct <= 30 &&
      winRatePct < 48
    ) {
      severity = "warning";
      reason = `Split atual muito fraco (${cW}V-${cL}D · ${curWinRatePct}% WR) — sob alerta da liga.`;
    }

    if (!severity) continue;

    const windowScore = winRatePct + (cW - cL) * 0.8;

    results.push({
      team: t,
      conference: conferenceOf.get(t.id) ?? "Liga",
      windowW,
      windowL,
      windowPlayed,
      splitsCount,
      badSplitsCount,
      winRatePct,
      curW: cW,
      curL: cL,
      curPlayed,
      curWinRatePct,
      severity,
      reason,
      windowScore,
    });
  }

  return results.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "critical" ? -1 : 1;
    return a.windowScore - b.windowScore || a.winRatePct - b.winRatePct || a.windowW - b.windowW;
  });
}

export type GuestPromotionTier = "elite" | "strong";

export interface DeservingGuestRow {
  team: Team;
  conference: string;
  windowW: number;
  windowL: number;
  windowPlayed: number;
  splitsCount: number;
  goodSplitsCount: number;
  winRatePct: number;
  curW: number;
  curL: number;
  curPlayed: number;
  curWinRatePct: number | null;
  tier: GuestPromotionTier;
  reason: string;
  windowScore: number;
}

/**
 * Avalia exclusivamente as Equipes Convidadas (não-parceiras) que estão jogando
 * muito bem e merecendo ser promovidas a Equipe Parceira (200M/ano · vaga protegida).
 *
 * Regras anti-falso-positivo:
 * - Times com poucos jogos (< 6 no split atual e < 10 na janela) nunca são marcados.
 * - Times em má fase clara no split atual (>= 5 jogos e < 45% WR) nunca são marcados.
 * - Apenas convidadas com desempenho genuinamente acima da média aparecem na lista.
 */
export function evaluateDeservingGuestTeams(params: {
  championship: Championship;
  career: CareerLedger;
  conferenceOf: Map<string, string>;
}): DeservingGuestRow[] {
  const { championship, career, conferenceOf } = params;
  const partnerSet = new Set(
    (championship.partnerTeamNames ?? []).map((n) => n.trim().toLowerCase()),
  );

  const gameKey = (championship.game ?? "lol") as "lol" | "cs2";
  const ledger = career[gameKey] ?? {};
  const ledgerEntries = Object.entries(ledger);

  const curWins = new Map<string, number>();
  const curLosses = new Map<string, number>();
  for (const p of championship.phases) {
    for (const m of p.matches) {
      if (!m.winnerId || !m.teamAId || !m.teamBId || m.bye) continue;
      const loserId = m.winnerId === m.teamAId ? m.teamBId : m.teamAId;
      curWins.set(m.winnerId, (curWins.get(m.winnerId) ?? 0) + 1);
      curLosses.set(loserId, (curLosses.get(loserId) ?? 0) + 1);
    }
  }

  const historySnapshots = championship.splitHistory ?? [];
  const results: DeservingGuestRow[] = [];

  for (const t of championship.teams) {
    const key = t.name.trim().toLowerCase();
    // Avalia apenas convidadas (não-parceiras)
    if (partnerSet.has(key) || t.isPartner) continue;

    const plainKey = normPlain(t.name);
    const tagKey = (t.tag ?? "").trim().toUpperCase();
    const entry =
      ledger[key] ??
      ledgerEntries.find(
        ([k, v]) =>
          normPlain(k) === plainKey ||
          (tagKey.length >= 2 &&
            (v.tag ?? "").trim().toUpperCase() === tagKey &&
            normPlain(v.name).includes(plainKey)),
      )?.[1];

    const cW = curWins.get(t.id) ?? 0;
    const cL = curLosses.get(t.id) ?? 0;
    const curPlayed = cW + cL;
    const curWinRatePct = curPlayed > 0 ? Math.round((cW / curPlayed) * 100) : null;

    // Convidada em má fase no split atual não deve ser recomendada como parceira
    if (curPlayed >= 5 && curWinRatePct !== null && curWinRatePct < 45) {
      continue;
    }

    const eligibleSnapshots =
      typeof t.joinedAtSplitCount === "number"
        ? historySnapshots.slice(0, Math.max(0, historySnapshots.length - t.joinedAtSplitCount))
        : historySnapshots;

    const teamSplits: Array<{ label: string; w: number; l: number }> = [];
    if (curPlayed > 0) {
      teamSplits.push({ label: championship.season || "Atual", w: cW, l: cL });
    }
    for (const snap of eligibleSnapshots) {
      if (teamSplits.length >= 4) break;
      let rec = snap.records[key];
      if (!rec) {
        const matchKey = Object.keys(snap.records).find((rk) => normPlain(rk) === plainKey);
        if (matchKey) rec = snap.records[matchKey];
      }
      if (rec && rec.w + rec.l > 0) {
        teamSplits.push({ label: snap.splitLabel, w: rec.w, l: rec.l });
      }
    }

    let splitsCount = teamSplits.length;
    let windowW = teamSplits.reduce((s, r) => s + r.w, 0);
    let windowL = teamSplits.reduce((s, r) => s + r.l, 0);
    const goodSplitsCount = teamSplits.filter((s) => {
      const played = s.w + s.l;
      return played >= 4 && s.w > s.l && s.w / played >= 0.56;
    }).length;

    const careerW = entry?.wins ?? 0;
    const careerL = entry?.losses ?? 0;
    const careerPlayed = careerW + careerL;
    const unrecordedCareerGames = Math.max(0, careerPlayed - (windowW + windowL));

    if (splitsCount < 4 && unrecordedCareerGames > 0) {
      const missingSplits = 4 - splitsCount;
      const estPriorSplits = Math.min(
        missingSplits,
        Math.max(1, Math.round(unrecordedCareerGames / 9)),
      );
      if (estPriorSplits > 0) {
        const estWr = careerPlayed > 0 ? careerW / careerPlayed : 0.5;
        const estGames = Math.min(unrecordedCareerGames, estPriorSplits * 10);
        const estW = Math.round(estGames * estWr);
        const estL = Math.max(0, estGames - estW);
        windowW += estW;
        windowL += estL;
        splitsCount = Math.min(4, splitsCount + estPriorSplits);
      }
    }

    const windowPlayed = windowW + windowL;
    const hasEnoughSample =
      windowPlayed >= 10 ||
      (splitsCount >= 2 && windowPlayed >= 8) ||
      (curPlayed >= 6 && curWinRatePct !== null && curWinRatePct >= 68);

    if (!hasEnoughSample || windowPlayed === 0) continue;

    const winRatePct = Math.round((windowW / windowPlayed) * 100);
    const titleCount = (championship.history ?? []).filter(
      (h) => normPlain(h.teamName) === plainKey,
    ).length;

    let tier: GuestPromotionTier | null = null;
    let reason = "";

    if (windowPlayed >= 10 && winRatePct >= 62) {
      tier = "elite";
      reason = `Campanha de elite (${winRatePct}% WR nos últimos ${splitsCount} splits · ${windowW}V-${windowL}D${titleCount > 0 ? ` · ${titleCount} título(s)` : ""}) mesmo sem cota de 200M/ano.`;
    } else if (splitsCount >= 3 && goodSplitsCount >= 3 && winRatePct >= 56) {
      tier = "elite";
      reason = `${goodSplitsCount} splits fortes seguidos na janela (${winRatePct}% WR) — merece vaga fixa de parceira.`;
    } else if (curPlayed >= 8 && curWinRatePct !== null && curWinRatePct >= 75 && winRatePct >= 55) {
      tier = "elite";
      reason = `Split atual avassalador (${cW}V-${cL}D · ${curWinRatePct}% WR) provando nível de Equipe Parceira.`;
    } else if (
      windowPlayed >= 10 &&
      winRatePct >= 56 &&
      (curWinRatePct === null || curWinRatePct >= 52)
    ) {
      tier = "strong";
      reason = `Desempenho consistente acima da média (${winRatePct}% WR em ${splitsCount} splits · ${windowW}V-${windowL}D).`;
    } else if (
      curPlayed >= 6 &&
      curWinRatePct !== null &&
      curWinRatePct >= 68 &&
      winRatePct >= 52
    ) {
      tier = "strong";
      reason = `Forte destaque no split atual (${cW}V-${cL}D · ${curWinRatePct}% WR) — candidata a virar parceira.`;
    }

    if (!tier) continue;

    const windowScore = winRatePct + (cW - cL) * 0.8 + titleCount * 5;

    results.push({
      team: t,
      conference: conferenceOf.get(t.id) ?? "Liga",
      windowW,
      windowL,
      windowPlayed,
      splitsCount,
      goodSplitsCount,
      winRatePct,
      curW: cW,
      curL: cL,
      curPlayed,
      curWinRatePct,
      tier,
      reason,
      windowScore,
    });
  }

  return results.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === "elite" ? -1 : 1;
    return b.windowScore - a.windowScore || b.winRatePct - a.winRatePct || b.windowW - a.windowW;
  });
}
