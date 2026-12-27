import { describe, expect, it } from "vitest";
import {
  ALL_ATTR_KEYS,
  ATTR_CAP_SAVE_VERSION,
  ATTR_MAX,
  ATTR_MIN,
  applyAttributeGain,
  applyPlayerDeltas,
  applyPlayerDeltasWithApplied,
  convertOvercapAttr,
  evolveRoster,
  migrateLegacyOvercapChampionships,
  migrateLegacyOvercapPlayers,
  playerOverall,
  revertPlayerDeltas,
} from "../lib/lol/players";
import type { Championship, Player, PlayerAttrs } from "../lib/lol/types";

function makePlayer(id: string, ign: string, base: number, age = 20): Player {
  const attrs: Required<PlayerAttrs> = {
    mechanics: base,
    gameIq: base,
    clutch: base,
    consistency: base,
    aggression: base,
    adaptability: base,
    intlExperience: base,
    mentality: base,
  };
  return {
    id,
    ign,
    role: "mid",
    country: "BR",
    age,
    attrs,
  };
}

describe("Freio de evolução e teto 1..99", () => {
  it("aplica a fórmula de freio nos ganhos, mantém perdas inteiras e nunca passa de 99", () => {
    // Abaixo de 69: freio = 1.0 (ganho integral)
    expect(applyAttributeGain(60, 2)).toEqual({ next: 62, applied: 2 });

    // Aos 84: (99 - 84) / 30 = 0.5 -> +1 vira +0.5
    expect(applyAttributeGain(84, 1)).toEqual({ next: 84.5, applied: 0.5 });

    // Perto do teto (96): (99 - 96) / 30 = 0.1 -> +1 vira +0.1 (não some no arredondamento!)
    expect(applyAttributeGain(96, 1)).toEqual({ next: 96.1, applied: 0.1 });

    // Muito perto do teto (98.5): +1 vira +0.02 -> 98.52 (nunca some nem ultrapassa 99)
    expect(applyAttributeGain(98.5, 1)).toEqual({ next: 98.52, applied: 0.02 });

    // No teto (99): ganho é 0
    expect(applyAttributeGain(99, 10)).toEqual({ next: 99, applied: 0 });

    // Perdas passam inteiras (sem freio), com piso em 1
    expect(applyAttributeGain(96, -3)).toEqual({ next: 93, applied: -3 });
    expect(applyAttributeGain(2, -5)).toEqual({ next: 1, applied: -1 });
  });

  it("nenhum atributo nem OVR passa de 99 mesmo após 40 splits de evolução intensa e centenas de partidas", () => {
    let roster: Player[] = [
      makePlayer("p1", "Prodigy", 88, 17),
      makePlayer("p2", "Star", 95, 20),
    ];

    for (let split = 1; split <= 40; split++) {
      // Múltiplas partidas de playoffs/internacional no split
      for (let m = 0; m < 10; m++) {
        roster =
          applyPlayerDeltas(roster, {
            p1: { mechanics: 2, gameIq: 2, clutch: 2, consistency: 2, adaptability: 2, mentality: 2, intlExperience: 2 },
            p2: { mechanics: 2, gameIq: 2, clutch: 2, consistency: 2, adaptability: 2, mentality: 2, intlExperience: 2 },
          }) ?? roster;
      }
      const evo = evolveRoster(roster, {
        splitLabel: `2026-S${split}`,
        champion: true,
        madePlayoffs: true,
        winRate: 0.9,
        leagueCeilingOvr: 99,
        isSurvivalUrgency: true,
        allowRetirement: false,
      });
      roster = evo.roster;

      for (const p of roster) {
        const ovr = playerOverall(p);
        expect(ovr).toBeGreaterThanOrEqual(ATTR_MIN);
        expect(ovr).toBeLessThanOrEqual(ATTR_MAX);
        for (const k of ALL_ATTR_KEYS) {
          const val = p.attrs[k]!;
          expect(val).toBeGreaterThanOrEqual(ATTR_MIN);
          expect(val).toBeLessThanOrEqual(ATTR_MAX);
        }
      }
    }
  });

  it("ganhos pequenos acumulam com até 2 casas decimais e não desaparecem", () => {
    let roster: Player[] = [makePlayer("p_close", "FakerClone", 96, 22)];
    for (let i = 0; i < 10; i++) {
      roster = applyPlayerDeltas(roster, { p_close: { mechanics: 1 } }) ?? roster;
    }
    // Sem casas decimais, 96 + 0.1 teria sido arredondado de volta para 96 dez vezes!
    expect(roster[0].attrs.mechanics).toBeGreaterThan(96.8);
    expect(roster[0].attrs.mechanics).toBeLessThanOrEqual(99);
    // Verifica que tem no máximo 2 casas decimais
    expect(Math.round(roster[0].attrs.mechanics * 100)).toBe(roster[0].attrs.mechanics * 100);
  });

  it("revertPlayerDeltas desfaz exatamente o ganho/perda aplicado, voltando ao valor exato", () => {
    const original: Player[] = [
      makePlayer("p_win", "Winner", 96, 22),
      makePlayer("p_lose", "Loser", 95, 22),
    ];

    const rawDeltas = {
      p_win: { mechanics: 1, clutch: 2, intlExperience: 3 },
      p_lose: { clutch: -1, mentality: -1, adaptability: 1 },
    };

    const { roster: after, applied } = applyPlayerDeltasWithApplied(original, rawDeltas);
    expect(after).toBeDefined();

    // Confirma que o ganho gravado em `applied` foi freado (não é o delta bruto +1/+2/+3)
    expect(applied.p_win?.mechanics).toBe(0.1);
    expect(applied.p_win?.clutch).toBe(0.2);
    expect(applied.p_win?.intlExperience).toBe(0.3);
    // E a perda passou inteira (-1)
    expect(applied.p_lose?.clutch).toBe(-1);
    expect(applied.p_lose?.adaptability).toBe(0.13);

    // Ao desfazer, ambos os jogadores voltam EXATAMENTE aos valores originais
    const restored = revertPlayerDeltas(after, applied);
    expect(restored).toBeDefined();
    for (const k of ALL_ATTR_KEYS) {
      expect(restored![0].attrs[k]).toBe(original[0].attrs[k]);
      expect(restored![1].attrs[k]).toBe(original[1].attrs[k]);
    }
  });

  it("converte saves antigos (> 99) uma única vez, mantendo <= 70 intactos, preservando ordem e histórico", () => {
    const pLow = makePlayer("low", "Rookie", 65, 19);
    const pMid = makePlayer("mid", "MidPro", 120, 22);
    const pGod = makePlayer("god", "Dynasty", 300, 25);

    const legacyHistory = [
      {
        id: "h1",
        splitLabel: "2050 Split 1",
        teamName: "Space",
        teamTag: "SP",
        savedAt: "2050-05-01T00:00:00.000Z",
      },
    ];

    const legacyChamp: Championship = {
      id: "c_legacy",
      name: "CBLOL",
      game: "lol",
      region: "BR",
      teams: [
        {
          id: "t1",
          name: "Space",
          tag: "SP",
          color: "#fff",
          roster: [pLow, pMid, pGod],
        },
      ],
      phases: [],
      history: legacyHistory,
    };

    // 1ª execução: deve converter e marcar attrCapVersion
    const first = migrateLegacyOvercapChampionships([legacyChamp]);
    expect(first.migrated).toBe(true);
    expect(first.converted).toBe(true);
    expect(first.maxAttrFound).toBe(300);

    const convertedRoster = first.championships[0].teams[0].roster!;
    expect(first.championships[0].attrCapVersion).toBe(ATTR_CAP_SAVE_VERSION);
    // <= 70 permanece igual
    expect(convertedRoster[0].attrs.mechanics).toBe(65);
    // Fórmula exata: 70 + 29 * (120 - 70) / (300 - 70) = 70 + 1450/230 = 76.30
    expect(convertedRoster[1].attrs.mechanics).toBe(convertOvercapAttr(120, 300));
    expect(convertedRoster[1].attrs.mechanics).toBe(76.3);
    // Maior do save vira exatamente 99
    expect(convertedRoster[2].attrs.mechanics).toBe(99);
    // Ordem preservada estritamente
    expect(playerOverall(convertedRoster[0])).toBeLessThan(playerOverall(convertedRoster[1]));
    expect(playerOverall(convertedRoster[1])).toBeLessThan(playerOverall(convertedRoster[2]));
    // Histórico intacto
    expect(first.championships[0].history).toEqual(legacyHistory);

    // 2ª execução: NÃO converte novamente!
    const second = migrateLegacyOvercapChampionships(first.championships);
    expect(second.migrated).toBe(false);
    expect(second.converted).toBe(false);
    expect(second.championships[0].teams[0].roster![1].attrs.mechanics).toBe(76.3);

    // Conversão de jogadores do Modo Carreira também respeita a fórmula
    const careerRes = migrateLegacyOvercapPlayers([pLow, pMid, pGod]);
    expect(careerRes.converted).toBe(true);
    expect(careerRes.players[0].attrs.mechanics).toBe(65);
    expect(careerRes.players[1].attrs.mechanics).toBe(76.3);
    expect(careerRes.players[2].attrs.mechanics).toBe(99);
  });
});
