import { describe, expect, it } from "vitest";
import {
  computeBallonDorEdition,
  computeBallonDorWorldRanking,
  detectLatestCompletedYear,
  isYearEndFinalChampionship,
  resolveBallonDorHost,
} from "@/lib/lol/ballon-dor";
import type {
  BallonDorEdition,
  BallonDorPlayerNominee,
  CareerLedger,
  Championship,
  Match,
  Player,
  PlayerRole,
  Team,
} from "@/lib/lol/types";

const ROLES: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];

function makePlayer(
  ign: string,
  role: PlayerRole,
  ovr = 84,
  extra: Partial<Player> = {},
): Player {
  return {
    id: `p_${ign.toLowerCase()}_${role}`,
    ign,
    role,
    age: 22,
    country: "BR",
    custom: true,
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
    ...extra,
  };
}

function makeTeam(
  id: string,
  name: string,
  tag: string,
  region: string,
  prefix: string,
  baseOvr = 82,
  overrides: Partial<Record<PlayerRole, { ign?: string; ovr?: number; country?: string }>> = {},
): Team {
  const roster: Player[] = ROLES.map((role) => {
    const ov = overrides[role];
    return makePlayer(
      ov?.ign ?? `${prefix}_${role}`,
      role,
      ov?.ovr ?? baseOvr,
      { country: ov?.country ?? "BR" },
    );
  });
  return {
    id,
    game: "lol",
    name,
    tag,
    region,
    roster,
    manualRoster: true,
  };
}

function makeBracketMatch(params: {
  id: string;
  teamAId: string;
  teamBId: string;
  winnerId: string;
  round?: number;
  bracketSide?: Match["bracketSide"];
  nextMatchId?: string | null;
  mvp?: Match["mvp"];
}): Match {
  return {
    id: params.id,
    teamAId: params.teamAId,
    teamBId: params.teamBId,
    winnerId: params.winnerId,
    scoreA: params.winnerId === params.teamAId ? 3 : 1,
    scoreB: params.winnerId === params.teamBId ? 3 : 1,
    bestOf: 5,
    round: params.round ?? 1,
    bracketSide: params.bracketSide,
    nextMatchId: params.nextMatchId ?? null,
    mvp: params.mvp,
  };
}

function sumVotes(items: Array<{ voteSharePct: number }>): number {
  return items.reduce((acc, x) => acc + x.voteSharePct, 0);
}

