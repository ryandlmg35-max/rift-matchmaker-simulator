import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { StoreProvider, useStore } from "@/lib/lol/store";
import { ensureRoster, stripDerivedRoster } from "@/lib/lol/players";
import type { Championship, Player, Team } from "@/lib/lol/types";

const player: Player = { id: "manual-player", ign: "ManualPlayer", role: "mid", custom: true, attrs: { mechanics: 75, gameIq: 74, clutch: 73 } };
const buyer: Team = { id: "buyer", name: "Buyer", tag: "BUY", roster: [] };
const seller: Team = { id: "seller", name: "Seller", tag: "SELL", roster: [player] };
let store: ReturnType<typeof useStore> | undefined;
function Probe() { store = useStore(); return null; }
function mount() {
  const base: Championship = { id: "manual", name: "Manual League", game: "lol", teams: [buyer, seller], phases: [] };
  localStorage.setItem("lol-esports-sim:v2", JSON.stringify([base, { ...base, id: "cs2", game: "cs2" }]));
  localStorage.setItem("lol-esports-sim:cs2-seeded-v3", "1");
  localStorage.setItem("lol-esports-sim:career-seeded:v1", "1");
  return render(<StoreProvider><Probe /></StoreProvider>);
}
afterEach(() => { cleanup(); localStorage.clear(); store = undefined; });

it("contrata e remove o jogador do vendedor sem alterar CS2", async () => {
  mount();
  await waitFor(() => expect(store?.hydrated).toBe(true));
  act(() => store?.controlTeamRoster("lol", "Buyer", [player], { removePlayerIgnFromOthers: "ManualPlayer" }));
  expect(store?.championships[0].teams[0].roster?.map(p => p.ign)).toEqual(["ManualPlayer"]);
  expect(store?.championships[0].teams[1].roster).toEqual([]);
  expect(store?.championships[1].teams[1].roster?.map(p => p.ign)).toEqual(["ManualPlayer"]);
});

it("preserva a demissão de todo o elenco em vez de recriar jogadores", async () => {
  mount();
  await waitFor(() => expect(store?.hydrated).toBe(true));
  act(() => store?.controlTeamRoster("lol", "Buyer", []));
  const saved = store?.championships[0].teams[0];
  expect(saved?.manualRoster).toBe(true);
  expect(ensureRoster(saved ?? buyer)).toEqual([]);
});

it("mantém titular e reserva na serialização do save", async () => {
  mount();
  await waitFor(() => expect(store?.hydrated).toBe(true));
  act(() => store?.controlTeamRoster("lol", "Buyer", [{ ...player, sub: true }]));
  const saved = stripDerivedRoster(store?.championships[0].teams[0] ?? buyer);
  expect(saved.roster?.[0].sub).toBe(true);
  expect(saved.manualRoster).toBe(true);
});