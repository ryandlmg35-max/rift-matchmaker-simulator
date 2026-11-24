import { describe, expect, it } from "vitest";
import { classifyLoLIntlTournament, computeLoLGoats } from "@/lib/lol/goats";
import { creditMatch } from "@/lib/lol/store";
import type { CareerLedger, CareerTitle, Championship } from "@/lib/lol/types";

const title = (teamName: string, year: number, champName = "Worlds"): CareerTitle => ({
  teamName, champName, label: String(year), at: `${year}-11-01`, game: "lol",
});

describe("LoL GOATs", () => {
  it("excludes domestic leagues and national tournaments", () => {
    for (const name of ["LCK", "CBLOL", "Copa do Mundo de Seleções", "World Cup"]) {
      expect(classifyLoLIntlTournament(name)).toBeNull();
    }
    expect(classifyLoLIntlTournament("Worlds 2026")).toBe("worlds");
    expect(classifyLoLIntlTournament("MSI 2026")).toBe("msi");
  });

  it("requires two distinct years and scores two Worlds titles as 120", () => {
    expect(computeLoLGoats({ titles: [title("T1", 2026), title("T1", 2026, "MSI")] }, []).teamGoats).toHaveLength(0);
    const result = computeLoLGoats({ titles: [title("T1", 2026), title("T1", 2027), title("T1", 2027)] }, []);
    expect(result.teamGoats[0]?.worldsTitles).toBe(2);
    expect(result.teamGoats[0]?.goatScore).toBe(120);
  });

  it("limits rankings to eight teams and ten players", () => {
    const ledger: CareerLedger = {
      titles: Array.from({ length: 12 }, (_, i) => [title(`Team ${i}`, 2026), title(`Team ${i}`, 2027)]).flat(),
      intlPlayers: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`p${i}`, {
        ign: `Player ${i}`, role: "mid", teamName: `Team ${i}`, worldsTitles: 2,
        msiTitles: 0, minorIntlTitles: 0, majorFinals: 0, intlPlayoffs: 0,
        intlMvps: 0, intlPlayoffMvps: 0, years: ["2026", "2027"],
      }])),
    };
    const result = computeLoLGoats(ledger, []);
    expect(result.teamGoats).toHaveLength(8);
    expect(result.playerGoats).toHaveLength(10);
  });

  it("credits an international playoff MVP once and keeps CS2 separate", () => {
    const championship: Championship = {
      id: "worlds", name: "Worlds", season: "2026", game: "lol", internationalLevel: "major",
      teams: [{ id: "a", name: "T1", tag: "T1", region: "LCK" }, { id: "b", name: "G2", tag: "G2", region: "LEC" }], phases: [],
    };
    const match = { id: "final", teamAId: "a", teamBId: "b", mvp: {
      playerName: "Faker", role: "mid" as const, teamId: "a", kda: "8/1/9", rating: 9.5,
    } };
    const once = creditMatch({}, championship, match, "a", true);
    const twice = creditMatch(once, championship, match, "a", true);
    expect(twice.intlPlayers?.faker.intlMvps).toBe(1);
    expect(twice.intlPlayers?.faker.intlPlayoffMvps).toBe(1);
    expect(creditMatch({}, { ...championship, game: "cs2" }, match, "a", true).intlPlayers).toBeUndefined();
  });
});