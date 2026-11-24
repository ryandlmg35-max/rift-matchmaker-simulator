import { afterEach, describe, expect, it, vi } from "vitest";
import { applyExternalUpdatesToChampionships, runAutonomousMarket, runGlobalTransferWindow } from "@/lib/lol/transfers";
import { advanceChampionshipWithGlobalMarket, buildNextSplitChampionship } from "@/lib/lol/promotion";
import type { Championship, GameId, Player, PlayerRole, Team } from "@/lib/lol/types";

const roles: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];
const player = (id: string, role: PlayerRole, ovr: number, sub = false): Player => ({
  id, ign: id, role, sub, contractSplits: 0, custom: true, country: "BR", age: 23,
  attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr, mentality: ovr, intlExperience: ovr },
});
const team = (id: string, ovr: number, budget: number): Team => ({
  id, name: id, tag: id, region: "CBLOL", culture: 70, synergy: 25, budget,
  roster: roles.map(role => player(`${id}-${role}`, role, ovr)),
});
const champ = (id: string, teams: Team[], game: GameId = "lol"): Championship => ({
  id, name: id, game, region: "CBLOL", season: "2026 Split 1", teams, phases: [],
});
function transfer(sub = false, emptyPool = false) {
  vi.spyOn(Math, "random").mockReturnValue(0.1);
  const buyer = champ("BuyerLeague", [team("Buyer", 75, 5000)]);
  const sellerTeam = team("Seller", 70, 650);
  sellerTeam.roster = sellerTeam.roster?.map(p => p.role === "mid" ? player(p.id, p.role, 85) : p);
  if (sub) sellerTeam.roster?.push(player("Reserve", "mid", 72, true));
  const seller = champ("SellerLeague", [sellerTeam]);
  const result = runAutonomousMarket({
    championship: buyer, allChampionships: [buyer, seller],
    freeAgentsPool: emptyPool ? [] : [player("Replacement", "mid", 74)],
  });
  return { buyer, seller, result };
}
afterEach(() => vi.restoreAllMocks());

describe("Mercado global", () => {
  it("transfere um jogador de liga não simulada e atualiza o vendedor", () => {
    const { buyer, seller, result } = transfer();
    expect(result.updatedTeams[0].roster?.some(p => p.ign === "Seller-mid")).toBe(true);
    expect(result.externalUpdates).toHaveLength(1);
    const updated = applyExternalUpdatesToChampionships([buyer, seller], result.externalUpdates)[1];
    expect(updated.teams[0].roster?.some(p => p.ign === "Seller-mid")).toBe(false);
    expect(updated.teams[0].roster?.find(p => p.role === "mid")?.ign).toBe("Replacement");
    expect(updated.phases).toEqual([]);
  });
  it("promove o reserva antes de contratar uma reposição", () => {
    const { result } = transfer(true);
    expect(result.externalUpdates[0].updatedTeam.roster?.find(p => p.ign === "Reserve")?.sub).toBe(false);
    expect(result.remainingFreeAgents.some(p => p.ign === "Replacement")).toBe(true);
  });
  it("repõe pela base quando não há reserva nem agente livre", () => {
    const { result } = transfer(false, true);
    const roster = result.externalUpdates[0].updatedTeam.roster ?? [];
    expect(roster.filter(p => !p.sub)).toHaveLength(5);
    expect(roster.find(p => p.role === "mid")?.age).toBeGreaterThanOrEqual(17);
    expect(roster.find(p => p.role === "mid")?.age).toBeLessThanOrEqual(20);
  });
  it("preserva torneios internacionais e o outro jogo na janela global", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.1);
    const international = { ...champ("Worlds", [team("Intl", 60, 5000)]), isInternational: true };
    const cs2 = champ("CS2League", [team("CS2", 60, 5000)], "cs2");
    const local = champ("Local", [team("LocalTeam", 60, 5000)]);
    const result = runGlobalTransferWindow({ championships: [local, international, cs2], game: "lol" });
    expect(result.totalMoves).toBeGreaterThan(0);
    expect(result.updatedChampionships[1]).toEqual(international);
    expect(result.updatedChampionships[2]).toEqual(cs2);
  });
  it("preserva o contrato de retorno e o ID ao avançar o split", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const c = champ("Local", [team("LocalTeam", 75, 5000)]);
    const next = buildNextSplitChampionship(c);
    expect(next?.season).toBe("2026 Split 2");
    expect(next?.teams).toHaveLength(1);
    const advanced = advanceChampionshipWithGlobalMarket(c);
    expect(advanced.next?.id).toBe(c.id);
    expect(advanced.externalUpdates).toEqual([]);
  });
});