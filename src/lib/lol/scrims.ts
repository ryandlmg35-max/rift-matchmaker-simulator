import {
  evaluateCoachObjective,
  scoreCoachObjectiveScrimTarget,
  type CoachObjectiveAssessment,
} from "./coach-objectives";
import { getOfficialRegionRanking, inferTeamRegion, normalizeRegion } from "./international";
import { getMomentumState } from "./momentum";
import {
  applyPlayerDeltas,
  effectiveRating,
  ensureRoster,
  getResolvedAttrs,
  pickStarters,
  playerOverall,
  rosterStrength,
} from "./players";
import type {
  CareerLedger,
  Championship,
  GameId,
  MomentumState,
  Phase,
  Player,
  PlayerAttrs,
  ScrimLogEntry,
  ScrimPlayerGain,
  ScrimTeamSummary,
  Team,
} from "./types";

const ATTR_LABEL: Record<keyof PlayerAttrs, string> = {
  mechanics: "Mecânica",
  gameIq: "Game IQ",
  clutch: "Clutch",
  consistency: "Consistência",
  aggression: "Agressividade",
  adaptability: "Adaptabilidade",
  intlExperience: "Exp. Intl",
  mentality: "Mental",
};

export interface TeamScrimProfile {
  team: Team;
  roster: Player[];
  ovr: number;
  effective: number;
  region: string;
  regionRank: number | null;
  totalRegions: number;
  isTop2Region: boolean;
  isWeakRegion: boolean;
  careerRating: number;
  form: number;
}

