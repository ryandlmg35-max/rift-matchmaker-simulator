import { describe, expect, it } from "vitest";
import {
  buildFairRiotEcosystemReport,
  buildLocalFairRiotDecree,
  enforceFairRiotDecree,
  evaluateTransferBanForSigning,
} from "@/lib/lol/riot-global-rules";
import { makeCustomPlayer } from "@/lib/lol/players";
import type { CareerLedger, Championship, Player, RiotGlobalState } from "@/lib/lol/types";

function makeRoster(roles: Array<"top" | "jungle" | "mid" | "adc" | "support">): Player[] {
  return roles.map((role, idx) =>
    makeCustomPlayer({
      ign: `SpaceP${idx + 1}`,
      role,
      overall: 80,
      age: 21,
      country: "BR",
    }),
  );
}

describe("Justiça e coerência do Conselho Global da Riot", () => {
  it("clube sob embargo com apenas 4 jogadores PODE contratar o 5º titular pela exceção de elenco mínimo", () => {
    const fourPlayers = makeRoster(["top", "jungle", "mid", "adc"]); // falta support
    const riotGlobal: RiotGlobalState = {
      importCap: 2,
      metaMode: "fearless",
      taxMultiplier: 1,
      bannedClubs: { space: "Embargo de Mercado" },
      decrees: [],
    };

    const signMissingRole = evaluateTransferBanForSigning({
      clubName: "Space",
      currentRoster: fourPlayers,
      candidateRole: "support",
      isCandidateFreeAgent: false,
      riotGlobal,
    });
    expect(signMissingRole.allowed).toBe(true);
    expect(signMissingRole.emergencyExemption).toBe(true);
    expect(signMissingRole.exemptionNote).toContain("4/5");

    // Com 5 titulares completos e sem licença explícita, o embargo continua valendo normalmente
    const fivePlayers = makeRoster(["top", "jungle", "mid", "adc", "support"]);
    const blockedExtra = evaluateTransferBanForSigning({
      clubName: "Space",
      currentRoster: fivePlayers,
      candidateRole: "mid",
      isCandidateFreeAgent: false,
      riotGlobal,
    });
    expect(blockedExtra.allowed).toBe(false);
    expect(blockedExtra.reason).toContain("Embargo");
  });

  it("petição de clube banido com 4 jogadores NUNCA resulta em multa de retaliação — sempre revoga o embargo", () => {
    const fourPlayers = makeRoster(["top", "jungle", "mid", "adc"]);
    const champs: Championship[] = [
      {
        id: "c1",
        game: "lol",
        name: "CBLOL 2026",
        season: "Split 1",
        region: "CBLOL",
        teams: [
          {
            id: "t_space",
            name: "Space",
            tag: "SPC",
            color: "#111",
            roster: fourPlayers,
            manualRoster: true,
          },
        ],
        phases: [],
        updatedAt: 1,
      },
    ];
    const currentRules: RiotGlobalState = {
      importCap: 2,
      metaMode: "fearless",
      taxMultiplier: 1,
      bannedClubs: { space: "Embargo de Mercado" },
      decrees: [],
    };
    const career: CareerLedger = {
      lol: {},
      cs2: {},
      seen: {},
      controlledClub: {
        game: "lol",
        teamName: "Space",
        cash: 5000,
        sponsorName: "HyperX",
        sponsorPerSplit: 500,
        offers: [],
        alerts: [],
      },
      riotGlobal: currentRules,
    };

    // Mesmo se a IA tentar retaliar com multa de $2M igual ocorreu no bug:
    const badAiDecree = {
      title: "INDEFERIMENTO E SANÇÃO À SPACE",
      statement: "Space multada em $2.0M por desestabilização de mercado.",
      actionType: "fine_club" as const,
      summaryEffect: "Space multada em $2.0M",
      targetClubName: "Space",
      fineK: 2000,
    };

    const fair = enforceFairRiotDecree({
      decree: badAiDecree,
      currentRules,
      championships: champs,
      career,
      game: "lol",
      userPetition: "vendi jogador e so tenho 4 jogadores, tira a punicao pra eu completar 5",
    });

    expect(fair.actionType).toBe("lift_transfer_ban");
    expect(fair.targetClubName).toBe("Space");
    expect(fair.fineK).toBeUndefined();

    // Relatório enviado à IA agora inclui explicitamente o alerta de elenco 4/5 e rota vaga (SUPPORT)
    const report = buildFairRiotEcosystemReport({
      championships: champs,
      career,
      game: "lol",
    });
    expect(report).toContain("4/5");
    expect(report).toContain("SUPPORT");
  });

  it("petição de clube com 5 jogadores nunca sofre retaliação com multa; modo local também revoga embargo ou estorna multa", () => {
    const fivePlayers = makeRoster(["top", "jungle", "mid", "adc", "support"]);
    const champs: Championship[] = [
      {
        id: "c1",
        game: "lol",
        name: "CBLOL 2026",
        season: "Split 1",
        region: "CBLOL",
        teams: [{ id: "t_space", name: "Space", tag: "SPC", color: "#111", roster: fivePlayers }],
        phases: [],
        updatedAt: 1,
      },
    ];
    const currentRules: RiotGlobalState = {
      importCap: 2,
      metaMode: "normal",
      taxMultiplier: 1,
      bannedClubs: {},
      decrees: [
        {
          id: "d1",
          title: "Multa à Space",
          statement: "Multa.",
          actionType: "fine_club",
          summaryEffect: "Space multada em $2.0M",
          targetClubName: "Space",
          fineK: 2000,
          createdAt: "2026-12-20",
        },
      ],
    };
    const career: CareerLedger = {
      lol: {},
      cs2: {},
      seen: {},
      controlledClub: {
        game: "lol",
        teamName: "Space",
        cash: 3000,
        sponsorName: "HyperX",
        sponsorPerSplit: 500,
        offers: [],
        alerts: [],
      },
      riotGlobal: currentRules,
    };

    // IA tentando retaliar contra petição comum -> bloqueado para status_quo
    const guarded = enforceFairRiotDecree({
      decree: {
        title: "Multa por Reclamar",
        statement: "Multada por peticionar.",
        actionType: "fine_club",
        summaryEffect: "Multa $1.5M",
        targetClubName: "Space",
        fineK: 1500,
      },
      currentRules,
      championships: champs,
      career,
      game: "lol",
      userPetition: "quero pedir revisao das regras da liga",
    });
    expect(guarded.actionType).toBe("status_quo");

    // Fallback local quando usuário pede devolução de multa injusta -> repeal_sanction com estorno
    const localRefund = buildLocalFairRiotDecree({
      currentRules,
      championships: champs,
      career,
      game: "lol",
      userPetition: "essa multa foi injusta, devolve o valor",
    });
    expect(localRefund.actionType).toBe("repeal_sanction");
    expect(localRefund.refundK).toBe(2000);
  });

  it("blocks absurd fines/sanctions for sporting dominance or high winrate while allowing real rule infractions", () => {
    const champs: Championship[] = [
      {
        id: "cblol",
        name: "CBLOL",
        game: "lol",
        region: "CBLOL",
        teams: [
          {
            id: "t-kbm",
            name: "KaBuM! Esports",
            tag: "KBM",
            region: "CBLOL",
            roster: makeRoster(["top", "jungle", "mid", "adc", "support"]),
          },
        ],
        phases: [],
        updatedAt: 1,
      },
    ];
    const currentRules: RiotGlobalState = {
      importCap: 2,
      metaMode: "normal",
      taxMultiplier: 1,
      bannedClubs: {},
      decrees: [],
    };
    const career: CareerLedger = {
      lol: {},
      cs2: {},
      seen: {},
      riotGlobal: currentRules,
    };

    // Relatório do ecossistema não deve mais sinalizar taxa de vitórias alta como anomalia
    const report = buildFairRiotEcosystemReport({
      championships: champs,
      career,
      game: "lol",
    });
    expect(report).not.toMatch(/dominando de forma extrema/i);

    // Se a IA tentar multar por "domínio abusivo" / "86% de vitórias" / "monopólio técnico", é bloqueado!
    const blockedDominance = enforceFairRiotDecree({
      decree: {
        title: "SANÇÃO POR DOMÍNIO ABUSIVO NO CBLOL",
        statement:
          "A KaBuM! Esports apresentou uma taxa de vitórias de 86%, excedendo os limites de equilíbrio competitivo regional. Aplicamos multa financeira para mitigar o impacto do monopólio técnico e incentivar a paridade.",
        actionType: "fine_club",
        summaryEffect: "Multa de 1550k aplicada à KaBuM! Esports por domínio abusivo.",
        targetClubName: "KaBuM! Esports",
        fineK: 1550,
      },
      currentRules,
      championships: champs,
      career,
      game: "lol",
    });
    expect(blockedDominance.actionType).toBe("status_quo");

    // Já uma multa por infração real (excesso de estrangeiros) continua sendo permitida
    const validImportFine = enforceFairRiotDecree({
      decree: {
        title: "Infração ao Limite de Imports",
        statement: "O clube escalou 3 estrangeiros acima do teto de 2 imports titulares.",
        actionType: "fine_club",
        summaryEffect: "Multa por violação do limite de imports",
        targetClubName: "KaBuM! Esports",
        fineK: 800,
      },
      currentRules,
      championships: champs,
      career,
      game: "lol",
    });
    expect(validImportFine.actionType).toBe("fine_club");
  });
});
