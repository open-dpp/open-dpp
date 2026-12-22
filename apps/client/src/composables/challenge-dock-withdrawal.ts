import { useConfirm } from "primevue/useconfirm";
import { useI18n } from "vue-i18n";
import { useChallengeSessionStore } from "../stores/challenge-session.ts";

const TEXTS = "challengeMode.dock";

/**
 * Withdrawal from the dock: "Stop and delete recording" while the session runs, "Delete recording"
 * after its end. It asks once, in the decided words for each case, then deletes.
 */
export function useChallengeDockWithdrawal() {
  const { t } = useI18n();
  const confirm = useConfirm();
  const session = useChallengeSessionStore();

  function confirmWithdrawal({ running }: { running: boolean }): void {
    confirm.require({
      header: t(`${TEXTS}.confirmTitle`),
      message: running ? t(`${TEXTS}.confirmRunning`) : t(`${TEXTS}.confirmEnded`),
      icon: "pi pi-info-circle",
      rejectProps: { label: t(`${TEXTS}.keepIt`), severity: "secondary", outlined: true },
      // outlined: a filled danger button falls below the AA contrast (wayfinder #1476)
      acceptProps: { label: t(`${TEXTS}.delete`), severity: "danger", outlined: true },
      accept: () => session.withdraw(),
    });
  }

  return { confirmWithdrawal };
}
