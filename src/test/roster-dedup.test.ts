import { describe, expect, it } from "vitest";
import { deduplicateChampionshipRosters } from "@/lib/lol/store";
import type { Championship, Player, Team } from "@/lib/lol/types";

const player = (id: string, ign = "Shared", sub = false): Player => ({
  id, ign, role: "mid", sub, country: "BR",
  attrs: { mechanics: 75, gameIq: 75, clutch: 75 },
});
const team = (id: string, roster: Player[]): Team => ({ id, name: id, tag: id, region: "CBLOL", roster });
const championship = (teams: Team[]): Championship => ({
  id: "dedup", name: "CBLOL", region: "CBLOL", teams, phases: [],
});

describe("Jogadores únicos nos elencos", () => {
  it("mantém o jogador no destino da transferência mais recente", () => {
    const c = championship([team("A", [player("a")]), team("B", [player("b")])]);
    c.transferHistory = [{ id: "transfer", playerIgn: "Shared", toTeam: "B", role: "mid", kind: "trade", headline: "Transfer", date: "2026-11-14" }];
    const result = deduplicateChampionshipRosters(c);
    expect(result.teams[1].roster?.[0].ign).toBe("Shared");
    expect(result.teams[0].roster?.some(p => p.ign === "Shared")).toBe(false);
    expect(result.teams[0].roster?.filter(p => p.role === "mid" && !p.sub)).toHaveLength(1);
  });

  it("remove duplicata entre as séries A e B e promove o reserva da posição", () => {
    const c = championship([team("A", [player("a")])]);
    c.serieB = { teams: [team("B", [player("b"), player("reserve", "Reserve", true)])], phases: [] };
    const result = deduplicateChampionshipRosters(c);
    expect(result.serieB?.teams[0].roster).toEqual([expect.objectContaining({ ign: "Reserve", sub: false })]);
    expect(result.teams[0].roster?.[0].ign).toBe("Shared");
  });

  it("não modifica campeonato sem jogadores duplicados", () => {
    const c = championship([team("A", [player("a", "One")]), team("B", [player("b", "Two")])]);
    expect(deduplicateChampionshipRosters(c)).toBe(c);
  });
});