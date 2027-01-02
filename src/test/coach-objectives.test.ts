import { describe, expect, it } from "vitest";
import {
  evaluateCoachObjective,
  scoreCoachObjectiveScrimTarget,
} from "../lib/lol/coach-objectives";
import { runChampionshipScrimBlock } from "../lib/lol/scrims";
import type { Championship, Player, PlayerRole, Team } from "../lib/lol/types";

const ROLES: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];

function makeTeam(
  id: string,
  name: string,
  ovr: number,
  opts: { age?: number; joinedAtSplitCount?: number; isPartner?: boolean } = {},
): Team {
  const age = opts.age ?? 22;
  const roster: Player[] = ROLES.map((role, idx) => ({
    id: `${id}-p${idx}`,
    ign: `${id}_${role}`,
    role,
    country: "BR",
    age,
    attrs: {
      mechanics: ovr,
      gameIq: ovr,
      clutch: ovr,
      consistency: ovr,
      aggression: ovr,
      adaptability: ovr,
      intlExperience: ovr,
      mentality: ovr,
    },
  }));
  return {
    id,
    game: "lol",
    name,
    tag: id.toUpperCase().slice(0, 4),
    region: "BR",
    roster,
    manualRoster: true,
    joinedAtSplitCount: opts.joinedAtSplitCount,
    isPartner: opts.isPartner,
  };
}

function makeLeague(teams: Team[], extra: Partial<Championship> = {}): Championship {
  return {
    id: "champ-cblol",
    name: "CBLOL",
    game: "lol",
    region: "BR",
    teams,
    phases: [
      {
        id: "phase-groups",
        name: "Fase de Grupos",
        kind: "groups",
        config: {
          kind: "groups",
          groupCount: 1,
          doubleRoundRobin: false,
          bestOf: 1,
          qualifiersPerGroup: 4,
        },
        groups: [{ id: "g1", name: "Grupo Único", teamIds: teams.map((t) => t.id) }],
        matches: [],
      },
    ],
    splitHistory: [
      { splitLabel: "2026 S1", savedAt: "2026-06-01T00:00:00Z", records: {} },
      { splitLabel: "2026 S2", savedAt: "2026-12-01T00:00:00Z", records: {} },
    ],
    ...extra,
  };
}

