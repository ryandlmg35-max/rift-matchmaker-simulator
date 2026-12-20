import { describe, expect, it } from "vitest";
import {
  evaluateSquadLifeEvent,
  type SquadLifePlayerInput,
} from "@/lib/lol/gameplay";
import {
  advanceCareerRound,
  createNewManagerCareer,
  migrateGameplayCareerSave,
  resolveCareerSquadEvent,
  type ManagerCareerState,
} from "@/lib/lol/manager-career";

function makePlayer(overrides: Partial<SquadLifePlayerInput> = {}): SquadLifePlayerInput {
  return {
    id: "p1",
    ign: "StarMid",
    role: "mid",
    overall: 82,
    age: 22,
    country: "BR",
    sub: false,
    morale: 75,
    wins: 3,
    losses: 2,
    isImport: false,
    ...overrides,
  };
}

describe("Melhoria #6: Vida do elenco e eventos causais de vestiário", () => {
  it("promessa contratual quebrada (titular prometido no banco) dispara pedido de saída com causa explícita e >=2 reações", () => {
    const roster: SquadLifePlayerInput[] = [
      makePlayer({
        id: "p_promised",
        ign: "PromiseStar",
        sub: true,
        promisedRole: "crucial",
        starterGuarantee: true,
        morale: 62,
      }),
      makePlayer({ id: "p2", ign: "SolidTop", role: "top" }),
    ];

    const ev = evaluateSquadLifeEvent({
      step: 4,
      splitLabel: "2026 Split 1",
      roster,
      teamCulture: 65,
      teamSynergy: 20,
      boardPressure: 30,
      recentLosses: 0,
      existingActiveEvents: [],
      seedKey: "promise-breach",
      enabled: true,
    });

    expect(ev).toBeTruthy();
    expect(ev!.kind).toBe("transfer_request");
    expect(ev!.cause.toLowerCase()).toContain("promessa");
    expect(ev!.choices.length).toBeGreaterThanOrEqual(2);
  });

  it("resolver um evento com escolhas diferentes gera consequências distintas em caixa, moral, titularidade e transferRequested", () => {
    let state = createNewManagerCareer({
      managerName: "Locker Boss",
      managerCountry: "BR",
      managerAge: 31,
      managerStyle: "locker_room",
      mode: "existing",
      existingTeamName: "paiN Gaming",
      existingLeague: "CBLOL",
    });

    // Coloca um jogador com promessa quebrada no banco para disparar evento causal
    const userPlayers = state.players.filter((p) => p.teamId === state.userTeamId);
    const target = userPlayers[0];
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === target.id
          ? {
              ...p,
              sub: true,
              promisedRole: "crucial" as const,
              starterGuarantee: true,
              morale: 48,
            }
          : p,
      ),
    };

    state = advanceCareerRound(state);
    const ev = state.activeSquadEvents?.[0];
    expect(ev).toBeTruthy();
    expect(ev!.kind).toBe("transfer_request");

    const honorChoice = ev!.choices.find((c) => c.id === "honor_and_retain")!;
    const firmChoice = ev!.choices.find((c) => c.id === "firm_contract_stance")!;

    const afterHonor = resolveCareerSquadEvent(state, ev!.id, honorChoice.id);
    const afterFirm = resolveCareerSquadEvent(state, ev!.id, firmChoice.id);

    const pHonor = afterHonor.players.find((p) => p.id === target.id)!;
    const pFirm = afterFirm.players.find((p) => p.id === target.id)!;

    expect(afterHonor.cashK).toBeLessThan(afterFirm.cashK);
    expect(pHonor.morale).toBeGreaterThan(pFirm.morale);
    expect(pHonor.sub).toBe(false);
    expect(pHonor.transferRequested).toBe(false);
    expect(pFirm.transferRequested).toBe(true);
    expect(afterHonor.activeSquadEvents?.length).toBe(0);
    expect(afterHonor.resolvedSquadEvents?.length).toBe(1);
  });

  it("mesma semente produz o mesmo evento e desligar squadLifeEvents bloqueia disparo", () => {
    const baseInput = {
      step: 6,
      splitLabel: "2026 Split 1",
      roster: [
        makePlayer({ id: "p_imp", ign: "SeoulMid", country: "KR", isImport: true, morale: 58 }),
        makePlayer({ id: "p_vet", ign: "OldCap", age: 27, overall: 80 }),
        makePlayer({ id: "p_kid", ign: "NewKid", age: 18, overall: 74 }),
      ],
      teamCulture: 52,
      teamSynergy: 16,
      boardPressure: 60,
      recentLosses: 2,
      existingActiveEvents: [],
      seedKey: "det-squad-life",
    };

    const run1 = evaluateSquadLifeEvent({ ...baseInput, enabled: true });
    const run2 = evaluateSquadLifeEvent({ ...baseInput, enabled: true });
    const disabled = evaluateSquadLifeEvent({ ...baseInput, enabled: false });

    expect(run1).toEqual(run2);
    expect(disabled).toBeNull();
  });

  it("saves antigos migram com activeSquadEvents e resolvedSquadEvents vazios", () => {
    const base = createNewManagerCareer({
      managerName: "Legacy",
      managerCountry: "BR",
      managerAge: 30,
      managerStyle: "tactical",
      mode: "existing",
      existingTeamName: "paiN Gaming",
      existingLeague: "CBLOL",
    });
    const legacy = { ...base } as Partial<ManagerCareerState>;
    delete legacy.activeSquadEvents;
    delete legacy.resolvedSquadEvents;
    const migrated = migrateGameplayCareerSave(legacy as ManagerCareerState);
    expect(migrated.activeSquadEvents).toEqual([]);
    expect(migrated.resolvedSquadEvents).toEqual([]);
  });
});
