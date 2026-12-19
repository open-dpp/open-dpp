// PROTOTYPE (wayfinder #1429, map #1413). Throwaway: deleting a Replay behind one confirmation
// (#1424: it removes what a withdrawal removes). Here it only drops the stub row.
import { useConfirm } from "primevue/useconfirm";
import { useToast } from "primevue/usetoast";
import { deleteSession, type ProtoSession } from "./replay-prototype-data.ts";
import { useReplayLang } from "./use-replay-lang.ts";

export function useDeleteReplay(onDeleted: () => void = () => {}) {
  const confirm = useConfirm();
  const toast = useToast();
  const { rt } = useReplayLang();

  return (session: ProtoSession) =>
    confirm.require({
      header: rt("deleteHeader"),
      message: rt("deleteMessage", { name: session.name }),
      acceptLabel: rt("delete"),
      rejectLabel: rt("cancel"),
      acceptClass: "p-button-danger",
      accept: () => {
        deleteSession(session.id);
        toast.add({ severity: "success", summary: rt("deleted"), life: 3000 });
        onDeleted();
      },
    });
}
