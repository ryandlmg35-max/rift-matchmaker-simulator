import { describe, expect, it } from "vitest";
import {
  appendPlayerTeamHistory,
  deriveRoster,
  isValidClubHistoryName,
  mergePlayerTeamHistory,
  stripDerivedRoster,
} from "@/lib/lol/players";
import { runAutonomousMarket } from "@/lib/lol/transfers";
import type { Championship, Player, Team } from "@/lib/lol/types";

function makePlayer(ign: string, role: Player["role"], ovr: number, extra?: Partial<Player>): Player {
  return {
    id: `p-${ign}`,
    ign,
    role,
    country: "BR",
    age: 21,
    contractSplits: 2,
    attrs: {
      mechanics: ovr,
      gameIq: ovr,
      clutch: ovr,
      consistency: ovr,
      aggression: 70,
      adaptability: ovr,
      intlExperience: 50,
      mentality: ovr,
    },
    ...extra,
  };
}

function makeTeam(id: string, name: string, roster: Player[], budget = 50000): Team {
  return {
    id,
    name,
    tag: name.slice(0, 3).toUpperCase(),
    region: "CBLOL",
    budget,
    roster,
    manualRoster: true,
    players: roster.filter((p) => !p.sub).map((p) => p.ign),
    synergy: 60,
    culture: 70,
  };
}

describe("player teamHistory helpers", () => {
  it("filtra placeholders de mercado e base genérica", () => {
    expect(isValidClubHistoryName("Agente Livre")).toBe(false);
    expect(isValidClubHistoryName("Free Agent")).toBe(false);
    expect(isValidClubHistoryName("Mercado Global")).toBe(false);
    expect(isValidClubHistoryName("Banco / Reserva")).toBe(false);
    expect(isValidClubHistoryName("Academy")).toBe(false);
    expect(isValidClubHistoryName("Mercado (KR)")).toBe(false);
    expect(isValidClubHistoryName("Red Bull Racing BR")).toBe(true);
    expect(isValidClubHistoryName("Academy · PaiN Gaming")).toBe(true);
  });

  it("preserva ordem cronológica, remove duplicatas e lida com saves legados", () => {
    const legacy = makePlayer("Copy", "adc", 85);
    expect(legacy.teamHistory).toBeUndefined();

    const step1 = appendPlayerTeamHistory(legacy, "Club Alpha", "Agente Livre", "Club Beta");
    const step2 = appendPlayerTeamHistory(step1, "club beta", "Club Gamma");
    expect(step2.teamHistory).toEqual(["Club Alpha", "Club Beta", "Club Gamma"]);

    const merged = mergePlayerTeamHistory(
      ["Club Alpha", "Club Beta"],
      ["club beta", "Club Gamma", "Mercado Global"],
    );
    expect(merged).toEqual(["Club Alpha", "Club Beta", "Club Gamma"]);
  });

  it("limita o histórico aos 24 clubes mais recentes sem perder o fim da carreira", () => {
    const clubs = Array.from({ length: 30 }, (_, i) => `Club ${i + 1}`);
    const merged = mergePlayerTeamHistory(clubs);
    expect(merged).toHaveLength(24);
    expect(merged?.[0]).toBe("Club 7");
    expect(merged?.[23]).toBe("Club 30");
  });

  it("stripDerivedRoster não apaga elenco quando player.teamHistory foi preenchido", () => {
    const baseTeam: Team = {
      id: "t-pain",
      name: "PaiN Gaming",
      tag: "PNG",
      region: "CBLOL",
    };
    const derived = deriveRoster(baseTeam);
    expect(derived && derived.length > 0).toBe(true);
    const withHistoryRoster = derived!.map((p, i) =>
      i === 0 ? appendPlayerTeamHistory(p, "LOUD", "PaiN Gaming") : p,
    );
    const teamWithHistory: Team = { ...baseTeam, roster: withHistoryRoster };
    const stripped = stripDerivedRoster(teamWithHistory);
    expect(stripped.roster).toBeDefined();
    expect(stripped.roster?.[0].teamHistory).toEqual(["LOUD", "PaiN Gaming"]);
  });
});

describe("runAutonomousMarket records teamHistory permanently", () => {
  it("mantém origem e destino em transferências mesmo sem depender de transferHistory", () => {
    const benchStar = makePlayer("Copy", "adc", 85, {
      sub: true,
      transferListed: true,
      contractSplits: 0,
    });
    const teamA = makeTeam("t-a", "Red Bull Racing BR", [
      makePlayer("TopA", "top", 84),
      makePlayer("JgA", "jungle", 84),
      makePlayer("MidA", "mid", 84),
      makePlayer("WeakAdc", "adc", 60),
      makePlayer("SupA", "support", 84),
    ], 150000);
    const teamB = makeTeam("t-b", "LOUD", [
      makePlayer("TopB", "top", 78),
      makePlayer("JgB", "jungle", 78),
      makePlayer("MidB", "mid", 78),
      makePlayer("MainAdc", "adc", 86),
      makePlayer("SupB", "support", 78),
      benchStar,
    ], 10000);

    const champ: Championship = {
      id: "c-test",
      name: "CBLOL",
      season: "2063 - 1",
      game: "lol",
      region: "CBLOL",
      teams: [teamA, teamB],
      phases: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      format: "groups",
    } as Championship;

    let checkedMoves = 0;
    let currentChamp = champ;
    for (let round = 0; round < 6; round++) {
      const result = runAutonomousMarket({
        championship: currentChamp,
        allChampionships: [currentChamp],
        freeAgentsPool: [],
        intensity: "aggressive",
      });
      currentChamp = { ...currentChamp, teams: result.updatedTeams };

      for (const n of result.news) {
        if (
          !isValidClubHistoryName(n.fromTeam) ||
          !isValidClubHistoryName(n.toTeam) ||
          n.fromTeam.toLowerCase() === n.toTeam.toLowerCase()
        ) {
          continue;
        }
        const ownerTeam = result.updatedTeams.find((t) =>
          (t.roster ?? []).some((p) => p.ign.toLowerCase() === n.playerIgn.toLowerCase()),
        );
        const moved = ownerTeam?.roster?.find(
          (p) => p.ign.toLowerCase() === n.playerIgn.toLowerCase(),
        );
        if (moved) {
          expect(moved.teamHistory).toContain(n.fromTeam);
          expect(moved.teamHistory).toContain(n.toTeam);
          checkedMoves++;
        }
      }
    }

    expect(checkedMoves).toBeGreaterThan(0);
    expect(currentChamp.teams.length).toBe(2);
  });
});
