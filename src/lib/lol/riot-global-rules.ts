import type {
  CareerLedger,
  Championship,
  GameId,
  Player,
  PlayerRole,
  RiotDecree,
  RiotGlobalState,
  Team,
} from "./types";
import { ensureRoster, pickStarters, playerOverall } from "./players";
import { getLocalIdentityStatus } from "./transfers";

const ALL_ROLES: PlayerRole[] = ["top", "jungle", "mid", "adc", "support"];

const normClub = (name: string) => name.trim().toLowerCase();

export interface ClubRosterLegality {
  teamName: string;
  totalPlayers: number;
  starterCount: number;
  missingRoles: PlayerRole[];
  isIncomplete: boolean;
  neededToReachFive: number;
}

export function inspectTeamRosterLegality(
  team: Pick<Team, "name" | "roster">,
  rosterOverride?: Player[],
): ClubRosterLegality {
  const roster = rosterOverride ?? team.roster ?? [];
  const starters = pickStarters(roster);
  const coveredRoles = new Set(starters.map((p) => p.role));
  const missingRoles = ALL_ROLES.filter((r) => !coveredRoles.has(r));
  const totalPlayers = roster.length;
  const starterCount = starters.length;
  const isIncomplete = totalPlayers < 5 || starterCount < 5;

  return {
    teamName: team.name,
    totalPlayers,
    starterCount,
    missingRoles,
    isIncomplete,
    neededToReachFive: Math.max(0, 5 - Math.min(totalPlayers, starterCount)),
  };
}

export function findClubRosterLegalityInChampionships(
  championships: Championship[],
  game: GameId,
  clubName: string,
): ClubRosterLegality | null {
  const key = normClub(clubName);
  const sameGame = championships.filter((c) => (c.game ?? "lol") === game);
  let bestMatch: Team | null = null;
  for (const c of sameGame) {
    const allTeams = [...c.teams, ...(c.serieB?.teams ?? [])];
    const found = allTeams.find((t) => normClub(t.name) === key);
    if (found) {
      bestMatch = found;
      // Prioriza o elenco explicitamente controlado (manualRoster) ou mais recente
      if (found.manualRoster || (found.roster?.length ?? 0) < 5) break;
    }
  }
  if (!bestMatch) return null;
  return inspectTeamRosterLegality(bestMatch, bestMatch.roster ?? []);
}

export interface TransferBanCheckResult {
  allowed: boolean;
  emergencyExemption: boolean;
  reason?: string;
  exemptionNote?: string;
}

/**
 * Avalia se um clube pode contratar um jogador mesmo sob embargo de transferências da Riot Global.
 * Regra competitiva justa: NENHUM clube pode ser impedido de fechar o mínimo obrigatório de 5 jogadores
 * para disputar o split (exceção emergencial automática para completar 5 titulares ou quando há licença ativa).
 */
export function evaluateTransferBanForSigning(params: {
  clubName: string;
  currentRoster: Player[];
  candidateRole: PlayerRole;
  isCandidateFreeAgent: boolean;
  riotGlobal?: RiotGlobalState;
}): TransferBanCheckResult {
  const key = normClub(params.clubName);
  const banReason = params.riotGlobal?.bannedClubs?.[key];
  if (!banReason) {
    return { allowed: true, emergencyExemption: false };
  }

  const legality = inspectTeamRosterLegality(
    { name: params.clubName, roster: params.currentRoster },
    params.currentRoster,
  );
  const hasExplicitExemption = Boolean(params.riotGlobal?.emergencyExemptions?.[key]);
  const fillsMissingRole = legality.missingRoles.includes(params.candidateRole);

  // Regra 1: Clube com menos de 5 jogadores/titulares tem direito automático à reposição emergencial
  // para poder disputar o split com 5 atletas (preenchendo rota vaga ou enquanto total < 5).
  if (legality.isIncomplete && (fillsMissingRole || legality.totalPlayers < 5)) {
    return {
      allowed: true,
      emergencyExemption: true,
      exemptionNote: `⚖️ Exceção de Elenco Mínimo Riot (${legality.totalPlayers}/5 jogadores — contratação liberada até fechar 5 titulares)`,
    };
  }

  // Regra 2: Clube recebeu licença emergencial explícita da Riot Global
  if (hasExplicitExemption && (legality.isIncomplete || params.isCandidateFreeAgent)) {
    return {
      allowed: true,
      emergencyExemption: true,
      exemptionNote: `⚖️ Licença Emergencial Riot Global (${params.riotGlobal!.emergencyExemptions![key]})`,
    };
  }

  // Caso contrário (elenco já tem 5+ titulares completos): o embargo bloqueia reforços extras normalmente.
  return {
    allowed: false,
    emergencyExemption: false,
    reason: `⛔ Embargo de Transferências da Riot Global (${banReason}) — permitido apenas repor elenco se ficar com menos de 5 titulares`,
  };
}

