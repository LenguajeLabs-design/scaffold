import { ClipboardPaste, ClipboardCheck, Printer } from "lucide-react";

/** A static guide to the workflow, rather than additional navigation. */
export function PlannerSteps() {
  return (
    <ol className="planner-steps" aria-label="Paste, check, print">
      {[
        {
          label: "Paste",
          detail: "Add your lesson and classroom notes.",
          Icon: ClipboardPaste,
        },
        {
          label: "Check",
          detail: "Review and adapt the suggested support.",
          Icon: ClipboardCheck,
        },
        {
          label: "Print",
          detail: "Take student materials and your plan to class.",
          Icon: Printer,
        },
      ].map(({ label, detail, Icon }, index) => (
        <li key={label}>
          <span className="planner-step-icon">
            <Icon size={18} aria-hidden="true" />
          </span>
          <div>
            <strong>
              {index + 1}. {label}
            </strong>
            <p>{detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
