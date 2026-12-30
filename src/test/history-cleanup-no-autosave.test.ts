import { describe, expect, it } from "vitest";
import {
  archiveCompletedChampions,
  isAutoPlaceholderSplitLabel,
  nextSeasonLabel,
  sanitizeChampionshipSeason,
  stripAutoPlaceholderCareerTitles,
  stripAutoPlaceholderHistoryEntries,
} from "../lib/lol/promotion";
import type { CareerLedger, Championship } from "../lib/lol/types";

describe("Proteção contra salvamento automático e limpeza de 'Próximo Split'", () => {
  it("identifica corretamente rótulos automáticos de 'Próximo Split' sem afetar splits reais", () => {
    expect(isAutoPlaceholderSplitLabel("PRÓXIMO SPLIT")).toBe(true);
    expect(isAutoPlaceholderSplitLabel("Próximo Split (2)")).toBe(true);
    expect(isAutoPlaceholderSplitLabel("Próximo Split (4)")).toBe(true);
    expect(isAutoPlaceholderSplitLabel("Proximo Split (3) (Série B)")).toBe(true);
    expect(isAutoPlaceholderSplitLabel("Edição sem temporada")).toBe(true);

    expect(isAutoPlaceholderSplitLabel("2061 - 2")).toBe(false);
    expect(isAutoPlaceholderSplitLabel("2060 - 1")).toBe(false);
    expect(isAutoPlaceholderSplitLabel("2026 Split 1")).toBe(false);
    expect(isAutoPlaceholderSplitLabel("2026")).toBe(false);
  });

  it("nextSeasonLabel nunca gera 'Próximo Split' e avança formatos 'YYYY - 1' / 'YYYY - 2' corretamente", () => {
    expect(nextSeasonLabel("2060 - 1")).toBe("2060 - 2");
    expect(nextSeasonLabel("2060 - 2")).toBe("2061 - 1");
    expect(nextSeasonLabel("2026 Split 1")).toBe("2026 Split 2");
    expect(nextSeasonLabel("Temporada")).toBe("Temporada (2)");
    expect(nextSeasonLabel("Temporada (2)")).toBe("Temporada (3)");
    expect(nextSeasonLabel(undefined)).toBe("");
    expect(nextSeasonLabel("Próximo Split (4)")).toBe("");

    // Infere a partir do último split real salvo no histórico se o campo season estiver corrompido
    const history = [
      { id: "1", teamName: "Magic Squad", teamTag: "MSQ", splitLabel: "2061 - 2", savedAt: "2026-01-01T00:00:00.000Z" },
      { id: "2", teamName: "Magic Squad", teamTag: "MSQ", splitLabel: "PRÓXIMO SPLIT (4)", savedAt: "2026-01-01T00:00:00.000Z" },
    ];
    expect(nextSeasonLabel("PRÓXIMO SPLIT (4)", history)).toBe("2062 - 1");
    expect(sanitizeChampionshipSeason("PRÓXIMO SPLIT (4)", history)).toBe("2062 - 1");
  });

  it("archiveCompletedChampions não salva campeão automaticamente antes do usuário salvar e limpa entradas 'Próximo Split'", () => {
    const champ: Championship = {
      id: "cblol-1",
      name: "CBLOL",
      game: "lol",
      region: "BR",
      season: "PRÓXIMO SPLIT (4)",
      teams: [
        { id: "t1", name: "Magic Squad", tag: "MSQ", region: "BR" },
        { id: "t2", name: "LOUD", tag: "LLL", region: "BR" },
      ],
      phases: [
        {
          id: "p1",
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
            {
              id: "gf",
              teamAId: "t1",
              teamBId: "t2",
              winnerId: "t1",
              scoreA: 3,
              scoreB: 1,
              bestOf: 5,
              round: 0,
              slot: 0,
              bracketSide: "grand",
            },
          ],
        },
      ],
      history: [
        { id: "h1", teamName: "Magic Squad", teamTag: "MSQ", splitLabel: "2061 - 2", savedAt: "2026-01-01T00:00:00.000Z" },
        { id: "h2", teamName: "Magic Squad", teamTag: "MSQ", splitLabel: "PRÓXIMO SPLIT (4)", savedAt: "2026-01-01T00:00:00.000Z" },
        { id: "h3", teamName: "Ei Nerd Esports", teamTag: "NERD", splitLabel: "PRÓXIMO SPLIT (3)", savedAt: "2026-01-01T00:00:00.000Z" },
        { id: "h4", teamName: "Ei Nerd Esports", teamTag: "NERD", splitLabel: "2060 - 2", savedAt: "2026-01-01T00:00:00.000Z" },
      ],
    };

    const archived = archiveCompletedChampions(champ);
    expect(archived.history?.map((h) => `${h.teamName}:${h.splitLabel}`)).toEqual([
      "Magic Squad:2061 - 2",
      "Ei Nerd Esports:2060 - 2",
    ]);
    expect(archived.season).toBe("2062 - 1");

    // Se o usuário ainda não salvou o split atual, não cria entrada automática
    const unsavedChamp: Championship = { ...champ, history: [], season: undefined };
    const afterReset = archiveCompletedChampions(unsavedChamp);
    expect(afterReset.history).toEqual([]);
  });

  it("stripAutoPlaceholderHistoryEntries e stripAutoPlaceholderCareerTitles removem duplicatas 'Próximo Split' do histórico e Hall da Fama", () => {
    const cleanedHist = stripAutoPlaceholderHistoryEntries([
      { id: "1", teamName: "Magic Squad", teamTag: "MSQ", splitLabel: "2061 - 2", savedAt: "" },
      { id: "2", teamName: "Magic Squad", teamTag: "MSQ", splitLabel: "PRÓXIMO SPLIT (4)", savedAt: "" },
      { id: "3", teamName: "Mercedes-Benz Esports", teamTag: "MBZ", splitLabel: "PRÓXIMO SPLIT (2)", savedAt: "" },
      { id: "4", teamName: "Mercedes-Benz Esports", teamTag: "MBZ", splitLabel: "2060 - 1", savedAt: "" },
    ]);
    expect(cleanedHist.map((h) => h.splitLabel)).toEqual(["2061 - 2", "2060 - 1"]);

    const ledger: CareerLedger = {
      lol: {
        "magic squad": { name: "Magic Squad", region: "CBLOL", points: 200, wins: 30, losses: 10, played: 40, titles: 4 },
        "mercedes-benz esports": { name: "Mercedes-Benz Esports", region: "CBLOL", points: 150, wins: 25, losses: 15, played: 40, titles: 2 },
      },
      titles: [
        { game: "lol", champName: "CBLOL", label: "2061 - 2", teamName: "Magic Squad", at: "2026-01-01" },
        { game: "lol", champName: "CBLOL", label: "PRÓXIMO SPLIT (4)", teamName: "Magic Squad", at: "2026-01-01" },
        { game: "lol", champName: "CBLOL", label: "PRÓXIMO SPLIT (2)", teamName: "Mercedes-Benz Esports", at: "2026-01-01" },
        { game: "lol", champName: "CBLOL", label: "2060 - 1", teamName: "Mercedes-Benz Esports", at: "2026-01-01" },
      ],
      seen: {
        "title:cblol|2061 - 2|magic squad": true,
        "title:cblol|proximo split (4)|magic squad": true,
      },
    };

    const cleanedLedger = stripAutoPlaceholderCareerTitles(ledger);
    expect(cleanedLedger.titles?.map((t) => `${t.teamName}:${t.label}`)).toEqual([
      "Magic Squad:2061 - 2",
      "Mercedes-Benz Esports:2060 - 1",
    ]);
    expect(cleanedLedger.lol?.["magic squad"].titles).toBe(3);
    expect(cleanedLedger.lol?.["mercedes-benz esports"].titles).toBe(1);
    expect(cleanedLedger.seen?.["title:cblol|proximo split (4)|magic squad"]).toBeUndefined();
    expect(cleanedLedger.seen?.["title:cblol|2061 - 2|magic squad"]).toBe(true);
  });
});
