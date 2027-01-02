import { describe, expect, it } from "vitest";
import {
  BR_TIER2_EVAL_TOP_N,
  advanceBrTier2ToNextSplit,
  applyTier2PromotionSwap,
  collectAllBrazilianOutsideCblolTeams,
  evaluateTier2PromotionComparison,
  evacuateBrazilianGuestsFromLcs,
  getBrTier2StandingsWithEligibility,
  getBrTier2TopEligible,
  isTier2TeamAffiliatedOrAcademy,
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

    // Pedidos de vaga no CBLOL passam a puxar SOMENTE os 7 independentes elegíveis (sem Academies!)
    expect(BR_TIER2_EVAL_TOP_N).toBe(7);
    const eligibleTop7 = getBrTier2TopEligible(midTier2.teams, cblolMidSplit.teams);
    expect(eligibleTop7).toHaveLength(7);
    const eligibleNames = new Set(eligibleTop7.map((e) => e.team.name));
    for (const e of eligibleTop7) {
      expect(isTier2TeamAffiliatedOrAcademy(e, cblolMidSplit.teams)).toBe(false);
    }

    const apps = generateCblolApplications({
      championship: { ...cblolMidSplit, brTier2: midTier2 },
      career: {},
      championships: [{ ...cblolMidSplit, brTier2: midTier2 }],
      splitKey: "s1",
    });
    // SOMENTE Tier 2 BR (zero empresas, zero megacorps, zero startups, zero Academies!)
    expect(apps.applications).toHaveLength(7);
    for (const a of apps.applications) {
      expect(a.tier).toBe("br_academy");
      expect(a.originLabel.startsWith("Top 7 Tier 2 BR")).toBe(true);
      expect(eligibleNames.has(a.name)).toBe(true);
      expect(
        isTier2TeamAffiliatedOrAcademy(
          { team: makeTeam("chk", a.name, a.tag, "CBLOL"), originLabel: a.originLabel },
          cblolMidSplit.teams,
        ),
      ).toBe(false);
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

    // Caso 3: 8º colocado fora das 7 vagas -> ineligible
    const evIneligible = evaluateTier2PromotionComparison({
      championship: cblol,
      cblolTeam: weakCutoff,
      tier2Entry: t2Entry,
      tier2RankPos: 8,
    });
    expect(evIneligible.eligible).toBe(false);
    expect(evIneligible.verdict).toBe("ineligible");

    // Caso 4: Academy terminando em #1 -> ineligible (vaga desce em cascata!)
    const loudAcad = {
      team: makeTeam("t2-ac", "LOUD Academy", "LLL.A", "CBLOL", { ovr: 90 }),
      originLabel: "CBLOL Academy",
      w: 18,
      l: 0,
      gameW: 36,
      gameL: 2,
      form: ["W", "W", "W", "W", "W"] as ("W" | "L")[],
    };
    const evAcad = evaluateTier2PromotionComparison({
      championship: cblol,
      cblolTeam: weakCutoff,
      tier2Entry: loudAcad,
      tier2RankPos: 1,
    });
    expect(evAcad.eligible).toBe(false);
    expect(evAcad.verdict).toBe("ineligible");
  });

  it("repassa automaticamente a vaga em cascata quando Academies terminam no topo até completar 7 independentes", () => {
    const cblolTeams = [
      makeTeam("cb-1", "LOUD", "LLL", "CBLOL"),
      makeTeam("cb-2", "Fluxo W7M", "FX", "CBLOL"),
      makeTeam("cb-3", "FURIA", "FUR", "CBLOL"),
    ];
    const mk = (id: string, name: string, tag: string, originLabel: string, w: number) => ({
      team: makeTeam(id, name, tag, "CBLOL"),
      originLabel,
      w,
      l: 18 - w,
      gameW: w * 2,
      gameL: (18 - w) * 2,
      form: [] as ("W" | "L")[],
    });

    const table = [
      mk("1", "LOUD Academy", "LLL.A", "CBLOL Academy", 17),       // 1º -> base (pula!)
      mk("2", "Fluxo Academy", "FX.A", "CBLOL Academy", 16),       // 2º -> base (pula!)
      mk("3", "FURIA Academy", "FUR.A", "CBLOL Academy", 15),      // 3º -> base (pula!)
      mk("4", "MIBR", "MIBR", "Gigante CS2", 14),                  // 4º -> Vaga #1
      mk("5", "paiN Academy", "PNG.A", "CBLOL Academy", 13),       // 5º -> base (pula!)
      mk("6", "INTZ", "ITZ", "Org BR Histórica", 12),              // 6º -> Vaga #2
      mk("7", "Rensga Esports", "RNS", "Circuito Desafiante", 11), // 7º -> Vaga #3
      mk("8", "Liberty", "LBR", "Circuito Desafiante", 10),        // 8º -> Vaga #4
      mk("9", "CNB e-Sports Club", "CNB", "Org BR Histórica", 9),  // 9º -> Vaga #5
      mk("10", "Team oNe", "ONE", "Org BR Histórica", 8),          // 10º -> Vaga #6
      mk("11", "Sharks Esports", "SHK", "Org de CS2", 7),          // 11º -> Vaga #7!
      mk("12", "Case Esports", "CSE", "Org de CS2", 6),            // 12º -> fora!
    ];

    const rows = getBrTier2StandingsWithEligibility(table, cblolTeams, 7);
    const eligible = rows.filter((r) => r.isEligible);
    expect(eligible).toHaveLength(7);
    expect(eligible.map((r) => r.entry.team.tag)).toEqual([
      "MIBR",
      "ITZ",
      "RNS",
      "LBR",
      "CNB",
      "ONE",
      "SHK",
    ]);
    // Sharks ficou em 11º na tabela mas herdou a Vaga #7 após 4 Academies!
    const sharksRow = rows.find((r) => r.entry.team.tag === "SHK")!;
    expect(sharksRow.rankPos).toBe(11);
    expect(sharksRow.evalSlot).toBe(7);
    // Case ficou em 12º -> fora!
    expect(rows.find((r) => r.entry.team.tag === "CSE")!.isEligible).toBe(false);
    // LOUD Academy em 1º -> base, inelegível!
    const loudAcadRow = rows.find((r) => r.entry.team.tag === "LLL.A")!;
    expect(loudAcadRow.rankPos).toBe(1);
    expect(loudAcadRow.isAffiliated).toBe(true);
    expect(loudAcadRow.isEligible).toBe(false);
  });

  it("coloca imediatamente o time cortado do CBLOL dentro do Tier 2 BR no lugar do promovido", () => {
    const promoted = makeTeam("t2-mibr", "MIBR", "MIBR", "CBLOL", { ovr: 84 });
    const other = makeTeam("t2-intz", "INTZ", "ITZ", "CBLOL", { ovr: 79 });
    const cutTeam = makeTeam("cb-cut", "RED Canids", "RED", "CBLOL", { ovr: 76 });

    const swapped = applyTier2PromotionSwap({
      brTier2: {
        splitLabel: "2063 - 1",
        totalRounds: 18,
        currentRound: 5,
        teams: [
          { team: promoted, originLabel: "Gigante CS2", w: 5, l: 0, gameW: 10, gameL: 1, form: ["W"] },
          { team: other, originLabel: "Org BR Histórica", w: 2, l: 3, gameW: 5, gameL: 7, form: ["L"] },
        ],
        recentMatches: [
          { id: "rm1", round: 4, teamAId: promoted.id, teamBId: other.id, scoreA: 2, scoreB: 0, winnerId: promoted.id },
        ],
        schedule: [
          { round: 4, teamAId: promoted.id, teamBId: other.id },
          { round: 6, teamAId: promoted.id, teamBId: other.id },
        ],
        updatedAt: 1,
      },
      promotedTeamName: "MIBR",
      outTeam: cutTeam,
    });

    const names = swapped.teams.map((e) => e.team.name);
    expect(names).not.toContain("MIBR");
    expect(names).toContain("RED Canids");
    expect(names).toContain("INTZ");

    const droppedEntry = swapped.teams.find((e) => e.team.name === "RED Canids")!;
    expect(droppedEntry.originLabel).toBe("Corte do CBLOL");
    expect(droppedEntry.team.roster).toHaveLength(5);
    expect(droppedEntry.team.isPartner).toBe(false);
    // Rodada futura (6 > 5) passou para o time cortado!
    const r6 = swapped.schedule.find((s) => s.round === 6);
    expect(r6).toBeTruthy();
    expect([r6!.teamAId, r6!.teamBId]).toContain(cutTeam.id);
    // Rodada antiga com o promovido saiu da agenda/recentes sem deixar referência quebrada
    expect(swapped.recentMatches).toHaveLength(0);
  });

  it("nunca trava no R0 ou R18: avança já na 1ª rodada, reconstrói agenda vazia e reinicia se o split do CBLOL for zerado", () => {
    const cblolTeams = [
      makeTeam("cb-1", "LOUD", "LLL", "CBLOL"),
      makeTeam("cb-2", "paiN Gaming", "PNG", "CBLOL"),
      makeTeam("cb-3", "FURIA", "FUR", "CBLOL"),
      makeTeam("cb-4", "RED Canids", "RED", "CBLOL"),
      makeTeam("cb-5", "Fluxo W7M", "FX", "CBLOL"),
      makeTeam("cb-6", "KaBuM! Esports", "KBM", "CBLOL"),
    ];
    const ids = cblolTeams.map((t) => t.id);

    const makeCblolWithPlayed = (played: number, brTier2?: Championship["brTier2"]): Championship => ({
      id: "cblol-sync",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: cblolTeams,
      brTier2,
      phases: [
        {
          id: "p0",
          name: "Fase Regular",
          kind: "groups",
          config: { kind: "groups", groupCount: 1, qualifiersPerGroup: 4, bestOf: 3, doubleRoundRobin: false },
          groups: [{ id: "g1", name: "Grupo Único", teamIds: ids }],
          matches: makeLeagueMatches(ids, played),
        },
      ],
    });

    // 1) Mesmo apenas 1 partida jogada já faz o Tier 2 sair de R0!
    const t2Start = syncBrTier2WithCblol({ cblolChamp: makeCblolWithPlayed(1) });
    expect(t2Start.currentRound).toBeGreaterThanOrEqual(1);
    expect(t2Start.recentMatches.length).toBeGreaterThan(0);

    // 2) Se a agenda vier vazia de algum save antigo, reconstrói automaticamente e continua rodando
    const t2Broken = { ...t2Start, schedule: [] };
    const t2Healed = syncBrTier2WithCblol({ cblolChamp: makeCblolWithPlayed(10, t2Broken) });
    expect(t2Healed.schedule.length).toBeGreaterThan(0);
    expect(t2Healed.currentRound).toBeGreaterThan(t2Start.currentRound);

    // 3) Se o split do CBLOL for zerado (0 jogos) mantendo o mesmo nome de temporada, o Tier 2 zera e roda de novo!
    const t2Finished = syncBrTier2WithCblol({ cblolChamp: makeCblolWithPlayed(15, t2Healed) });
    expect(t2Finished.currentRound).toBe(18);
    const t2Reset = syncBrTier2WithCblol({ cblolChamp: makeCblolWithPlayed(0, t2Finished) });
    expect(t2Reset.currentRound).toBe(0);
    expect(t2Reset.recentMatches).toHaveLength(0);
    const t2RunningAgain = syncBrTier2WithCblol({ cblolChamp: makeCblolWithPlayed(3, t2Reset) });
    expect(t2RunningAgain.currentRound).toBeGreaterThan(0);
  });
});