export interface ScrimInviteEvaluation {
  acceptProbability: number;
  willAcceptHint: "likely" | "uncertain" | "unlikely";
  acceptReason: string;
  declineReason: string;
  expectedQualityForInviter: "high" | "medium" | "low";
  expectedQualityForInvitee: "high" | "medium" | "low";
  upcomingDirectMatch: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function resolveTeamRegion(team: Team, champRegion: string | undefined, game: GameId): string {
  const raw = team.region?.trim() || champRegion?.trim() || "";
  const normalized = normalizeRegion(raw, game);
  if (normalized) return normalized;
  if (game !== "cs2") {
    const inferred = inferTeamRegion(team.name);
    if (inferred) return inferred;
  }
  return raw ? raw.toUpperCase() : "";
}

function buildRegionRankMap(
  career: CareerLedger | undefined,
  game: GameId,
): { map: Map<string, { rank: number; isTop2: boolean }>; total: number } {
  const ranking = getOfficialRegionRanking(career, game);
  const map = new Map<string, { rank: number; isTop2: boolean }>();
  for (const entry of ranking) {
    map.set(entry.region.toUpperCase(), { rank: entry.rank, isTop2: entry.isTop2 });
  }
  return { map, total: ranking.length };
}

export function buildTeamScrimProfile(
  team: Team,
  opts: {
    championship: Championship;
    career?: CareerLedger;
    regionRankMap?: Map<string, { rank: number; isTop2: boolean }>;
    totalRegions?: number;
  },
): TeamScrimProfile {
  const game: GameId = opts.championship.game ?? "lol";
  const careerTable = opts.career?.[game] ?? {};
  const careerRow = careerTable[team.name.trim().toLowerCase()];
  const careerRating = careerRow?.rating ?? 55;
  const roster = ensureRoster({ ...team, game }) ?? [];
  const ovr = rosterStrength(roster) ?? careerRating;
  const effective = effectiveRating(careerRating, roster, team.synergy ?? 0, team.culture ?? 50);

  const region = resolveTeamRegion(team, opts.championship.region, game);
  const rankInfo =
    opts.regionRankMap && region
      ? opts.regionRankMap.get(region.toUpperCase())
      : region
        ? buildRegionRankMap(opts.career, game).map.get(region.toUpperCase())
        : undefined;
  const totalRegions = opts.totalRegions ?? (opts.regionRankMap ? opts.regionRankMap.size : 6);
  const regionRank = rankInfo?.rank ?? null;
  const isTop2Region = Boolean(rankInfo?.isTop2 || (regionRank !== null && regionRank <= 2));
  const weakThreshold = Math.max(4, totalRegions - 1);
  const isWeakRegion = regionRank !== null && regionRank >= weakThreshold;
  const form = getMomentumState(opts.championship.momentum, team.id).form;

  return {
    team,
    roster,
    ovr,
    effective,
    region,
    regionRank,
    totalRegions,
    isTop2Region,
    isWeakRegion,
    careerRating,
    form,
  };
}

function hasUpcomingDirectMatch(phases: Phase[], teamAId: string, teamBId: string): boolean {
  for (const phase of phases) {
    if (phase.skipped) continue;
    for (const m of phase.matches) {
      if (m.winnerId || m.bye) continue;
      if (
        (m.teamAId === teamAId && m.teamBId === teamBId) ||
        (m.teamAId === teamBId && m.teamBId === teamAId)
      ) {
        return true;
      }
    }
  }
  return false;
}

function qualityAgainst(myOvr: number, oppOvr: number, oppTop2Intl: boolean): "high" | "medium" | "low" {
  const diff = oppOvr - myOvr; // >0 = opponent is stronger
  if (diff >= -3 || (oppTop2Intl && diff >= -5)) return "high";
  if (diff >= -7.5) return "medium";
  return "low";
}

/**
 * Avalia se o time convidado (invitee) acha que vale a pena aceitar um treino
 * com o time que convidou (inviter), levando em conta:
 * - Posição da região no Hall da Fama (especialmente em internacionais)
 * - Diferença de força/OVR atual do elenco
 * - Risco de revelar estratégias antes de confronto direto iminente
 */
export function evaluateScrimInvite(
  inviter: TeamScrimProfile,
  invitee: TeamScrimProfile,
  opts: {
    isInternational: boolean;
    phases?: Phase[];
  },
): ScrimInviteEvaluation {
  const ovrGap = invitee.ovr - inviter.ovr; // >0 = convidado é mais forte que quem convidou
  const upcomingDirectMatch = opts.phases
    ? hasUpcomingDirectMatch(opts.phases, inviter.team.id, invitee.team.id)
    : false;

  const expectedQualityForInviter = qualityAgainst(
    inviter.ovr,
    invitee.ovr,
    opts.isInternational && invitee.isTop2Region,
  );
  const expectedQualityForInvitee = qualityAgainst(
    invitee.ovr,
    inviter.ovr,
    opts.isInternational && inviter.isTop2Region,
  );

  let prob = 0.84;
  let declineReason = "";
  let acceptReason = "";

  // 1. Avaliação por Região no Hall da Fama (quando são de regiões diferentes / internacional)
  const differentRegions =
    Boolean(inviter.region) &&
    Boolean(invitee.region) &&
    inviter.region.toUpperCase() !== invitee.region.toUpperCase();

  const regionRankDiff =
    inviter.regionRank !== null && invitee.regionRank !== null
      ? inviter.regionRank - invitee.regionRank
      : 0; // >0 = inviter está pior rankeado no Hall da Fama

  if ((opts.isInternational || differentRegions) && inviter.isWeakRegion && !invitee.isWeakRegion) {
    if (ovrGap >= 3) {
      // Região fraca no Hall da Fama E elenco inferior -> forte chance de recusa
      prob -= invitee.isTop2Region ? 0.56 : 0.42;
      declineReason = `Recusou: ${inviter.region} está em #${inviter.regionRank} no Hall da Fama e o elenco está ${Math.round(ovrGap)} OVR abaixo — pouca evolução esperada.`;
    } else if (ovrGap >= -1) {
      prob -= 0.18;
      declineReason = `Recusou: preferiu priorizar blocos contra regiões do topo do Hall da Fama em vez de ${inviter.region} (#${inviter.regionRank}).`;
      acceptReason = `Aceitou: apesar de ${inviter.region} estar em #${inviter.regionRank} no Hall da Fama, o elenco atual (${Math.round(inviter.ovr)} OVR) entrega treino competitivo.`;
    } else {
      // Time de região fraca no Hall da Fama, mas com superelenco!
      prob += 0.08;
      acceptReason = `Aceitou: mesmo sendo de ${inviter.region} (#${inviter.regionRank} no Hall da Fama), o elenco (${Math.round(inviter.ovr)} OVR) está muito forte.`;
    }
  } else if ((opts.isInternational || differentRegions) && regionRankDiff >= 2 && ovrGap >= 4) {
    prob -= 0.34;
    declineReason = `Recusou: ${inviter.region} (#${inviter.regionRank} no Hall da Fama) está abaixo do nível buscado para evoluir o elenco.`;
  }

  // 2. Avaliação por diferença de OVR / força do elenco (vale para local e internacional)
  if (ovrGap >= 11) {
    prob -= 0.52;
    if (!declineReason) {
      declineReason = `Recusou: diferença de ${Math.round(ovrGap)} OVR — treino unilateral traria quase nenhuma evolução.`;
    }
  } else if (ovrGap >= 7) {
    prob -= 0.32;
    if (!declineReason) {
      declineReason = `Recusou: elenco ${Math.round(ovrGap)} OVR abaixo; preferiu aguardar um parceiro mais forte.`;
    }
  } else if (ovrGap >= 3) {
    prob -= 0.14;
    if (!declineReason) {
      declineReason = `Recusou: buscou sparring de nível mais próximo para evoluir melhor.`;
    }
  } else if (ovrGap <= -3) {
    // Convidado é mais fraco -> ótima chance de aprender!
    prob += 0.14;
    if (!acceptReason) {
      acceptReason =
        opts.isInternational && inviter.region && inviter.regionRank
          ? `Aceitou sem pensar: chance rara de evoluir contra ${inviter.team.tag} (${inviter.region} #${inviter.regionRank} no Hall da Fama, ${Math.round(inviter.ovr)} OVR).`
          : `Aceitou na hora: excelente oportunidade de evoluir treinando contra um elenco mais forte (${Math.round(inviter.ovr)} OVR).`;
    }
  } else {
    // Nível parelho
    prob += 0.06;
    if (!acceptReason) {
      acceptReason =
        opts.isInternational && inviter.region && inviter.regionRank
          ? `Aceitou: bloco internacional equilibrado contra ${inviter.region} (#${inviter.regionRank} no Hall da Fama) — alto ganho tático.`
          : `Aceitou: nível equilibrado (${Math.round(inviter.ovr)} × ${Math.round(invitee.ovr)} OVR) ideal para evoluir sinergia e mecânica.`;
    }
  }

  // 3. Confronto direto iminente no campeonato (evitar vazar draft/estratégia)
  if (upcomingDirectMatch) {
    prob -= 0.2;
    if (!declineReason) {
      declineReason = `Recusou: confronto direto se aproximando no campeonato — evitou revelar estratégias.`;
    }
  }

  prob = clamp(prob, 0.06, 0.96);

  if (!acceptReason) {
    acceptReason = `Aceitou o bloco de treinos para manter ritmo de jogo e testar composições.`;
  }
  if (!declineReason) {
    declineReason = `Recusou: comissão técnica optou por outro foco de treino nesta janela.`;
  }

  const willAcceptHint: "likely" | "uncertain" | "unlikely" =
    prob >= 0.68 ? "likely" : prob >= 0.38 ? "uncertain" : "unlikely";

  return {
    acceptProbability: prob,
    willAcceptHint,
    acceptReason,
    declineReason,
    expectedQualityForInviter,
    expectedQualityForInvitee,
    upcomingDirectMatch,
  };
}

function buildScrimDeltasForTeam(params: {
  roster: Player[];
  myOvr: number;
  oppOvr: number;
  wonBlock: boolean;
  isInternational: boolean;
  oppTop2Region: boolean;
  quality: "high" | "medium" | "low";
  objective?: CoachObjectiveAssessment | null;
  rng: () => number;
}): {
  deltas: Record<string, Partial<PlayerAttrs>>;
  synergyDelta: number;
  formDelta: number;
  gains: ScrimPlayerGain[];
} {
  const { roster, myOvr, oppOvr, wonBlock, isInternational, oppTop2Region, quality, objective, rng } = params;
  const starters = pickStarters(roster);
  const deltas: Record<string, Partial<PlayerAttrs>> = {};
  const gains: ScrimPlayerGain[] = [];

  const underdogGap = oppOvr - myOvr; // >0 = eu sou mais fraco que o adversário (Ferro Afia Ferro)

  const add = (p: Player, patch: Partial<PlayerAttrs>) => {
    const cur = deltas[p.id] ?? {};
    const next: Partial<PlayerAttrs> = { ...cur };
    for (const [k, v] of Object.entries(patch) as [keyof PlayerAttrs, number | undefined][]) {
      if (v && v > 0) next[k] = (next[k] ?? 0) + v;
    }
    if (Object.keys(next).length > 0) deltas[p.id] = next;
  };

  for (const p of starters) {
    const age = p.age ?? 22;
    const curOvr = playerOverall(p);
    const pot = p.pot ?? Math.max(curOvr + 4, 82);
    const hasHeadroom = curOvr < pot;
    const base = getResolvedAttrs(p.attrs, p.ign, p.role, p.country, p.age);

    if (quality === "low") {
      // Treinar contra time muito mais fraco quase não evolui atributos
      if (age <= 20 && hasHeadroom && rng() < 0.25) {
        add(p, { consistency: 1 });
      }
      continue;
    }

    if (quality === "medium") {
      if (rng() < (hasHeadroom ? 0.65 : 0.42)) {
        const patch: Partial<PlayerAttrs> = {};
        if (age <= 22 && rng() < 0.55) {
          patch.mechanics = 1;
        } else {
          patch.gameIq = 1;
        }
        if (wonBlock && rng() < 0.4) {
          patch.consistency = 1;
        }
        if (isInternational && rng() < 0.5) {
          patch.intlExperience = 1;
        }
        if (objective && objective.focusAttrs.length > 0 && rng() < objective.drillChance * 0.65) {
          const drillAttr = objective.focusAttrs[Math.floor(rng() * objective.focusAttrs.length)];
          patch[drillAttr] = (patch[drillAttr] ?? 0) + 1;
        }
        add(p, patch);
      }
      continue;
    }

    // quality === "high": treino de alto nível — forma excelente de evoluir o time!
    const patch: Partial<PlayerAttrs> = {};
    if (age <= 23 && (hasHeadroom || rng() < 0.65)) {
      patch.mechanics = 1;
    }
    if (rng() < 0.8) {
      patch.gameIq = 1;
    }
    if (rng() < 0.65) {
      patch.adaptability = 1;
    }
    if (wonBlock && rng() < 0.55) {
      patch.consistency = 1;
    }
    if (wonBlock && rng() < 0.35) {
      patch.mentality = 1;
    }

    // Efeito Ferro Afia Ferro: time mais fraco treinando contra gigante absorve muito!
    if (underdogGap >= 5) {
      patch.gameIq = (patch.gameIq ?? 0) + 1;
      if (age <= 24 && rng() < 0.6) {
        patch.mechanics = (patch.mechanics ?? 0) + 1;
      }
      if (rng() < 0.6) {
        patch.adaptability = (patch.adaptability ?? 0) + 1;
      }
    }

    // Treino internacional contra região forte dá bastante Experiência Internacional
    if (isInternational) {
      patch.intlExperience = (patch.intlExperience ?? 0) + (oppTop2Region ? 2 : 1);
      if (oppTop2Region && base.clutch < 95 && rng() < 0.4) {
        patch.clutch = 1;
      }
    }

    // Foco tático do objetivo do coach: reforça os atributos prioritários para a meta do split
    if (objective && objective.focusAttrs.length > 0 && rng() < objective.drillChance) {
      const drillAttr = objective.focusAttrs[Math.floor(rng() * objective.focusAttrs.length)];
      patch[drillAttr] = (patch[drillAttr] ?? 0) + 1;
    }

    add(p, patch);
  }

  // Calcula resumo legível por jogador
  const updatedRoster = applyPlayerDeltas(roster, deltas) ?? roster;
  const updatedById = new Map(updatedRoster.map((p) => [p.id, p]));

  for (const p of starters) {
    const d = deltas[p.id];
    if (!d) continue;
    const after = updatedById.get(p.id);
    const ovrBefore = playerOverall(p);
    const ovrAfter = after ? playerOverall(after) : ovrBefore;
    const attrHighlights = (Object.entries(d) as [keyof PlayerAttrs, number | undefined][])
      .filter(([, v]) => Boolean(v && v > 0))
      .map(([k, v]) => `+${v} ${ATTR_LABEL[k]}`);
    if (attrHighlights.length > 0) {
      gains.push({
        playerId: p.id,
        ign: p.ign,
        role: p.role,
        ovrDelta: round1(ovrAfter - ovrBefore),
        attrHighlights,
      });
    }
  }

  const synergyDelta =
    quality === "high" ? (wonBlock ? 2 : 1) : quality === "medium" ? 1 : rng() < 0.35 ? 1 : 0;

  const formDelta =
    quality === "high"
      ? wonBlock
        ? 2
        : underdogGap >= 4
          ? 1
          : -1
      : quality === "medium"
        ? wonBlock
          ? 1
          : -1
        : wonBlock
          ? 0
          : -2;

  return { deltas, synergyDelta, formDelta, gains };
}

function simulateScrimScore(effA: number, formA: number, effB: number, formB: number, rng: () => number): [number, number] {
  // Bloco de 5 mapas (padrão de scrim competitiva)
  const ratingA = effA + (formA - 50) * 0.12;
  const ratingB = effB + (formB - 50) * 0.12;
  const pA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 14));
  let winsA = 0;
  let winsB = 0;
  for (let i = 0; i < 5; i++) {
    if (rng() < pA) winsA++;
    else winsB++;
  }
  return [winsA, winsB];
}

