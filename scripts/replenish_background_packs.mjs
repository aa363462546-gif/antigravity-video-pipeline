import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const publicDir = path.join(projectRoot, "public");
const packsRoot = path.join(publicDir, "background-packs");
const targetCount = 6;
const REQUEST_TIMEOUT_MS = 30_000;

const PACK_QUERIES = {
  "abstract-tech": [
    "artificial intelligence abstract background",
    "data center server room",
    "coding screen technology",
    "futuristic technology interface",
    "robotics automation factory",
    "chip semiconductor production",
    "cyber network digital background",
    "cloud computing servers",
  ],
  "finance-market": [
    "stock market trading screen",
    "financial district city skyline",
    "business economy chart screen",
    "trading floor monitors",
    "financial data dashboard",
    "corporate city timelapse",
    "banking economy office",
    "investment market display",
  ],
  "global-business": [
    "corporate office teamwork",
    "business city skyline",
    "modern office building interior",
    "conference room business",
    "startup office workspace",
    "executive office city view",
    "global business district",
    "company headquarters exterior",
  ],
  "china-news": [
    "shanghai skyline aerial",
    "beijing cbd skyline",
    "china technology park",
    "modern china factory automation",
    "china infrastructure city timelapse",
    "hong kong skyline",
    "urban china night traffic",
    "china industrial park",
  ],
  "tesla-ev": [
    "electric car charging station",
    "autonomous driving car road",
    "electric vehicle factory robotics",
    "ev battery production",
    "modern electric car interior",
    "robotic car assembly line",
    "future mobility electric vehicle",
    "car manufacturing automation",
  ],
};

function loadApiKey() {
  if (process.env.PEXELS_API_KEY?.trim()) {
    return process.env.PEXELS_API_KEY.trim();
  }
  throw new Error("缺少 PEXELS_API_KEY");
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function listVideoFiles(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return [];
  }

  return fs
    .readdirSync(dirPath)
    .filter((file) => /\.(mp4|mov)$/i.test(file))
    .sort();
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
}

function scoreVideoFile(file) {
  const width = Number(file.width ?? 0);
  const height = Number(file.height ?? 0);
  const quality = `${file.quality ?? ""}`.toLowerCase();
  const isLandscape = width >= height;
  const hdBonus = quality === "hd" ? 1000 : 0;
  const resolutionScore = width * height;
  const aspectBonus = isLandscape ? 500_000_000 : 0;
  return hdBonus + aspectBonus + resolutionScore;
}

function pickBestVideo(videos, usedIds) {
  const candidates = [];

  for (const video of videos) {
    if (!video?.id || usedIds.has(video.id)) {
      continue;
    }

    const files = Array.isArray(video.video_files) ? video.video_files : [];
    const chosenFile = [...files].sort((a, b) => scoreVideoFile(b) - scoreVideoFile(a))[0];
    if (!chosenFile?.link) {
      continue;
    }

    candidates.push({
      id: video.id,
      width: chosenFile.width ?? 0,
      height: chosenFile.height ?? 0,
      quality: chosenFile.quality ?? "",
      duration: video.duration ?? 0,
      link: chosenFile.link,
    });
  }

  candidates.sort((a, b) => {
    const aLandscape = a.width >= a.height ? 1 : 0;
    const bLandscape = b.width >= b.height ? 1 : 0;
    if (aLandscape !== bLandscape) {
      return bLandscape - aLandscape;
    }
    if (a.quality !== b.quality) {
      return `${b.quality}`.localeCompare(`${a.quality}`);
    }
    return b.width * b.height - a.width * a.height;
  });

  return candidates[0] ?? null;
}

async function searchPexelsVideos(apiKey, query) {
  const url = new URL("https://api.pexels.com/videos/search");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", "10");
  url.searchParams.set("orientation", "landscape");
  url.searchParams.set("size", "medium");

  const response = await fetch(url, {
    headers: {
      Authorization: apiKey,
    },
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

async function replenishPack(packName, apiKey, globalUsedIds) {
  const packDir = path.join(packsRoot, packName);
  ensureDir(packDir);

  const existingFiles = listVideoFiles(packDir);
  const needed = Math.max(0, targetCount - existingFiles.length);
  const queries = PACK_QUERIES[packName] ?? [];
  const report = {
    packName,
    existingCount: existingFiles.length,
    targetCount,
    downloaded: [],
    bestKeywords: [],
    failedKeywords: [],
  };

  if (needed === 0) {
    return {
      ...report,
      finalCount: existingFiles.length,
    };
  }

  let sequence = existingFiles.length + 1;
  const localUsedIds = new Set();

  for (const query of queries) {
    if (report.downloaded.length >= needed) {
      break;
    }

    try {
      console.log(`[REPLENISH] pack=${packName} query="${query}" searching`);
      const data = await searchPexelsVideos(apiKey, query);
      const best = pickBestVideo(data.videos ?? [], new Set([...globalUsedIds, ...localUsedIds]));
      if (!best) {
        console.log(`[REPLENISH] pack=${packName} query="${query}" no-match`);
        report.failedKeywords.push(query);
        continue;
      }

      const filename = `${String(sequence).padStart(2, "0")}_${slugify(query)}_pexels_${best.id}.mp4`;
      const outputPath = path.join(packDir, filename);
      console.log(
        `[REPLENISH] pack=${packName} query="${query}" downloading=${filename} ${best.width}x${best.height} ${best.quality}`,
      );
      await downloadBinary(best.link, outputPath);

      report.downloaded.push({
        filename,
        query,
        width: best.width,
        height: best.height,
        quality: best.quality,
      });
      report.bestKeywords.push(query);
      globalUsedIds.add(best.id);
      localUsedIds.add(best.id);
      sequence += 1;
      console.log(`[REPLENISH] pack=${packName} saved=${filename}`);
    } catch (error) {
      console.log(
        `[REPLENISH] pack=${packName} query="${query}" failed=${error.message}`,
      );
      report.failedKeywords.push(`${query} (${error.message})`);
    }
  }

  return {
    ...report,
    finalCount: listVideoFiles(packDir).length,
  };
}

async function main() {
  const apiKey = loadApiKey();
  ensureDir(packsRoot);
  const globalUsedIds = new Set();
  const packNames = Object.keys(PACK_QUERIES);
  const summary = [];

  for (const packName of packNames) {
    console.log(`[REPLENISH] pack=${packName} started`);
    const result = await replenishPack(packName, apiKey, globalUsedIds);
    console.log(
      `[REPLENISH] pack=${packName} existing=${result.existingCount} downloaded=${result.downloaded.length} final=${result.finalCount}`,
    );
    summary.push(result);
  }

  const reportPath = path.join(projectRoot, ".pipeline-temp", "background-pack-replenish-report.json");
  ensureDir(path.dirname(reportPath));
  fs.writeFileSync(`${reportPath}`, `${JSON.stringify(summary, null, 2)}\n`, "utf-8");
  console.log(`[REPLENISH] report=${reportPath}`);
}

main().catch((error) => {
  console.error(`[REPLENISH] failed: ${error.message}`);
  process.exit(1);
});
