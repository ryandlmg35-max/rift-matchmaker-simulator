import { afterEach, expect, it, vi } from "vitest";
import { ensureInternationalHost, pickInternationalHost } from "@/lib/lol/international";
import { winProbability } from "@/lib/lol/momentum";
import { getPlayerBuyout, getPlayerContractSplits, runAutonomousMarket, runMidSplitMarketTick } from "@/lib/lol/transfers";
import type { Championship, Player, Team } from "@/lib/lol/types";

const player = (ign: string, ovr = 75): Player => ({
  id: ign, ign, role: "mid", country: "BR", age: 23, custom: true,
  attrs: { mechanics: ovr, gameIq: ovr, clutch: ovr, mentality: ovr, intlExperience: ovr },
});
const team = (name: string, region: string, p = player(name)): Team => ({
  id: name, name, tag: name, region, budget: 10000, culture: 70, roster: [p],
});
const champ = (name: string, teams: Team[]): Championship => ({
  id: name, name, game: "lol", region: "CBLOL", teams, phases: [],
});
afterEach(() => vi.restoreAllMocks());

it("atribui de 1 a 3 splits deterministicamente e respeita contrato encerrado", () => {
  const p = player("Contract");
  expect(getPlayerContractSplits(p)).toBe(getPlayerContractSplits({ ...p }));
  expect([1, 2, 3]).toContain(getPlayerContractSplits(p));
  expect(getPlayerBuyout({ ...p, contractSplits: 0 }, "CBLOL")).toBe(0);
});
it("calcula multa de dois splits com desconto para reserva", () => {
  const p = { ...player("Buyout"), contractSplits: 2 };
  expect(getPlayerBuyout(p, "CBLOL")).toBe(254);
  expect(getPlayerBuyout({ ...p, sub: true }, "CBLOL")).toBe(114);
});
it("não transfere novamente um jogador já travado na mesma janela", () => {
  vi.spyOn(Math, "random").mockReturnValue(0.1);
  const buyer = champ("BuyerLeague", [team("Buyer", "CBLOL")]);
  const seller = champ("SellerLeague", [team("Seller", "CBLOL", { ...player("Locked", 85), contractSplits: 0 })]);
  const result = runAutonomousMarket({ championship: buyer, allChampionships: [buyer, seller],
    freeAgentsPool: [], lockedIgns: new Set(["locked"]) });
  expect(result.externalUpdates).toEqual([]);
  expect(result.updatedTeams[0].roster?.map(p => p.ign)).toEqual(["Buyer"]);
});
it("preserva titulares sob contrato no meio do split", () => {
  vi.spyOn(Math, "random").mockReturnValue(0.01);
  const buyer = champ("BuyerLeague", [team("Buyer", "CBLOL"), team("Other", "CBLOL")]);
  const seller = champ("SellerLeague", [team("Seller", "CBLOL", { ...player("UnderContract", 85), contractSplits: 1 })]);
  const result = runMidSplitMarketTick({ championship: buyer, allChampionships: [buyer, seller] });
  expect(result.externalUpdates).toEqual([]);
  expect(result.teams.flatMap(t => t.roster ?? []).some(p => p.ign === "UnderContract")).toBe(false);
});
it("atribui sede aos internacionais antigos e preserva sede existente", () => {
  const c = { ...champ("Worlds", []), region: "Internacional", season: "2026" };
  const hosted = ensureInternationalHost(c);
  expect(hosted).toMatchObject(pickInternationalHost("Worlds", "lol", "2026"));
  expect(ensureInternationalHost(hosted)).toBe(hosted);
  expect(ensureInternationalHost(champ("CBLOL", []))).not.toHaveProperty("hostCity");
});
it("mantém probabilidade 50/50 entre times idênticos sem favorecimento por região ou sede", () => {
  const probability = (region: string, hostRegion?: string) => winProbability(undefined, undefined, 50, 50, 50, 50,
    { isIntl: true, game: "lol", teamA: team("A", region), teamB: team("B", "CBLOL"), hostRegion });
  expect(probability("LCK")).toBeCloseTo(0.5);
  expect(probability("LCK", "LCK")).toBeCloseTo(0.5);
});
it("mantém paridade total entre regiões no CS2 sem favorecimento por sede", () => {
  const probability = winProbability(undefined, undefined, 50, 50, 50, 50,
    { isIntl: true, game: "cs2", teamA: team("A", "SA"), teamB: team("B", "EU"), hostRegion: "SA" });
  expect(probability).toBeCloseTo(0.5);
});