import { describe, expect, it } from "vitest";
import { planPhaseAdvance } from "@/lib/lol/advance";
import {
  buildPhaseMatches,
  createGroupsForTeams,
  generateGSLGroup,
  isPhaseComplete,
  propagateBracketWinner,
  resolveByes,
} from "@/lib/lol/generate";
import type { GroupsConfig, Phase } from "@/lib/lol/types";

const target: Phase = { id: "playoffs", name: "Playoffs", kind: "bracket", matches: [],
  config: { kind: "bracket", type: "single", slots: 2, defaultBestOf: 5, finalBestOf: 5, bracketReset: false } };
const matches = [
  { id: "ab", teamAId: "A", teamBId: "B", winnerId: "A", bestOf: 1 as const, groupId: "g" },
  { id: "cd", teamAId: "C", teamBId: "D", winnerId: "C", bestOf: 1 as const, groupId: "g" },
];
const divisionTeamIds = new Set(["A", "B", "C", "D", "eliminated-playin", "direct"]);
const swiss: Phase = { id: "swiss", name: "Fase Suíça", kind: "swiss", matches,
  config: { kind: "swiss", winsToAdvance: 1, lossesToEliminate: 1, defaultBestOf: 1 } };

describe("classificação entre fases", () => {
  it("descarta times antigos presentes na chave ao puxar da Suíça", () => {
    const staleTarget: Phase = { ...target, seededTeamIds: ["eliminated-playin", "direct"],
      matches: [{ id: "old", teamAId: "eliminated-playin", teamBId: "direct", winnerId: null, bestOf: 5 }] };
    expect(planPhaseAdvance({ previous: swiss, target: staleTarget, divisionTeamIds })?.teamIds).toEqual(["A", "C"]);
  });
  it("mantém apenas os diretos explicitamente configurados após a Suíça", () => {
    expect(planPhaseAdvance({ previous: swiss, target: { ...target, directTeamIds: ["direct"] }, divisionTeamIds })?.teamIds).toEqual(["direct", "A", "C"]);
  });
  it("não recupera eliminados do Play-In após a Suíça", () => {
    expect(planPhaseAdvance({ previous: swiss, target, divisionTeamIds })?.teamIds).toEqual(["A", "C"]);
  });
  it("não recupera eliminados de outras fases após os grupos", () => {
    const previous: Phase = { ...swiss, kind: "groups", name: "Grupos", groups: [{ id: "g", name: "G", teamIds: ["A", "C", "B", "D"] }],
      config: { kind: "groups", groupCount: 1, doubleRoundRobin: false, bestOf: 1, qualifiersPerGroup: 2 } };
    expect(planPhaseAdvance({ previous, target, divisionTeamIds })?.teamIds).toEqual(["A", "C"]);
  });
  it("preserva os cabeças de chave aguardando classificados do Play-In", () => {
    const previous: Phase = { ...swiss, name: "Play-In", internationalPlayIn: true, advanceCount: 2 };
    expect(planPhaseAdvance({ previous, target, divisionTeamIds })?.teamIds).toEqual(["eliminated-playin", "direct", "A", "C"]);
  });

  it("permite puxar 6 classificados de grupos (First Stand 12 times) mesmo com advanceCount legado maior (ex.: 8) e chave alvo vazia", () => {
    const teamIds = Array.from({ length: 12 }, (_, i) => `T${i + 1}`);
    const cfg: GroupsConfig = {
      kind: "groups",
      groupCount: 2,
      doubleRoundRobin: false,
      bestOf: 3,
      qualifiersPerGroup: 3,
    };
    const groups = createGroupsForTeams(cfg, teamIds);
    const groupMatches = buildPhaseMatches(cfg, teamIds, groups).map((m) => ({
      ...m,
      winnerId: m.teamAId,
      scoreA: 2,
      scoreB: 0,
    }));
    const groupsPhase: Phase = {
      id: "fs-groups",
      name: "Fase de Grupos",
      kind: "groups",
      config: cfg,
      groups,
      matches: groupMatches,
      // advanceCount legado maior do que os 6 classificados reais dos 2 grupos × 3
      advanceCount: 8,
    };
    const playoffsTarget: Phase = {
      id: "fs-playoffs",
      name: "Playoffs 2",
      kind: "bracket",
      config: { kind: "bracket", type: "double", slots: 6, defaultBestOf: 5, finalBestOf: 5, bracketReset: false },
      matches: [
        { id: "q1", teamAId: null, teamBId: null, winnerId: null, pendingA: true, bestOf: 5, round: 0, bracketSide: "upper" },
      ],
    };

    expect(isPhaseComplete(groupsPhase)).toBe(true);
    const plan = planPhaseAdvance({
      previous: groupsPhase,
      target: playoffsTarget,
      divisionTeamIds: new Set(teamIds),
    });
    expect(plan).not.toBeNull();
    expect(plan?.kind).toBe("reseed");
    expect(plan?.teamIds).toHaveLength(6);
  });

  it("ignora partidas órfãs de grupos antigos ao verificar conclusão da fase de grupos", () => {
    const groupMatches = [
      { id: "m1", teamAId: "A", teamBId: "B", winnerId: "A", bestOf: 1 as const, groupId: "g1" },
      { id: "m2", teamAId: "C", teamBId: "D", winnerId: "C", bestOf: 1 as const, groupId: "g2" },
      // Partida órfã de grupo antigo que não aparece na UI
      { id: "orphan", teamAId: "OLD1", teamBId: "OLD2", winnerId: null, bestOf: 1 as const, groupId: "old-group" },
    ];
    const groupsPhase: Phase = {
      id: "g-phase",
      name: "Fase de Grupos",
      kind: "groups",
      config: { kind: "groups", groupCount: 2, doubleRoundRobin: false, bestOf: 1, qualifiersPerGroup: 1 },
      groups: [
        { id: "g1", name: "Grupo A", teamIds: ["A", "B"] },
        { id: "g2", name: "Grupo B", teamIds: ["C", "D"] },
      ],
      matches: groupMatches,
    };
    expect(isPhaseComplete(groupsPhase)).toBe(true);
    const plan = planPhaseAdvance({
      previous: groupsPhase,
      target,
      divisionTeamIds: new Set(["A", "B", "C", "D"]),
    });
    expect(plan?.teamIds).toEqual(["A", "C"]);
  });

  it("resolve automaticamente byes pendentes em grupos GSL com 3 times para liberar o avanço", () => {
    const group = { id: "gsl-1", name: "Grupo A", teamIds: ["T1", "T2", "T3"] };
    let gslMatches = resolveByes(generateGSLGroup(group, 3, 3, 3, 3));
    // Joga R1 M2 (T2 vs T3) sem re-chamar resolveByes (simulando save travado antigo!)
    const m2 = gslMatches.find((m) => (m.round ?? 0) === 0 && !m.bye)!;
    gslMatches = gslMatches.map((m) => (m.id === m2.id ? { ...m, winnerId: m.teamAId } : m));
    gslMatches = propagateBracketWinner(gslMatches, m2.id);
    // Joga WM (T1 vs T2) -> T1 vence, T2 desce pra DM
    const wm = gslMatches.find((m) => m.round === 1 && m.bracketSide === "upper")!;
    gslMatches = gslMatches.map((m) => (m.id === wm.id ? { ...m, winnerId: m.teamAId } : m));
    gslMatches = propagateBracketWinner(gslMatches, wm.id);
    // Resolve DM após LM receber o perdedor de M2 via resolveByes no cálculo
    const healed = resolveByes(gslMatches);
    const dm = healed.find((m) => m.round === 2)!;
    const finalMatches = healed.map((m) => (m.id === dm.id ? { ...m, winnerId: m.teamAId } : m));

    const gslPhase: Phase = {
      id: "gsl-phase",
      name: "Fase de Grupos",
      kind: "groups",
      config: { kind: "groups", format: "gsl", groupCount: 1, doubleRoundRobin: false, bestOf: 3, qualifiersPerGroup: 2 },
      groups: [group],
      matches: finalMatches,
    };
    expect(isPhaseComplete(gslPhase)).toBe(true);
    const plan = planPhaseAdvance({
      previous: gslPhase,
      target,
      divisionTeamIds: new Set(["T1", "T2", "T3"]),
    });
    expect(plan?.teamIds).toHaveLength(2);
  });
});
