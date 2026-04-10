import { spawn, spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";
import { fileURLToPath } from "url";
import { buildVideoSpec } from "./script_normalizer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cosyVoiceDir = path.resolve(__dirname, "../CosyVoice");
const publicDir = path.join(__dirname, "public");
const tempDir = path.join(__dirname, ".pipeline-temp");
const sharedEnv = {
  ...process.env,
  PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? ""}`,
};
const TTS_HEARTBEAT_MS = parsePositiveInt(process.env.TTS_HEARTBEAT_MS, 15_000);
const COSYVOICE_IDLE_TIMEOUT_MS = parsePositiveInt(
  process.env.COSYVOICE_IDLE_TIMEOUT_MS,
  120_000,
);
const COSYVOICE_TOTAL_TIMEOUT_MS = parsePositiveInt(
  process.env.COSYVOICE_TOTAL_TIMEOUT_MS,
  15 * 60 * 1000,
);
const KOKORO_TOTAL_TIMEOUT_MS = parsePositiveInt(
  process.env.KOKORO_TOTAL_TIMEOUT_MS,
  5 * 60 * 1000,
);
const EDGE_TTS_TOTAL_TIMEOUT_MS = parsePositiveInt(
  process.env.EDGE_TTS_TOTAL_TIMEOUT_MS,
  2 * 60 * 1000,
);
const COSYVOICE_ZH_CHUNK_CHARS = parseNonNegativeInt(
  process.env.COSYVOICE_ZH_CHUNK_CHARS,
  120,
);
const COSYVOICE_ZH_PAUSE_MS = parsePositiveInt(
  process.env.COSYVOICE_ZH_PAUSE_MS,
  160,
);
const WHISPER_THREADS = parsePositiveInt(
  process.env.WHISPER_THREADS,
  8,
);
const PROCESS_PROGRESS_CPU_THRESHOLD = parsePositiveFloat(
  process.env.TTS_PROGRESS_CPU_THRESHOLD,
  5,
);

const palettes = [
  "#E31937",
  "#3B82F6",
  "#F59E0B",
  "#10B981",
  "#8B5CF6",
  "#F97316",
];

const backgroundPacksDir = path.join(publicDir, "background-packs");
const BACKGROUND_PACKS = {
  "abstract-tech": {
    label: "Abstract Tech",
    keywords: [
      "ai",
      "artificial intelligence",
      "technology",
      "tech",
      "chip",
      "chips",
      "semiconductor",
      "robot",
      "automation",
      "cloud",
      "model",
      "software",
      "data",
      "算力",
      "芯片",
      "半导体",
      "大模型",
      "科技",
      "人工智能",
      "机器人",
      "自动化",
    ],
    replenishKeywords: [
      "artificial intelligence abstract background",
      "data visualization technology",
      "futuristic code interface",
    ],
  },
  "finance-market": {
    label: "Finance Market",
    keywords: [
      "stock",
      "stocks",
      "market",
      "markets",
      "earnings",
      "revenue",
      "profit",
      "investor",
      "investors",
      "fed",
      "rate",
      "rates",
      "nasdaq",
      "s&p",
      "dow",
      "财报",
      "股市",
      "美股",
      "港股",
      "a股",
      "市场",
      "营收",
      "利润",
      "利率",
    ],
    replenishKeywords: [
      "stock market trading screen",
      "financial chart data wall",
      "investor trading floor",
    ],
  },
  "global-business": {
    label: "Global Business",
    keywords: [
      "company",
      "business",
      "global",
      "enterprise",
      "industry",
      "deal",
      "merger",
      "supply chain",
      "consumer",
      "brand",
      "management",
      "企业",
      "公司",
      "商业",
      "全球",
      "供应链",
      "产业",
      "品牌",
      "管理层",
    ],
    replenishKeywords: [
      "global business city skyline",
      "corporate office teamwork",
      "world economy business hub",
    ],
  },
  "tesla-ev": {
    label: "Tesla EV",
    keywords: [
      "tesla",
      "musk",
      "cybercab",
      "robotaxi",
      "ev",
      "electric vehicle",
      "autonomous driving",
      "fsd",
      "gigafactory",
      "充电",
      "电动车",
      "新能源车",
      "特斯拉",
      "马斯克",
      "自动驾驶",
      "robotaxi",
    ],
    replenishKeywords: [
      "tesla factory assembly line",
      "electric vehicle driving road",
      "charging station close up",
    ],
  },
  "china-news": {
    label: "China News",
    keywords: [
      "china",
      "beijing",
      "shanghai",
      "hong kong",
      "mainland",
      "policy",
      "ministry",
      "government",
      "国务院",
      "发改委",
      "工信部",
      "央行",
      "中国",
      "北京",
      "上海",
      "香港",
      "政策",
      "官方",
      "国资",
      "内地",
    ],
    replenishKeywords: [
      "shanghai skyline night",
      "beijing cbd aerial view",
      "china news studio background",
    ],
  },
};
const DEFAULT_BACKGROUND_PACK = "abstract-tech";
const MIN_BACKGROUND_PACK_ASSETS = 3;

const langArg = process.argv[2] || "zh";
const textFileArg = process.argv[3];
const outputPathArg = process.argv[4];
const modeArg = process.argv[5] || process.env.RENDER_MODE || "full";
const backgroundPackArg =
  process.argv[6] || process.env.BACKGROUND_PACK || "auto";

async function main() {
  const lang = normalizeLang(langArg);
  const mode = normalizeMode(modeArg);
  const requestedBackgroundPack = normalizeBackgroundPack(backgroundPackArg);
  const textFile = resolvePath(textFileArg);
  const outputPath = resolvePath(outputPathArg);
  const jobId = deriveJobId(textFile, outputPath);
  const jobPublicDir = path.join(publicDir, "jobs", jobId);
  const propsPath = path.join(tempDir, `render_props_${jobId}.json`);
  const specPath = path.join(tempDir, `video_spec_${jobId}.json`);
  const pipelineTimer = startStageTimer("PIPELINE", { jobId, mode });

  ensureDir(path.dirname(outputPath));
  ensureDir(jobPublicDir);
  ensureDir(tempDir);

  logBanner(lang, outputPath, jobId, mode);

  if (!textFile || !fs.existsSync(textFile)) {
    throw new Error("文案暂存文件丢失");
  }

  const rawText = fs.readFileSync(textFile, "utf-8");
  const text = normalizeInputText(rawText);
  if (!text) {
    throw new Error("文案为空");
  }

  console.log(`[INIT] 文案文件: ${textFile}`);
  console.log(`[INIT] 文案长度: ${text.length} 字符`);
  console.log(`[INIT] 背景资源请求: ${requestedBackgroundPack}`);

  const normalizerTimer = startStageTimer("NORMALIZER", { jobId });
  const videoSpec = buildVideoSpec(text, lang);
  fs.writeFileSync(specPath, `${JSON.stringify(videoSpec, null, 2)}\n`, "utf-8");
  console.log(
    `[NORMALIZER] inputType=${videoSpec.inputType} | coverTitle=${videoSpec.coverTitle} | sections=${videoSpec.sections.length}`,
  );
  console.log(`[NORMALIZER] 标准化 JSON: ${specPath}`);
  normalizerTimer.end({
    jobId,
    inputType: videoSpec.inputType,
    sections: videoSpec.sections.length,
  });

  const backgroundTimer = startStageTimer("BACKGROUND", { jobId });
  const backgroundSelection = selectBackgroundPack({
    requestedPack: requestedBackgroundPack,
    videoSpec,
    lang,
  });
  console.log(
    `[BACKGROUND] 当前背景包: ${backgroundSelection.selectedPack} | 推荐包: ${backgroundSelection.recommendedPack} | 请求值: ${requestedBackgroundPack}`,
  );
  console.log(
    `[BACKGROUND] 资源目录: ${backgroundSelection.packDir} | 可用素材: ${backgroundSelection.videos.length}`,
  );
  if (backgroundSelection.reason) {
    console.log(`[BACKGROUND] 推荐依据: ${backgroundSelection.reason}`);
  }
  if (backgroundSelection.isFallback) {
    console.log(
      `⚠️ [BACKGROUND] 手动指定包不可用，已回退到 ${backgroundSelection.selectedPack}`,
    );
  }
  if (backgroundSelection.shortage) {
    console.log(
      `⚠️ [BACKGROUND] 当前 pack 素材不足: ${backgroundSelection.selectedPack} | scenes=${videoSpec.sections.length} | assets=${backgroundSelection.videos.length}`,
    );
    console.log(
      `[BACKGROUND] 建议补货关键词: ${backgroundSelection.replenishKeywords.join(" | ")}`,
    );
  }
  backgroundTimer.end({
    jobId,
    pack: backgroundSelection.selectedPack,
    assets: backgroundSelection.videos.length,
  });

  const sceneTimer = startStageTimer("SCENES", { jobId });
  const sceneDrafts = buildSceneDraftsFromSpec(videoSpec, lang, backgroundSelection);
  const narrationText = buildNarrationText(videoSpec, lang);
  const narrationPath = path.join(tempDir, `narration_${jobId}.txt`);
  fs.writeFileSync(narrationPath, `${narrationText}\n`, "utf-8");
  console.log(`[NORMALIZER] TTS narration 文件: ${narrationPath}`);
  console.log(`[SCENES] 已切分 ${sceneDrafts.length} 个场景`);
  sceneDrafts.forEach((scene, index) => {
    console.log(
      `   • Scene ${index + 1}: ${scene.title || scene.body.slice(0, 32)}`,
    );
  });
  sceneTimer.end({ jobId, scenes: sceneDrafts.length });

  const ttsTimer = startStageTimer("TTS", { jobId, lang, mode });
  const ttsResult = await synthesizeAudio({
    lang,
    mode,
    textFile: narrationPath,
    jobPublicDir,
    jobId,
  });
  console.log(`[TTS] 实际使用模型: ${ttsResult.model}`);
  console.log(`[TTS] 中间音频路径: ${ttsResult.audioPath}`);
  ttsTimer.end({ jobId, model: ttsResult.model });

  const audioDurationMs = getAudioDurationMs(ttsResult.audioPath);
  console.log(`[TTS] 音频时长: ${(audioDurationMs / 1000).toFixed(2)}s`);

  const vttTimer = startStageTimer("VTT", { jobId, mode });
  const vttResult = await generateVtt({
    audioPath: ttsResult.audioPath,
    audioDurationMs,
    jobPublicDir,
    lang,
    mode,
    text: narrationText,
  });
  console.log(`[VTT] 字幕文件: ${vttResult.vttPath}`);
  if (vttResult.synthetic) {
    console.log("[VTT] 当前使用估算 VTT 作为保底输出");
  }

  const subtitles = vttResult.cues.length
    ? vttResult.cues
    : buildFallbackSubtitleCues(text, lang, audioDurationMs);
  console.log(`[VTT] 字幕段数: ${subtitles.length}`);
  vttTimer.end({
    jobId,
    cues: subtitles.length,
    synthetic: vttResult.synthetic ? "yes" : "no",
  });

  const scenes = applySceneTimings(sceneDrafts, subtitles, audioDurationMs, {
    sectionNarrations: videoSpec.sections.map((section) => section.narration || ""),
    endingNarration: videoSpec.ending || "",
  });
  const lastSceneEndMs = scenes[scenes.length - 1]?.endMs ?? 0;
  const outroFrames = Math.max(
    30 * 4,
    Math.ceil((Math.max(0, audioDurationMs - lastSceneEndMs) / 1000) * 30) + 15,
  );
  const renderProps = {
    videoSpec,
    scenes,
    subtitles,
    introFrames: 12,
    outroFrames,
    audioFile: toPublicRelativePath(ttsResult.audioPath),
    videoTitle: videoSpec.coverTitle,
    coverSubtitle: videoSpec.coverSubtitle,
    endingText: videoSpec.ending,
    ctaText: videoSpec.cta,
    brandName: "",
    language: lang,
    renderMode: mode,
    backgroundPack: backgroundSelection.selectedPack,
    audioDurationMs,
  };

  fs.writeFileSync(
    propsPath,
    `${JSON.stringify(renderProps, null, 2)}\n`,
    "utf-8",
  );
  console.log(`[DATA] 渲染数据 JSON: ${propsPath}`);

  const renderTimer = startStageTimer("RENDER", { jobId, outputPath, mode });
  await renderVideo({
    mode,
    outputPath,
    propsPath,
  });
  renderTimer.end({ jobId, outputPath });

  console.log("🎉 [OUTPUT] 视频完整组装成功");
  console.log(`[OUTPUT] 最终视频路径: ${outputPath}`);
  console.log(`[OUTPUT] 实际使用的 TTS 模型: ${ttsResult.model}`);
  console.log(`[OUTPUT] 中间音频路径: ${ttsResult.audioPath}`);
  console.log(`[OUTPUT] VTT 路径: ${vttResult.vttPath}`);
  console.log(`[OUTPUT] Video Spec 路径: ${specPath}`);
  console.log(`[OUTPUT] Props 路径: ${propsPath}`);
  pipelineTimer.end({ jobId, status: "success", mode });
}

function logBanner(lang, outputPath, jobId, mode) {
  console.log("");
  console.log("======================================================");
  console.log("🚀 [流水线大脑] 开始全自动生产任务");
  console.log(`🆔 [INIT] Job ID: ${jobId}`);
  console.log(`🌐 [INIT] 语言模式: ${lang}`);
  console.log(`⚙️ [INIT] 渲染模式: ${mode}`);
  console.log(`🎯 [INIT] 输出路径: ${outputPath}`);
  console.log("======================================================");
  console.log("");
}

function normalizeLang(value) {
  return value === "en" ? "en" : "zh";
}

function normalizeMode(value) {
  return value === "preview" ? "preview" : "full";
}

function resolvePath(filePath) {
  if (!filePath) {
    return "";
  }

  return path.isAbsolute(filePath) ? filePath : path.join(__dirname, filePath);
}

function deriveJobId(textFile, outputPath) {
  const textMatch = path
    .basename(textFile || "")
    .match(/temp_script_(.+)\.txt$/);
  if (textMatch) {
    return textMatch[1];
  }

  const outputMatch = path
    .basename(outputPath || "")
    .match(/video_(.+)\.[^.]+$/);
  if (outputMatch) {
    return outputMatch[1];
  }

  return Date.now().toString();
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function normalizeInputText(text) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function buildSceneDraftsFromSpec(videoSpec, lang, backgroundSelection) {
  const backgroundVideos = backgroundSelection.videos;
  return videoSpec.sections.map((section, index) => ({
    title: section.sectionTitle || extractSceneTitle(section.narration, lang),
    body: section.body || truncateText(section.narration, lang === "en" ? 140 : 64),
    highlight: section.highlight || extractHighlight(section.narration),
    bgVideo: backgroundVideos[index % backgroundVideos.length],
    accentColor: palettes[index % palettes.length],
    startMs: 0,
    endMs: 0,
  }));
}

function buildNarrationText(videoSpec, lang) {
  const sectionNarrations = videoSpec.sections
    .map((section) => section.narration?.trim())
    .filter(Boolean);
  const chunks = [...sectionNarrations];
  if (videoSpec.ending?.trim()) {
    chunks.push(videoSpec.ending.trim());
  }
  return joinTextUnits(chunks, lang);
}

function splitIntoScenes(text, lang) {
  const backgroundVideos = getBackgroundVideosForPack(DEFAULT_BACKGROUND_PACK);
  const paragraphs = text
    .split(/\n{2,}|\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  const sourceBlocks = paragraphs.length > 1 ? paragraphs : [text];
  const sceneBodies = [];
  for (const block of sourceBlocks) {
    sceneBodies.push(...splitBlockIntoScenes(block, lang));
  }

  const uniqueSceneBodies = sceneBodies.filter(Boolean);
  return uniqueSceneBodies.map((body, index) => ({
    title:
      index === 0
        ? extractVideoTitle(body, lang)
        : extractSceneTitle(body, lang),
    body,
    highlight: extractHighlight(body),
    bgVideo: backgroundVideos[index % backgroundVideos.length],
    accentColor: palettes[index % palettes.length],
    startMs: 0,
    endMs: 0,
  }));
}

function splitBlockIntoScenes(text, lang) {
  const maxChars = lang === "en" ? 240 : 80;
  const maxSentencesPerScene = lang === "en" ? 3 : 2;
  const sentences = splitIntoSentences(text, lang);

  if (sentences.length === 0) {
    return [text.trim()];
  }

  const scenes = [];
  let current = [];

  for (const sentence of sentences) {
    const candidate = joinTextUnits([...current, sentence], lang);
    if (
      current.length > 0 &&
      (candidate.length > maxChars || current.length >= maxSentencesPerScene)
    ) {
      scenes.push(joinTextUnits(current, lang));
      current = [sentence];
      continue;
    }

    current.push(sentence);
  }

  if (current.length > 0) {
    scenes.push(joinTextUnits(current, lang));
  }

  return scenes;
}

function splitIntoSentences(text, lang) {
  const normalized = text.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [];
  }

  const regex =
    lang === "en" ? /[^.!?]+[.!?]+|[^.!?]+$/g : /[^。！？!?]+[。！？!?]?/g;

  const matches = normalized.match(regex) ?? [normalized];
  return matches.map((sentence) => sentence.trim()).filter(Boolean);
}

function joinTextUnits(units, lang) {
  const cleaned = units.map((unit) => unit.trim()).filter(Boolean);
  return lang === "en" ? cleaned.join(" ") : cleaned.join("");
}

function extractVideoTitle(text, lang) {
  const firstLine =
    text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? text.trim();
  const firstSentence = splitIntoSentences(firstLine, lang)[0] ?? firstLine;
  const maxLength = lang === "en" ? 72 : 28;
  return truncateText(firstSentence, maxLength);
}

function extractSceneTitle(text, lang) {
  const firstSentence = splitIntoSentences(text, lang)[0] ?? text;
  const maxLength = lang === "en" ? 42 : 18;
  return truncateText(firstSentence, maxLength);
}

function truncateText(text, maxLength) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) {
    return compact;
  }

  return `${compact.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
}

function extractHighlight(text) {
  const patterns = [
    /\b[A-Z]{2,}(?:\s*v?\d+(?:\.\d+)*)?\b/,
    /\d+(?:\.\d+)?%/,
    /\d+(?:\.\d+)?(?:亿|万|千|k|K|M|B)/,
    /[“"']([^“"']{2,18})[”"']/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return match[1] ?? match[0];
    }
  }

  return "";
}

