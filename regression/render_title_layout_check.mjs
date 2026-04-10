import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const tempDir = path.join(projectRoot, ".pipeline-temp", "regression");
const propsPath = path.join(tempDir, "title-layout-props.json");
const outputPath = path.join(tempDir, "title-layout-check.png");

fs.mkdirSync(tempDir, { recursive: true });

const props = {
  videoTitle:
    "Tesla's Robotaxi Platform Shift Could Reshape the Economics of Autonomous Ride-Hailing Faster Than Most Investors Expect",
  coverSubtitle:
    "A long English headline should wrap cleanly across multiple lines before any truncation happens.",
  endingText:
    "The regression check should preserve readable English title wrapping on cover, section, and ending scenes.",
  language: "en",
  audioFile: "jobs/1775804574569/audio_kokoro.wav",
  audioDurationMs: 12000,
  introFrames: 90,
  outroFrames: 150,
  subtitles: [],
  scenes: [
    {
      title:
        "Tesla's Robotaxi Platform Shift Could Reshape the Economics of Autonomous Ride-Hailing Faster Than Most Investors Expect",
      body: "Section titles should wrap and scale before any early ellipsis appears.",
      highlight: "Robotaxi",
      bgVideo: "tesla_s1.mp4",
      accentColor: "#E31937",
      startMs: 0,
      endMs: 8000,
    },
  ],
};

fs.writeFileSync(propsPath, `${JSON.stringify(props, null, 2)}\n`, "utf-8");

const child = spawn(
  "npx",
  ["remotion", "still", "MyComp", outputPath, "--frame=30", `--props=${propsPath}`],
  {
    cwd: projectRoot,
    env: {
      ...process.env,
      PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ""}`,
    },
    stdio: "inherit",
  },
);

child.on("close", (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }
  if (!fs.existsSync(outputPath)) {
    console.error(`Missing render artifact: ${outputPath}`);
    process.exit(1);
  }

  console.log(`rendered: ${outputPath}`);
});
