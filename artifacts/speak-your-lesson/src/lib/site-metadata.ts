export const SITE_URL = "https://scaffolded.app";
export const SOCIAL_IMAGE_PATH = "/scaffold-social.png";

export const PUBLIC_PAGES = [
  {
    path: "/",
    title: "Scaffold | Lesson support for multilingual learners",
    description: "Turn rough lesson notes into a reviewable support plan with learning goals, language objectives, sentence frames, and guidance for adjusting support.",
  },
  {
    path: "/planner",
    title: "Lesson Planner | Scaffold",
    description: "Plan support for multilingual learners using your lesson task and classroom observations. Review goals, language supports, lesson flow, and evidence for fading support.",
  },
  {
    path: "/classroom-copilot",
    title: "Classroom Copilot | Scaffold",
    description: "Describe a classroom moment and get a focused instructional suggestion, useful vocabulary, and sentence frames to review and adapt for multilingual learners.",
  },
  {
    path: "/about",
    title: "About and Methodology | Scaffold",
    description: "Learn how Scaffold supports teacher judgment, uses task-specific Language Support Levels, and handles generated suggestions, privacy, and educator responsibilities.",
  },
] as const;

export function normalizePagePath(path: string): string {
  return path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
}

export function metadataForPath(path: string) {
  const normalized = normalizePagePath(path);
  const alias = normalized === "/landing-preview";
  const page = PUBLIC_PAGES.find((item) => item.path === (alias ? "/" : normalized));
  const preview = normalized === "/pathway-preview";
  const canonicalPath = page?.path ?? (preview ? "/pathway-preview" : "/");
  return {
    title: page?.title ?? (preview ? "Language Pathway Preview | Scaffold" : "Page unavailable | Scaffold"),
    description: page?.description ?? "Return to Scaffold to plan instructional support for multilingual learners.",
    canonical: `${SITE_URL}${canonicalPath === "/" ? "/" : `${canonicalPath}/`}`,
    image: `${SITE_URL}${SOCIAL_IMAGE_PATH}`,
    robots: page && !alias ? "index, follow" : "noindex, follow",
  };
}

export function applicationStructuredData() {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Scaffold",
    url: `${SITE_URL}/`,
    description: PUBLIC_PAGES[0].description,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web",
  };
}

export function updatePageMetadata(path: string) {
  const metadata = metadataForPath(path);
  document.title = metadata.title;
  for (const [attribute, name, content] of [
    ["name", "description", metadata.description],
    ["name", "robots", metadata.robots],
    ["property", "og:type", "website"],
    ["property", "og:site_name", "Scaffold"],
    ["property", "og:title", metadata.title],
    ["property", "og:description", metadata.description],
    ["property", "og:url", metadata.canonical],
    ["property", "og:image", metadata.image],
    ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"],
    ["property", "og:image:alt", "Scaffold — thoughtful lesson support for multilingual learners"],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:title", metadata.title],
    ["name", "twitter:description", metadata.description],
    ["name", "twitter:image", metadata.image],
    ["name", "twitter:image:alt", "Scaffold — thoughtful lesson support for multilingual learners"],
  ]) {
    let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`);
    if (!tag) {
      tag = document.createElement("meta");
      tag.setAttribute(attribute, name);
      document.head.append(tag);
    }
    tag.content = content;
  }
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.append(canonical);
  }
  canonical.href = metadata.canonical;
}