function getBackgroundVideos() {
  return getBackgroundVideosForPack(DEFAULT_BACKGROUND_PACK);
}

function normalizeBackgroundPack(value) {
  const compact = `${value ?? ""}`.trim().toLowerCase();
  if (!compact || compact === "auto") {
    return "auto";
  }

  return compact;
}

function selectBackgroundPack({ requestedPack, videoSpec, lang }) {
  ensureDir(backgroundPacksDir);
  const recommendedPack = recommendBackgroundPack(videoSpec, lang);
  const preferredPack =
    requestedPack !== "auto" ? requestedPack : recommendedPack;

  let selectedPack = preferredPack;
  let videos = getBackgroundVideosForPack(selectedPack);
  let isFallback = false;

  if (videos.length === 0 && selectedPack !== recommendedPack) {
    selectedPack = recommendedPack;
    videos = getBackgroundVideosForPack(selectedPack);
    isFallback = true;
  }

  if (videos.length === 0 && selectedPack !== DEFAULT_BACKGROUND_PACK) {
    selectedPack = DEFAULT_BACKGROUND_PACK;
    videos = getBackgroundVideosForPack(selectedPack);
    isFallback = true;
  }

  if (videos.length === 0) {
    throw new Error(
      `背景资源包不可用：${selectedPack}。请在 public/background-packs/<pack-name>/ 下补充本地视频素材`,
    );
  }

  const metadata = BACKGROUND_PACKS[selectedPack] ?? {
    replenishKeywords: ["technology background video"],
  };

  return {
    selectedPack,
    recommendedPack,
    videos,
    packDir: path.join(backgroundPacksDir, selectedPack),
    shortage:
      videos.length < MIN_BACKGROUND_PACK_ASSETS ||
      videos.length < Math.min(videoSpec.sections.length, MIN_BACKGROUND_PACK_ASSETS),
    replenishKeywords: metadata.replenishKeywords,
    isFallback,
    reason: buildBackgroundRecommendationReason(videoSpec, selectedPack, lang),
  };
}

