import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(project, "dist/public");
const server = await createServer({
  configFile: path.join(project, "vite.config.ts"),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: "custom",
});

function escape(value) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

try {
  const { PUBLIC_PAGES, SITE_URL, metadataForPath, applicationStructuredData } =
    await server.ssrLoadModule("/src/lib/site-metadata.ts");
  const { renderPublicPage } = await server.ssrLoadModule("/src/public-pages.tsx");
  const template = await readFile(path.join(output, "index.html"), "utf8");
  function htmlFor(route) {
    const meta = metadataForPath(route);
    const tags = [
      `<meta name="description" content="${escape(meta.description)}" />`,
      `<meta name="robots" content="${meta.robots}" />`,
      ...(meta.canonical ? [`<link rel="canonical" href="${meta.canonical}" />`] : []),
      ...Object.entries({
        "og:type": "website", "og:site_name": "Scaffold", "og:title": meta.title,
        "og:description": meta.description, ...(meta.canonical ? { "og:url": meta.canonical } : {}), "og:image": meta.image,
        "og:image:width": "1200", "og:image:height": "630",
        "og:image:alt": "Scaffold — thoughtful lesson support for multilingual learners",
      }).map(([name, content]) => `<meta property="${name}" content="${escape(content)}" />`),
      ...Object.entries({
        "twitter:card": "summary_large_image", "twitter:title": meta.title,
        "twitter:description": meta.description, "twitter:image": meta.image,
        "twitter:image:alt": "Scaffold — thoughtful lesson support for multilingual learners",
      }).map(([name, content]) => `<meta name="${name}" content="${escape(content)}" />`),
      ...(route === "/" ? [`<script type="application/ld+json">${JSON.stringify(applicationStructuredData()).replaceAll("<", "\\u003c")}</script>`] : []),
    ].join("\n    ");
    return template
      .replace(/<title>[^<]*<\/title>/, `<title>${escape(meta.title)}</title>`)
      .replace(/\s*<meta (?:name="description"|property="og:[^"]+")[^>]*>/g, "")
      .replace("</head>", `    ${tags}\n  </head>`)
      .replace('<div id="root"></div>', `<div id="root">${renderPublicPage(route)}</div>`);
  }
  for (const route of [...PUBLIC_PAGES.map((page) => page.path), "/landing-preview", "/shared"]) {
    const directory = route === "/" ? output : path.join(output, route.slice(1));
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "index.html"), htmlFor(route));
  }
  // An unlisted preview needs direct-entry HTML on Pages, but no sitemap link.
  if (process.env.VITE_PATHWAY_PREVIEW === "true") {
    await mkdir(path.join(output, "pathway-preview"), { recursive: true });
    await writeFile(path.join(output, "pathway-preview/index.html"), htmlFor("/pathway-preview"));
  }
  // Keep the standalone policy identical to the policy inside About.
  const { PRIVACY_SECTIONS, PRIVACY_UPDATED } = await server.ssrLoadModule("/src/lib/privacy-policy.ts");
  const policyTemplate = await readFile(path.join(project, "public/privacy.html"), "utf8");
  const policyBody = `<main><h1>Scaffold Privacy Policy</h1><p class="updated">Last updated: ${escape(PRIVACY_UPDATED)}</p>${PRIVACY_SECTIONS.map(section => `<section><h2>${escape(section.title)}</h2>${section.paragraphs.map(paragraph => `<p>${escape(paragraph)}</p>`).join("")}</section>`).join("")}<p><a href="./">Return to Scaffold</a></p></main>`;
  await writeFile(path.join(output, "privacy.html"), policyTemplate.replace(/<main>[\s\S]*?<\/main>/, policyBody));
  await writeFile(path.join(output, "404.html"), htmlFor("/404"));
  await writeFile(path.join(output, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  await writeFile(path.join(output, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PUBLIC_PAGES.map((page) => `  <url><loc>${metadataForPath(page.path).canonical}</loc></url>`).join("\n")}\n</urlset>\n`);
  await writeFile(path.join(output, ".nojekyll"), "");
  console.log("Built public routes, page metadata, informational HTML, robots.txt, sitemap.xml, and 404 page.");
} finally {
  await server.close();
}