describe("Ballon d'Or Engine (LoL)", () => {
  describe("resolveBallonDorHost", () => {
    it("is deterministic and rotates gala cities across consecutive years", () => {
      const h2026a = resolveBallonDorHost("2026");
      const h2026b = resolveBallonDorHost("2026");
      expect(h2026a).toEqual(h2026b);
      expect(h2026a.hostCity.length).toBeGreaterThan(0);
      expect(h2026a.hostCountry.length).toBe(2);

      const seen = new Set<string>();
      for (let y = 2026; y < 2036; y++) {
        seen.add(resolveBallonDorHost(String(y)).hostCity);
      }
      expect(seen.size).toBe(10);
    });
  });

  describe("isYearEndFinalChampionship", () => {
    const baseChamp = (name: string, game: "lol" | "cs2" = "lol"): Championship => ({
      id: `c_${name}`,
      name,
      game,
      season: "2026",
      teams: [],
      phases: [],
    });

    it("returns true ONLY for Copa Intercontinental in LoL", () => {
      expect(isYearEndFinalChampionship(baseChamp("Copa Intercontinental 2026"))).toBe(true);
      expect(isYearEndFinalChampionship(baseChamp("Copa Intercontinental"))).toBe(true);
    });

    it("returns false for Worlds, Major, Demacia Cup, MSI, First Stand, Supercopa, domestic leagues, World Cup, and CS2", () => {
      expect(isYearEndFinalChampionship(baseChamp("Worlds 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("World Championship (Worlds)"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Mundial 2027"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Major 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Demacia Cup 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("First Stand Tournament"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Supercopa Intercontinental"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("MSI 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("CBLOL 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("LCK 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Copa do Mundo de Seleções"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("World Cup 2026"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Worlds 2026", "cs2"))).toBe(false);
      expect(isYearEndFinalChampionship(baseChamp("Copa Intercontinental", "cs2"))).toBe(false);
    });
  });

  describe("detectLatestCompletedYear", () => {
    it("returns null when there is no completed LoL club data", () => {
      expect(detectLatestCompletedYear([], {})).toBeNull();

      const cs2Only: Championship = {
        id: "cs2_major",
        name: "CS2 Major 2028",
        game: "cs2",
        season: "2028",
        teams: [makeTeam("a", "FURIA CS", "FUR", "SA", "CS")],
        phases: [
          {
            id: "ph1",
            name: "Playoffs",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 2,
              type: "single",
              defaultBestOf: 3,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "m1",
                teamAId: "a",
                teamBId: "b",
                winnerId: "a",
              }),
            ],
          },
        ],
      };

      const worldCup: Championship = {
        id: "wc",
        name: "Copa do Mundo de Seleções 2029",
        game: "lol",
        season: "2029",
        teams: [],
        phases: [],
        history: [
          {
            id: "h1",
            teamName: "Seleção Brasileira",
            teamTag: "BRA",
            splitLabel: "2029",
            savedAt: "2029-12-01",
          },
        ],
      };

      expect(
        detectLatestCompletedYear([cs2Only, worldCup], {
          titles: [
            {
              champName: "CS2 Major",
              label: "2030",
              teamName: "NAVI",
              at: "2030-11-01",
              game: "cs2",
            },
            {
              champName: "Copa do Mundo de Seleções",
              label: "2031",
              teamName: "Seleção Coreana",
              at: "2031-11-01",
              game: "lol",
            },
          ],
        }),
      ).toBeNull();
    });

    it("detects the highest completed year across LoL championships and career titles", () => {
      const lck: Championship = {
        id: "lck",
        name: "LCK",
        game: "lol",
        region: "LCK",
        season: "2027 Split 2",
        teams: [],
        phases: [],
        history: [
          {
            id: "h1",
            teamName: "Nova Star",
            teamTag: "NVS",
            splitLabel: "2027 Split 1",
            savedAt: "2027-04-10",
          },
        ],
      };
      const career: CareerLedger = {
        titles: [
          {
            champName: "Worlds",
            label: "2028",
            teamName: "Solaris",
            at: "2028-11-02",
            game: "lol",
          },
        ],
      };
      expect(detectLatestCompletedYear([lck], career)).toBe("2028");
    });
  });

  describe("computeBallonDorEdition — full awards, fairness, era-independence & determinism", () => {
    function buildSeasonFixture(year = "2026", ovrScale = 1, ovrOffset = 0) {
      const s = (v: number) => Math.round(v * ovrScale + ovrOffset);

      // CBLOL champion (wins CBLOL Split 1, Split 2, MSI, Worlds -> Golden Road!)
      const brClub = makeTeam("br1", "Estrela do Sul", "EDS", "CBLOL", "BR1", s(84), {
        support: { ign: "Solis", ovr: s(88), country: "BR" },
        mid: { ign: "Bravus", ovr: s(85), country: "BR" },
      });
      const brRival = makeTeam("br2", "Cerrado Five", "C5", "CBLOL", "BR2", s(79));

      // LCK powerhouse without international titles this year
      const krClub = makeTeam("kr1", "Han River Kings", "HRK", "LCK", "KR1", s(87), {
        mid: { ign: "Kuroha", ovr: s(89), country: "KR" },
      });
      const krRival = makeTeam("kr2", "Busan Vanguard", "BVG", "LCK", "KR2", s(82));

      // LPL & LEC clubs
      const cnClub = makeTeam("cn1", "Jade Dynasty", "JDY", "LPL", "CN1", s(85));
      const euClub = makeTeam("eu1", "Nordic Crown", "NCR", "LEC", "EU1", s(83));

      const cblol: Championship = {
        id: "cblol",
        name: "CBLOL",
        game: "lol",
        region: "CBLOL",
        season: `${year} Split 2`,
        teams: [brClub, brRival],
        history: [
          {
            id: "cblol_s1",
            teamName: brClub.name,
            teamTag: brClub.tag,
            splitLabel: `${year} Split 1`,
            savedAt: `${year}-04-15`,
          },
        ],
        phases: [
          {
            id: "cblol_po",
            name: "Playoffs",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 2,
              type: "single",
              defaultBestOf: 5,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "cblol_final",
                teamAId: brClub.id,
                teamBId: brRival.id,
                winnerId: brClub.id,
                bracketSide: "grand",
                mvp: {
                  playerName: "Solis",
                  role: "support",
                  teamId: brClub.id,
                  kda: "2/1/19",
                  rating: 9.6,
                },
              }),
            ],
          },
        ],
      };

      const lck: Championship = {
        id: "lck",
        name: "LCK",
        game: "lol",
        region: "LCK",
        season: `${year} Split 2`,
        teams: [krClub, krRival],
        phases: [
          {
            id: "lck_po",
            name: "Playoffs",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 2,
              type: "single",
              defaultBestOf: 5,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "lck_final",
                teamAId: krClub.id,
                teamBId: krRival.id,
                winnerId: krClub.id,
                bracketSide: "grand",
                mvp: {
                  playerName: "Kuroha",
                  role: "mid",
                  teamId: krClub.id,
                  kda: "9/1/7",
                  rating: 9.4,
                },
              }),
            ],
          },
        ],
      };

      const msi: Championship = {
        id: "msi",
        name: `MSI ${year}`,
        game: "lol",
        season: year,
        internationalLevel: "major",
        teams: [brClub, krClub, cnClub, euClub],
        phases: [
          {
            id: "msi_po",
            name: "Playoffs",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 4,
              type: "single",
              defaultBestOf: 5,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "msi_sf1",
                teamAId: brClub.id,
                teamBId: euClub.id,
                winnerId: brClub.id,
                round: 1,
                nextMatchId: "msi_gf",
                mvp: {
                  playerName: "Bravus",
                  role: "mid",
                  teamId: brClub.id,
                  kda: "8/2/6",
                  rating: 9.1,
                },
              }),
              makeBracketMatch({
                id: "msi_sf2",
                teamAId: krClub.id,
                teamBId: cnClub.id,
                winnerId: cnClub.id,
                round: 1,
                nextMatchId: "msi_gf",
              }),
              makeBracketMatch({
                id: "msi_gf",
                teamAId: brClub.id,
                teamBId: cnClub.id,
                winnerId: brClub.id,
                round: 2,
                bracketSide: "grand",
                mvp: {
                  playerName: "Solis",
                  role: "support",
                  teamId: brClub.id,
                  kda: "1/0/22",
                  rating: 9.8,
                },
              }),
            ],
          },
        ],
      };

      const worlds: Championship = {
        id: "worlds",
        name: `Worlds ${year}`,
        game: "lol",
        season: year,
        internationalLevel: "major",
        teams: [brClub, krClub, cnClub, euClub],
        phases: [
          {
            id: "w_po",
            name: "Knockout Stage",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 4,
              type: "single",
              defaultBestOf: 5,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "w_sf1",
                teamAId: brClub.id,
                teamBId: cnClub.id,
                winnerId: brClub.id,
                round: 1,
                nextMatchId: "w_gf",
                mvp: {
                  playerName: "Solis",
                  role: "support",
                  teamId: brClub.id,
                  kda: "3/1/18",
                  rating: 9.5,
                },
              }),
              makeBracketMatch({
                id: "w_sf2",
                teamAId: krClub.id,
                teamBId: euClub.id,
                winnerId: krClub.id,
                round: 1,
                nextMatchId: "w_gf",
                mvp: {
                  playerName: "Kuroha",
                  role: "mid",
                  teamId: krClub.id,
                  kda: "11/2/5",
                  rating: 9.4,
                },
              }),
              makeBracketMatch({
                id: "w_gf",
                teamAId: brClub.id,
                teamBId: krClub.id,
                winnerId: brClub.id,
                round: 2,
                bracketSide: "grand",
                mvp: {
                  playerName: "Solis",
                  role: "support",
                  teamId: brClub.id,
                  kda: "2/0/24",
                  rating: 9.9,
                },
              }),
            ],
          },
        ],
      };

      return {
        championships: [cblol, lck, msi, worlds],
        career: {} as CareerLedger,
        brClub,
        krClub,
      };
    }

    it("computes all 4 award categories cleanly with voteSharePct summing to 100 and 100% regional + role fairness", () => {
      const { championships, career } = buildSeasonFixture("2026");
      const edition = computeBallonDorEdition({
        year: "2026",
        championships,
        career,
      });

      expect(edition).not.toBeNull();
      const ed = edition!;
      expect(ed.year).toBe("2026");
      expect(ed.game).toBe("lol");
      expect(ed.hostCity).toBe(resolveBallonDorHost("2026").hostCity);

      // 1. Best League: CBLOL wins Worlds + MSI -> beats LCK/LPL/LEC with zero regional bias!
      expect(ed.bestLeague.winner.region).toBe("CBLOL");
      expect(ed.bestLeague.winner.stats.worldsTitle).toBe(true);
      expect(ed.bestLeague.winner.stats.msiTitle).toBe(true);
      expect(sumVotes(ed.bestLeague.nominees)).toBe(100);
      expect(ed.bestLeague.winner.highlight).toContain("2026");

      // 2. Best Team: Estrela do Sul (Golden Road) wins cleanly
      expect(ed.bestTeam.winner.teamName).toBe("Estrela do Sul");
      expect(ed.bestTeam.winner.stats.goldenRoad).toBe(true);
      expect(ed.bestTeam.winner.stats.worldsTitles).toBe(1);
      expect(ed.bestTeam.winner.stats.msiTitles).toBe(1);
      expect(ed.bestTeam.winner.stats.domesticTitles).toBe(2);
      expect(ed.bestTeam.nominees.length).toBeLessThanOrEqual(4);
      expect(sumVotes(ed.bestTeam.nominees)).toBe(100);

      // 3. Best by Role (all 5 roles, top 3 each, votes sum to 100, winner has speech)
      for (const role of ROLES) {
        const cat = ed.bestByRole[role];
        expect(cat).toBeDefined();
        expect(cat.nominees.length).toBeGreaterThanOrEqual(1);
        expect(cat.nominees.length).toBeLessThanOrEqual(3);
        expect(cat.winner).toEqual(cat.nominees[0]);
        expect(cat.winner.role).toBe(role);
        expect(cat.winner.speech).toBeTruthy();
        expect(sumVotes(cat.nominees)).toBe(100);
      }

      // 4. World Best Player (Bola de Ouro): Support "Solis" wins fair and square!
      expect(ed.worldBestPlayer.nominees.length).toBe(5);
      expect(ed.worldBestPlayer.winner.ign).toBe("Solis");
      expect(ed.worldBestPlayer.winner.role).toBe("support");
      expect(ed.worldBestPlayer.winner.stats.goldenRoad).toBe(true);
      expect(ed.worldBestPlayer.winner.stats.intlMvps).toBe(3);
      expect(ed.worldBestPlayer.winner.speech).toContain("Estrela do Sul");
      expect(ed.worldBestPlayer.winner.speech).toContain("primeira Bola de Ouro");
      expect(sumVotes(ed.worldBestPlayer.nominees)).toBe(100);
    });

    it("is 100% era-independent (works identically in 2057 with OVR 250+)", () => {
      const ed2026 = computeBallonDorEdition({
        year: "2026",
        ...buildSeasonFixture("2026", 1, 0),
      })!;

      // Shift all OVRs into 2057-era (~250-275)
      const ed2057 = computeBallonDorEdition({
        year: "2057",
        ...buildSeasonFixture("2057", 1, 175),
      })!;

      expect(ed2057.worldBestPlayer.winner.ign).toBe("Solis");
      expect(ed2057.worldBestPlayer.winner.overall).toBeGreaterThanOrEqual(250);
      expect(ed2057.bestTeam.winner.teamName).toBe("Estrela do Sul");
      expect(ed2057.bestLeague.winner.region).toBe("CBLOL");
      expect(sumVotes(ed2057.worldBestPlayer.nominees)).toBe(100);

      // Because z-score normalization is shift-invariant, the score of the winner must match 2026!
      expect(ed2057.worldBestPlayer.winner.score).toBeCloseTo(
        ed2026.worldBestPlayer.winner.score,
        1,
      );
    });

    it("is strictly deterministic and reflects prior Ballon d'Or count in repeat winner speech", () => {
      const fixture = buildSeasonFixture("2027");
      const firstRun = computeBallonDorEdition({
        year: "2027",
        championships: fixture.championships,
        career: fixture.career,
      });
      const secondRun = computeBallonDorEdition({
        year: "2027",
        championships: fixture.championships,
        career: fixture.career,
      });
      expect(firstRun).toEqual(secondRun);

      // Pass 2026 edition where Solis also won -> 2027 speech celebrates 2nd Ballon d'Or
      const prev2026 = computeBallonDorEdition({
        year: "2026",
        ...buildSeasonFixture("2026"),
      })!;
      const repeat2027 = computeBallonDorEdition({
        year: "2027",
        championships: fixture.championships,
        career: fixture.career,
        existingHistory: [prev2026],
      })!;
      expect(repeat2027.worldBestPlayer.winner.speech).toMatch(
        /bicampeão|segunda Bola de Ouro/i,
      );
    });

    it("treats all regions symmetrically (LCP winning Worlds beats LCK/LPL without titles)", () => {
      const lcpTeam = makeTeam("lcp1", "Pacific Wave", "PWV", "LCP", "LCP1", 84, {
        top: { ign: "Kaiyo", ovr: 87, country: "TW" },
      });
      const lckTeam = makeTeam("lck1", "Seoul Titans", "STT", "LCK", "LCK1", 88);
      const lplTeam = makeTeam("lpl1", "Dragon Peak", "DPK", "LPL", "LPL1", 87);

      const worlds: Championship = {
        id: "w_lcp",
        name: "Worlds 2026",
        game: "lol",
        season: "2026",
        internationalLevel: "major",
        teams: [lcpTeam, lckTeam, lplTeam],
        phases: [
          {
            id: "po",
            name: "Playoffs",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 4,
              type: "single",
              defaultBestOf: 5,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "sf",
                teamAId: lcpTeam.id,
                teamBId: lplTeam.id,
                winnerId: lcpTeam.id,
                round: 1,
                nextMatchId: "gf",
                mvp: {
                  playerName: "Kaiyo",
                  role: "top",
                  teamId: lcpTeam.id,
                  kda: "6/1/8",
                  rating: 9.5,
                },
              }),
              makeBracketMatch({
                id: "gf",
                teamAId: lcpTeam.id,
                teamBId: lckTeam.id,
                winnerId: lcpTeam.id,
                round: 2,
                bracketSide: "grand",
                mvp: {
                  playerName: "Kaiyo",
                  role: "top",
                  teamId: lcpTeam.id,
                  kda: "8/0/7",
                  rating: 9.7,
                },
              }),
            ],
          },
        ],
      };

      const ed = computeBallonDorEdition({
        year: "2026",
        championships: [worlds],
        career: {},
      })!;

      expect(ed.bestLeague.winner.region).toBe("LCP");
      expect(ed.bestTeam.winner.teamName).toBe("Pacific Wave");
      expect(ed.worldBestPlayer.winner.ign).toBe("Kaiyo");
      expect(ed.worldBestPlayer.winner.role).toBe("top");
    });

    it("strictly ignores CS2 championships and World Cup national teams", () => {
      const lolTeamA = makeTeam("la", "Aurora Rift", "AUR", "LEC", "LA", 82);
      const lolTeamB = makeTeam("lb", "Valkyrie Five", "VLK", "LCS", "LB", 80);

      const lolChamp: Championship = {
        id: "lol_worlds",
        name: "Worlds 2026",
        game: "lol",
        season: "2026",
        internationalLevel: "major",
        teams: [lolTeamA, lolTeamB],
        phases: [
          {
            id: "po",
            name: "Playoffs",
            kind: "bracket",
            config: {
              kind: "bracket",
              slots: 2,
              type: "single",
              defaultBestOf: 5,
              finalBestOf: 5,
              bracketReset: false,
            },
            matches: [
              makeBracketMatch({
                id: "f1",
                teamAId: lolTeamA.id,
                teamBId: lolTeamB.id,
                winnerId: lolTeamA.id,
                bracketSide: "grand",
                mvp: {
                  playerName: "LA_adc",
                  role: "adc",
                  teamId: lolTeamA.id,
                  kda: "10/0/6",
                  rating: 9.8,
                },
              }),
            ],
          },
        ],
      };

      const cs2Team = makeTeam("cs1", "CS2 Megastar", "CS2", "EU", "CS", 99, {
        mid: { ign: "ZywOoCS", ovr: 99 },
      });
      cs2Team.game = "cs2";
      const cs2Champ: Championship = {
        id: "cs2_worlds",
        name: "Worlds 2026",
        game: "cs2",
        season: "2026",
        internationalLevel: "major",
        teams: [cs2Team],
        phases: [],
      };

      const worldCupTeam = makeTeam("wc1", "Seleção Brasileira", "BRA", "CBLOL", "WC", 99, {
        mid: { ign: "NacionalStar", ovr: 99 },
      });
      const worldCupChamp: Championship = {
        id: "wc_2026",
        name: "Copa do Mundo de Seleções 2026",
        game: "lol",
        season: "2026",
        internationalLevel: "major",
        teams: [worldCupTeam],
        phases: [],
      };

      // Only CS2 + World Cup -> returns null
      expect(
        computeBallonDorEdition({
          year: "2026",
          championships: [cs2Champ, worldCupChamp],
          career: {},
        }),
      ).toBeNull();

      // Combined with LoL -> neither CS2 nor World Cup leaks into any category
      const ed = computeBallonDorEdition({
        year: "2026",
        championships: [lolChamp, cs2Champ, worldCupChamp],
        career: {
          titles: [
            {
              champName: "Worlds 2026",
              label: "2026",
              teamName: "CS2 Megastar",
              at: "2026-11-01",
              game: "cs2",
            },
            {
              champName: "Copa do Mundo de Seleções",
              label: "2026",
              teamName: "Seleção Brasileira",
              at: "2026-11-01",
              game: "lol",
            },
          ],
        },
      })!;

      expect(ed.bestTeam.nominees.some((t) => t.teamName === "CS2 Megastar")).toBe(false);
      expect(ed.bestTeam.nominees.some((t) => t.teamName === "Seleção Brasileira")).toBe(false);
      expect(ed.worldBestPlayer.nominees.some((p) => p.ign === "ZywOoCS")).toBe(false);
      expect(ed.worldBestPlayer.nominees.some((p) => p.ign === "NacionalStar")).toBe(false);
      expect(ed.bestTeam.winner.teamName).toBe("Aurora Rift");
      expect(ed.worldBestPlayer.winner.ign).toBe("LA_adc");
    });
  });

  describe("computeBallonDorWorldRanking", () => {
    function makeNominee(
      ign: string,
      role: PlayerRole,
      teamName: string,
      overall: number,
      region = "CBLOL",
    ): BallonDorPlayerNominee {
      return {
        ign,
        role,
        teamName,
        teamTag: teamName.slice(0, 3).toUpperCase(),
        region,
        overall,
        score: 200,
        voteSharePct: 20,
        stats: {
          worldsTitles: 1,
          msiTitles: 0,
          intercontinentalTitles: 0,
          minorIntlTitles: 0,
          domesticTitles: 1,
          mvps: 2,
          intlMvps: 1,
          playoffMvps: 1,
          wins: 10,
          losses: 2,
        },
        highlight: "Temporada histórica.",
      };
    }

    function makeEdition(
      year: string,
      topFive: BallonDorPlayerNominee[],
      roleOnlyWinner: BallonDorPlayerNominee,
      game: "lol" | "cs2" = "lol",
    ): BallonDorEdition {
      return {
        id: `ballon-dor-${game}-${year}`,
        year,
        game,
        hostCity: "Paris",
        hostCountry: "FR",
        createdAt: `${year}-12-15T20:00:00.000Z`,
        bestLeague: {
          winner: {
            region: "CBLOL",
            leagueName: "CBLOL",
            score: 100,
            voteSharePct: 100,
            stats: {
              intlTitles: 1,
              worldsTitle: true,
              msiTitle: false,
              intlFinals: 1,
              intlWinRatePct: 75,
              activeTeams: 8,
            },
            highlight: "Melhor liga.",
          },
          nominees: [],
        },
        bestTeam: {
          winner: {
            teamName: topFive[0].teamName,
            score: 200,
            voteSharePct: 100,
            rosterIgns: topFive.map((p) => p.ign),
            stats: {
              worldsTitles: 1,
              msiTitles: 0,
              intercontinentalTitles: 0,
              minorIntlTitles: 0,
              domesticTitles: 1,
              wins: 10,
              losses: 2,
              winRatePct: 83,
            },
            highlight: "Melhor time.",
          },
          nominees: [],
        },
        bestByRole: {
          top: { winner: roleOnlyWinner, nominees: [roleOnlyWinner] },
          jungle: { winner: roleOnlyWinner, nominees: [roleOnlyWinner] },
          mid: { winner: roleOnlyWinner, nominees: [roleOnlyWinner] },
          adc: { winner: roleOnlyWinner, nominees: [roleOnlyWinner] },
          support: { winner: roleOnlyWinner, nominees: [roleOnlyWinner] },
        },
        worldBestPlayer: {
          winner: topFive[0],
          nominees: topFive,
        },
      };
    }

    it("tracks ONLY worldBestPlayer across multi-year LoL editions with exact tiebreakers", () => {
      const roleOnly = makeNominee("RoleOnlyHero", "top", "SomeTeam", 92, "LEC");

      const ed2026 = makeEdition(
        "2026",
        [
          makeNominee("Solis", "support", "Estrela do Sul", 90, "CBLOL"),
          makeNominee("Kuroha", "mid", "Han River", 91, "LCK"),
          makeNominee("Valkyr", "adc", "Nordic Crown", 88, "LEC"),
          makeNominee("Ryuji", "jungle", "Pacific Wave", 87, "LCP"),
          makeNominee("Aegis", "top", "Jade Dynasty", 86, "LPL"),
        ],
        roleOnly,
      );

      const ed2027 = makeEdition(
        "2027",
        [
          makeNominee("Kuroha", "mid", "Seoul Apex", 94, "LCK"),
          makeNominee("Solis", "support", "Estrela do Sul", 92, "CBLOL"),
          makeNominee("Ryuji", "jungle", "Pacific Wave", 89, "LCP"),
          makeNominee("Valkyr", "adc", "Nordic Crown", 88, "LEC"),
          makeNominee("Nova", "mid", "Maple Five", 85, "LCS"),
        ],
        roleOnly,
      );

      const ed2028 = makeEdition(
        "2028",
        [
          makeNominee("solis", "support", "Atlântico FC", 95, "CBLOL"), // case-insensitive dedup + latest team update!
          makeNominee("Valkyr", "adc", "Nordic Crown", 90, "LEC"),
          makeNominee("Kuroha", "mid", "Seoul Apex", 93, "LCK"),
          makeNominee("Nova", "mid", "Maple Five", 87, "LCS"),
          makeNominee("Ryuji", "jungle", "Pacific Wave", 88, "LCP"),
        ],
        roleOnly,
      );

      // CS2 edition must be strictly ignored
      const cs2Ed = makeEdition(
        "2029",
        [makeNominee("CS2Legend", "mid", "CS2 Club", 99, "EU")],
        roleOnly,
        "cs2",
      );

      // Pass out of chronological order to verify latestTeamName still tracks 2028!
      const ranking = computeBallonDorWorldRanking([ed2028, cs2Ed, ed2026, ed2027]);

      // RoleOnlyHero and CS2Legend must NOT appear
      expect(ranking.some((r) => r.ign === "RoleOnlyHero")).toBe(false);
      expect(ranking.some((r) => r.ign === "CS2Legend")).toBe(false);

      // #1: Solis — 2 trophies (2028, 2026), 1 second (2027), 3 top-5, peakOverall 95, latestTeam Atlântico FC
      expect(ranking[0].rank).toBe(1);
      expect(ranking[0].trophies).toBe(2);
      expect(ranking[0].secondPlaces).toBe(1);
      expect(ranking[0].thirdPlaces).toBe(0);
      expect(ranking[0].topFiveFinishes).toBe(3);
      expect(ranking[0].yearsWon).toEqual(["2028", "2026"]);
      expect(ranking[0].podiumYears).toEqual(["2028", "2027", "2026"]);
      expect(ranking[0].peakOverall).toBe(95);
      expect(ranking[0].latestTeamName).toBe("Atlântico FC");

      // #2: Kuroha — 1 trophy (2027), 1 second (2026), 1 third (2028), latestTeam Seoul Apex
      expect(ranking[1].rank).toBe(2);
      expect(ranking[1].ign).toBe("Kuroha");
      expect(ranking[1].trophies).toBe(1);
      expect(ranking[1].secondPlaces).toBe(1);
      expect(ranking[1].thirdPlaces).toBe(1);
      expect(ranking[1].peakOverall).toBe(94);
      expect(ranking[1].latestTeamName).toBe("Seoul Apex");

      // #3: Valkyr (0 trophies, 1 second, 1 third, 3 top-5) beats Ryuji (0 trophies, 0 seconds, 1 third, 3 top-5)
      expect(ranking[2].rank).toBe(3);
      expect(ranking[2].ign).toBe("Valkyr");
      expect(ranking[2].secondPlaces).toBe(1);
      expect(ranking[2].thirdPlaces).toBe(1);

      expect(ranking[3].rank).toBe(4);
      expect(ranking[3].ign).toBe("Ryuji");
      expect(ranking[3].secondPlaces).toBe(0);
      expect(ranking[3].thirdPlaces).toBe(1);

      // #5: Nova (2 top-5 finishes) beats #6 Aegis (1 top-5 finish)
      expect(ranking[4].ign).toBe("Nova");
      expect(ranking[4].topFiveFinishes).toBe(2);
      expect(ranking[5].ign).toBe("Aegis");
      expect(ranking[5].topFiveFinishes).toBe(1);
    });
  });
});