function recommendBackgroundPack(videoSpec, lang) {
  const corpus = [
    videoSpec.coverTitle,
    videoSpec.coverSubtitle,
    videoSpec.ending,
    ...videoSpec.sections.flatMap((section) => [
      section.sectionTitle,
      section.highlight,
      section.body,
      section.narration,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  let bestPack = DEFAULT_BACKGROUND_PACK;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const [packName, metadata] of Object.entries(BACKGROUND_PACKS)) {
    let score = 0;
    for (const keyword of metadata.keywords) {
      if (corpus.includes(keyword.toLowerCase())) {
        score += keyword.length > 6 ? 3 : 2;
      }
    }

    if (lang === "zh" && packName === "china-news") {
      score += 0.5;
    }
    if (lang === "en" && packName === "abstract-tech") {
      score += 0.25;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPack = packName;
    }
  }

  return bestPack;
}

function buildBackgroundRecommendationReason(videoSpec, packName, lang) {
  const metadata = BACKGROUND_PACKS[packName];
  if (!metadata) {
    return "";
  }

  const corpus = [
    videoSpec.coverTitle,
    videoSpec.coverSubtitle,
    ...videoSpec.sections.flatMap((section) => [
      section.sectionTitle,
      section.highlight,
      section.body,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const hits = metadata.keywords
    .filter((keyword) => corpus.includes(keyword.toLowerCase()))
    .slice(0, 4);

  if (hits.length > 0) {
    return `命中关键词: ${hits.join(", ")}`;
  }

  return `未命中强特征，按 ${lang === "zh" ? "中文通用" : "英文科技通用"} 默认策略分配`;
}

function getBackgroundVideosForPack(packName) {
  const packDir = path.join(backgroundPacksDir, packName);
  if (!fs.existsSync(packDir)) {
    return [];
  }

  return fs
    .readdirSync(packDir)
    .filter((file) => /\.(mp4|mov)$/i.test(file))
    .sort()
    .map((file) => path.join("background-packs", packName, file).split(path.sep).join("/"));
}

async function synthesizeAudio({ lang, mode, textFile, jobPublicDir, jobId }) {
  console.log("[TTS] 启动真实语音级联策略");
  console.log(`[TTS] 开始时间: ${new Date().toISOString()}`);
  console.log(`[TTS] 当前 jobId: ${jobId}`);
  console.log(`[TTS] 当前模式: ${mode}`);

  if (mode === "preview") {
    return synthesizePreviewAudio({ lang, textFile, jobPublicDir, jobId });
  }

  if (lang === "en") {
    try {
      const audioPath = path.join(jobPublicDir, "audio_cosyvoice.wav");
      await runTtsAttempt({
        jobId,
        model: "CosyVoice",
        attemptLabel: "英文主线",
        audioPath,
        command: "conda",
        args: [
          "run",
          "-n",
          "cosyvoice",
          "python",
          path.join(cosyVoiceDir, "generate_voice_eng.py"),
          "--text-file",
          textFile,
          "--output",
          audioPath,
        ],
        cwd: cosyVoiceDir,
        heartbeat: {
          heartbeatMs: TTS_HEARTBEAT_MS,
          idleTimeoutMs: COSYVOICE_IDLE_TIMEOUT_MS,
          totalTimeoutMs: COSYVOICE_TOTAL_TIMEOUT_MS,
        },
      });
      assertFileExists(audioPath, "CosyVoice 英文输出音频不存在");
      console.log(
        `[TTS] 是否进入 fallback: 否 | jobId=${jobId} | model=CosyVoice`,
      );
      return { model: "CosyVoice", audioPath };
    } catch (error) {
      logFallback({
        jobId,
        fromModel: "CosyVoice",
        toModel: "Kokoro",
        reason: error.message,
      });
    }

    try {
      const audioPath = path.join(jobPublicDir, "audio_kokoro.wav");
      await runTtsAttempt({
        jobId,
        model: "Kokoro",
        attemptLabel: "英文备线",
        audioPath,
        command: "conda",
        args: [
          "run",
          "-n",
          "cosyvoice",
          "python",
          path.join(__dirname, "kokoro_eng.py"),
          "--text-file",
          textFile,
          "--output",
          audioPath,
        ],
        cwd: __dirname,
        heartbeat: {
          heartbeatMs: TTS_HEARTBEAT_MS,
          totalTimeoutMs: KOKORO_TOTAL_TIMEOUT_MS,
        },
      });
      assertFileExists(audioPath, "Kokoro 输出音频不存在");
      console.log(
        `[TTS] 是否进入 fallback: 是 | jobId=${jobId} | activeModel=Kokoro`,
      );
      return { model: "Kokoro", audioPath };
    } catch (error) {
      logFallback({
        jobId,
        fromModel: "Kokoro",
        toModel: "Edge-TTS",
        reason: error.message,
      });
    }

    const audioPath = path.join(jobPublicDir, "audio_edgetts.mp3");
    await runTtsAttempt({
      jobId,
      model: "Edge-TTS",
      attemptLabel: "英文兜底",
      audioPath,
      command: "python3",
      args: [
        "-m",
        "edge_tts",
        "--voice",
        "en-US-ChristopherNeural",
        "--file",
        textFile,
        "--write-media",
        audioPath,
      ],
      cwd: __dirname,
      heartbeat: {
        heartbeatMs: TTS_HEARTBEAT_MS,
        totalTimeoutMs: EDGE_TTS_TOTAL_TIMEOUT_MS,
      },
    });
    assertFileExists(audioPath, "Edge-TTS 英文输出音频不存在");
    console.log(
      `[TTS] 是否进入 fallback: 是 | jobId=${jobId} | activeModel=Edge-TTS`,
    );
    return { model: "Edge-TTS", audioPath };
  }

  try {
    const audioPath = path.join(jobPublicDir, "audio_cosyvoice.wav");
    const chunkingEnabled = COSYVOICE_ZH_CHUNK_CHARS > 0;
    console.log(
      `[TTS] 中文 CosyVoice chunking=${chunkingEnabled ? "on" : "off"} | chunkChars=${COSYVOICE_ZH_CHUNK_CHARS} | pauseMs=${COSYVOICE_ZH_PAUSE_MS}`,
    );
    await runTtsAttempt({
      jobId,
      model: "CosyVoice",
      attemptLabel: "中文主线",
      audioPath,
      command: "conda",
      args: [
        "run",
        "-n",
        "cosyvoice",
        "python",
        path.join(cosyVoiceDir, "generate_voice.py"),
        "--text-file",
        textFile,
        "--output",
        audioPath,
        "--chunk-chars",
        String(COSYVOICE_ZH_CHUNK_CHARS),
        "--pause-ms",
        String(COSYVOICE_ZH_PAUSE_MS),
      ],
      cwd: cosyVoiceDir,
      heartbeat: {
        heartbeatMs: TTS_HEARTBEAT_MS,
        idleTimeoutMs: COSYVOICE_IDLE_TIMEOUT_MS,
        totalTimeoutMs: COSYVOICE_TOTAL_TIMEOUT_MS,
      },
    });
    assertFileExists(audioPath, "CosyVoice 中文输出音频不存在");
    console.log(
      `[TTS] 是否进入 fallback: 否 | jobId=${jobId} | model=CosyVoice`,
    );
    return { model: "CosyVoice", audioPath };
  } catch (error) {
    logFallback({
      jobId,
      fromModel: "CosyVoice",
      toModel: "Edge-TTS",
      reason: error.message,
    });
  }

  const audioPath = path.join(jobPublicDir, "audio_edgetts.mp3");
  await runTtsAttempt({
    jobId,
    model: "Edge-TTS",
    attemptLabel: "中文兜底",
    audioPath,
    command: "python3",
    args: [
      "-m",
      "edge_tts",
      "--voice",
      "zh-CN-YunxiNeural",
      "--file",
      textFile,
      "--write-media",
      audioPath,
    ],
    cwd: __dirname,
    heartbeat: {
      heartbeatMs: TTS_HEARTBEAT_MS,
      totalTimeoutMs: EDGE_TTS_TOTAL_TIMEOUT_MS,
    },
  });
  assertFileExists(audioPath, "Edge-TTS 中文输出音频不存在");
  console.log(
    `[TTS] 是否进入 fallback: 是 | jobId=${jobId} | activeModel=Edge-TTS`,
  );
  return { model: "Edge-TTS", audioPath };
}

async function synthesizePreviewAudio({ lang, textFile, jobPublicDir, jobId }) {
  console.log("[TTS] 预览模式已启用，优先速度");

  if (lang === "en") {
    if (process.env.ENABLE_KOKORO_MLX === "1") {
      try {
        const audioPath = path.join(jobPublicDir, "audio_kokoro_mlx.wav");
        await runTtsAttempt({
          jobId,
          model: "Kokoro-MLX",
          attemptLabel: "英文预览主线",
          audioPath,
          command: "python3",
          args: [
            path.join(__dirname, "kokoro_mlx.py"),
            "--text-file",
            textFile,
            "--output",
            audioPath,
            "--lang-code",
            "a",
            "--voice",
            process.env.KOKORO_MLX_VOICE || "af_heart",
          ],
          cwd: __dirname,
          heartbeat: {
            heartbeatMs: TTS_HEARTBEAT_MS,
            totalTimeoutMs: KOKORO_TOTAL_TIMEOUT_MS,
          },
        });
        assertFileExists(audioPath, "Kokoro-MLX 输出音频不存在");
        console.log(
          `[TTS] 是否进入 fallback: 否 | jobId=${jobId} | model=Kokoro-MLX`,
        );
        return { model: "Kokoro-MLX", audioPath };
      } catch (error) {
        logFallback({
          jobId,
          fromModel: "Kokoro-MLX",
          toModel: "Kokoro",
          reason: error.message,
        });
      }
    } else {
      console.log("[TTS] Kokoro-MLX 未启用，跳过可选 MLX 快速链");
    }

    try {
      const audioPath = path.join(jobPublicDir, "audio_kokoro.wav");
      await runTtsAttempt({
        jobId,
        model: "Kokoro",
        attemptLabel: "英文预览备线",
        audioPath,
        command: "conda",
        args: [
          "run",
          "-n",
          "cosyvoice",
          "python",
          path.join(__dirname, "kokoro_eng.py"),
          "--text-file",
          textFile,
          "--output",
          audioPath,
        ],
        cwd: __dirname,
        heartbeat: {
          heartbeatMs: TTS_HEARTBEAT_MS,
          totalTimeoutMs: KOKORO_TOTAL_TIMEOUT_MS,
        },
      });
      assertFileExists(audioPath, "Kokoro 输出音频不存在");
      console.log(
        `[TTS] 是否进入 fallback: 是 | jobId=${jobId} | activeModel=Kokoro`,
      );
      return { model: "Kokoro", audioPath };
    } catch (error) {
      logFallback({
        jobId,
        fromModel: "Kokoro",
        toModel: "Edge-TTS",
        reason: error.message,
      });
    }
  } else {
    if (process.env.ENABLE_COSYVOICE3_RS === "1") {
      try {
        const audioPath = path.join(jobPublicDir, "audio_cosyvoice3rs.wav");
        await runTtsAttempt({
          jobId,
          model: "cosyvoice3.rs",
          attemptLabel: "中文预览可选高质链",
          audioPath,
          command: "python3",
          args: [
            path.join(__dirname, "cosyvoice3_rs.py"),
            "--text-file",
            textFile,
            "--output",
            audioPath,
          ],
          cwd: __dirname,
          heartbeat: {
            heartbeatMs: TTS_HEARTBEAT_MS,
            totalTimeoutMs: COSYVOICE_TOTAL_TIMEOUT_MS,
          },
        });
        assertFileExists(audioPath, "cosyvoice3.rs 输出音频不存在");
        console.log(
          `[TTS] 是否进入 fallback: 否 | jobId=${jobId} | model=cosyvoice3.rs`,
        );
        return { model: "cosyvoice3.rs", audioPath };
      } catch (error) {
        logFallback({
          jobId,
          fromModel: "cosyvoice3.rs",
          toModel: "Edge-TTS",
          reason: error.message,
        });
      }
    } else {
      console.log("[TTS] cosyvoice3.rs 未启用，跳过可选 Metal 快速链");
    }
  }

  const audioPath = path.join(jobPublicDir, "audio_edgetts.mp3");
  await runTtsAttempt({
    jobId,
    model: "Edge-TTS",
    attemptLabel: lang === "en" ? "英文预览兜底" : "中文预览主线",
    audioPath,
    command: "python3",
    args: [
      "-m",
      "edge_tts",
      "--voice",
      lang === "en" ? "en-US-ChristopherNeural" : "zh-CN-YunxiNeural",
      "--file",
      textFile,
      "--write-media",
      audioPath,
    ],
    cwd: __dirname,
    heartbeat: {
      heartbeatMs: TTS_HEARTBEAT_MS,
      totalTimeoutMs: EDGE_TTS_TOTAL_TIMEOUT_MS,
    },
  });
  assertFileExists(audioPath, "Edge-TTS 预览输出音频不存在");
  console.log(
    `[TTS] 是否进入 fallback: ${lang === "en" ? "是" : "否"} | jobId=${jobId} | activeModel=Edge-TTS`,
  );
  return { model: "Edge-TTS", audioPath };
}

async function generateVtt({
  audioPath,
  audioDurationMs,
  jobPublicDir,
  lang,
  mode,
  text,
}) {
  if (mode === "preview" && process.env.PREVIEW_VTT_MODE !== "whisper") {
    console.log("[VTT] 预览模式跳过 Whisper，直接生成估算字幕");
    const cues = buildFallbackSubtitleCues(text, lang, audioDurationMs);
    const previewVttPath = path.join(jobPublicDir, "preview_subtitles.vtt");
    fs.writeFileSync(previewVttPath, serializeVtt(cues), "utf-8");
    return {
      vttPath: previewVttPath,
      cues,
      synthetic: true,
    };
  }

  const whisperModel = selectWhisperModel();
  const whisperWordTimestamps = process.env.WHISPER_WORD_TIMESTAMPS === "1";
  console.log(
    `[VTT] 启动 Whisper 对齐，模型: ${whisperModel} | threads=${WHISPER_THREADS} | word_timestamps=${whisperWordTimestamps ? "on" : "off"}`,
  );

  try {
    const args = [
      "-m",
      "whisper",
      audioPath,
      "--model",
      whisperModel,
      "--task",
      "transcribe",
      "--language",
      lang,
      "--output_dir",
      jobPublicDir,
      "--output_format",
      "vtt",
      "--fp16",
      "False",
      "--threads",
      String(WHISPER_THREADS),
      "--word_timestamps",
      whisperWordTimestamps ? "True" : "False",
    ];

    if (whisperWordTimestamps) {
      args.push(
        "--max_line_width",
        lang === "en" ? "42" : "18",
        "--max_line_count",
        "2",
      );
    }

    await runProcess(
      "python3",
      args,
      { cwd: __dirname },
    );

    const whisperVttPath = path.join(
      jobPublicDir,
      `${path.basename(audioPath, path.extname(audioPath))}.vtt`,
    );
    assertFileExists(whisperVttPath, "Whisper 未生成预期的 VTT 文件");
    const cues = parseVtt(fs.readFileSync(whisperVttPath, "utf-8"));
    if (cues.length === 0) {
      throw new Error("Whisper 生成的 VTT 为空");
    }

    return {
      vttPath: whisperVttPath,
      cues,
      synthetic: false,
    };
  } catch (error) {
    console.warn(`⚠️ [VTT] Whisper 失败，改用估算 VTT 保底: ${error.message}`);
    const cues = buildFallbackSubtitleCues(text, lang, audioDurationMs);
    const fallbackVttPath = path.join(jobPublicDir, "fallback_subtitles.vtt");
    fs.writeFileSync(fallbackVttPath, serializeVtt(cues), "utf-8");
    return {
      vttPath: fallbackVttPath,
      cues,
      synthetic: true,
    };
  }
}

function buildFallbackSubtitleCues(text, lang, audioDurationMs) {
  const units = splitSubtitleUnits(text, lang);
  const totalWeight =
    units.reduce((sum, unit) => sum + measureTextWeight(unit), 0) ||
    units.length ||
    1;
  let currentMs = 0;

  return units
    .map((unit, index) => {
      const weight = measureTextWeight(unit) || 1;
      const proportionalDuration = Math.round(
        (weight / totalWeight) * audioDurationMs,
      );
      const minDuration = lang === "en" ? 1200 : 1000;
      const remainingMs = audioDurationMs - currentMs;
      const durationMs =
        index === units.length - 1
          ? remainingMs
          : Math.min(remainingMs, Math.max(minDuration, proportionalDuration));
      const cue = {
        text: unit,
        startMs: currentMs,
        endMs: Math.min(audioDurationMs, currentMs + durationMs),
      };
      currentMs = cue.endMs;
      return cue;
    })
    .filter((cue) => cue.text && cue.endMs > cue.startMs);
}

function splitSubtitleUnits(text, lang) {
  const sentences = splitIntoSentences(text, lang);
  const maxLength = lang === "en" ? 72 : 24;
  const delimiter = lang === "en" ? /(?<=[,;:])\s+/ : /(?<=[，、；：])/;
  const units = [];

  for (const sentence of sentences) {
    if (sentence.length <= maxLength) {
      units.push(sentence.trim());
      continue;
    }

    const fragments = sentence
      .split(delimiter)
      .map((fragment) => fragment.trim())
      .filter(Boolean);

    if (fragments.length <= 1) {
      units.push(sentence.trim());
      continue;
    }

    let current = "";
    for (const fragment of fragments) {
      const candidate = current
        ? joinTextUnits([current, fragment], lang)
        : fragment;
      if (current && candidate.length > maxLength) {
        units.push(current.trim());
        current = fragment;
        continue;
      }

      current = candidate;
    }

    if (current) {
      units.push(current.trim());
    }
  }

  return units.length > 0 ? units : [text.trim()];
}

function serializeVtt(cues) {
  const blocks = cues.map((cue) => {
    return `${formatVttTime(cue.startMs)} --> ${formatVttTime(cue.endMs)}\n${cue.text}`;
  });

  return `WEBVTT\n\n${blocks.join("\n\n")}\n`;
}

function parseVtt(content) {
  const blocks = content.replace(/\r/g, "").split(/\n{2,}/);
  const cues = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0 || lines[0] === "WEBVTT") {
      continue;
    }

    const timelineIndex = lines.findIndex((line) => line.includes("-->"));
    if (timelineIndex === -1) {
      continue;
    }

    const [startRaw, endRaw] = lines[timelineIndex]
      .split("-->")
      .map((part) => part.trim().split(/\s+/)[0]);
    const text = lines
      .slice(timelineIndex + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();

    if (!text) {
      continue;
    }

    const startMs = parseVttTime(startRaw);
    const endMs = parseVttTime(endRaw);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      continue;
    }

    cues.push({ text, startMs, endMs });
  }

  return cues;
}

function parseVttTime(value) {
  const normalized = value.replace(",", ".");
  const parts = normalized.split(":");

  if (parts.length === 2) {
    const [minutes, seconds] = parts;
    return Math.round((Number(minutes) * 60 + Number(seconds)) * 1000);
  }

  if (parts.length === 3) {
    const [hours, minutes, seconds] = parts;
    return Math.round(
      (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000,
    );
  }

  return Number.NaN;
}

function formatVttTime(milliseconds) {
  const totalMs = Math.max(0, Math.round(milliseconds));
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor((totalMs % 3600000) / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;

  const hoursLabel = String(hours).padStart(2, "0");
  const minutesLabel = String(minutes).padStart(2, "0");
  const secondsLabel = String(seconds).padStart(2, "0");
  const msLabel = String(ms).padStart(3, "0");

  return `${hoursLabel}:${minutesLabel}:${secondsLabel}.${msLabel}`;
}

function applySceneTimings(sceneDrafts, subtitles, audioDurationMs, options = {}) {
  if (sceneDrafts.length === 0) {
    return [];
  }

  const cueWeights = subtitles.map((cue) => measureTextWeight(cue.text) || 1);
  const totalCueWeight =
    cueWeights.reduce((sum, weight) => sum + weight, 0) ||
    subtitles.length ||
    1;
  const sceneWeights = sceneDrafts.map(
    (scene, index) =>
      measureTextWeight(options.sectionNarrations?.[index] || scene.body) || 1,
  );
  const endingWeight =
    measureTextWeight(options.endingNarration || "") || 0;
  const totalNarrationWeight =
    sceneWeights.reduce((sum, weight) => sum + weight, 0) + endingWeight ||
    sceneDrafts.length;

  let consumedCueWeight = 0;
  let cueIndex = 0;
  let currentStartMs = 0;
  const scenes = [];

  for (let index = 0; index < sceneDrafts.length; index++) {
    const scene = sceneDrafts[index];
    const isLastScene = index === sceneDrafts.length - 1;
    let endMs = audioDurationMs;

    if (subtitles.length > 0) {
      const targetCueWeight =
        (sceneWeights
          .slice(0, index + 1)
          .reduce((sum, weight) => sum + weight, 0) /
          totalNarrationWeight) *
        totalCueWeight;

      while (cueIndex < subtitles.length) {
        consumedCueWeight += cueWeights[cueIndex] ?? 1;
        endMs = subtitles[cueIndex].endMs;
        cueIndex += 1;
        if (consumedCueWeight >= targetCueWeight) {
          break;
        }
      }
    }

    if (endMs <= currentStartMs) {
      const fallbackDuration = Math.max(
        900,
        Math.round((sceneWeights[index] / totalNarrationWeight) * audioDurationMs),
      );
      endMs = Math.min(audioDurationMs, currentStartMs + fallbackDuration);
    }

    if (isLastScene && endingWeight === 0) {
      endMs = audioDurationMs;
    }

    scenes.push({
      ...scene,
      startMs: currentStartMs,
      endMs,
    });
    currentStartMs = endMs;
  }

  return scenes;
}

function measureTextWeight(text) {
  return text.replace(/\s+/g, "").length;
}

function toPublicRelativePath(filePath) {
  const relative = path.relative(publicDir, filePath);
  return relative.split(path.sep).join("/");
}

function getAudioDurationMs(audioPath) {
  const result = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      audioPath,
    ],
    {
      encoding: "utf-8",
      env: sharedEnv,
    },
  );

  if (result.status !== 0) {
    throw new Error(result.stderr || "ffprobe 获取音频时长失败");
  }

  const seconds = Number.parseFloat(result.stdout.trim());
  if (!Number.isFinite(seconds)) {
    throw new Error(`无法解析音频时长: ${result.stdout}`);
  }

  return Math.round(seconds * 1000);
}

async function renderVideo({ mode, outputPath, propsPath }) {
  console.log("[RENDER] 启动 Remotion 视频渲染");
  const renderArgs = ["remotion", "render", "MyComp", outputPath, `--props=${propsPath}`];
  const concurrency = process.env.REMOTION_CONCURRENCY || "8";
  renderArgs.push(`--concurrency=${concurrency}`);
  if (mode === "preview") {
    renderArgs.push(`--scale=${process.env.REMOTION_PREVIEW_SCALE || "0.5"}`);
  }
  console.log(`[RENDER] 执行指令: npx ${renderArgs.join(" ")}`);
  await runProcess(
    "npx",
    renderArgs,
    { cwd: __dirname },
  );
  assertFileExists(outputPath, "Remotion 渲染完成后未找到输出视频");
}

async function runTtsAttempt({
  jobId,
  model,
  attemptLabel,
  audioPath,
  command,
  args,
  cwd,
  heartbeat,
}) {
  console.log(
    `[TTS] 当前尝试的模型: ${model} (${attemptLabel}) | 当前 jobId: ${jobId} | 当前目标音频输出路径: ${audioPath}`,
  );

  const attemptTimer = startStageTimer("TTS_ATTEMPT", {
    jobId,
    model,
    outputPath: audioPath,
  });

  try {
    await runProcess(command, args, {
      cwd,
      stageLabel: "TTS",
      monitor: {
        jobId,
        model,
        outputPath: audioPath,
        heartbeatMs: heartbeat?.heartbeatMs,
        idleTimeoutMs: heartbeat?.idleTimeoutMs,
        totalTimeoutMs: heartbeat?.totalTimeoutMs,
        progressCpuThreshold: PROCESS_PROGRESS_CPU_THRESHOLD,
      },
    });
    attemptTimer.end({ jobId, model, status: "success" });
  } catch (error) {
    attemptTimer.end({ jobId, model, status: "failed" });
    throw error;
  }
}

function logFallback({ jobId, fromModel, toModel, reason }) {
  console.warn(
    `⚠️ [TTS] 是否进入 fallback: 是 | 当前 jobId: ${jobId} | from=${fromModel} | to=${toModel} | reason=${reason}`,
  );
}

function assertFileExists(filePath, message) {
  if (!fs.existsSync(filePath)) {
    throw new Error(message);
  }
}

function runProcess(command, args, options = {}) {
  const { cwd = __dirname, stageLabel = "PROCESS", monitor = null } = options;

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: sharedEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const startedAt = Date.now();
    let finished = false;
    let lastProgressAt = startedAt;
    let lastObservedOutputBytes = monitor?.outputPath
      ? getFileSize(monitor.outputPath)
      : 0;
    let heartbeatTimer = null;
    let totalTimeoutTimer = null;

    const cleanup = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
      }
      if (totalTimeoutTimer) {
        clearTimeout(totalTimeoutTimer);
      }
    };

    const markProgress = () => {
      lastProgressAt = Date.now();
    };

    const fail = async (error) => {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      if (child.pid) {
        await killProcessTree(child.pid);
      }
      reject(error);
    };

    const emitHeartbeat = () => {
      if (!monitor || !child.pid || finished) {
        return;
      }

      const snapshot = getProcessTreeSnapshot(child.pid);
      const outputBytes = monitor.outputPath
        ? getFileSize(monitor.outputPath)
        : 0;
      if (outputBytes !== lastObservedOutputBytes) {
        lastObservedOutputBytes = outputBytes;
        markProgress();
      }
      if (snapshot.aggregateCpu >= (monitor.progressCpuThreshold ?? 0)) {
        markProgress();
      }

      const elapsedMs = Date.now() - startedAt;
      const idleMs = Date.now() - lastProgressAt;
      console.log(
        `[TTS][Heartbeat] 当前 jobId=${monitor.jobId} | 当前模型=${monitor.model} | rootPid=${child.pid} | activePid=${snapshot.activePid ?? "n/a"} | cpu=${snapshot.aggregateCpu.toFixed(1)} | elapsed=${formatDuration(elapsedMs)} | idle=${formatDuration(idleMs)} | output=${formatBytes(outputBytes)} | target=${monitor.outputPath}`,
      );

      if (monitor.idleTimeoutMs && idleMs >= monitor.idleTimeoutMs) {
        void fail(
          new Error(
            `${monitor.model} idle timeout after ${formatDuration(idleMs)} without progress`,
          ),
        );
      }
    };

    child.on("spawn", () => {
      console.log(
        `[${stageLabel}] 子进程 PID: ${child.pid} | startedAt=${new Date(startedAt).toISOString()} | command=${command}`,
      );
      if (monitor) {
        console.log(
          `[${stageLabel}] 当前 jobId=${monitor.jobId} | 当前模型=${monitor.model} | 当前目标音频输出路径=${monitor.outputPath}`,
        );
      }
    });

    if (monitor?.heartbeatMs) {
      heartbeatTimer = setInterval(() => {
        try {
          emitHeartbeat();
        } catch (error) {
          console.warn(`[${stageLabel}] 心跳采样失败: ${error.message}`);
        }
      }, monitor.heartbeatMs);
    }

    if (monitor?.totalTimeoutMs) {
      totalTimeoutTimer = setTimeout(() => {
        void fail(
          new Error(
            `${monitor.model} total timeout after ${formatDuration(monitor.totalTimeoutMs)}`,
          ),
        );
      }, monitor.totalTimeoutMs);
    }

    child.stdout.on("data", (data) => {
      markProgress();
      process.stdout.write(data);
    });

    child.stderr.on("data", (data) => {
      markProgress();
      process.stderr.write(data);
    });

    child.on("error", (error) => {
      void fail(error);
    });

    child.on("close", (code, signal) => {
      if (finished) {
        return;
      }
      finished = true;
      cleanup();
      const elapsedMs = Date.now() - startedAt;
      console.log(
        `[${stageLabel}] 子进程结束 | pid=${child.pid ?? "n/a"} | code=${code ?? "null"} | signal=${signal ?? "null"} | elapsed=${formatDuration(elapsedMs)}`,
      );
      if (code === 0) {
        resolve({ pid: child.pid ?? null, elapsedMs });
        return;
      }

      reject(
        new Error(
          `${command} exited with code ${code ?? "null"}${signal ? ` signal ${signal}` : ""}`,
        ),
      );
    });
  });
}