export function buildFairRiotEcosystemReport(params: {
  championships: Championship[];
  career: CareerLedger;
  game: GameId;
  triggerReason?: string;
}): string {
  const { championships, career, game, triggerReason } = params;
  const sameGame = championships.filter((c) => (c.game ?? "lol") === game);
  const heavyImports: string[] = [];
  const incompleteRosters: string[] = [];
  const spotlightClubs: string[] = [];
  const seenTeams = new Set<string>();
  const bannedMap = career.riotGlobal?.bannedClubs ?? {};

  for (const c of sameGame) {
    let pickedFromLeague = 0;
    for (const t of c.teams) {
      const key = normClub(t.name);
      if (!seenTeams.has(key)) {
        seenTeams.add(key);
        const rawRoster = t.roster ?? [];
        const legality = inspectTeamRosterLegality(t, rawRoster);
        if (legality.isIncomplete) {
          const banTag = bannedMap[key] ? " [SOB EMBARGO!]" : "";
          incompleteRosters.push(
            `${t.name} (${c.name}: ${legality.totalPlayers}/5 jogadores, faltam ${legality.missingRoles.map((r) => r.toUpperCase()).join("/") || "titulares"})${banTag}`,
          );
        }

        const starters = pickStarters(ensureRoster(t) ?? []);
        const idStatus = getLocalIdentityStatus(starters, t.region || c.region);
        if (idStatus.importsCount >= 3) {
          heavyImports.push(`${t.name} (${c.name}: ${idStatus.importsCount}/5 imports)`);
        }

        const isIntl = Boolean(c.isInternational || (c.internationalLevel && c.internationalLevel !== "none"));
        if (!isIntl && pickedFromLeague < 2 && starters.length > 0) {
          const star = [...starters].sort((a, b) => playerOverall(b) - playerOverall(a))[0];
          spotlightClubs.push(`${t.name} (${c.name}, estrela: ${star?.ign ?? "N/A"})`);
          pickedFromLeague++;
        }
      }
    }
  }

  const lines: string[] = [];
  if (triggerReason) lines.push(`- GATILHO DA SESSÃO: ${triggerReason}`);
  lines.push(`- Ligas ativas no simulador: ${sameGame.length}`);

  if (incompleteRosters.length > 0) {
    lines.push(
      `- ⚠️ ALERTA DE ELENCO INCOMPLETO (< 5 jogadores — PRIORIDADE COMPETITIVA): ${incompleteRosters.slice(0, 8).join("; ")}`,
    );
  }
  if (spotlightClubs.length > 0) {
    lines.push(`- Clubes monitorados nas ligas: ${spotlightClubs.slice(0, 10).join("; ")}`);
  }
  if (heavyImports.length > 0) {
    lines.push(`- Clubes com excesso de estrangeiros (3+ imports): ${heavyImports.slice(0, 8).join("; ")}`);
  } else {
    lines.push("- Nenhum clube violando o limite de estrangeiros no momento.");
  }

  const controlled = career.controlledClub;
  if (controlled && controlled.game === game) {
    const cKey = normClub(controlled.teamName);
    const legality = findClubRosterLegalityInChampionships(
      championships,
      game,
      controlled.teamName,
    );
    const isBanned = Boolean(bannedMap[cKey]);
    const wars = Object.values(controlled.hostility ?? {})
      .filter((h) => h.level >= 1)
      .map((h) => `${h.teamName} (nível ${h.level})`);
    const rosterDesc = legality
      ? `${legality.totalPlayers}/5 jogadores (${legality.starterCount}/5 titulares${
          legality.missingRoles.length > 0
            ? `, faltam: ${legality.missingRoles.map((r) => r.toUpperCase()).join(", ")}`
            : ""
        })`
      : "elenco regular";

    lines.push(
      `- Clube do dirigente peticionário: ${controlled.teamName} | Elenco atual: ${rosterDesc} | Embargo ativo: ${
        isBanned ? `SIM (${bannedMap[cKey]})` : "NÃO"
      } | Caixa: $${controlled.cash}k${
        wars.length > 0 ? ` | Tensões de mercado: ${wars.join(", ")}` : ""
      }`,
    );
  }

  return lines.join("\n");
}

