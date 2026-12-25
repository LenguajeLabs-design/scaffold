import { useEffect, useRef, type ComponentProps } from "react";
import { ExternalLink, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { trackFunnelEvent } from "@/lib/analytics";

const FEEDBACK_SURVEY_URL =
  "https://forms.gle/Z1mp6eXSXDLXZEND7";

type FeedbackSurveyLinkProps = Omit<
  ComponentProps<"a">,
  "href" | "target" | "rel" | "onClick"
> & {
  surface: "lesson_plan_card" | "footer";
  onOpen?: () => void;
};

export function FeedbackSurveyLink({
  surface,
  onOpen,
  children,
  ...props
}: FeedbackSurveyLinkProps) {
  return (
    <a
      {...props}
      href={FEEDBACK_SURVEY_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        trackFunnelEvent("feedback_survey_clicked", surface);
        onOpen?.();
      }}
    >
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function FeedbackInvitation({ onOpen }: { onOpen: () => void }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const viewedRef = useRef(false);

  useEffect(() => {
    function trackView() {
      if (viewedRef.current) return;
      viewedRef.current = true;
      trackFunnelEvent("feedback_invitation_viewed", "lesson_plan_card");
    }
    if (!cardRef.current) return;
    if (!("IntersectionObserver" in window)) {
      trackView();
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !window.matchMedia("print").matches) {
          trackView();
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <Card
      ref={cardRef}
      role="region"
      aria-labelledby="feedback-invitation-heading"
      data-testid="feedback-invitation"
      className="border-border/80 bg-card shadow-none print:hidden"
    >
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-[var(--brand-blue-strong)]">
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="feedback-invitation-heading"
              className="text-base font-semibold tracking-tight text-foreground sm:text-lg"
            >
              Help Shape the Future of Scaffold
            </h2>
            <div className="mt-3 max-w-3xl space-y-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                Scaffold is currently inviting educators to help evaluate and
                improve the platform.
              </p>
              <p>
                Were the suggested scaffolds useful? Were the recommendations
                appropriate for your multilingual learners? Is there anything we
                could improve?
              </p>
              <p>
                Just a few minutes of your time would make a meaningful
                contribution to the development of Scaffold.
              </p>
            </div>
            <Button asChild variant="outline" className="mt-5 w-full sm:w-auto">
              <FeedbackSurveyLink surface="lesson_plan_card" onOpen={onOpen}>
                Share Your Feedback
                <ExternalLink aria-hidden="true" />
              </FeedbackSurveyLink>
            </Button>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Your participation is entirely voluntary. Honest feedback is
              always welcome.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
