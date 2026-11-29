import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "../..");
const deliverableDirectory = path.join(
  projectDirectory,
  "deliverables/scaffold-product-demo",
);
const recordingDirectory = path.join(deliverableDirectory, "playwright-take");
const rawVideo = path.join(recordingDirectory, "final.webm");
const recordingManifest = path.join(recordingDirectory, "final.json");
const workspaceDirectory = path.join(deliverableDirectory, ".build");
const visualVideo = path.join(workspaceDirectory, "visual.mp4");
const outputVideo = path.join(deliverableDirectory, "scaffold-product-demo.mp4");
const legacyDeliverableDirectory = path.join(
  projectDirectory,
  "deliverables/scaffold-planning-demo",
);
const introCard = path.join(legacyDeliverableDirectory, "scene-01-title.png");
const outroCard = path.join(legacyDeliverableDirectory, "scene-05-adjust.png");

const captions = [
  "A better starting point for multilingual learner support.",
  "Open a fictional Grade 4 reading sample.",
  "Name the lesson and the observable classroom moment.",
  "Keep the goal rigorous; target the language barrier.",
  "Review focused support and student-facing language.",
  "Adapt a complete lesson flow for the next class.",
  "Use evidence to fade, change, or increase support.",
];

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit" });
}

function probeDuration(file) {
  return Number(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        file,
      ],
      { encoding: "utf8" },
    ).trim(),
  );
}

function captionSvg(text) {
  const escapedText = text.replaceAll("&", "&amp;");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#f5f9fc"/><rect x="161" y="900" width="758" height="106" rx="28" fill="#102a43"/><text x="540" y="966" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#ffffff">${escapedText}</text></svg>`;
}

await mkdir(workspaceDirectory, { recursive: true });

const manifest = JSON.parse(await readFile(recordingManifest, "utf8"));
if (!Array.isArray(manifest.segments) || manifest.segments.length !== captions.length) {
  throw new Error(
    `Expected ${captions.length} recorded segments in ${recordingManifest}; found ${manifest.segments?.length ?? 0}.`,
  );
}

const captionImages = await Promise.all(
  captions.map(async (caption, index) => {
    const svg = path.join(workspaceDirectory, `caption-${index + 1}.svg`);
    await writeFile(svg, captionSvg(caption));
    run("qlmanage", ["-t", "-s", "1920", "-o", workspaceDirectory, svg]);
    return `${svg}.png`;
  }),
);

const rawDuration = probeDuration(rawVideo);
const appSourceLabels = manifest.segments
  .map((_, index) => `[appSource${index}]`)
  .join("");
const appFilters = [
  `[1:v]fps=30,settb=1/30,scale=1950:1097,crop=1920:1080,setsar=1,split=${captions.length}${appSourceLabels}`,
  ...manifest.segments.map((step, index) => {
    const start = Number(step.startSeconds).toFixed(3);
    const end = (Number(step.endSeconds) - 0.15).toFixed(3);
    return `[appSource${index}]trim=start=${start}:end=${end},setpts=PTS-STARTPTS[app${index}]`;
  }),
].join(";");

const captionFilters = captions
  .map(
    (_, index) =>
      `[${index + 3}:v]crop=1920:1080:0:840,fps=30,trim=duration=1,setpts=PTS-STARTPTS[caption${index}]`,
  )
  .join(";");
const sequence = ["intro"];
for (const index of captions.keys()) {
  sequence.push(`caption${index}`, `app${index}`);
}
sequence.push("outro");
const filterGraph = `[0:v]fps=30,fade=t=in:st=0:d=0.45,fade=t=out:st=4.35:d=0.65,setpts=PTS-STARTPTS[intro];${appFilters};[2:v]fps=30,fade=t=in:st=0:d=0.45,fade=t=out:st=4.2:d=0.8,setpts=PTS-STARTPTS[outro];${captionFilters};${sequence.map((name) => `[${name}]`).join("")}concat=n=${sequence.length}:v=1:a=0[out]`;

const recordingInputs = captionImages.flatMap((image) => [
  "-loop",
  "1",
  "-framerate",
  "30",
  "-t",
  String(rawDuration),
  "-i",
  image,
]);
run("ffmpeg", [
  "-y",
  "-loop",
  "1",
  "-framerate",
  "30",
  "-t",
  "5",
  "-i",
  introCard,
  "-i",
  rawVideo,
  "-loop",
  "1",
  "-framerate",
  "30",
  "-t",
  "5",
  "-i",
  outroCard,
  ...recordingInputs,
  "-filter_complex",
  filterGraph,
  "-map",
  "[out]",
  "-r",
  "30",
  "-pix_fmt",
  "yuv420p",
  "-c:v",
  "libx264",
  "-preset",
  "ultrafast",
  "-crf",
  "18",
  "-movflags",
  "+faststart",
  visualVideo,
]);

run("ffmpeg", [
  "-y",
  "-i",
  visualVideo,
  "-f",
  "lavfi",
  "-i",
  "anullsrc=channel_layout=stereo:sample_rate=48000",
  "-map",
  "0:v",
  "-map",
  "1:a",
  "-shortest",
  "-c:v",
  "libx264",
  "-preset",
  "ultrafast",
  "-crf",
  "18",
  "-c:a",
  "aac",
  "-b:a",
  "128k",
  "-movflags",
  "+faststart",
  outputVideo,
]);

console.log(`Product demo saved to ${outputVideo}`);
