import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ALL_LEAGUES,
  acceptClubJobOffer,
  acceptIncomingOffer,
  advanceCareerRound,
  answerCareerPressQuestion,
  closeCareerPressSession,
  completeCareerNegotiation,
  counterIncomingOffer,
  createNewManagerCareer,
  dismissLatestSeasonRecap,
  executeTransferAttempt,
  firePlayer,
  fireStaffMember,
  hireStaffMember,
  loadManagerCareer,
  reallocateCareerBudget,
  rejectIncomingOffer,
  resolveCareerSquadEvent,
  saveManagerCareer,
  selectSponsorContract,
  setCareerFeatureFlag,
  startNextCareerSplit,
  toggleStarterStatus,
  type ManagerCareerState,
  type NewCareerConfig,
} from "@/lib/lol/manager-career";
import { ManagerSetupWizard } from "@/components/manager/ManagerSetupWizard";
import { ManagerDashboard } from "@/components/manager/ManagerDashboard";

export const Route = createFileRoute("/manager")({
  head: () => ({ meta: [{"title": "Modo Manager — LOL Esports"}, {"name": "description", "content": "Gerencie sua carreira, elenco, transferências e temporadas no Modo Manager."}, {"property": "og:title", "content": "Modo Manager — LOL Esports"}, {"property": "og:description", "content": "Gerencie sua carreira, elenco, transferências e temporadas no Modo Manager."}, {"property": "og:type", "content": "website"}, {"name": "twitter:card", "content": "summary_large_image"}] }),
  component: ManagerCareerPage,
});

function ManagerCareerPage() {
  const [hydrated, setHydrated] = useState(false);
  const [career, setCareer] = useState<ManagerCareerState | null>(null);

  useEffect(() => {
    setCareer(loadManagerCareer());
    setHydrated(true);
  }, []);

  const commit = (updater: (prev: ManagerCareerState) => ManagerCareerState) => {
    setCareer((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveManagerCareer(next);
      return next;
    });
  };

  const handleStartCareer = (config: NewCareerConfig) => {
    const fresh = createNewManagerCareer(config);
    saveManagerCareer(fresh);
    setCareer(fresh);
  };

  const handleResetCareer = () => {
    saveManagerCareer(null);
    setCareer(null);
  };

  const handleSimulateUntilStageEnd = () => {
    commit((prev) => {
      let cur = prev;
      const startStage = cur.international?.active
        ? "intl"
        : cur.leagues[cur.userLeague].stage;

      for (let guard = 0; guard < 30; guard++) {
        const isDone =
          ALL_LEAGUES.every((l) => cur.leagues[l].stage === "completed") &&
          (!cur.international || cur.international.completed);
        if (isDone) break;

        if (startStage === "intl") {
          if (cur.international?.completed) break;
        } else {
          if (cur.leagues[cur.userLeague].stage !== startStage) break;
        }
        cur = advanceCareerRound(cur);
      }
      return cur;
    });
  };

  if (!hydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink text-xs uppercase tracking-widest text-gold">
        Carregando escritório do Manager...
      </div>
    );
  }

  if (!career) {
    return <ManagerSetupWizard onStartCareer={handleStartCareer} />;
  }

  return (
    <ManagerDashboard
      state={career}
      onAdvanceRound={(forcedResult) =>
        commit((prev) => advanceCareerRound(prev, forcedResult))
      }
      onSimulateUntilStageEnd={handleSimulateUntilStageEnd}
      onStartNextSplit={() => commit((prev) => startNextCareerSplit(prev))}
      onFirePlayer={(playerId) => commit((prev) => firePlayer(prev, playerId))}
      onToggleStarter={(playerId) =>
        commit((prev) => toggleStarterStatus(prev, playerId))
      }
      onHireStaff={(staffId) => commit((prev) => hireStaffMember(prev, staffId))}
      onFireStaff={(staffId) => commit((prev) => fireStaffMember(prev, staffId))}
      onSelectSponsor={(sponsorId) =>
        commit((prev) => selectSponsorContract(prev, sponsorId))
      }
      onAcceptIncomingOffer={(offerId) =>
        commit((prev) => acceptIncomingOffer(prev, offerId))
      }
      onRejectIncomingOffer={(offerId, giveRetentionBonus) =>
        commit((prev) => rejectIncomingOffer(prev, offerId, giveRetentionBonus))
      }
      onCounterIncomingOffer={(offerId, counter) => {
        const { nextState, result } = counterIncomingOffer(career, offerId, counter);
        if (nextState !== career) {
          saveManagerCareer(nextState);
          setCareer(nextState);
        }
        return result;
      }}
      onCompleteNegotiation={(session) =>
        commit((prev) => completeCareerNegotiation(prev, session))
      }
      onReallocateBudget={(wageDeltaPerRoundK) =>
        commit((prev) => reallocateCareerBudget(prev, wageDeltaPerRoundK))
      }
      onAcceptJobOffer={(offerId) =>
        commit((prev) => acceptClubJobOffer(prev, offerId))
      }
      onToggleFeatureFlag={(key, enabled) =>
        commit((prev) => setCareerFeatureFlag(prev, key, enabled))
      }
      onAnswerPress={(questionId, optionId) =>
        commit((prev) => answerCareerPressQuestion(prev, questionId, optionId))
      }
      onClosePress={() => commit((prev) => closeCareerPressSession(prev))}
      onResolveSquadEvent={(eventId, choiceId) =>
        commit((prev) => resolveCareerSquadEvent(prev, eventId, choiceId))
      }
      onDismissSeasonRecap={() =>
        commit((prev) => dismissLatestSeasonRecap(prev))
      }
      onSubmitTransfer={(params) => {
        const { nextState, evalResult } = executeTransferAttempt(career, params);
        if (nextState !== career) {
          saveManagerCareer(nextState);
          setCareer(nextState);
        }
        return evalResult;
      }}
      onResetCareer={handleResetCareer}
    />
  );
}
