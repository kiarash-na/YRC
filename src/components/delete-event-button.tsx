import { Trash2 } from "lucide-react";

import { ActionForm, SubmitButton } from "@/components/admin-action-form";
import { deleteEvent } from "@/lib/actions/admin";

/** Delete button with a browser confirm; on success it lands on the events list. */
export function DeleteEventButton({ eventId, title }: { eventId: string; title: string }) {
  return (
    <ActionForm
      action={deleteEvent.bind(null, eventId)}
      confirm={`Delete "${title}"? This also removes its QR codes and check-ins.`}
    >
      <SubmitButton
        variant="outline"
        size="sm"
        className="gap-1.5 text-destructive hover:bg-destructive/10"
        icon={<Trash2 className="size-3.5" />}
      >
        Delete
      </SubmitButton>
    </ActionForm>
  );
}
