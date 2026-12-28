import { describe, expect, it } from "vitest";
import type { Championship, Player, Team } from "@/lib/lol/types";
import {
  evolveRoster,
  makeCustomPlayer,
  pickStarters,
  retirementChanceForPlayer,
  shouldPlayerRetire,
} from "@/lib/lol/players";
import {
  advanceChampionshipWithGlobalMarket,
  processCompletedSplitOffseason,
} from "@/lib/lol/promotion";
import {
  collectRetiredIgns,
  enforceImportCapOnChampionship,
  GLOBAL_FREE_AGENT_POOL,
  runAutonomousMarket,
  runGlobalTransferWindow,
} from "@/lib/lol/transfers";

function makeStarter(
  ign: string,
  role: Player["role"],
  age: number,
  overall = 85,
  country = "BR",
  sub = false,
): Player {
  const base = makeCustomPlayer({ ign, role, overall, age, country, sub });
  return { ...base, id: `p_${ign.toLowerCase()}_${role}`, custom: false };
}

function makeTeam(id: string, name: string, tag: string, region: string, roster: Player[]): Team {
  return {
    id,
    name,
    tag,
    region,
    game: "lol",
    budget: 2500,
    roster,
  };
}

function makeCompletedChampionship(teams: Team[], season = "2026 Split 1"): Championship {
  return {
    id: "champ-retire-test",
    name: "CBLOL",
    game: "lol",
    region: "CBLOL",
    season,
    teams,
    phases: [
      {
        id: "playoffs",
        name: "Playoffs",
        kind: "bracket",
        config: {
          kind: "bracket",
          slots: 2,
          type: "single",
          defaultBestOf: 5,
          finalBestOf: 5,
          bracketReset: false,
          mode: "auto",
        },
        matches: [
          {
            id: "final-1",
            round: 1,
            roundName: "Grande Final",
            bracketSide: "grand",
            bestOf: 5,
            teamAId: teams[0].id,
            teamBId: teams[1].id,
            winnerId: teams[0].id,
            scoreA: 3,
            scoreB: 1,
          },
        ],
      },
    ],
    updatedAt: Date.now(),
  };
}

