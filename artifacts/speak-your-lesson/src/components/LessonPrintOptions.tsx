import { useState } from "react";
import type { LessonPlan } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { printStages } from "@/lib/lesson-print-presentation";
import {
  printedTiming,
  readLessonTiming,
  type LessonTiming,
} from "@/lib/lesson-timing";

export type TeacherPrintSettings = {
  includeReasoning: boolean;
  lessonTiming?: LessonTiming;
};
export function LessonPrintOptions({
  lesson,
  lessonTiming,
  onClose,
  onReturnFocus,
  onPrint,
}: {
  lesson: LessonPlan;
  lessonTiming?: LessonTiming;
  onClose: () => void;
  onReturnFocus: () => void;
  onPrint: (settings: TeacherPrintSettings) => void;
}) {
  const [includeReasoning, setIncludeReasoning] = useState(false);
  const [minutes, setMinutes] = useState(() => printedTiming(lessonTiming));
  const stages = printStages.filter(({ key }) => lesson[key]?.trim());
  const total = stages.reduce(
    (sum, { key }) => sum + Number(minutes[key] || 0),
    0,
  );
  const proposed = lessonTiming && {
    lessonLength: lessonTiming.lessonLength,
    stepMinutes: Object.fromEntries(
      stages
        .filter(({ key }) => minutes[key]?.trim())
        .map(({ key }) => [key, Number(minutes[key])]),
    ),
  };
  const enteredTiming = readLessonTiming(proposed, lesson);
  const otherMinutes = stages
    .filter(({ key }) => key !== "mainActivity")
    .reduce((sum, { key }) => sum + Number(minutes[key] || 0), 0);
  const mainMinutesToFit = lessonTiming
    ? Number((lessonTiming.lessonLength - otherMinutes).toFixed(10))
    : 0;
  const hasMainActivity = stages.some(({ key }) => key === "mainActivity");
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-32px)] overflow-y-auto [overflow-wrap:anywhere] print:hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onReturnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Print teacher plan</DialogTitle>
          <DialogDescription>
            Teaching at a glance, lesson flow, then listening, support and
            notes. Long plans continue onto extra pages.
          </DialogDescription>
        </DialogHeader>
        <label className="flex min-h-12 cursor-pointer items-center gap-[12px] rounded-xl border border-input p-[12px] text-sm font-medium">
          <input
            type="checkbox"
            className="h-[24px] w-[24px] shrink-0 accent-[var(--scaffold-accent)] focus-visible:outline-2 focus-visible:outline-offset-4"
            checked={includeReasoning}
            onChange={(event) => setIncludeReasoning(event.target.checked)}
          />
          <span className="min-w-0">Include reasoning</span>
        </label>
        {lessonTiming ? (
          <fieldset className="min-w-0 space-y-3">
            <legend className="mb-2 text-sm font-semibold">
              Step timing · {lessonTiming.lessonLength} minute lesson
            </legend>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Edit any step; Fit changes only the main activity. Print saves
              your times as entered in this browser, even when totals differ.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {stages.map(({ key, label }) => (
                <label className="space-y-1.5 text-sm" key={key}>
                  <span>{label} (minutes)</span>
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={minutes[key] ?? ""}
                    onChange={(event) =>
                      setMinutes((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    aria-label={`${label} minutes`}
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="text-sm text-muted-foreground">
                Steps add up to {Number(total.toFixed(10))} of{" "}
                {lessonTiming.lessonLength} min
              </p>
              {hasMainActivity && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-12 whitespace-normal"
                  disabled={mainMinutesToFit < 0}
                  onClick={() =>
                    setMinutes((current) => ({
                      ...current,
                      mainActivity: String(mainMinutesToFit),
                    }))
                  }
                >
                  Fit to {lessonTiming.lessonLength} min
                </Button>
              )}
            </div>
            {hasMainActivity && mainMinutesToFit < 0 && (
              <p className="text-sm leading-relaxed text-muted-foreground">
                The other steps already exceed the lesson length. Shorten one
                of them before fitting the main activity. You can still print
                your times as entered.
              </p>
            )}
          </fieldset>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            No schedule will print. To add one, enter a Lesson length beside
            Print first.
          </p>
        )}
        <p className="rounded-xl bg-muted p-3 text-sm leading-relaxed">
          In the browser print settings, turn off{" "}
          <strong>Headers and footers</strong> to remove automatic dates and web
          addresses, such as <span>127.0.0.1</span>. This also works for the
          student page.
        </p>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-12 whitespace-normal"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="h-auto min-h-12 whitespace-normal"
            onClick={() =>
              onPrint({ includeReasoning, lessonTiming: enteredTiming })
            }
          >
            Print teacher plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
