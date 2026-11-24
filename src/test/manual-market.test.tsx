import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Player, Team } from "@/lib/lol/types";
import { TeamProfileDrawer } from "@/components/lol/team-profile-drawer";
import { getPlayerSalary } from "@/lib/lol/transfers";

const state = vi.hoisted(() => ({ championships: [] as unknown[], career: {} as Record<string, unknown>, controlTeamRoster: vi.fn(), adjustControlledCash: vi.fn() }));
vi.mock("@/lib/lol/store", () => ({ useStore: () => state }));
vi.mock("@/lib/lol/real-rosters", () => ({ REAL_ROSTERS: {} }));

function player(ign: string, ovr: number): Player {
  return { id: ign, ign, role: "mid", country: "BR", custom: true, attrs: {
    mechanics: ovr, gameIq: ovr, clutch: ovr, mentality: ovr, intlExperience: ovr,
    consistency: ovr, aggression: ovr, adaptability: ovr,
  } };
}
function openMarket(buyer: Team, candidate: Player, serieB = false) {
  const championship = { id: "market", name: "CBLOL", game: "lol" as const, region: "CBLOL", phases: [],
    teams: serieB ? [] : [buyer], serieB: serieB ? { teams: [buyer], phases: [] } : undefined };
  state.championships = [championship, { ...championship, id: "seller", serieB: undefined,
    teams: [{ id: "seller", name: "Seller", region: "CBLOL", roster: [candidate] }] }];
  // O usuário controla exclusivamente o clube comprador; o caixa real é o orçamento livre.
  state.career = { controlledClub: { game: "lol", teamName: buyer.name, cash: Math.max(0, (buyer.budget ?? 0) - (buyer.roster ?? []).reduce((sum, p) => sum + getPlayerSalary(p, "CBLOL", undefined, "lol"), 0)),
    sponsorName: "Teste", sponsorPerSplit: 0, offers: [], alerts: [] } };
  render(<TeamProfileDrawer team={buyer} championship={championship} onClose={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: /Elenco \(/ }));
  fireEvent.click(screen.getByRole("button", { name: "Controlar elenco" }));
}
afterEach(() => { cleanup(); state.controlTeamRoster.mockClear(); });

it("contrata candidato acessível preservando os atributos e removendo-o do vendedor", () => {
  const candidate = player("Available", 60);
  openMarket({ id: "buyer", name: "Buyer", tag: "BUY", region: "CBLOL", budget: 1000, roster: [player("Starter", 75)] }, candidate);
  fireEvent.click(screen.getByRole("button", { name: /^Contratar$/ }));
  expect(state.controlTeamRoster).toHaveBeenCalledWith("lol", "Buyer", expect.arrayContaining([
    expect.objectContaining({ ign: "Available", sub: true, attrs: candidate.attrs }),
  ]), { removePlayerIgnFromOthers: "Available" });
});

it("bloqueia contratação customizada quando o salário excede o orçamento livre", () => {
  openMarket({ id: "buyer", name: "Buyer", tag: "BUY", region: "CBLOL", budget: 1, manualRoster: true, roster: [] }, player("Costly", 60));
  fireEvent.click(screen.getByRole("button", { name: "Criar novo" }));
  fireEvent.change(screen.getByPlaceholderText("Nick (IGN)"), { target: { value: "NewPlayer" } });
  fireEvent.click(screen.getByRole("button", { name: "Sem orçamento" }));
  expect(state.controlTeamRoster).not.toHaveBeenCalled();
});

it("veterano titular de OVR 80 recusa a Série B", () => {
  openMarket({ id: "buyer", name: "Buyer", tag: "BUY", region: "CBLOL", budget: 10000, roster: [player("Starter", 80)] }, { ...player("Elite", 80), age: 26 }, true);
  fireEvent.click(screen.getByRole("button", { name: /Todos \(/ }));
  expect(screen.queryByRole("button", { name: /^Contratar$/ })).toBeNull();
  expect(state.controlTeamRoster).not.toHaveBeenCalled();
});

it("bloqueia contratação quando salário cabe mas salário mais multa excede o orçamento", () => {
  const candidate = { ...player("UnderContract", 60), contractSplits: 2 };
  openMarket({ id: "buyer", name: "Buyer", tag: "BUY", region: "CBLOL", budget: 300, roster: [player("Starter", 75)] }, candidate);
  fireEvent.click(screen.getByRole("button", { name: /Todos \(/ }));
  expect(screen.queryByRole("button", { name: /^Contratar$/ })).toBeNull();
  expect(state.controlTeamRoster).not.toHaveBeenCalled();
});