describe("Retirement system (aging, compulsory retirement, zero resurrection)", () => {
  it("gives non-zero retirement odds to high-OVR champion veterans (28-32) and 100% compulsory at 33+", () => {
    const superStar = makeStarter("MegaGoat", "mid", 28, 99, "KR");
    // Mesmo craque 99 OVR campeão ainda tem chance real aos 28+ (não zera mais!)
    expect(retirementChanceForPlayer(superStar, 26, { champion: true })).toBe(0);
    expect(retirementChanceForPlayer(superStar, 28, { champion: true })).toBeGreaterThanOrEqual(5);
    expect(retirementChanceForPlayer(superStar, 30, { champion: true })).toBeGreaterThanOrEqual(30);
    expect(retirementChanceForPlayer(superStar, 32, { champion: true })).toBeGreaterThanOrEqual(70);
    expect(retirementChanceForPlayer(superStar, 33, { champion: true })).toBe(100);
    expect(shouldPlayerRetire(superStar, 33, { splitLabel: "Próximo split", champion: true })).toBe(true);
  });

  it("uses nextAge in deterministic seed so repeated splitLabel still rolls independently each birthday", () => {
    const veteran = makeStarter("OldGuard", "top", 27, 82, "BR");
    const retiredAges: number[] = [];
    for (let age = 27; age <= 33; age++) {
      if (shouldPlayerRetire(veteran, age, { splitLabel: "Próximo split" })) {
        retiredAges.push(age);
      }
    }
    expect(retiredAges).toContain(33);
  });

  it("retires 32->33 veterans in evolveRoster and promotes a sub or academy rookie to keep 5 starters", () => {
    const roster: Player[] = [
      makeStarter("OldTop", "top", 32, 92, "BR"),
      makeStarter("YoungTopSub", "top", 19, 76, "BR", true),
      makeStarter("OldMid", "mid", 32, 95, "BR"),
      makeStarter("JgKid", "jungle", 21, 82, "BR"),
      makeStarter("AdcKid", "adc", 20, 83, "BR"),
      makeStarter("SupKid", "support", 22, 81, "BR"),
    ];
    const usedIgns = new Set(roster.map((p) => p.ign.toLowerCase()));
    const res = evolveRoster(roster, {
      splitLabel: "2026 Split 2",
      region: "CBLOL",
      champion: true,
      usedIgns,
    });

    const retiredIgns = res.retired.map((r) => r.player.ign);
    expect(retiredIgns).toContain("OldTop");
    expect(retiredIgns).toContain("OldMid");

    const topRet = res.retired.find((r) => r.player.ign === "OldTop");
    expect(topRet?.replacementKind).toBe("sub");
    expect(topRet?.replacedByIgn).toBe("YoungTopSub");

    const midRet = res.retired.find((r) => r.player.ign === "OldMid");
    expect(midRet?.replacementKind).toBe("rookie");
    expect(midRet?.replacedByIgn).toBeTruthy();

    const starters = pickStarters(res.roster);
    expect(starters).toHaveLength(5);
    expect(starters.some((p) => p.ign === "OldTop" || p.ign === "OldMid")).toBe(false);
    expect(starters.some((p) => p.ign === "YoungTopSub")).toBe(true);
  });

  it("processes aging & retirements on completed split reset (processCompletedSplitOffseason)", () => {
    const t1 = makeTeam("t1", "Alpha", "ALP", "CBLOL", [
      makeStarter("VovôTop", "top", 32, 90, "BR"),
      makeStarter("Jg1", "jungle", 21, 80, "BR"),
      makeStarter("Mid1", "mid", 22, 81, "BR"),
      makeStarter("Adc1", "adc", 20, 82, "BR"),
      makeStarter("Sup1", "support", 23, 79, "BR"),
    ]);
    const t2 = makeTeam("t2", "Beta", "BET", "CBLOL", [
      makeStarter("Top2", "top", 21, 79, "BR"),
      makeStarter("Jg2", "jungle", 22, 78, "BR"),
      makeStarter("Mid2", "mid", 20, 80, "BR"),
      makeStarter("Adc2", "adc", 24, 79, "BR"),
      makeStarter("Sup2", "support", 32, 88, "BR"),
    ]);
    const champ = makeCompletedChampionship([t1, t2], "2026 Split 1");

    const { championship: after, retired, retirementNews } = processCompletedSplitOffseason(champ, [champ]);

    expect(retired.map((r) => r.ign)).toEqual(expect.arrayContaining(["VovôTop", "Sup2"]));
    expect(retirementNews.some((n) => n.kind === "retirement" && n.playerIgn === "VovôTop")).toBe(true);
    expect(after.retiredPlayers?.some((r) => r.ign === "VovôTop")).toBe(true);
    expect(after.season).toBe("2026 Split 2");

    // Demais jogadores envelheceram +1
    const jg1After = after.teams[0].roster?.find((p) => p.ign === "Jg1");
    expect(jg1After?.age).toBe(22);

    // Aposentados não estão mais em nenhum elenco
    const allActiveIgns = after.teams.flatMap((t) => (t.roster ?? []).map((p) => p.ign));
    expect(allActiveIgns).not.toContain("VovôTop");
    expect(allActiveIgns).not.toContain("Sup2");
  });

  it("never resurrects a retired player from GLOBAL_FREE_AGENT_POOL in autonomous market, global window, or import cap", () => {
    // Pega um jogador real que está no GLOBAL_FREE_AGENT_POOL (ex: Rascal ou Teddy)
    const poolPlayer = GLOBAL_FREE_AGENT_POOL[0];
    expect(poolPlayer).toBeTruthy();

    const retiredPoolStar = makeStarter(
      poolPlayer.ign,
      poolPlayer.role,
      32,
      88,
      poolPlayer.country ?? "KR",
    );
    const otherRoles = (["top", "jungle", "mid", "adc", "support"] as const).filter(
      (r) => r !== poolPlayer.role,
    );
    const t1 = makeTeam("t1", "ClubOne", "C1", "LCK", [
      retiredPoolStar,
      ...otherRoles.map((r, i) => makeStarter(`OneP${i}`, r, 21, 78, "KR")),
    ]);
    const t2 = makeTeam("t2", "ClubTwo", "C2", "LCK", [
      makeStarter("WeakSlot", poolPlayer.role, 22, 62, "KR"),
      ...otherRoles.map((r, i) => makeStarter(`TwoP${i}`, r, 21, 78, "KR")),
    ]);

    const champ = makeCompletedChampionship([t1, t2], "2026 Split 1");
    champ.region = "LCK";
    champ.name = "LCK";

    const { next } = advanceChampionshipWithGlobalMarket(champ, undefined, [champ]);
    expect(next).toBeTruthy();

    const retiredSet = collectRetiredIgns([next!], "lol");
    expect(retiredSet.has(poolPlayer.ign.toLowerCase())).toBe(true);

    // 1) Não voltou durante o mercado do próprio advanceChampionshipWithGlobalMarket
    const activeAfterAdvance = next!.teams.flatMap((t) => (t.roster ?? []).map((p) => p.ign.toLowerCase()));
    expect(activeAfterAdvance).not.toContain(poolPlayer.ign.toLowerCase());

    // 2) Não volta em runAutonomousMarket subsequente
    const mkt = runAutonomousMarket({
      championship: next!,
      allChampionships: [next!],
      intensity: "aggressive",
    });
    const activeAfterMkt = mkt.updatedTeams.flatMap((t) => (t.roster ?? []).map((p) => p.ign.toLowerCase()));
    expect(activeAfterMkt).not.toContain(poolPlayer.ign.toLowerCase());

    // 3) Não volta em runGlobalTransferWindow
    const gw = runGlobalTransferWindow({ championships: [next!], game: "lol" });
    const activeAfterGw = gw.updatedChampionships
      .flatMap((c) => c.teams)
      .flatMap((t) => (t.roster ?? []).map((p) => p.ign.toLowerCase()));
    expect(activeAfterGw).not.toContain(poolPlayer.ign.toLowerCase());

    // 4) Não volta em enforceImportCapOnChampionship
    const capped = enforceImportCapOnChampionship(next!, undefined, undefined, retiredSet);
    const activeAfterCap = capped.teams.flatMap((t) => (t.roster ?? []).map((p) => p.ign.toLowerCase()));
    expect(activeAfterCap).not.toContain(poolPlayer.ign.toLowerCase());
  });
});
