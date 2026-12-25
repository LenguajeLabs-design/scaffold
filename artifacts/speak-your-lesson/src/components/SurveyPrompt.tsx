import { useEffect } from "react";
import { ArrowRight, MessageSquare } from "lucide-react";
import { FeedbackSurveyLink } from "@/components/FeedbackInvitation";
import { trackFunnelEvent } from "@/lib/analytics";
import "./survey-prompt.css";

/** Shown with the plan actions once a teacher has printed, copied or shared. */
export function SurveyPrompt({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    trackFunnelEvent("feedback_invitation_viewed", "lesson_plan_card");
  }, []);
  return (
    <section
      className="survey-prompt print:hidden"
      aria-labelledby="survey-prompt-heading"
      data-testid="survey-prompt"
    >
      <h2 id="survey-prompt-heading">
        <MessageSquare size={20} aria-hidden="true" />
        How did Scaffold do?
      </h2>
      <p>
        Tell us in a short survey, about 3–5 minutes. It opens in a new tab, so
        your plan stays here.
      </p>
      <div className="survey-prompt__choices">
        <FeedbackSurveyLink
          surface="lesson_plan_card"
          className="survey-prompt__go"
          onOpen={onClose}
        >
          Take the survey
          <ArrowRight size={18} aria-hidden="true" />
        </FeedbackSurveyLink>
        <button type="button" onClick={onClose}>
          No thanks
        </button>
      </div>
    </section>
  );
}
