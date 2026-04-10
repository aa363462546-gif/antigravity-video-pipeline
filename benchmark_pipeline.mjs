import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const lang = process.argv[2] || "zh";
const mode = process.argv[3] || "preview";
const label = process.argv[4] || `${lang}_${mode}_${Date.now()}`;

const sampleText =
  lang === "en"
    ? "Open-source AI groups launched a new infrastructure push this week. The initiative focuses on shared training pipelines, common safety tooling, and lower deployment cost for enterprise teams. Supporters say this could reduce dependence on closed vendors."
    : "今天市场出现了一个明显变化。很多人以为这只是短期波动，但核心信号其实更偏向结构性拐点。我们先看价格，再看资金，最后看预期差。";

const textPath = path.join(__dirname, `.pipeline-temp/benchmark_${label}.txt`);
const outputPath = path.join(__dirname, `out/benchmark_${label}.mp4`);
fs.mkdirSync(path.dirname(textPath), { recursive: true });
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(textPath, sampleText, "utf-8");

const timings = {};
const lines = [];

const child = spawn(
  "node",
  ["execute_pipeline.mjs", lang, textPath, outputPath, mode],
  {
    cwd: __dirname,
    env: {
      ...process.env,
      PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ""}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

const parseLine = (line) => {
  lines.push(line);
  const match = line.match(/^\[TIMING\]\s+([A-Z_]+)\s+elapsed=([^\s|]+)\s+\|\s+elapsedMs=(\d+)/);
  if (match) {
    timings[match[1]] = {
      human: match[2],
      ms: Number(match[3]),
    };
  }
};

for (const stream of [child.stdout, child.stderr]) {
  stream.on("data", (chunk) => {
    chunk
      .toString()
      .split("\n")
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .forEach(parseLine);
  });
}

child.on("close", (code) => {
  const summary = {
    lang,
    mode,
    code,
    outputPath,
    timings,
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(code ?? 1);
});
