import { useState } from "react";
import { useAccountSession } from "@/components/account-session";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// A teacher's work in this browser. Display choices, such as output language, stay.
const SAVED_WORK_KEYS = [
  "scaffold-lesson-library",
  "scaffold-pathway-library",
  "scaffold-copilot-sessions",
];

export function DeleteAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { account, deleteAccount } = useAccountSession();
  const [isDeleting, setIsDeleting] = useState(false);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      if (!accountDeleted) {
        await deleteAccount();
        setAccountDeleted(true);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Your account could not be deleted. Please try again.");
      setIsDeleting(false);
      return;
    }
    try {
      SAVED_WORK_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {
      setError("Your account was deleted, but this browser could not be cleared. Allow browser storage and try again.");
      setIsDeleting(false);
      return;
    }
    // A full load drops every copy still held in memory.
    window.location.assign(import.meta.env.BASE_URL);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (isDeleting) return;
        setError(null);
        onOpenChange(next);
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border-border/80 bg-card sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete your Scaffold account?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes {account?.email ? `the account for ${account.email}` : "your account"}, with its saved
            plans, pathways and shared links. Shared links will stop working. It also clears all plans, pathways
            and Copilot sessions saved in this browser. This can’t be undone.
          </AlertDialogDescription>
          <p className="text-sm text-muted-foreground">
            Your Google account isn’t affected. Print or copy anything you want to keep first.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>{accountDeleted ? "Close" : "Keep my account"}</AlertDialogCancel>
          <AlertDialogAction
            className="border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={isDeleting}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {isDeleting ? "Deleting…" : accountDeleted ? "Clear this browser" : "Delete my account"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