const PUNITIVE_ACTIONS = new Set<RiotDecree["actionType"]>([
  "fine_club",
  "points_deduction",
  "transfer_ban",
  "suspend_star",
]);

function looksLikeBanOrRosterReliefPetition(petition: string): boolean {
  const p = petition.toLowerCase();
  return /(ban|embargo|puni|retir|revog|tira|liber|contrat|4 jogador|menos de 5|falta.*jogador|completar|elenco|revis|multa|injust|devolv)/i.test(
    p,
  );
}

function looksLikeSportingDominancePunishment(
  decree: Omit<RiotDecree, "id" | "createdAt">,
): boolean {
  const text = `${decree.title ?? ""} ${decree.statement ?? ""} ${decree.summaryEffect ?? ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // Se cita infração real de regulamento (imports, poaching, fraude, aposta, elenco ilegal), não é punição por vitória
  const citesRealRuleInfraction =
    /(import|estrangeir|poaching|aliciamento|fraude|match.?fixing|aposta|manipulac|salari|ffp|fair play financeiro|contrato irregular)/i.test(
      text,
    );
  if (citesRealRuleInfraction) return false;

  return /(dominio abusivo|dominio excessivo|dominio extremo|monopolio tecnico|monopolio competitivo|monopolio esportivo|taxa de vitorias|winrate|win rate|vencer demais|ganhar demais|excedendo os limites de equilibrio|equilibrio competitivo|paridade competitiva|incentivar a paridade|hegemonia|superioridade tecnica|invencibilidade|vitorias consecutivas)/i.test(
    text,
  );
}

/**
 * Garante coerência e justiça nas decisões do Conselho Global (tanto via IA quanto local):
 * 1) Jamais retaliar com multa/sanção contra o clube que apenas enviou uma petição.
 * 2) Clube banido com < 5 jogadores que pede liberação SEMPRE recebe revogação ou licença emergencial.
 * 3) Nunca aplicar transfer_ban em um clube que já está com < 5 jogadores.
 * 4) NUNCA punir um clube por mérito esportivo (vencer muito, alta taxa de vitórias, "domínio abusivo").
 */
export function enforceFairRiotDecree(params: {
  decree: Omit<RiotDecree, "id" | "createdAt">;
  currentRules: RiotGlobalState;
  championships: Championship[];
  career: CareerLedger;
  game: GameId;
  userPetition?: string;
}): Omit<RiotDecree, "id" | "createdAt"> {
  const { decree, currentRules, championships, career, game, userPetition } = params;
  const controlled = career.controlledClub?.game === game ? career.controlledClub : undefined;
  const controlledName = controlled?.teamName;
  const controlledKey = controlledName ? normClub(controlledName) : "";
  const controlledBanned = Boolean(controlledKey && currentRules.bannedClubs?.[controlledKey]);
  const controlledLegality = controlledName
    ? findClubRosterLegalityInChampionships(championships, game, controlledName)
    : null;

  const isPetition = Boolean(userPetition && userPetition.trim().length > 0);
  const asksRelief = isPetition && looksLikeBanOrRosterReliefPetition(userPetition!);

  // REGRA 1: Clube banido com menos de 5 jogadores pedindo liberação -> DEFERIDO!
  if (
    controlledName &&
    controlledBanned &&
    controlledLegality?.isIncomplete &&
    asksRelief &&
    decree.actionType !== "lift_transfer_ban" &&
    decree.actionType !== "emergency_roster_exemption" &&
    decree.actionType !== "repeal_sanction"
  ) {
    return {
      title: `Deferimento Emergencial: ${controlledName} Liberada`,
      statement: `Confirmamos que a ${controlledName} possui apenas ${controlledLegality.totalPlayers}/5 atletas ativos. Pelas regras de integridade competitiva, revogamos imediatamente o embargo para que o clube complete os 5 titulares do split.`,
      actionType: "lift_transfer_ban",
      summaryEffect: `Embargo da ${controlledName} revogado (elenco ${controlledLegality.totalPlayers}/5)`,
      targetClubName: controlledName,
    };
  }

  // REGRA 2: Jamais punir em retaliação o clube que apenas enviou uma petição!
  if (
    isPetition &&
    controlledName &&
    PUNITIVE_ACTIONS.has(decree.actionType) &&
    (!decree.targetClubName || normClub(decree.targetClubName) === controlledKey)
  ) {
    if (controlledBanned && asksRelief) {
      return {
        title: `Revisão de Sanção: Licença à ${controlledName}`,
        statement: `O Conselho revisou o apelo da ${controlledName}. Concedemos licença emergencial para reposição de elenco sem aplicar novas multas, mantendo a fiscalização sobre o mercado.`,
        actionType: "emergency_roster_exemption",
        summaryEffect: `Licença emergencial de mercado concedida à ${controlledName}`,
        targetClubName: controlledName,
      };
    }
    return {
      title: "Parecer do Conselho: Petição Arquivada",
      statement: `O Conselho analisou a petição enviada pela ${controlledName} e decidiu manter o regulamento atual sem alterações nem sanções adicionais.`,
      actionType: "status_quo",
      summaryEffect: "Regras mantidas sem novas punições",
    };
  }

  // REGRA 3: Nunca impor transfer_ban a um clube que já tem menos de 5 jogadores!
  if (decree.actionType === "transfer_ban" && decree.targetClubName) {
    const targetLegality = findClubRosterLegalityInChampionships(
      championships,
      game,
      decree.targetClubName,
    );
    if (targetLegality?.isIncomplete) {
      return {
        title: `Advertência Formal: ${decree.targetClubName}`,
        statement: `O Conselho não aplica embargo de mercado à ${decree.targetClubName} porque o elenco possui apenas ${targetLegality.totalPlayers}/5 jogadores. O clube segue monitorado, mas pode completar os 5 titulares.`,
        actionType: "status_quo",
        summaryEffect: `Advertência sem embargo (${decree.targetClubName} com ${targetLegality.totalPlayers}/5 atletas)`,
        targetClubName: decree.targetClubName,
      };
    }
  }

  // REGRA 4: Jamais punir um clube por mérito esportivo (vencer jogos, alta taxa de vitórias, "domínio abusivo")!
  if (PUNITIVE_ACTIONS.has(decree.actionType) && looksLikeSportingDominancePunishment(decree)) {
    return {
      title: "Parecer do Conselho: Mérito Esportivo Respeitado",
      statement:
        "O Conselho verificou o cenário competitivo e confirmou que não há infração regulamentar. Vencer partidas e liderar a liga dentro das regras é mérito esportivo legítimo e jamais gera multa ou sanção.",
      actionType: "status_quo",
      summaryEffect: "Nenhuma infração — mérito esportivo mantido sem punição",
    };
  }

  return decree;
}

/**
 * Fallback local justo quando a IA Gemini não está configurada (ou para revisão rápida de petição).
 */
export function buildLocalFairRiotDecree(params: {
  currentRules: RiotGlobalState;
  championships: Championship[];
  career: CareerLedger;
  game: GameId;
  userPetition?: string;
}): Omit<RiotDecree, "id" | "createdAt"> {
  const { currentRules, championships, career, game, userPetition } = params;
  const controlled = career.controlledClub?.game === game ? career.controlledClub : undefined;
  const controlledName = controlled?.teamName;
  const controlledKey = controlledName ? normClub(controlledName) : "";
  const isBanned = Boolean(controlledKey && currentRules.bannedClubs?.[controlledKey]);
  const legality = controlledName
    ? findClubRosterLegalityInChampionships(championships, game, controlledName)
    : null;

  if (userPetition && controlledName) {
    const p = userPetition.toLowerCase();
    // Pedido de revogação de embargo ou elenco incompleto
    if (isBanned && (legality?.isIncomplete || looksLikeBanOrRosterReliefPetition(p))) {
      return {
        title: `Embargo Revogado: ${controlledName}`,
        statement: legality?.isIncomplete
          ? `Constatamos que a ${controlledName} tem apenas ${legality.totalPlayers}/5 jogadores no elenco. Revogamos o embargo de transferências imediatamente para garantir a disputa justa do split.`
          : `Após revisão formal do pedido da ${controlledName}, o Conselho encerrou o embargo de mercado e restabeleceu o direito de registro do clube.`,
        actionType: "lift_transfer_ban",
        summaryEffect: `Embargo da ${controlledName} revogado`,
        targetClubName: controlledName,
      };
    }

    // Pedido de devolução de multa injusta
    const recentFine = currentRules.decrees.find(
      (d) =>
        d.actionType === "fine_club" &&
        d.targetClubName &&
        normClub(d.targetClubName) === controlledKey,
    );
    if (recentFine && /(multa|devolv|reembols|injust|anula|revog)/i.test(p)) {
      const refundK = Math.max(500, Math.min(2500, recentFine.fineK ?? 1000));
      return {
        title: `Anulação de Multa: ${controlledName}`,
        statement: `O Conselho reconheceu excesso na multa anterior aplicada à ${controlledName}, revogou eventuais restrições e estornou $${(refundK / 1000).toFixed(1)}M ao caixa do clube.`,
        actionType: "repeal_sanction",
        summaryEffect: `Sanção anulada · Estorno de $${(refundK / 1000).toFixed(1)}M para ${controlledName}`,
        targetClubName: controlledName,
        refundK,
      };
    }

    return {
      title: "Parecer Oficial do Conselho",
      statement: `Recebemos a solicitação da ${controlledName}. As normas atuais permanecem equilibradas para a competição, sem aplicação de sanções ao clube.`,
      actionType: "status_quo",
      summaryEffect: "Petição analisada · Regulamento mantido",
    };
  }

  const nextMeta = currentRules.metaMode === "normal" ? "fearless" : "normal";
  return {
    title:
      nextMeta === "fearless"
        ? "Patch Global: Fearless Draft"
        : "Retorno ao Meta Padrão",
    statement:
      nextMeta === "fearless"
        ? "Para incentivar diversidade estratégica nos drafts, ativamos o Fearless Draft no circuito."
        : "Restauramos o regulamento tradicional de draft para a fase decisiva do split.",
    actionType: "meta_patch",
    summaryEffect: `Meta Global: ${nextMeta === "fearless" ? "Fearless" : "Normal"}`,
    metaMode: nextMeta,
  };
}
