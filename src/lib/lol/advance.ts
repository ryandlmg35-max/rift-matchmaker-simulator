import {
  automaticPlayInAdvanceCount,
  fillPendingSlots,
  getQualifiers,
  isPhaseComplete,
  pendingSlotCount,
} from "./generate";
import { isPlayInPhase, phaseTeamIdsInOrder } from "./international";
import type { Match, Phase } from "./types";

export interface PhaseAdvancePlan {
  /**
   * "fill": o classificado ENTRA na vaga reservada da fase alvo — a chave não
   * é refeita (os resultados já jogados continuam). É o caminho do play-in
   * internacional: o play-in e o evento principal rodam em paralelo.
   * "reseed": a fase alvo é semeada de novo com diretos + classificados.
   */
  kind: "fill" | "reseed";
  /** Classificados da fase anterior (na ordem de seeding). */
  qualified: string[];
  /** Times finais da fase alvo (modo "reseed"). */
  teamIds: string[];
  /** Matches da fase alvo (modo "fill"). */
  matches: Match[];
}

/**
 * Decide como os classificados da fase anterior entram na fase alvo.
 *
 * Regras:
 * - BYE não é resultado. A fase principal já vem semeada com os diretos e os
 *   byes são auto-resolvidos; tratar bye como resultado travava o "Puxar
 *   classificados" e o campeão do play-in nunca entrava.
 * - Vaga RESERVADA (pendente) = classificado do play-in: ele preenche a vaga
 *   sem reconstruir a chave.
 * - Sem vaga reservada: a fase alvo é semeada de novo (diretos + classificados).
 */
export function planPhaseAdvance(params: {
  previous: Phase;
  target: Phase;
  /** Ids de todos os times da divisão (filtro dos diretos). */
  divisionTeamIds: Set<string>;
  /** Permite refazer a fase alvo mesmo se já tiver partidas jogadas (após confirmação). */
  force?: boolean;
}): PhaseAdvancePlan | null {
  const { previous, target, divisionTeamIds, force } = params;
  if (!isPhaseComplete(previous)) return null;

  const previousIds = Array.from(
    new Set([
      ...phaseTeamIdsInOrder(previous),
      ...previous.matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((x): x is string => !!x),
      ...(previous.groups ?? []).flatMap((g) => g.teamIds),
    ]),
  );
  const isPlayIn = !!previous.internationalPlayIn || isPlayInPhase(previous);
  // Play-in comum classifica metade automaticamente; Worlds/MSI grava a
  // quantidade calculada pelo formato internacional — e JAMAIS pode classificar 100% dos times.
  const rawLimit =
    previous.advanceCount ??
    (isPlayIn ? automaticPlayInAdvanceCount(previousIds.length) : undefined);
  const limit =
    isPlayIn && previousIds.length >= 2
      ? Math.max(
          1,
          Math.min(
            rawLimit ?? automaticPlayInAdvanceCount(previousIds.length),
            previousIds.length - 1,
          ),
        )
      : rawLimit;
  const qualified = getQualifiers(previous, limit);
  const previousIdSet = new Set(previousIds);
  const qualifiedSet = new Set(qualified);
  const eliminatedInPrevious = new Set(previousIds.filter((id) => !qualifiedSet.has(id)));

  const hasRealResult = target.matches.some((m) => m.winnerId && !m.bye);
  const targetHasPlacedTeams = target.matches.some((m) => !!m.teamAId || !!m.teamBId);

  const reserved = pendingSlotCount(target.matches);
  if (reserved > 0 && targetHasPlacedTeams) {
    // A fase principal pode JÁ ter resultado (os diretos jogaram em paralelo
    // ao play-in): a vaga reservada não participa de nenhum confronto jogado,
    // então preencher ela não apaga nada. Se a fase alvo ainda estiver 100% vazia
    // (todos TBD), preferimos "reseed" para semear todos os classificados na chave.
    const safeQualified = qualified.filter((id) => !eliminatedInPrevious.has(id));
    return {
      kind: "fill",
      qualified: safeQualified,
      teamIds: safeQualified,
      matches: fillPendingSlots(target.matches, safeQualified),
    };
  }

  // Não reconstrói uma fase que já tem resultado registrado — a menos que force=true.
  if (hasRealResult && !force) return null;
  // A fase anterior já está concluída (isPhaseComplete === true): um `advanceCount`
  // herdado de outra edição maior (ex.: 8 vagas quando os grupos classificam 6) não
  // deve travar o avanço enquanto houver classificados válidos.
  if (qualified.length === 0) return null;

  // Após Suíça/Grupos, apenas diretos explícitos + classificados: nunca
  // reaproveitar times antigos da chave nem os demais times da divisão.
  // E NUNCA deixar um time eliminado no Play-In vazar para a Fase Suíça/Principal!
  const directIds = isPlayIn
    ? (target.directTeamIds ??
        phaseTeamIdsInOrder(target).filter(
          (teamId) => !previousIdSet.has(teamId) && divisionTeamIds.has(teamId),
        )).filter((id) => !eliminatedInPrevious.has(id))
    : (target.directTeamIds ?? []).filter((id) => !eliminatedInPrevious.has(id));
  const fallbackDirectIds = isPlayIn
    ? Array.from(divisionTeamIds).filter((id) => !previousIdSet.has(id) && !eliminatedInPrevious.has(id))
    : [];
  const effectiveDirectIds = directIds.length > 0 ? directIds : fallbackDirectIds;
  const combined = Array.from(new Set([...effectiveDirectIds, ...qualified])).filter(
    (id) => !eliminatedInPrevious.has(id),
  );
  if (combined.length < 2) return null;
  return { kind: "reseed", qualified, teamIds: combined, matches: target.matches };
}
