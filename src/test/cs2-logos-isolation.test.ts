import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CS2_ALL_TEAMS_DB, buildCs2InitialCareer, buildCs2SeedChampionships } from "../lib/lol/cs2-seed";
import { getCs2OfficialLogo, getCs2TournamentLogo } from "../lib/lol/cs2-logos";
import { OFFICIAL_REGION_LOGOS } from "../lib/lol/official-logos";
import { buildTeamFlagLookup, resolveTeamFlag } from "../lib/lol/team-flag";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");

describe("CS2 logos & LoL isolation", () => {
  it("todos os 104 times de CS2 possuem logo válida, sem proxy Liquipedia quebrado e com arquivos locais existentes", () => {
    expect(CS2_ALL_TEAMS_DB.length).toBeGreaterThanOrEqual(100);
    const missing: string[] = [];
    const brokenProxy: string[] = [];
    const missingFiles: string[] = [];

    for (const team of CS2_ALL_TEAMS_DB) {
      const logo = getCs2OfficialLogo(team.name, team.tag);
      if (!logo) {
        missing.push(`${team.name} (${team.tag})`);
        continue;
      }
      if (logo.includes("wsrv.nl/?url=liquipedia.net")) {
        brokenProxy.push(`${team.name}: ${logo}`);
      }
      if (logo.startsWith("/logos/")) {
        const diskPath = path.join(PUBLIC_DIR, logo.replace(/^\//, ""));
        if (!existsSync(diskPath) || statSync(diskPath).size === 0) {
          missingFiles.push(`${team.name}: ${logo}`);
        }
      }
    }

    expect(missing).toEqual([]);
    expect(brokenProxy).toEqual([]);
    expect(missingFiles).toEqual([]);
  });

  it("torneios e career iniciais de CS2 são isolados (game: cs2) com logos válidas e não alteram LoL", () => {
    const champs = buildCs2SeedChampionships();
    expect(champs.length).toBeGreaterThan(0);
    for (const c of champs) {
      expect(c.game).toBe("cs2");
      for (const t of c.teams) {
        expect(t.game).toBe("cs2");
        expect(t.logo).toBeTruthy();
        expect(t.logo).not.toContain("wsrv.nl/?url=liquipedia.net");
      }
    }

    expect(getCs2TournamentLogo("IEM Cologne Major 2026")).toBe("/logos/cs2/tourney-iem.png");
    expect(getCs2TournamentLogo("PGL Major Singapore 2026")).toBe("/logos/cs2/tourney-pgl.png");
    expect(getCs2TournamentLogo("ESL Pro League S24")).toBe("/logos/cs2/tourney-esl.png");
    expect(getCs2TournamentLogo("BLAST Bounty Summer 2026")).toBe("/logos/cs2/tourney-blast.png");

    const initCareer = buildCs2InitialCareer();
    for (const team of Object.values(initCareer.teams)) {
      expect(team.logo).toBeTruthy();
      expect(team.logo).not.toContain("wsrv.nl/?url=liquipedia.net");
    }

    // Isolamento LoL intacto
    expect(OFFICIAL_REGION_LOGOS.CBLOL).toBe("/logos/cblol-logo.png");
  });

  it("resolve bandeiras nacionais reais dos times de CS2 no ranking sem afetar LoL", () => {
    const cs2Lookup = buildTeamFlagLookup({ championships: [], game: "cs2" });
    expect(resolveTeamFlag("FURIA", cs2Lookup)).toBe("BR");
    expect(resolveTeamFlag("The MongolZ", cs2Lookup)).toBe("MN");
    expect(resolveTeamFlag("Team Spirit", cs2Lookup)).toBe("RU");
    expect(resolveTeamFlag("Natus Vincere", cs2Lookup)).toBe("UA");
    expect(resolveTeamFlag("Vitality", cs2Lookup)).toBe("FR");
    expect(resolveTeamFlag("Aurora", cs2Lookup)).toBe("TR");
    expect(resolveTeamFlag("Sharks", cs2Lookup)).toBe("BR");
  });
});
