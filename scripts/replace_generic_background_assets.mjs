import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const packsRoot = path.join(projectRoot, "public", "background-packs");
const archiveRoot = path.join(projectRoot, ".pipeline-temp", "background-pack-replacements");
const REQUEST_TIMEOUT_MS = 30_000;

const REPLACEMENT_PLAN = {
  "abstract-tech": {
    replacePatterns: [/^broll_scene[123]\.mp4$/i],
    queries: [
      "artificial intelligence data infrastructure",
      "server room blinking lights",
      "semiconductor chip factory",
      "coding screen dark interface",
      "futuristic digital interface",
      "cloud computing hardware",
      "robotic automation machinery",
    ],
  },
  "finance-market": {
    replacePatterns: [/^broll_scene[123]\.mp4$/i],
    queries: [
      "stock exchange market screen",
      "financial chart trading monitors",
      "business district skyline finance",
      "trading desk market data",
      "economy analytics dashboard",
      "investor office stock charts",
      "financial terminal screen",
    ],
  },
  "global-business": {
    replacePatterns: [/^broll_scene[123]\.mp4$/i],
    queries: [
      "executive office city skyline",
      "corporate headquarters building",
      "startup workspace modern office",
      "business meeting conference room",
      "office teamwork laptops",
      "corporate lobby interior",
      "company campus exterior",
    ],
  },
};

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function loadApiKey() {
  if (process.env.PEXELS_API_KEY?.trim()) {
    return process.env.PEXELS_API_KEY.trim();
  }
  throw new Error("缺少 PEXELS_API_KEY");
}

function listVideoFiles(dirPath) {
  return fs
    .readdirSync(dirPath)
    .filter((file) => /\.(mp4|mov)$/i.test(file))
    .sort();
}

function scoreVideoFile(file) {
  const width = Number(file.width ?? 0);
  const height = Number(file.height ?? 0);
  const quality = `${file.quality ?? ""}`.toLowerCase();
  const isLandscape = width >= height;
  const hdBonus = quality === "uhd" ? 1500 : quality === "hd" ? 1000 : 0;
  const aspectBonus = isLandscape ? 500_000_000 : 0;
  return hdBonus + aspectBonus + width * height;
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function pickBestVideo(videos, usedIds) {
  const candidates = [];

  for (const video of videos) {
    if (!video?.id || usedIds.has(video.id)) {
      continue;
    }

    const chosenFile = [...(video.video_files ?? [])].sort(
      (a, b) => scoreVideoFile(b) - scoreVideoFile(a),
    )[0];
    if (!chosenFile?.link) {
      continue;
    }

    candidates.push({
      id: video.id,
      link: chosenFile.link,
      width: chosenFile.width ?? 0,
      height: chosenFile.height ?? 0,
      quality: chosenFile.quality ?? "",
    });
  }

  candidates.sort((a, b) => scoreVideoFile(b) - scoreVideoFile(a));
  return candidates[0] ?? null;
}

async function searchPexelsVideos(apiKey, query) {
  const url = new URL("https://api.pexels.com/videos/search");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", "10");
  url.searchParams.set("orientation", "landscape");
  url.searchParams.set("size", "medium");

  const response = await fetch(url, {
    headers: { Authorization: apiKey },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Pexels search failed: ${response.status}`);
  }

  return response.json();
}

async function downloadBinary(url, outputPath) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`下载失败: ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  fs.writeFileSync(outputPath, Buffer.from(arrayBuffer));
}

function archiveFiles(packName, filenames) {
  const archived = [];
  const packDir = path.join(packsRoot, packName);
  const archiveDir = path.join(archiveRoot, packName);
  ensureDir(archiveDir);

  for (const filename of filenames) {
    const src = path.join(packDir, filename);
    const dst = path.join(archiveDir, filename);
    if (fs.existsSync(src)) {
      fs.renameSync(src, dst);
      archived.push(filename);
    }
  }

  return archived;
}

async function replacePack(packName, apiKey, globalUsedIds) {
  const config = REPLACEMENT_PLAN[packName];
  const packDir = path.join(packsRoot, packName);
  const existing = listVideoFiles(packDir);
  const toReplace = existing.filter((file) =>
    config.replacePatterns.some((pattern) => pattern.test(file)),
  );
  const report = {
    packName,
    replacedOldFiles: [],
    downloadedNewFiles: [],
    failedKeywords: [],
    finalCount: existing.length,
  };

  if (toReplace.length === 0) {
    return report;
  }

  report.replacedOldFiles = archiveFiles(packName, toReplace);
  let sequence = listVideoFiles(packDir).length + 1;
  const localUsedIds = new Set();

  for (const query of config.queries) {
    if (report.downloadedNewFiles.length >= report.replacedOldFiles.length) {
      break;
    }

    try {
      console.log(`[REPLACE] pack=${packName} query="${query}" searching`);
      const data = await searchPexelsVideos(apiKey, query);
      const best = pickBestVideo(
        data.videos ?? [],
        new Set([...globalUsedIds, ...localUsedIds]),
      );
      if (!best) {
        console.log(`[REPLACE] pack=${packName} query="${query}" no-match`);
        report.failedKeywords.push(query);
        continue;
      }

      const filename = `${String(sequence).padStart(2, "0")}_${slugify(query)}_pexels_${best.id}.mp4`;
      const outputPath = path.join(packDir, filename);
      console.log(
        `[REPLACE] pack=${packName} query="${query}" downloading=${filename} ${best.width}x${best.height} ${best.quality}`,
      );
      await downloadBinary(best.link, outputPath);
      report.downloadedNewFiles.push({
        filename,
        query,
        width: best.width,
        height: best.height,
        quality: best.quality,
      });
      console.log(`[REPLACE] pack=${packName} saved=${filename}`);
      globalUsedIds.add(best.id);
      localUsedIds.add(best.id);
      sequence += 1;
    } catch (error) {
      console.log(`[REPLACE] pack=${packName} query="${query}" failed=${error.message}`);
      report.failedKeywords.push(`${query} (${error.message})`);
    }
  }

  report.finalCount = listVideoFiles(packDir).length;
  if (report.finalCount < 6) {
    throw new Error(`替换后素材不足: pack=${packName} final=${report.finalCount}`);
  }

  return report;
}

async function main() {
  const apiKey = loadApiKey();
  ensureDir(archiveRoot);
  const globalUsedIds = new Set();
  const reports = [];

  for (const packName of Object.keys(REPLACEMENT_PLAN)) {
    console.log(`[REPLACE] pack=${packName} started`);
    const report = await replacePack(packName, apiKey, globalUsedIds);
    console.log(
      `[REPLACE] pack=${packName} replaced=${report.replacedOldFiles.length} downloaded=${report.downloadedNewFiles.length} final=${report.finalCount}`,
    );
    reports.push(report);
  }

  const reportPath = path.join(projectRoot, ".pipeline-temp", "background-pack-replacement-report.json");
  fs.writeFileSync(reportPath, `${JSON.stringify(reports, null, 2)}\n`, "utf-8");
  console.log(`[REPLACE] report=${reportPath}`);
}

main().catch((error) => {
  console.error(`[REPLACE] failed: ${error.message}`);
  process.exit(1);
});
