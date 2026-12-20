import { describe, expect, it, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import {
  buildStarterLoLChampionship,
  ensureStarterLoLChampionship,
  ONBOARDING_RULES_GUIDE,
} from "@/lib/lol/gameplay";
import { StoreProvider, useStore } from "@/lib/lol/store";
import type { Championship } from "@/lib/lol/types";

describe("Melhoria #8: Primeira experiência guiada (< 2 minutos) sem quebrar SSR ou CS2", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("buildStarterLoLChampionship entrega liga CBLOL pronta com 8 clubes reais, elencos completos e confrontos sorteados", () => {
    const starter = buildStarterLoLChampionship(1700000000000);
    expect(starter.game).toBe("lol");
    expect(starter.region).toBe("CBLOL");
    expect(starter.teams.length).toBe(8);
    expect(starter.teams.every((t) => (t.roster?.length ?? 0) >= 5)).toBe(true);
    expect(starter.phases.length).toBe(2);
    expect(starter.phases[0].matches.length).toBeGreaterThanOrEqual(28);
    expect(ONBOARDING_RULES_GUIDE.length).toBe(3);
  });

  it("ensureStarterLoLChampionship só injeta quando não há liga LoL jogável, respeita feature flag e nunca altera CS2 ou manualRoster", () => {
    const emptyIntlOnly: Championship[] = [
      {
        id: "intl_empty",
        game: "lol",
        name: "MSI 2026",
        season: "2026",
        teams: [],
        phases: [],
        updatedAt: 1,
        isInternational: true,
      },
      {
        id: "cs2_only",
        game: "cs2",
        name: "Major CS2",
        season: "2026",
        teams: [
          { id: "c1", name: "FURIA", tag: "FUR", color: "#000" },
          { id: "c2", name: "MIBR", tag: "MIB", color: "#111" },
        ],
        phases: [],
        updatedAt: 1,
      },
    ];

    const disabled = ensureStarterLoLChampionship(emptyIntlOnly, false);
    expect(disabled.added).toBe(false);
    expect(disabled.championships.length).toBe(2);

    const enabled = ensureStarterLoLChampionship(emptyIntlOnly, true);
    expect(enabled.added).toBe(true);
    expect(enabled.championships.length).toBe(3);
    // CS2 intocado
    expect(enabled.championships.find((c) => c.id === "cs2_only")?.teams.length).toBe(2);

    // Se já existe uma liga LoL com times (inclusive manualRoster), não injeta nada
    const existingManual: Championship[] = [
      {
        id: "custom_lol",
        game: "lol",
        name: "Minha Liga",
        season: "2026",
        teams: [
          { id: "t1", name: "A", tag: "AAA", color: "#fff", manualRoster: true, roster: [] },
          { id: "t2", name: "B", tag: "BBB", color: "#000", roster: [] },
        ],
        phases: [],
        updatedAt: 1,
      },
    ];
    const preserved = ensureStarterLoLChampionship(existingManual, true);
    expect(preserved.added).toBe(false);
    expect(preserved.championships[0].teams[0].manualRoster).toBe(true);
  });

  it("StoreProvider hidrata em armazenamento limpo entregando liga LoL jogável no efeito de montagem", async () => {
    let observedPlayableLoL = 0;
    let observedMatches = 0;

    function Probe() {
      const { championships, hydrated } = useStore();
      if (hydrated) {
        const playable = championships.filter(
          (c) => (c.game ?? "lol") === "lol" && c.teams.length >= 2,
        );
        observedPlayableLoL = playable.length;
        observedMatches = playable[0]?.phases[0]?.matches.length ?? 0;
      }
      return null;
    }

    render(
      <StoreProvider>
        <Probe />
      </StoreProvider>,
    );

    await waitFor(() => {
      expect(observedPlayableLoL).toBeGreaterThanOrEqual(1);
      expect(observedMatches).toBeGreaterThanOrEqual(28);
    });
  });
});