describe("coach-objectives", () => {
  it("assigns avoid_last to a newly promoted underdog and steers scrims toward bottom peers", () => {
    const teams = [
      makeTeam("t1", "Alpha", 94),
      makeTeam("t2", "Beta", 90),
      makeTeam("t3", "Gamma", 86),
      makeTeam("t4", "Delta", 82),
      makeTeam("t5", "Epsilon", 78),
      makeTeam("t6", "Zeta", 74),
      makeTeam("t7", "Eta", 70),
      makeTeam("t8", "Novato FC", 66, { joinedAtSplitCount: 2 }),
    ];
    const champ = makeLeague(teams);
    const obj = evaluateCoachObjective({ team: teams[7], championship: champ });

    expect(obj).not.toBeNull();
    expect(obj!.id).toBe("avoid_last");
    expect(obj!.focusAttrs).toEqual(["consistency", "mentality", "adaptability"]);

    const vsLeader = scoreCoachObjectiveScrimTarget({
      objective: obj!,
      inviterOvr: 66,
      candOvr: 94,
      candOvrRankPct: 1 / 8,
    });
    const vsPeer = scoreCoachObjectiveScrimTarget({
      objective: obj!,
      inviterOvr: 66,
      candOvr: 70,
      candOvrRankPct: 7 / 8,
    });
    expect(vsPeer).toBeGreaterThan(vsLeader + 40);
  });

  it("assigns title_defense to the defending champion at the top and targets top contenders", () => {
    const teams = [
      makeTeam("t1", "Campeao Atual", 95),
      makeTeam("t2", "Vice Forte", 91),
      makeTeam("t3", "Contender", 88),
      makeTeam("t4", "Mid A", 82),
      makeTeam("t5", "Mid B", 78),
      makeTeam("t6", "Mid C", 75),
      makeTeam("t7", "Low A", 68),
      makeTeam("t8", "Lanterna", 62),
    ];
    const champ = makeLeague(teams, {
      history: [
        {
          id: "h1",
          teamName: "Campeao Atual",
          teamTag: "T1",
          splitLabel: "2026 S2",
          savedAt: "2026-12-01T00:00:00Z",
        },
      ],
    });
    const obj = evaluateCoachObjective({ team: teams[0], championship: champ });

    expect(obj).not.toBeNull();
    expect(obj!.id).toBe("title_defense");

    const vsContender = scoreCoachObjectiveScrimTarget({
      objective: obj!,
      inviterOvr: 95,
      candOvr: 91,
      candOvrRankPct: 2 / 8,
    });
    const vsLanterna = scoreCoachObjectiveScrimTarget({
      objective: obj!,
      inviterOvr: 95,
      candOvr: 62,
      candOvrRankPct: 1,
    });
    expect(vsContender).toBeGreaterThan(vsLanterna + 30);
  });

  it("assigns rescue_season when a capable team is collapsing in the split", () => {
    const teams = [
      makeTeam("t1", "Leader", 92),
      makeTeam("t2", "Second", 89),
      makeTeam("t3", "Strong Crisis", 86),
      makeTeam("t4", "Fourth", 82),
      makeTeam("t5", "Fifth", 79),
      makeTeam("t6", "Sixth", 75),
      makeTeam("t7", "Seventh", 72),
      makeTeam("t8", "Eighth", 68),
    ];
    const crisisMatches = [
      { id: "m1", teamAId: "t3", teamBId: "t1", winnerId: "t1", bestOf: 1 as const },
      { id: "m2", teamAId: "t3", teamBId: "t2", winnerId: "t2", bestOf: 1 as const },
      { id: "m3", teamAId: "t3", teamBId: "t4", winnerId: "t4", bestOf: 1 as const },
      { id: "m4", teamAId: "t3", teamBId: "t5", winnerId: "t5", bestOf: 1 as const },
      { id: "m5", teamAId: "t3", teamBId: "t6", winnerId: "t6", bestOf: 1 as const },
      { id: "m6", teamAId: "t3", teamBId: "t7", winnerId: "t3", bestOf: 1 as const },
    ];
    const champ = makeLeague(teams);
    champ.phases[0].matches = crisisMatches;

    const obj = evaluateCoachObjective({ team: teams[2], championship: champ });
    expect(obj).not.toBeNull();
    expect(obj!.id).toBe("rescue_season");
    expect(obj!.status).toBe("behind");
    expect(obj!.focusAttrs).toContain("mentality");
  });

  it("assigns mid_table_build to a young rebuilding roster outside the top and bottom", () => {
    const teams = [
      makeTeam("t1", "Top 1", 95, { age: 24 }),
      makeTeam("t2", "Top 2", 92, { age: 24 }),
      makeTeam("t3", "Top 3", 89, { age: 23 }),
      makeTeam("t4", "Top 4", 86, { age: 23 }),
      makeTeam("t5", "Jovens FC", 79, { age: 19 }),
      makeTeam("t6", "Mid B", 77, { age: 24 }),
      makeTeam("t7", "Low A", 70, { age: 24 }),
      makeTeam("t8", "Low B", 64, { age: 24 }),
    ];
    const champ = makeLeague(teams);
    const obj = evaluateCoachObjective({ team: teams[4], championship: champ });

    expect(obj).not.toBeNull();
    expect(obj!.id).toBe("mid_table_build");
  });

  it("recognizes a strong promoted newcomer and does NOT assign avoid_last", () => {
    const teams = [
      makeTeam("t1", "Top 1", 94),
      makeTeam("t2", "Super Novato", 92, { joinedAtSplitCount: 2 }),
      makeTeam("t3", "Mid A", 84),
      makeTeam("t4", "Mid B", 80),
      makeTeam("t5", "Low A", 74),
      makeTeam("t6", "Low B", 68),
    ];
    const champ = makeLeague(teams);
    const obj = evaluateCoachObjective({ team: teams[1], championship: champ });

    expect(obj).not.toBeNull();
    expect(obj!.id).not.toBe("avoid_last");
  });

  it("applies international objectives with intlExperience focus for Worlds and Demacia Cup", () => {
    const teams = [
      makeTeam("t1", "KR Giant", 95),
      makeTeam("t2", "CN Contender", 92),
      makeTeam("t3", "EU Solid", 86),
      makeTeam("t4", "BR Challenger", 82),
      makeTeam("t5", "NA Mid", 78),
      makeTeam("t6", "Underdog A", 68),
      makeTeam("t7", "Underdog B", 64),
      makeTeam("t8", "Underdog C", 60),
    ];
    const worlds = makeLeague(teams, {
      name: "World Championship",
      internationalLevel: "major",
    });

    const fav = evaluateCoachObjective({ team: teams[0], championship: worlds });
    expect(fav).not.toBeNull();
    expect(fav!.id).toBe("title_defense");
    expect(fav!.metrics.isInternational).toBe(true);
    expect(fav!.focusAttrs).toContain("intlExperience");

    const zebra = evaluateCoachObjective({ team: teams[7], championship: worlds });
    expect(zebra).not.toBeNull();
    expect(zebra!.id).toBe("avoid_last");
    expect(zebra!.focusAttrs).toContain("intlExperience");

    const demacia = makeLeague(teams, {
      name: "Demacia Cup",
      internationalLevel: "minor",
    });
    const demaciaLow = evaluateCoachObjective({ team: teams[7], championship: demacia });
    expect(demaciaLow).not.toBeNull();
    expect(demaciaLow!.label).toBe("Redenção na Demacia Cup");

    let seed = 99;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const intlScrim = runChampionshipScrimBlock({
      championship: worlds,
      division: 1,
      isInternational: true,
      blockLabel: "Fase Suíça R1",
      rng,
    });
    expect(intlScrim.entries.length).toBeGreaterThan(0);
  });

  it("returns null for CS2 championships", () => {
    const teams = [
      makeTeam("t1", "A", 90),
      makeTeam("t2", "B", 85),
      makeTeam("t3", "C", 80),
      makeTeam("t4", "D", 75),
    ];
    expect(
      evaluateCoachObjective({
        team: teams[0],
        championship: makeLeague(teams, { game: "cs2" }),
      }),
    ).toBeNull();
    expect(
      evaluateCoachObjective({
        team: teams[0],
        championship: makeLeague(teams, { game: "cs2", internationalLevel: "major" }),
      }),
    ).toBeNull();
  });

  it("runs scrim block cleanly with coach objectives guiding pairings and drills", () => {
    const teams = [
      makeTeam("t1", "Alpha", 95),
      makeTeam("t2", "Beta", 92),
      makeTeam("t3", "Gamma", 86),
      makeTeam("t4", "Delta", 82),
      makeTeam("t5", "Epsilon", 74),
      makeTeam("t6", "Zeta", 70),
      makeTeam("t7", "Eta", 66),
      makeTeam("t8", "Novato", 64, { joinedAtSplitCount: 2 }),
    ];
    const champ = makeLeague(teams);
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const res = runChampionshipScrimBlock({
      championship: champ,
      division: 1,
      isInternational: false,
      blockLabel: "Pré-rodada 1",
      rng,
    });
    expect(res.entries.length).toBeGreaterThan(0);
    expect(res.championship.scrimLog?.length).toBe(res.entries.length);
  });
});