function executeScrimPair(params: {
  inviter: TeamScrimProfile;
  invitee: TeamScrimProfile;
  championship: Championship;
  division: 1 | 2;
  isInternational: boolean;
  phases: Phase[];
  blockLabel?: string;
  inviterObjective?: CoachObjectiveAssessment | null;
  inviteeObjective?: CoachObjectiveAssessment | null;
  rng: () => number;
}): {
  entry: ScrimLogEntry;
  updatedTeams: Map<string, Team>;
  momentumPatches: Map<string, number>;
} {
  const {
    inviter,
    invitee,
    division,
    isInternational,
    phases,
    blockLabel,
    inviterObjective,
    inviteeObjective,
    rng,
  } = params;
  const evaluation = evaluateScrimInvite(inviter, invitee, { isInternational, phases });
  const accepted = rng() < evaluation.acceptProbability;

  const baseInviterSummary: ScrimTeamSummary = {
    teamId: inviter.team.id,
    teamName: inviter.team.name,
    teamTag: inviter.team.tag,
    region: inviter.region || undefined,
    regionRank: inviter.regionRank,
    ovrBefore: round1(inviter.ovr),
    ovrAfter: round1(inviter.ovr),
    synergyDelta: 0,
    formDelta: 0,
    playerGains: [],
  };

  const baseInviteeSummary: ScrimTeamSummary = {
    teamId: invitee.team.id,
    teamName: invitee.team.name,
    teamTag: invitee.team.tag,
    region: invitee.region || undefined,
    regionRank: invitee.regionRank,
    ovrBefore: round1(invitee.ovr),
    ovrAfter: round1(invitee.ovr),
    synergyDelta: 0,
    formDelta: 0,
    playerGains: [],
  };

  if (!accepted) {
    return {
      entry: {
        id: makeId("scrim"),
        at: new Date().toISOString(),
        division,
        isInternational,
        blockLabel,
        status: "declined",
        inviter: baseInviterSummary,
        invitee: baseInviteeSummary,
        decisionReason: evaluation.declineReason,
      },
      updatedTeams: new Map(),
      momentumPatches: new Map(),
    };
  }

  const [scoreInviter, scoreInvitee] = simulateScrimScore(
    inviter.effective,
    inviter.form,
    invitee.effective,
    invitee.form,
    rng,
  );
  const inviterWon = scoreInviter > scoreInvitee;

  const inviterEvo = buildScrimDeltasForTeam({
    roster: inviter.roster,
    myOvr: inviter.ovr,
    oppOvr: invitee.ovr,
    wonBlock: inviterWon,
    isInternational,
    oppTop2Region: invitee.isTop2Region,
    quality: evaluation.expectedQualityForInviter,
    objective: inviterObjective,
    rng,
  });

  const inviteeEvo = buildScrimDeltasForTeam({
    roster: invitee.roster,
    myOvr: invitee.ovr,
    oppOvr: inviter.ovr,
    wonBlock: !inviterWon,
    isInternational,
    oppTop2Region: inviter.isTop2Region,
    quality: evaluation.expectedQualityForInvitee,
    objective: inviteeObjective,
    rng,
  });

  const nextInviterRoster = applyPlayerDeltas(inviter.roster, inviterEvo.deltas) ?? inviter.roster;
  const nextInviteeRoster = applyPlayerDeltas(invitee.roster, inviteeEvo.deltas) ?? invitee.roster;

  const nextInviterOvr = rosterStrength(nextInviterRoster) ?? inviter.ovr;
  const nextInviteeOvr = rosterStrength(nextInviteeRoster) ?? invitee.ovr;

  const updatedInviter: Team = {
    ...inviter.team,
    roster: nextInviterRoster,
    synergy: clamp((inviter.team.synergy ?? 0) + inviterEvo.synergyDelta, 0, 50),
  };
  const updatedInvitee: Team = {
    ...invitee.team,
    roster: nextInviteeRoster,
    synergy: clamp((invitee.team.synergy ?? 0) + inviteeEvo.synergyDelta, 0, 50),
  };

  const overallQuality: "high" | "medium" | "low" =
    evaluation.expectedQualityForInviter === "high" && evaluation.expectedQualityForInvitee === "high"
      ? "high"
      : evaluation.expectedQualityForInviter === "low" && evaluation.expectedQualityForInvitee === "low"
        ? "low"
        : "medium";

  const entry: ScrimLogEntry = {
    id: makeId("scrim"),
    at: new Date().toISOString(),
    division,
    isInternational,
    blockLabel,
    status: "completed",
    scoreInviter,
    scoreInvitee,
    decisionReason: evaluation.acceptReason,
    quality: overallQuality,
    inviter: {
      ...baseInviterSummary,
      ovrAfter: round1(nextInviterOvr),
      synergyDelta: inviterEvo.synergyDelta,
      formDelta: inviterEvo.formDelta,
      playerGains: inviterEvo.gains,
    },
    invitee: {
      ...baseInviteeSummary,
      ovrAfter: round1(nextInviteeOvr),
      synergyDelta: inviteeEvo.synergyDelta,
      formDelta: inviteeEvo.formDelta,
      playerGains: inviteeEvo.gains,
    },
  };

  const updatedTeams = new Map<string, Team>([
    [updatedInviter.id, updatedInviter],
    [updatedInvitee.id, updatedInvitee],
  ]);

  const momentumPatches = new Map<string, number>();
  if (inviterEvo.formDelta !== 0) momentumPatches.set(updatedInviter.id, inviterEvo.formDelta);
  if (inviteeEvo.formDelta !== 0) momentumPatches.set(updatedInvitee.id, inviteeEvo.formDelta);

  return { entry, updatedTeams, momentumPatches };
}

