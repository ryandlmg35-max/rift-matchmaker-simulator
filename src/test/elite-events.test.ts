import { describe, expect, it } from "vitest";
import { buildProtectedRound1Draw, computeEliteAwards, computeElitePowerRankings, detectEliteEventType, getMsiChampionBonusRegion } from "@/lib/lol/international";
import { ANNUAL_CIRCUIT, pickInternationalTeams } from "@/lib/lol/circuit";
import { winProbability } from "@/lib/lol/momentum";
import type { Championship, Match, Player, PlayerRole, Team } from "@/lib/lol/types";

const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
const player = (id: string, role: PlayerRole, value = 70): Player => ({ id, ign: id, role, custom: true,
  attrs: { mechanics: value, gameIq: value, clutch: value, mentality: value, intlExperience: value } });
const team = (id: string, region: string, value = 70): Team => ({ id, name: id, tag: id, region, game: "lol", manualRoster: true,
  roster: roles.map(role => player(`${id}-${role}`, role, value)) });
const match = (id: string, a: string, b: string, round = 0): Match => ({ id, teamAId: a, teamBId: b, winnerId: null, bestOf: 5, round });
const championship = (name: string, teams: Team[]): Championship => ({ id: name, name, teams, game: "lol", phases: [] });
const msi = (): Championship => ({ ...championship("MSI 2026", [team("MSIWinner", "LCK")]), internationalLevel: "major", season: "2026",
  history: [{ id: "msi-title", teamName: "MSIWinner", teamTag: "MSI", splitLabel: "2026", savedAt: "2026-06-01" }] });

describe("eventos de elite", () => {
  it("reconhece Worlds e MSI sem tratar a Copa de Seleções como Worlds", () => {
    expect(detectEliteEventType("Worlds 2026")).toBe("worlds");
    expect(detectEliteEventType("MSI 2026")).toBe("msi");
    expect(detectEliteEventType("World Cup de Seleções")).toBeNull();
  });
  it("concede exatamente uma vaga adicional à região campeã do MSI", () => {
    const def = ANNUAL_CIRCUIT.find(d => d.id === "worlds");
    if (!def) throw new Error("Worlds ausente");
    const leagues = ["LCK", "LPL", "LEC", "LCS", "CBLOL", "LCP"].map(region => ({
      ...championship(region, Array.from({ length: 8 }, (_, i) => team(`${region}-${i}`, region))), region }));
    const before = pickInternationalTeams(leagues, def);
    const after = pickInternationalTeams([...leagues, msi()], def);
    expect(after.filter(t => t.region === "LCK").length).toBe(before.filter(t => t.region === "LCK").length + 1);
    expect(after.filter(t => t.region === "LPL").length).toBe(before.filter(t => t.region === "LPL").length);
    expect(getMsiChampionBonusRegion(undefined, [msi()], "cs2")).toBeNull();
  });
  it("pareia potes fortes e fracos sem repetição nem confronto regional possível de evitar", () => {
    const teams = [team("A", "LCK", 95), team("B", "LPL", 90), team("C", "LCK", 60), team("D", "LPL", 55)];
    const matches = [match("1", "A", "C"), match("2", "B", "D"), match("final", "A", "B", 1)];
    const drawn = buildProtectedRound1Draw(matches, teams);
    expect(drawn.slice(0, 2).map(m => [m.teamAId, m.teamBId])).toEqual([["A", "D"], ["B", "C"]]);
    expect(drawn[2]).toBe(matches[2]);
    expect(new Set(drawn.slice(0, 2).flatMap(m => [m.teamAId, m.teamBId])).size).toBe(4);
  });
  it("não refaz sorteio depois de um resultado registrado", () => {
    const matches = [{ ...match("1", "A", "B"), winnerId: "A" }, match("2", "C", "D")];
    expect(buildProtectedRound1Draw(matches, [])).toBe(matches);
  });
  it("lista cinco favoritos e um sexto time como azarão", () => {
    const teams = Array.from({ length: 6 }, (_, i) => team(`T${i}`, "LCK", 90 - i * 5));
    const rankings = computeElitePowerRankings(championship("Worlds", teams));
    expect(rankings.topFavorites.map(t => t.team.id)).toEqual(["T0", "T1", "T2", "T3", "T4"]);
    expect(rankings.darkHorse?.team.id).toBe("T5");
  });
  it("premia o campeão da final, o FMVP e um titular por posição", () => {
    const a = team("A", "LCK"), b = team("B", "LPL");
    const final = { ...match("final", "A", "B", 1), bracketSide: "grand" as const, winnerId: "A",
      mvp: { playerName: "A-mid", role: "mid" as const, teamId: "A", kda: "10/0/5", rating: 10 } };
    const c = { ...championship("Worlds", [a, b]), phases: [{ id: "playoffs", name: "Playoffs", kind: "bracket" as const,
      config: { kind: "bracket" as const, type: "single" as const, slots: 2, defaultBestOf: 5 as const, finalBestOf: 5 as const, bracketReset: false }, matches: [final] }] };
    const awards = computeEliteAwards(c);
    expect(awards.champion?.id).toBe("A");
    expect(awards.fmvp?.player.ign).toBe("A-mid");
    expect(awards.allTournament.map(p => p.role)).toEqual(roles);
    expect(computeEliteAwards({ ...c, phases: [{ ...c.phases[0], internationalPlayIn: true }] }).champion).toBeNull();
  });
  it("amplifica em 25% a vantagem mental nas finais de elite", () => {
    const ctx = { isFinal: true, rosterA: [player("A", "mid", 80)], rosterB: [player("B", "mid", 60)] };
    const normal = winProbability(undefined, undefined, 50, 50, 50, 50, ctx);
    const elite = winProbability(undefined, undefined, 50, 50, 50, 50, { ...ctx, isEliteEvent: true });
    expect(elite - normal).toBeCloseTo(0.0112);
  });
});