import { describe, expect, it } from "vitest";
import {
  advanceBrTier2ToNextSplit,
  collectAllBrazilianOutsideCblolTeams,
  evaluateTier2PromotionComparison,
  evacuateBrazilianGuestsFromLcs,
  getBrTier2TopSix,
  sortBrTier2Standings,
  syncBrTier2WithCblol,
} from "@/lib/lol/br-tier2";
import { generateCblolApplications } from "@/lib/lol/cblol-applicants";
import { playerOverall } from "@/lib/lol/players";
import type { Championship, Match, Team } from "@/lib/lol/types";

function makeTeam(
  id: string,
  name: string,
  tag: string,
  region: string,
  opts?: { guestInLeague?: boolean; originRegion?: string; ovr?: number },
): Team {
  const ovr = opts?.ovr ?? 78;
  return {
    id,
    game: "lol",
    name,
    tag,
    region,
    guestInLeague: opts?.guestInLeague,
    originRegion: opts?.originRegion,
    roster: [
      { id: `${id}-t`, ign: `${tag}Top`, role: "top", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr } },
      { id: `${id}-j`, ign: `${tag}Jg`, role: "jungle", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr } },
      { id: `${id}-m`, ign: `${tag}Mid`, role: "mid", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr } },
      { id: `${id}-a`, ign: `${tag}Adc`, role: "adc", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr } },
      { id: `${id}-s`, ign: `${tag}Sup`, role: "support", country: region === "LCS" ? "US" : "BR", age: 21, attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr } },
    ],
  };
}

function makeLeagueMatches(teamIds: string[], playedCount: number): Match[] {
  const matches: Match[] = [];
  let idx = 0;
  for (let i = 0; i < teamIds.length; i++) {
    for (let j = i + 1; j < teamIds.length; j++) {
      const done = idx < playedCount;
      matches.push({
        id: `m-${idx}`,
        teamAId: teamIds[i],
        teamBId: teamIds[j],
        winnerId: done ? teamIds[i] : null,
        scoreA: done ? 2 : undefined,
        scoreB: done ? 0 : undefined,
        bestOf: 3,
      });
      idx++;
    }
  }
  return matches;
}

