import type { CareerLedger, Championship, GameId, Team } from "./types";
import { canonicalTournamentName, normalizeRegion } from "./international";
import { computeGoldenRoads } from "./golden-road";

export interface MatchStorylineDossier {
  regionA: string;
  regionB: string;
  sameRegionDuel: boolean;
  sharedRegion?: string;
  tournamentEditionsCount: number;
  currentYear: number;
  regionADroughtYears: number | null; // null = nunca ganhou ou ganhou na última edição (0)
  regionBDroughtYears: number | null;
  regionANeverWon: boolean;
  regionBNeverWon: boolean;
  lastRegionAWinner?: { teamName: string; year: number };
  lastRegionBWinner?: { teamName: string; year: number };
  tournamentTitlesA: number;
  tournamentTitlesB: number;
  reigningChampionSide: "A" | "B" | null;
  reigningChampionName?: string;
  previousFinalRematch?: { year: number; winnerName: string };
  storylineFacts: string[];
  badges: string[];
  localTeaser: {
    title: string;
    monologue: string;
    keyStoryline: string;
  };
}

function extractYear(label?: string): number | null {
  if (!label) return null;
  const m = label.match(/\b(20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function resolveTeamRegion(
  teamName: string,
  explicitRegion: string | undefined,
  championships: Championship[],
  career: CareerLedger,
  game: GameId,
): string {
  const key = teamName.trim().toLowerCase();
  const explicitNorm = normalizeRegion(explicitRegion, game);
  if (explicitNorm && explicitNorm !== "INTERNACIONAL" && explicitNorm !== "OUTROS") {
    return explicitNorm;
  }
  const careerReg = normalizeRegion(career[game]?.[key]?.region, game);
  if (careerReg && careerReg !== "INTERNACIONAL" && careerReg !== "OUTROS") {
    return careerReg;
  }
  for (const c of championships) {
    if ((c.game ?? "lol") !== game) continue;
    const isDomestic = !c.isInternational && (c.internationalLevel ?? "none") === "none";
    if (!isDomestic) continue;
    const found = [...c.teams, ...(c.serieB?.teams ?? []), ...(c.formerTeams ?? [])].some(
      (t) => t.name.trim().toLowerCase() === key,
    );
    if (found) {
      const reg = normalizeRegion(c.region, game);
      if (reg && reg !== "INTERNACIONAL" && reg !== "OUTROS") return reg;
    }
  }
  return explicitNorm || "";
}

/**
 * Minera TODA a memória histórica do simulador para extrair enredos épicos reais:
 * - Jejum de anos de uma região neste campeonato (ex.: 6 anos sem ganhar Mundial)
 * - Guerra Civil (dois times da mesma região na final garantindo o fim do jejum!)
 * - Reedição de Grande Final anterior
 * - Defesa de título / Dinastia / Busca pelo 1º título inédito
 */
export function buildMatchStorylineDossier(params: {
  championship: Championship;
  championships: Championship[];
  career: CareerLedger;
  teamA: Team;
  teamB: Team;
  starA?: string;
  starB?: string;
  titlesA: number;
  titlesB: number;
  h2hWinsA: number;
  h2hWinsB: number;
  stageLabel: string;
  isGrandFinal: boolean;
}): MatchStorylineDossier {
  const {
    championship,
    championships,
    career,
    teamA,
    teamB,
    starA,
    starB,
    titlesA,
    titlesB,
    h2hWinsA,
    h2hWinsB,
    stageLabel,
    isGrandFinal,
  } = params;

  const game = (championship.game ?? "lol") as GameId;
  const canon = canonicalTournamentName(championship.name);
  const currentYear =
    extractYear(championship.season) ??
    extractYear(championship.name) ??
    new Date().getFullYear();

  const regionA = resolveTeamRegion(teamA.name, teamA.region, championships, career, game);
  const regionB = resolveTeamRegion(teamB.name, teamB.region, championships, career, game);
  const sameRegionDuel = Boolean(regionA && regionB && regionA === regionB);
  const sharedRegion = sameRegionDuel ? regionA : undefined;

  // Coleta todo o histórico de campeões deste mesmo torneio (todas as edições salvas)
  const sameTournamentChamps = championships.filter(
    (c) => (c.game ?? "lol") === game && canonicalTournamentName(c.name) === canon,
  );
  const allHistory = sameTournamentChamps
    .flatMap((c) => c.history ?? [])
    .map((h) => ({
      teamName: h.teamName,
      year: extractYear(h.splitLabel) ?? extractYear(h.savedAt) ?? 0,
      savedAt: h.savedAt ?? "",
      region: resolveTeamRegion(h.teamName, undefined, championships, career, game),
    }))
    .sort((a, b) => b.year - a.year || b.savedAt.localeCompare(a.savedAt));

  const tournamentEditionsCount = allHistory.length;

  const keyA = teamA.name.trim().toLowerCase();
  const keyB = teamB.name.trim().toLowerCase();

  const tournamentTitlesA = allHistory.filter((h) => h.teamName.trim().toLowerCase() === keyA).length;
  const tournamentTitlesB = allHistory.filter((h) => h.teamName.trim().toLowerCase() === keyB).length;

  const latestChamp = allHistory[0];
  const reigningChampionSide: "A" | "B" | null =
    latestChamp?.teamName.trim().toLowerCase() === keyA
      ? "A"
      : latestChamp?.teamName.trim().toLowerCase() === keyB
        ? "B"
        : null;

  // Verifica se já fizeram uma Grande Final anterior deste torneio nas edições salvas
  let prevFinal: { year: number; winnerName: string } | undefined;
  for (const pastChamp of sameTournamentChamps) {
    if (pastChamp.id === championship.id) continue;
    const lastBracket = [...pastChamp.phases].reverse().find((p) => p.kind === "bracket");
    if (!lastBracket) continue;
    const finalMatch = [...lastBracket.matches]
      .filter((m) => m.winnerId && m.teamAId && m.teamBId)
      .sort((a, b) => (b.round ?? 0) - (a.round ?? 0))[0];
    if (!finalMatch) continue;
    const lookup = [...pastChamp.teams, ...(pastChamp.formerTeams ?? [])];
    const tA = lookup.find((t) => t.id === finalMatch.teamAId);
    const tB = lookup.find((t) => t.id === finalMatch.teamBId);
    if (!tA || !tB) continue;
    const nA = tA.name.trim().toLowerCase();
    const nB = tB.name.trim().toLowerCase();
    if ((nA === keyA && nB === keyB) || (nA === keyB && nB === keyA)) {
      const wTeam = finalMatch.winnerId === tA.id ? tA : tB;
      const yr = extractYear(pastChamp.season) ?? extractYear(pastChamp.name) ?? 0;
      if (!prevFinal || yr > prevFinal.year) {
        prevFinal = { year: yr || currentYear - 1, winnerName: wTeam.name };
      }
    }
  }

  // Calcula jejum de anos da Região A e Região B neste torneio
  const isIntl = Boolean(
    championship.isInternational ||
      (championship.internationalLevel && championship.internationalLevel !== "none"),
  );

  const calcRegionDrought = (reg: string) => {
    if (!isIntl || !reg || allHistory.length === 0) {
      return { droughtYears: null as number | null, neverWon: false, lastWinner: undefined };
    }
    const lastWin = allHistory.find((h) => h.region === reg);
    if (!lastWin) {
      const oldestYear = allHistory.reduce(
        (min, h) => (h.year > 0 && h.year < min ? h.year : min),
        currentYear,
      );
      const span = Math.max(allHistory.length, currentYear - oldestYear);
      return { droughtYears: span, neverWon: true, lastWinner: undefined };
    }
    const yearsSince =
      lastWin.year > 0 && currentYear > lastWin.year ? currentYear - lastWin.year : 0;
    return {
      droughtYears: yearsSince,
      neverWon: false,
      lastWinner: { teamName: lastWin.teamName, year: lastWin.year },
    };
  };

  const dA = calcRegionDrought(regionA);
  const dB = calcRegionDrought(regionB);

  const storylineFacts: string[] = [];
  const badges: string[] = [];

  // Detecção de GOLDEN ROAD (a 1 vitória de completar o ano perfeito no Worlds, ou clube já Imortal!)
  const grSummary = computeGoldenRoads(championships, game);
  const isWorlds = /\bworlds?\b|mundial/i.test(championship.name) && !/copa do mundo|world cup/i.test(championship.name);
  const grTrackerA = grSummary.trackerByTeamYear.get(`${keyA}|${currentYear}`);
  const grTrackerB = grSummary.trackerByTeamYear.get(`${keyB}|${currentYear}`);
  const chasingGoldenRoadA = Boolean(
    isWorlds && isGrandFinal && grTrackerA && grTrackerA.localSplitsWon.length >= 2 && grTrackerA.hasMsi && !grTrackerA.hasWorlds,
  );
  const chasingGoldenRoadB = Boolean(
    isWorlds && isGrandFinal && grTrackerB && grTrackerB.localSplitsWon.length >= 2 && grTrackerB.hasMsi && !grTrackerB.hasWorlds,
  );
  const pastGrA = grSummary.byTeam.get(keyA) ?? [];
  const pastGrB = grSummary.byTeam.get(keyB) ?? [];

  if (chasingGoldenRoadA) {
    storylineFacts.push(
      `GOLDEN ROAD EM JOGO: ${teamA.name} já venceu os 2 splits locais e o MSI em ${currentYear} — está a EXATAMENTE 1 VITÓRIA de completar a lendária GOLDEN ROAD (ganhar tudo no ano)!`,
    );
    badges.push(`✨ ${teamA.tag} VALE GOLDEN ROAD!`);
  }
  if (chasingGoldenRoadB) {
    storylineFacts.push(
      `GOLDEN ROAD EM JOGO: ${teamB.name} já venceu os 2 splits locais e o MSI em ${currentYear} — está a EXATAMENTE 1 VITÓRIA de completar a lendária GOLDEN ROAD (ganhar tudo no ano)!`,
    );
    badges.push(`✨ ${teamB.tag} VALE GOLDEN ROAD!`);
  }
  if (pastGrA.length > 0) {
    storylineFacts.push(
      `IMORTAL DA GOLDEN ROAD: ${teamA.name} carrega o status lendário de já ter completado a Golden Road (${pastGrA.map((r) => r.year).join(", ")}).`,
    );
    badges.push(`👑 ${teamA.tag} Imortal Golden Road`);
  }
  if (pastGrB.length > 0) {
    storylineFacts.push(
      `IMORTAL DA GOLDEN ROAD: ${teamB.name} carrega o status lendário de já ter completado a Golden Road (${pastGrB.map((r) => r.year).join(", ")}).`,
    );
    badges.push(`👑 ${teamB.tag} Imortal Golden Road`);
  }

  if (isIntl && sameRegionDuel && sharedRegion) {
    if (dA.neverWon && tournamentEditionsCount >= 2) {
      storylineFacts.push(
        `FINAL CIVIL HISTÓRICA DA ${sharedRegion}: Pela primeira vez na história (${tournamentEditionsCount} edições), a região ${sharedRegion} vai conquistar ${championship.name} — e com dois representantes na decisão (${teamA.name} × ${teamB.name})!`,
      );
      badges.push(`🔥 Final Civil ${sharedRegion} · 1º Título da Região!`);
    } else if (dA.droughtYears !== null && dA.droughtYears >= 2) {
      storylineFacts.push(
        `REDENÇÃO E GUERRA CIVIL DA ${sharedRegion}: Após ${dA.droughtYears} anos de jejum sem ganhar ${championship.name}${
          dA.lastWinner ? ` (última vez em ${dA.lastWinner.year} com ${dA.lastWinner.teamName})` : ""
        }, dois clubes da ${sharedRegion} (${teamA.name} e ${teamB.name}) chegaram juntos à ${stageLabel}, garantindo que o troféu volta para a ${sharedRegion}!`,
      );
      badges.push(`🏆 Redenção ${sharedRegion} (${dA.droughtYears} anos de jejum!)`);
    } else {
      storylineFacts.push(
        `GUERRA CIVIL DA ${sharedRegion}: Dois rivais da mesma região (${teamA.name} × ${teamB.name}) se enfrentam no palco internacional de ${championship.name}.`,
      );
      badges.push(`⚔️ Guerra Civil ${sharedRegion}`);
    }
  } else if (isIntl) {
    if (dA.neverWon && tournamentEditionsCount >= 2) {
      storylineFacts.push(
        `${teamA.name} carrega a esperança da ${regionA}, que NUNCA venceu ${championship.name} em ${tournamentEditionsCount} edições registradas.`,
      );
      badges.push(`🌟 ${regionA} busca 1º título histórico`);
    } else if (dA.droughtYears !== null && dA.droughtYears >= 3) {
      storylineFacts.push(
        `A região ${regionA} amarga ${dA.droughtYears} anos sem conquistar ${championship.name}${
          dA.lastWinner ? ` (último título: ${dA.lastWinner.teamName} em ${dA.lastWinner.year})` : ""
        } — ${teamA.name} tenta liderar a recuperação regional.`,
      );
      badges.push(`⏳ Jejum ${regionA}: ${dA.droughtYears} anos`);
    }
    if (dB.neverWon && tournamentEditionsCount >= 2) {
      storylineFacts.push(
        `${teamB.name} carrega a bandeira da ${regionB}, que ainda busca o primeiro título de ${championship.name} na história.`,
      );
      badges.push(`🌟 ${regionB} busca 1º título histórico`);
    } else if (dB.droughtYears !== null && dB.droughtYears >= 3) {
      storylineFacts.push(
        `A região ${regionB} está há ${dB.droughtYears} anos sem levantar ${championship.name}${
          dB.lastWinner ? ` (último campeão: ${dB.lastWinner.teamName} em ${dB.lastWinner.year})` : ""
        } — ${teamB.name} tenta devolver o topo à região.`,
      );
      badges.push(`⏳ Jejum ${regionB}: ${dB.droughtYears} anos`);
    }
  }

  if (prevFinal) {
    storylineFacts.push(
      `REEDIÇÃO DE FINAL: ${teamA.name} e ${teamB.name} já decidiram ${championship.name} em ${prevFinal.year}, quando ${prevFinal.winnerName} ficou com o título.`,
    );
    badges.push(`🎬 Reedição da Final ${prevFinal.year}`);
  }

  if (reigningChampionSide === "A") {
    storylineFacts.push(
      `DEFESA DE TRONO: ${teamA.name} é a atual campeã de ${championship.name} (${tournamentTitlesA} título(s) no torneio) e defende a coroa contra ${teamB.name}.`,
    );
    badges.push(`👑 ${teamA.tag} defende o título`);
  } else if (reigningChampionSide === "B") {
    storylineFacts.push(
      `DEFESA DE TRONO: ${teamB.name} é a atual campeã de ${championship.name} (${tournamentTitlesB} título(s) no torneio) e defende a coroa contra ${teamA.name}.`,
    );
    badges.push(`👑 ${teamB.tag} defende o título`);
  }

  if (isGrandFinal && tournamentTitlesA === 0 && tournamentTitlesB === 0 && tournamentEditionsCount >= 1) {
    storylineFacts.push(
      `CAMPEÃO INÉDITO GARANTIDO: Nem ${teamA.name} nem ${teamB.name} jamais venceram ${championship.name} — hoje nasce um novo campeão na história.`,
    );
    badges.push("✨ Campeão Inédito Garantido");
  } else if (isGrandFinal && (tournamentTitlesA >= 2 || tournamentTitlesB >= 2)) {
    const dynTeam = tournamentTitlesA >= tournamentTitlesB ? teamA.name : teamB.name;
    const dynCount = Math.max(tournamentTitlesA, tournamentTitlesB);
    storylineFacts.push(
      `PESO DE DINASTIA: ${dynTeam} já soma ${dynCount} conquista(s) de ${championship.name} e joga para ampliar sua hegemonia.`,
    );
  }

  // Constrói um teaser local cinematográfico baseado nos enredos reais (nunca genérico!)
  const leadA = starA || teamA.tag;
  const leadB = starB || teamB.tag;
  let title = `${teamA.tag} × ${teamB.tag}: ${isGrandFinal ? "A GRANDE DECISÃO" : stageLabel.toUpperCase()}`;
  let monologue = "";
  let keyStoryline = "";

  if (chasingGoldenRoadA || chasingGoldenRoadB) {
    const grTeam = chasingGoldenRoadA ? teamA : teamB;
    const spoilerTeam = chasingGoldenRoadA ? teamB : teamA;
    title = `${grTeam.tag}: VALENDO A GOLDEN ROAD`;
    monologue = `Dois splits locais. O MSI. Agora falta apenas um degrau para a imortalidade absoluta em ${currentYear}. ${grTeam.name} entra na Grande Final de ${championship.name} a uma série de completar a lendária Golden Road — e só ${spoilerTeam.name} pode impedir a história perfeita.`;
    keyStoryline = `${grTeam.tag} a 1 vitória de fechar a Golden Road perfeita de ${currentYear} contra ${spoilerTeam.tag}.`;
  } else if (isIntl && isGrandFinal && sameRegionDuel && sharedRegion) {
    if (dA.neverWon && tournamentEditionsCount >= 2) {
      title = `A ERA DA ${sharedRegion} CHEGOU`;
      monologue = `Durante ${tournamentEditionsCount} edições o mundo duvidou da ${sharedRegion}. Hoje, ${teamA.name} e ${teamB.name} transformam a Grande Final de ${championship.name} em uma guerra civil histórica — liderados por ${leadA} e ${leadB}, eles já garantiram o primeiro troféu da região.`;
      keyStoryline = `Final civil inédita: ${sharedRegion} conquista ${championship.name} pela primeira vez na história.`;
    } else if (dA.droughtYears !== null && dA.droughtYears >= 2) {
      title = `${sharedRegion}: O FIM DE ${dA.droughtYears} ANOS`;
      monologue = `Foram ${dA.droughtYears} longos anos de jejum desde o último título da ${sharedRegion}${
        dA.lastWinner ? ` com a ${dA.lastWinner.teamName} em ${dA.lastWinner.year}` : ""
      }. Agora a recuperação é absoluta: ${teamA.name} e ${teamB.name} dominaram o torneio e fazem uma final 100% ${sharedRegion} para decidir quem devolve a coroa à região.`;
      keyStoryline = `Redenção regional: após ${dA.droughtYears} anos de seca, ${teamA.tag} e ${teamB.tag} decidem o retorno da ${sharedRegion} ao topo.`;
    } else {
      title = `GUERRA CIVIL DA ${sharedRegion}`;
      monologue = `Conhecem cada movimento um do outro, mas hoje o palco é o mundo. ${teamA.name} (${leadA}) e ${teamB.name} (${leadB}) levam a rivalidade da ${sharedRegion} à Grande Final de ${championship.name}.`;
      keyStoryline = `Duelo fratricida da ${sharedRegion} valendo o troféu de ${championship.name}.`;
    }
  } else if (isGrandFinal && prevFinal) {
    title = `REVANCHE DE ${prevFinal.year}`;
    monologue = `A história cobra sua dívida no palco de ${championship.name}. Desde a final de ${prevFinal.year} vencida pela ${prevFinal.winnerName}, ${teamA.name} e ${teamB.name} esperavam por este reencontro — com ${leadA} e ${leadB} frente a frente pela coroa.`;
    keyStoryline = `Reedição da final de ${prevFinal.year}: acerto de contas histórico entre ${teamA.tag} e ${teamB.tag}.`;
  } else if (isIntl && isGrandFinal && ((dA.droughtYears ?? 0) >= 3 || (dB.droughtYears ?? 0) >= 3)) {
    const droughtSide = (dA.droughtYears ?? 0) >= (dB.droughtYears ?? 0) ? "A" : "B";
    const dTeam = droughtSide === "A" ? teamA : teamB;
    const oTeam = droughtSide === "A" ? teamB : teamA;
    const dReg = droughtSide === "A" ? regionA : regionB;
    const dYears = droughtSide === "A" ? (dA.droughtYears ?? 0) : (dB.droughtYears ?? 0);
    const dNever = droughtSide === "A" ? dA.neverWon : dB.neverWon;
    title = dNever ? `${dTeam.tag} PELO INÉDITO DA ${dReg}` : `${dReg}: ${dYears} ANOS DE ESPERA`;
    monologue = dNever
      ? `${dTeam.name} carrega nas costas uma região inteira: a ${dReg} nunca levantou ${championship.name}. Pela frente está a força de ${oTeam.name}, em uma final onde ${leadA} e ${leadB} decidem se a história muda hoje.`
      : `São ${dYears} anos desde a última festa da ${dReg} em ${championship.name}. ${dTeam.name} chegou até aqui para encerrar a seca diante da temida ${oTeam.name} — tudo passa pelas mãos de ${leadA} e ${leadB}.`;
    keyStoryline = `${dTeam.tag} tenta quebrar ${dNever ? "o tabu histórico" : `${dYears} anos de jejum`} da ${dReg} contra ${oTeam.tag}.`;
  } else if (isGrandFinal && reigningChampionSide) {
    const champT = reigningChampionSide === "A" ? teamA : teamB;
    const chalT = reigningChampionSide === "A" ? teamB : teamA;
    title = `${champT.tag} DEFENDE O TRONO`;
    monologue = `A atual campeã ${champT.name} volta à Grande Final para provar que seu reinado em ${championship.name} não acabou. Mas ${chalT.name} chegou até aqui para derrubar a coroa em uma batalha entre ${leadA} e ${leadB}.`;
    keyStoryline = `${champT.tag} joga pelo bicampeonato consecutivo contra a desafiante ${chalT.tag}.`;
  } else if (h2hWinsA + h2hWinsB > 0) {
    title = `${teamA.tag} × ${teamB.tag}: CAPÍTULO ${h2hWinsA + h2hWinsB + 1}`;
    monologue = `Com retrospecto de ${h2hWinsA}×${h2hWinsB} na história, ${teamA.name} (${titlesA} título(s)) e ${teamB.name} (${titlesB} título(s)) voltam a se cruzar na ${stageLabel} de ${championship.name}, liderados por ${leadA} e ${leadB}.`;
    keyStoryline = `Rivalidade acesa (${h2hWinsA}×${h2hWinsB}) valendo sobrevivência e moral na ${stageLabel}.`;
  } else {
    title = `${teamA.tag} × ${teamB.tag}: CHOQUE INÉDITO`;
    monologue = `Pela primeira vez frente a frente na história, ${teamA.name} (${regionA || "REG"}) e ${teamB.name} (${regionB || "REG"}) medem forças na ${stageLabel} de ${championship.name} com ${leadA} e ${leadB} comandando o espetáculo.`;
    keyStoryline = `Primeiro encontro oficial entre ${teamA.tag} e ${teamB.tag} na ${stageLabel}.`;
  }

  return {
    regionA,
    regionB,
    sameRegionDuel,
    sharedRegion,
    tournamentEditionsCount,
    currentYear,
    regionADroughtYears: dA.droughtYears,
    regionBDroughtYears: dB.droughtYears,
    regionANeverWon: dA.neverWon,
    regionBNeverWon: dB.neverWon,
    lastRegionAWinner: dA.lastWinner,
    lastRegionBWinner: dB.lastWinner,
    tournamentTitlesA,
    tournamentTitlesB,
    reigningChampionSide,
    reigningChampionName: latestChamp?.teamName,
    previousFinalRematch: prevFinal
      ? { year: prevFinal.year, winnerName: prevFinal.winnerName }
      : undefined,
    storylineFacts,
    badges: badges.slice(0, 3),
    localTeaser: { title, monologue, keyStoryline },
  };
}
