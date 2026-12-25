import { renderToStaticMarkup } from "react-dom/server";
import { Router } from "wouter";
import LandingPreview from "./pages/LandingPreview";
import Legal from "./pages/Legal";
import NotFound from "./pages/not-found";

// Render the real informational pages into the published HTML. The interactive
// app mounts over these same components when JavaScript becomes available.
export function renderPublicPage(path: string): string {
  if (path === "/" || path === "/landing-preview") {
    return renderToStaticMarkup(
      <LandingPreview
        onExploreSample={() => undefined}
        onStartPlanning={() => undefined}
        onStartFromMaterials={() => undefined}
      />,
    );
  }
  if (path === "/about") {
    return renderToStaticMarkup(<Router ssrPath="/about"><Legal /></Router>);
  }
  if (path === "/planner" || path === "/classroom-copilot") {
    return renderToStaticMarkup(
      <main className="mx-auto max-w-4xl px-5 py-16">
        <h1 className="text-4xl font-semibold text-primary">
          {path === "/planner" ? "Plan a lesson" : "Classroom Copilot"}
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {path === "/planner"
            ? "Turn your lesson task and classroom observations into a reviewable support plan for multilingual learners, with content and language goals, sentence frames, and guidance for adjusting support."
            : "Describe a classroom moment to get a focused teacher move, useful vocabulary, and sentence frames to review and adapt for multilingual learners."}
        </p>
        <p className="mt-4 text-sm text-muted-foreground">Teacher judgment guides every plan. We look for names and personal details, but please check. Submitted planning text goes to Scaffold’s API and OpenAI. Leave out confidential student information.</p>
        <noscript><p className="mt-4">Enable JavaScript to use the planning tools. <a href="/about/">Read about Scaffold and its methodology.</a></p></noscript>
      </main>,
    );
  }
  if (path === "/shared") {
    return renderToStaticMarkup(
      <main className="mx-auto max-w-4xl px-5 py-16">
        <h1 className="text-4xl font-semibold text-primary">Opening the shared plan…</h1>
        <noscript><p className="mt-4">Enable JavaScript to open this plan.</p></noscript>
      </main>,
    );
  }
  if (path === "/404") return renderToStaticMarkup(<NotFound />);
  return "";
}