describe("Hidden BR Tier 2", () => {
  it("tira convidados BR da LCS e coloca todos os times BR fora do CBLOL no Tier 2 oculto (sem estrangeiros e sem duplicatas)", () => {
    const lcsNatives = Array.from({ length: 8 }, (_, i) =>
      makeTeam(`na-${i}`, `NA Team ${i + 1}`, `NA${i + 1}`, "LCS"),
    );
    const lcsBrGuest = makeTeam("br-guest", "INTZ", "ITZ", "CBLOL", {
      guestInLeague: true,
      originRegion: "BR",
      ovr: 84,
    });
    const lcs: Championship = {
      id: "lcs-1",
      name: "LCS",
      season: "2063 - 1",
      game: "lol",
      region: "LCS",
      teams: [...lcsNatives, lcsBrGuest],
      phases: [
        {
          id: "lcs-p0",
          name: "Fase Regular",
          kind: "groups",
          config: {
            kind: "groups",
            groupCount: 1,
            qualifiersPerGroup: 6,
            bestOf: 3,
            doubleRoundRobin: false,
          },
          groups: [
            {
              id: "g1",
              name: "Temporada Regular",
              teamIds: [...lcsNatives, lcsBrGuest].map((t) => t.id),
            },
          ],
          matches: [],
        },
      ],
    };

    const cblolTeams = [
      makeTeam("cb-1", "LOUD", "LLL", "CBLOL", { ovr: 86 }),
      makeTeam("cb-2", "paiN Gaming", "PNG", "CBLOL", { ovr: 85 }),
      makeTeam("cb-3", "FURIA", "FUR", "CBLOL", { ovr: 83 }),
    ];
    const cblol: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: cblolTeams,
      phases: [
        {
          id: "cb-p0",
          name: "Fase de Grupos",
          kind: "groups",
          config: {
            kind: "groups",
            groupCount: 1,
            qualifiersPerGroup: 2,
            bestOf: 3,
            doubleRoundRobin: false,
          },
          groups: [{ id: "cg1", name: "Grupo Único", teamIds: cblolTeams.map((t) => t.id) }],
          matches: makeLeagueMatches(
            cblolTeams.map((t) => t.id),
            0,
          ),
        },
      ],
    };

    // 1) Evacua convidados BR da LCS preservando roster evoluído
    const ev = evacuateBrazilianGuestsFromLcs([lcs, cblol]);
    const updatedLcs = ev.updatedChampionships.find((c) => c.id === "lcs-1")!;
    expect(updatedLcs.teams).toHaveLength(8);
    expect(updatedLcs.teams.some((t) => t.guestInLeague)).toBe(false);
    expect(ev.evacuatedTeams).toHaveLength(1);
    expect(ev.evacuatedTeams[0].name).toBe("INTZ");
    expect(ev.evacuatedTeams[0].roster![0].attrs.mechanics).toBe(84);
    expect(playerOverall(ev.evacuatedTeams[0].roster![0])).toBeCloseTo(
      playerOverall(lcsBrGuest.roster![0]),
      4,
    );

    // 2) Coleta TODOS os times BR fora do CBLOL (Academy, orgs de outros esports, futebol, clássicos, ex-LCS)
    const collected = collectAllBrazilianOutsideCblolTeams({
      cblolChamp: cblol,
      evacuatedLcsGuests: ev.evacuatedTeams,
      allChampionships: ev.updatedChampionships,
    });
    expect(collected.length).toBeGreaterThanOrEqual(40);

    const names = new Set(collected.map((e) => e.team.name.toLowerCase()));
    // Quem está no CBLOL NÃO entra no Tier 2
    expect(names.has("loud")).toBe(false);
    expect(names.has("pain gaming")).toBe(false);
    expect(names.has("furia")).toBe(false);
    // Times fora do CBLOL (incluindo ex-LCS, Academy, futebol e outros esports) entram!
    expect(names.has("intz")).toBe(true);
    expect(names.has("pain academy")).toBe(true);
    expect(names.has("loud academy")).toBe(true);
    expect(names.has("mibr")).toBe(true);
    expect(names.has("flamengo esports")).toBe(true);
    expect(names.has("corinthians esports")).toBe(true);
    expect(names.has("operation kino")).toBe(true);
    // Estrangeiros legados da blocklist NÃO entram
    expect(names.has("9z globant")).toBe(false);
    expect(names.has("isurus")).toBe(false);
    expect(names.has("leviatan")).toBe(false);
    // Roster evoluído do ex-convidado da LCS foi preservado!
    const intz = collected.find((e) => e.team.name === "INTZ")!;
    expect(intz.team.roster![0].attrs.mechanics).toBe(84);
    expect(playerOverall(intz.team.roster![0])).toBeCloseTo(
      playerOverall(lcsBrGuest.roster![0]),
      4,
    );
    expect(intz.originLabel).toBe("Ex-Convidado LCS");

    // TODOS os times do Tier 2 BR precisam ter logo oficial válida (sem colisões erradas)
    for (const entry of collected) {
      expect(entry.team.logo, `Logo faltando para ${entry.team.name}`).toBeTruthy();
    }
    expect(collected.find((e) => e.team.name === "Uppercut Esports")!.team.logo).toBe(
      "/logos/br/uppercut.png",
    );
    expect(collected.find((e) => e.team.name === "Legacy BR")!.team.logo).toBe(
      "/logos/br/legacy-br.png",
    );
    expect(collected.find((e) => e.team.name === "Black Dragons")!.team.logo).toBe(
      "/logos/br/black-dragons.png",
    );
    expect(collected.find((e) => e.team.name === "Corinthians Esports")!.team.logo).toBe(
      "/logos/br/corinthians.png",
    );
  });

  it("sincroniza rodadas estritamente com o split do CBLOL, evolui elencos na virada e alimenta pedidos sem gerar títulos", () => {
    const cblolTeams = [
      makeTeam("cb-1", "LOUD", "LLL", "CBLOL", { ovr: 86 }),
      makeTeam("cb-2", "paiN Gaming", "PNG", "CBLOL", { ovr: 85 }),
      makeTeam("cb-3", "FURIA", "FUR", "CBLOL", { ovr: 83 }),
      makeTeam("cb-4", "RED Canids", "RED", "CBLOL", { ovr: 81 }),
    ];
    const ids = cblolTeams.map((t) => t.id);

    const cblolMidSplit: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: cblolTeams,
      history: [],
      phases: [
        {
          id: "cb-p0",
          name: "Fase Regular",
          kind: "groups",
          config: {
            kind: "groups",
            groupCount: 1,
            qualifiersPerGroup: 2,
            bestOf: 3,
            doubleRoundRobin: false,
          },
          groups: [{ id: "cg1", name: "Grupo Único", teamIds: ids }],
          // 3 de 6 partidas jogadas = 50% do split -> rodada 9/18 no Tier 2
          matches: makeLeagueMatches(ids, 3),
        },
      ],
    };

    const midTier2 = syncBrTier2WithCblol({ cblolChamp: cblolMidSplit });
    expect(midTier2.currentRound).toBe(9);
    expect(midTier2.recentMatches.length).toBeGreaterThan(0);
    expect(midTier2.recentMatches.length).toBeLessThanOrEqual(40);
    const rankedMid = sortBrTier2Standings(midTier2.teams);
    expect(rankedMid[0].w + rankedMid[0].l).toBeGreaterThan(0);
    // Sem título registrado no CBLOL!
    expect(cblolMidSplit.history).toHaveLength(0);

    // Pedidos de vaga no CBLOL passam a puxar SOMENTE times do Top 6 do Tier 2 BR
    const top6Names = new Set(getBrTier2TopSix(midTier2.teams).map((e) => e.team.name));
    const apps = generateCblolApplications({
      championship: { ...cblolMidSplit, brTier2: midTier2 },
      career: {},
      championships: [{ ...cblolMidSplit, brTier2: midTier2 }],
      splitKey: "s1",
    });
    const tier2Apps = apps.applications.filter((a) =>
      a.originLabel.startsWith("Top 6 Tier 2 BR"),
    );
    expect(tier2Apps.length).toBeGreaterThan(0);
    for (const a of tier2Apps) {
      expect(top6Names.has(a.name)).toBe(true);
    }
    // Nenhum clube fora do Top 6 pode aparecer nos pedidos de br_academy / other_esports
    const outsideTop6Names = new Set(
      sortBrTier2Standings(midTier2.teams)
        .slice(6)
        .map((e) => e.team.name),
    );
    for (const a of apps.applications) {
      if (a.tier === "br_academy" || a.tier === "other_esports") {
        expect(outsideTop6Names.has(a.name)).toBe(false);
      }
    }

    // Virada de split: encerra as 18 rodadas, evolui elencos, salva último split e zera tabela
    const sampleBefore = midTier2.teams.find((e) => e.team.name === "MIBR")!;
    const ovrBefore = playerOverall(sampleBefore.team.roster![0]);

    const nextTier2 = advanceBrTier2ToNextSplit({
      cblolChamp: { ...cblolMidSplit, brTier2: midTier2 },
      nextSplitLabel: "2063 - 2",
    });
    expect(nextTier2.splitLabel).toBe("2063 - 2");
    expect(nextTier2.currentRound).toBe(0);
    expect(nextTier2.recentMatches).toHaveLength(0);
    const sampleAfter = nextTier2.teams.find((e) => e.team.name === "MIBR")!;
    expect(sampleAfter.w).toBe(0);
    expect(sampleAfter.l).toBe(0);
    expect(sampleAfter.splitsPlayed).toBe(1);
    expect(sampleAfter.lastSplitPos).toBeGreaterThanOrEqual(1);
    expect(playerOverall(sampleAfter.team.roster![0])).toBeGreaterThan(ovrBefore);
  });

  it("avalia corretamente Top 6 Tier 2 × time de corte do CBLOL (promote / keep / ineligible)", () => {
    const weakCutoff = makeTeam("cb-weak", "Time Corte CBLOL", "CUT", "CBLOL", { ovr: 72 });
    weakCutoff.budget = 10_000;
    weakCutoff.culture = 50;
    const strongCutoff = makeTeam("cb-strong", "Time Forte CBLOL", "STR", "CBLOL", { ovr: 92 });
    strongCutoff.budget = 45_000;
    strongCutoff.culture = 82;

    const cblol: Championship = {
      id: "cb-eval",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: [weakCutoff, strongCutoff],
      phases: [
        {
          id: "p0",
          name: "Fase Regular",
          kind: "groups",
          config: { kind: "groups", groupCount: 1, qualifiersPerGroup: 1, bestOf: 3, doubleRoundRobin: false },
          groups: [{ id: "g1", name: "Grupo Único", teamIds: [weakCutoff.id, strongCutoff.id] }],
          matches: [
            { id: "m1", teamAId: strongCutoff.id, teamBId: weakCutoff.id, winnerId: strongCutoff.id, scoreA: 2, scoreB: 0, bestOf: 3 },
          ],
        },
      ],
    };

    const strongT2 = makeTeam("t2-1", "MIBR", "MIBR", "CBLOL", { ovr: 86 });
    strongT2.budget = 35_000;
    strongT2.culture = 76;
    const t2Entry = {
      team: strongT2,
      originLabel: "Gigante CS2",
      w: 16,
      l: 2,
      gameW: 33,
      gameL: 8,
      form: ["W", "W", "W", "W", "W"] as ("W" | "L")[],
    };

    // Caso 1: Time do Top 6 claramente superior ao corte fraco -> promote
    const evPromote = evaluateTier2PromotionComparison({
      championship: cblol,
      cblolTeam: weakCutoff,
      tier2Entry: t2Entry,
      tier2RankPos: 1,
    });
    expect(evPromote.eligible).toBe(true);
    expect(evPromote.verdict).toBe("promote");
    expect(evPromote.scoreTier2).toBeGreaterThan(evPromote.scoreCblol);

    // Caso 2: Time do CBLOL bem superior ao desafiante -> keep
    const evKeep = evaluateTier2PromotionComparison({
      championship: cblol,
      cblolTeam: strongCutoff,
      tier2Entry: t2Entry,
      tier2RankPos: 2,
    });
    expect(evKeep.eligible).toBe(true);
    expect(evKeep.verdict).toBe("keep");
    expect(evKeep.scoreCblol).toBeGreaterThan(evKeep.scoreTier2);

    // Caso 3: 7º colocado do Tier 2 -> ineligible
    const evIneligible = evaluateTier2PromotionComparison({
      championship: cblol,
      cblolTeam: weakCutoff,
      tier2Entry: t2Entry,
      tier2RankPos: 7,
    });
    expect(evIneligible.eligible).toBe(false);
    expect(evIneligible.verdict).toBe("ineligible");
  });
});