function applyMomentumPatches(
  current: Record<string, MomentumState> | undefined,
  patches: Map<string, number>,
): Record<string, MomentumState> | undefined {
  if (patches.size === 0) return current;
  const next: Record<string, MomentumState> = { ...(current ?? {}) };
  for (const [teamId, delta] of patches.entries()) {
    const prev = getMomentumState(next, teamId);
    next[teamId] = {
      ...prev,
      form: clamp(prev.form + delta, 10, 95),
      lastDelta: delta,
    };
  }
  return next;
}

/**
 * Executa um convite individual de treino entre dois times DO MESMO CAMPEONATO/DIVISÃO.
 * O time convidado avalia se compensa aceitar (Hall da Fama, força do elenco, confronto iminente).
 */
export function runSingleScrimInvite(params: {
  championship: Championship;
  career?: CareerLedger;
  division: 1 | 2;
  isInternational: boolean;
  inviterTeamId: string;
  inviteeTeamId: string;
  blockLabel?: string;
  rng?: () => number;
}): {
  championship: Championship;
  entry: ScrimLogEntry | null;
} {
  const { championship, career, division, isInternational, inviterTeamId, inviteeTeamId, blockLabel } =
    params;
  const rng = params.rng ?? Math.random;
  if (inviterTeamId === inviteeTeamId) return { championship, entry: null };

  const poolTeams =
    division === 2 && !isInternational ? (championship.serieB?.teams ?? []) : championship.teams;
  const poolPhases =
    division === 2 && !isInternational ? (championship.serieB?.phases ?? []) : championship.phases;

  const inviterTeam = poolTeams.find((t) => t.id === inviterTeamId);
  const inviteeTeam = poolTeams.find((t) => t.id === inviteeTeamId);
  if (!inviterTeam || !inviteeTeam) return { championship, entry: null };

  const game: GameId = championship.game ?? "lol";
  const { map: regionRankMap, total: totalRegions } = buildRegionRankMap(career, game);

  const inviter = buildTeamScrimProfile(inviterTeam, {
    championship,
    career,
    regionRankMap,
    totalRegions,
  });
  const invitee = buildTeamScrimProfile(inviteeTeam, {
    championship,
    career,
    regionRankMap,
    totalRegions,
  });

  const { entry, updatedTeams, momentumPatches } = executeScrimPair({
    inviter,
    invitee,
    championship,
    division,
    isInternational,
    phases: poolPhases,
    blockLabel,
    rng,
  });

  const applyTeamList = (list: Team[]) => list.map((t) => updatedTeams.get(t.id) ?? t);
  const nextScrimLog = [entry, ...(championship.scrimLog ?? [])].slice(0, 60);
  const nextMomentum = applyMomentumPatches(championship.momentum, momentumPatches);

  const nextChampionship: Championship =
    division === 2 && !isInternational && championship.serieB
      ? {
          ...championship,
          serieB: { ...championship.serieB, teams: applyTeamList(championship.serieB.teams) },
          momentum: nextMomentum,
          scrimLog: nextScrimLog,
          updatedAt: Date.now(),
        }
      : {
          ...championship,
          teams: applyTeamList(championship.teams),
          momentum: nextMomentum,
          scrimLog: nextScrimLog,
          updatedAt: Date.now(),
        };

  return { championship: nextChampionship, entry };
}