function startStageTimer(stage, meta = {}) {
  const startedAt = Date.now();
  console.log(
    `[TIMING] ${stage} startedAt=${new Date(startedAt).toISOString()}${formatMeta(meta)}`,
  );

  return {
    end(extraMeta = {}) {
      const elapsedMs = Date.now() - startedAt;
      console.log(
        `[TIMING] ${stage} elapsed=${formatDuration(elapsedMs)} | elapsedMs=${elapsedMs}${formatMeta(extraMeta)}`,
      );
    },
  };
}

function formatMeta(meta) {
  const entries = Object.entries(meta).filter(
    ([, value]) => value !== undefined && value !== null,
  );
  if (entries.length === 0) {
    return "";
  }

  return ` | ${entries.map(([key, value]) => `${key}=${String(value)}`).join(" | ")}`;
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h${String(minutes).padStart(2, "0")}m${String(seconds).padStart(2, "0")}s`;
  }

  if (minutes > 0) {
    return `${minutes}m${String(seconds).padStart(2, "0")}s`;
  }

  return `${seconds}s`;
}

function selectWhisperModel() {
  if (process.env.WHISPER_MODEL) {
    return process.env.WHISPER_MODEL;
  }

  const cacheDir = path.join(os.homedir(), ".cache", "whisper");
  const preferredModels = ["turbo", "small", "base"];
  for (const model of preferredModels) {
    if (fs.existsSync(path.join(cacheDir, `${model}.pt`))) {
      return model;
    }
  }

  return "base";
}

function formatBytes(value) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0B";
  }

  if (value < 1024) {
    return `${value}B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)}KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)}MB`;
}

function getFileSize(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return 0;
  }

  return fs.statSync(filePath).size;
}

function getProcessTreeSnapshot(rootPid) {
  const pids = getProcessTreePids(rootPid);
  if (pids.length === 0) {
    return { aggregateCpu: 0, activePid: null };
  }

  const psResult = spawnSync(
    "ps",
    ["-p", pids.join(","), "-o", "pid=,%cpu=,command="],
    {
      encoding: "utf-8",
      env: sharedEnv,
    },
  );

  if (psResult.status !== 0 || !psResult.stdout.trim()) {
    return { aggregateCpu: 0, activePid: null };
  }

  const rows = psResult.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^(\d+)\s+([\d.]+)\s+(.*)$/);
      if (!match) {
        return null;
      }

      return {
        pid: Number(match[1]),
        cpu: Number.parseFloat(match[2]),
      };
    })
    .filter(Boolean);

  const aggregateCpu = rows.reduce((sum, row) => sum + row.cpu, 0);
  const activeRow =
    rows.reduce((current, row) => {
      if (!current || row.cpu > current.cpu) {
        return row;
      }
      return current;
    }, null) ?? null;

  return {
    aggregateCpu,
    activePid: activeRow?.pid ?? null,
  };
}

function getProcessTreePids(rootPid) {
  const visited = new Set();
  const queue = [rootPid];

  while (queue.length > 0) {
    const pid = queue.shift();
    if (!pid || visited.has(pid)) {
      continue;
    }
    visited.add(pid);

    const pgrepResult = spawnSync("pgrep", ["-P", String(pid)], {
      encoding: "utf-8",
      env: sharedEnv,
    });
    if (pgrepResult.status !== 0 || !pgrepResult.stdout.trim()) {
      continue;
    }

    for (const childPid of pgrepResult.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map(Number)) {
      if (!visited.has(childPid)) {
        queue.push(childPid);
      }
    }
  }

  return [...visited];
}

async function killProcessTree(rootPid) {
  if (!rootPid) {
    return;
  }

  const pids = getProcessTreePids(rootPid).sort((left, right) => right - left);
  if (pids.length === 0) {
    return;
  }

  for (const pid of pids) {
    spawnSync("kill", ["-TERM", String(pid)], { env: sharedEnv });
  }
  await delay(500);
  for (const pid of pids) {
    spawnSync("kill", ["-KILL", String(pid)], { env: sharedEnv });
  }
}

function delay(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

function parseNonNegativeInt(value, fallback) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }

  return parsed;
}

function parsePositiveFloat(value, fallback) {
  const parsed = Number.parseFloat(value ?? "");
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

main().catch((error) => {
  console.error(`❌ [PIPELINE] ${error.message}`);
  process.exit(1);
});