/**
 * Roda um bloco completo de treinos entre os times elegíveis do campeonato:
 * - Liga local: apenas times daquela liga/divisão treinam entre si.
 * - Internacional: apenas times inscritos naquele campeonato internacional treinam entre si.
 * Cada time escolhe um alvo estratégico; se o alvo recusar (ex.: região fraca no Hall da Fama),
 * a recusa entra no log e o time pode tentar um plano B mais realista.
 */
export function runChampionshipScrimBlock(params: {
  championship: Championship;
  career?: CareerLedger;
  division: 1 | 2;
  isInternational: boolean;
  blockLabel?: string;
  maxSessions?: number;
  rng?: () => number;
}): {
  championship: Championship;
  entries: ScrimLogEntry[];
} {
  const { championship, career, division, isInternational, blockLabel } = params;
  const rng = params.rng ?? Math.random;

  const poolTeams =
    division === 2 && !isInternational ? (championship.serieB?.teams ?? []) : championship.teams;
  const poolPhases =
    division === 2 && !isInternational ? (championship.serieB?.phases ?? []) : championship.phases;

  if (poolTeams.length < 2) return { championship, entries: [] };

  const game: GameId = championship.game ?? "lol";
  const { map: regionRankMap, total: totalRegions } = buildRegionRankMap(career, game);

  const profiles = poolTeams.map((t) =>
    buildTeamScrimProfile(t, { championship, career, regionRankMap, totalRegions }),
  );
  const profileById = new Map(profiles.map((p) => [p.team.id, p]));

  // Objetivos reais de cada coach em ligas locais E torneios internacionais de LoL (CS2 intacto)
  const objectiveById = new Map<string, CoachObjectiveAssessment | null>();
  const ovrRankPctById = new Map<string, number>();
  if (game === "lol") {
    const sortedByOvr = [...profiles].sort((a, b) => b.ovr - a.ovr);
    sortedByOvr.forEach((p, idx) => {
      ovrRankPctById.set(p.team.id, (idx + 1) / sortedByOvr.length);
    });
    for (const p of profiles) {
      objectiveById.set(
        p.team.id,
        evaluateCoachObjective({ team: p.team, championship, division, career }),
      );
    }
  }

  // Embaralha a ordem de iniciativa para variar quem convida primeiro
  const shuffledIds = [...profiles.map((p) => p.team.id)].sort(() => rng() - 0.5);
  const busy = new Set<string>();
  const triedPairs = new Set<string>();
  const entries: ScrimLogEntry[] = [];
  const updatedTeams = new Map<string, Team>();
  const momentumPatches = new Map<string, number>();

  const maxPairs = params.maxSessions ?? Math.max(2, Math.min(8, Math.floor(poolTeams.length / 2)));
  let completedCount = 0;

  const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

  const pickBestTarget = (inviter: TeamScrimProfile): TeamScrimProfile | null => {
    const candidates = profiles.filter(
      (c) => c.team.id !== inviter.team.id && !busy.has(c.team.id) && !triedPairs.has(pairKey(inviter.team.id, c.team.id)),
    );
    if (candidates.length === 0) return null;

    const scored = candidates.map((cand) => {
      // Times querem treinar com quem está no mesmo nível ou acima (para evoluir!)
      const ovrDiff = cand.ovr - inviter.ovr; // >0 = candidato mais forte
      let score = 50;
      if (ovrDiff >= -2 && ovrDiff <= 8) score += 26 - Math.abs(ovrDiff - 3) * 1.5;
      else if (ovrDiff > 8) score += 18; // azarão adoraria treinar com supertime!
      else score -= Math.abs(ovrDiff) * 3.2; // time forte evita convidar time muito fraco

      // No internacional, times preferem treinar com regiões fortes no Hall da Fama
      if (isInternational && cand.regionRank !== null) {
        score += Math.max(0, (totalRegions + 1 - cand.regionRank) * 4);
      }
      // Estratégia de scrim guiada pelo objetivo real do coach nesta liga
      const inviterObj = objectiveById.get(inviter.team.id) ?? null;
      const candRankPct = ovrRankPctById.get(cand.team.id);
      if (inviterObj && candRankPct !== undefined) {
        score += scoreCoachObjectiveScrimTarget({
          objective: inviterObj,
          inviterOvr: inviter.ovr,
          candOvr: cand.ovr,
          candOvrRankPct: candRankPct,
          candIsTop2Region: cand.isTop2Region,
        });
      }
      // Leve penalidade se houver confronto direto pendente
      if (hasUpcomingDirectMatch(poolPhases, inviter.team.id, cand.team.id)) {
        score -= 10;
      }
      // Aleatoriedade controlada para variedade de parceiros
      score += (rng() - 0.5) * 16;
      return { cand, score };
    });

    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.cand ?? null;
  };

  for (const inviterId of shuffledIds) {
    if (completedCount >= maxPairs) break;
    if (busy.has(inviterId)) continue;
    const inviter = profileById.get(inviterId);
    if (!inviter) continue;

    // Até 2 tentativas: se o 1º alvo recusar (ex.: região forte recusou região fraca), tenta um plano B!
    for (let attempt = 0; attempt < 2; attempt++) {
      const target = pickBestTarget(inviter);
      if (!target) break;
      triedPairs.add(pairKey(inviter.team.id, target.team.id));

      const res = executeScrimPair({
        inviter,
        invitee: target,
        championship,
        division,
        isInternational,
        phases: poolPhases,
        blockLabel,
        inviterObjective: objectiveById.get(inviter.team.id) ?? null,
        inviteeObjective: objectiveById.get(target.team.id) ?? null,
        rng,
      });
      entries.push(res.entry);

      if (res.entry.status === "completed") {
        busy.add(inviter.team.id);
        busy.add(target.team.id);
        for (const [tid, teamObj] of res.updatedTeams.entries()) {
          updatedTeams.set(tid, teamObj);
        }
        for (const [tid, delta] of res.momentumPatches.entries()) {
          momentumPatches.set(tid, (momentumPatches.get(tid) ?? 0) + delta);
        }
        completedCount++;
        break;
      }
    }
  }

  if (entries.length === 0) return { championship, entries: [] };

  const applyTeamList = (list: Team[]) => list.map((t) => updatedTeams.get(t.id) ?? t);
  const nextScrimLog = [...entries.reverse(), ...(championship.scrimLog ?? [])].slice(0, 60);
  const nextMomentum = applyMomentumPatches(championship.momentum, momentumPatches);

  const nextChampionship: Championship =
    division === 2 && !isInternational && championship.serieB
      ? {
          ...championship,
          serieB: { ...championship.serieB, teams: applyTeamList(championship.serieB.teams) },
          momentum: nextMomentum,
          scrimLog: nextScrimLog,
          updatedAt: Date.now(),
        }
      : {
          ...championship,
          teams: applyTeamList(championship.teams),
          momentum: nextMomentum,
          scrimLog: nextScrimLog,
          updatedAt: Date.now(),
        };

  return { championship: nextChampionship, entries };
}
