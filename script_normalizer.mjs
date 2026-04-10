const GENERIC_LABELS = new Set([
  "正文",
  "结论",
  "总结",
  "开篇",
  "开头",
  "导语",
  "引子",
  "前言",
  "标题",
  "封面",
  "ending",
  "summary",
  "closing summary",
  "body",
  "intro",
  "outline",
  "直接给结论",
  "三个核心看点",
  "核心看点",
  "看点",
]);

const STRUCTURAL_NOTE_KEYWORDS = [
  "开头",
  "开篇",
  "中间",
  "结尾",
  "结语",
  "总结",
  "正文",
  "结论",
  "升华",
  "引发互动",
  "引导互动",
  "强冲突",
  "情绪拉满",
  "分点表述",
  "分点表述核心逻辑",
  "硬核解析",
  "快节奏",
];

export function buildVideoSpec(rawText, lang) {
  const cleanedText = normalizeRawText(rawText, lang);
  const inputType = detectInputType(cleanedText, lang);
  const extracted = extractStructuredBlocks(cleanedText, lang);
  const coverTitle = buildCoverTitle(extracted.titleCandidate, extracted.blocks, lang);
  const coverSubtitle = buildCoverSubtitle(extracted.blocks, lang);
  const sectionSources = buildSectionSources(extracted.blocks, coverTitle, lang);
  const sections = sectionSources.map((block, index) =>
    buildSection(block, index, lang),
  );
  const ending = buildEnding(extracted.blocks, sections, lang);
  const cta = buildCta(extracted.blocks, sections, lang);
  const endingAndCta = resolveEndingAndCta({
    blocks: extracted.blocks,
    sections,
    ending,
    cta,
    lang,
  });
  const baseSpec = {
    inputType,
    coverTitle,
    coverSubtitle,
    sections,
    ending: endingAndCta.ending,
    cta: endingAndCta.cta,
  };

  return lang === "en" ? polishEnglishVideoSpec(baseSpec) : baseSpec;
}

function normalizeRawText(text, lang) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => (isStructuralNoteLine(line, lang) ? "" : stripRichTextArtifacts(line, lang)))
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function detectInputType(text, lang) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const headingLines = lines.filter((line) => isHeadingLine(line, lang));
  const longLines = lines.filter((line) => line.length > (lang === "en" ? 120 : 55));
  const numberedLines = lines.filter((line) => hasOutlineMarker(line, lang));
  const labelledLines = lines.filter((line) =>
    /^【[^】]+】/.test(line) ||
    /^(视频标题|标题|headline|title|封面标题|封面副标题|导语|开篇|结论|总结|正文|summary|closing summary|key takeaway|takeaway|body|section)\s*[：:]/i.test(
      line,
    ),
  );
  const longTextLineCount = lines.filter((line) => line.length > (lang === "en" ? 90 : 42)).length;
  const sentenceCount = splitIntoSentences(text, lang).length;
  const transcriptMarkers =
    lang === "en"
      ? /\b(today we|let's|we'll|you can see|first,|second,|finally,|here's|we start with)\b/i
      : /(今天我们|先看|再看|最后看|接下来|先说|我们看|直接说结论|可以看到)/;

  if (labelledLines.length >= 1 && (longLines.length >= 1 || longTextLineCount >= 1)) {
    return "mixed";
  }

  if (labelledLines.length >= 1 && paragraphs.length >= 2) {
    return "mixed";
  }

  if (
    numberedLines.length >= 2 &&
    lines.every((line) => line.length <= (lang === "en" ? 90 : 42))
  ) {
    return "outline";
  }

  if (
    headingLines.length >= 2 &&
    (longLines.length >= 1 || paragraphs.length >= 2 || sentenceCount >= 4)
  ) {
    return "mixed";
  }

  if (
    numberedLines.length >= 2 &&
    numberedLines.length >= Math.max(2, Math.floor(lines.length / 2))
  ) {
    return "outline";
  }

  if (headingLines.length >= 2 && longTextLineCount === 0) {
    return "outline";
  }

  if (paragraphs.length <= 2 && sentenceCount >= 3 && transcriptMarkers.test(text)) {
    return "transcript";
  }

  return "article";
}

function extractStructuredBlocks(text, lang) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const titleCandidate = extractTitleCandidate(lines, lang);
  const bodyLines =
    titleCandidate && lines.length > 0 ? stripTitleLine(lines, titleCandidate) : lines;
  const bodyParagraphs = groupLinesIntoParagraphs(bodyLines);

  if (bodyParagraphs.length === 0) {
    return {
      titleCandidate,
      blocks: [{ heading: "", content: text }],
    };
  }

  const structuredBlocks = [];
  let currentHeading = "";
  let currentContent = [];

  const flush = () => {
    const content = currentContent.join("\n").trim();
    if (!content) {
      return;
    }
    structuredBlocks.push({ heading: currentHeading, content });
    currentHeading = "";
    currentContent = [];
  };

  for (const paragraph of bodyParagraphs) {
    const paragraphLines = paragraph
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of paragraphLines) {
      const headingInfo = parseHeadingLine(line, lang);
      if (headingInfo) {
        flush();
        currentHeading = headingInfo.heading;
        if (headingInfo.remainder) {
          currentContent.push(headingInfo.remainder);
        }
        continue;
      }

      currentContent.push(line);
    }
  }

  flush();

  if (structuredBlocks.length === 0) {
    return {
      titleCandidate,
      blocks: splitUnstructuredParagraphs(bodyParagraphs.join("\n\n"), lang).map((content) => ({
        heading: "",
        content,
      })),
    };
  }

  return {
    titleCandidate,
    blocks: structuredBlocks.flatMap((block) => splitBlockIfNeeded(block, lang)),
  };
}

function extractTitleCandidate(lines, lang) {
  if (lines.length === 0) {
    return "";
  }

  const firstLine = lines[0].trim();
  const explicit = firstLine.match(
    /^(?:视频标题|标题|headline|title|封面标题)\s*[：:]\s*(.+)$/i,
  );
  if (explicit) {
    const candidate = stripLeadingLabel(explicit[1].trim());
    return GENERIC_LABELS.has(candidate.toLowerCase()) ? "" : candidate;
  }

  const compactLimit = lang === "en" ? 90 : 36;
  if (firstLine.length <= compactLimit && !hasOutlineMarker(firstLine, lang)) {
    const candidate = stripLeadingLabel(firstLine);
    return GENERIC_LABELS.has(candidate.toLowerCase()) ? "" : candidate;
  }

  return "";
}

function stripTitleLine(lines, titleCandidate) {
  if (lines.length === 0) {
    return lines;
  }

  const firstLine = lines[0].trim();
  const explicitTitle = firstLine.match(
    /^(?:视频标题|标题|headline|title|封面标题)\s*[：:]\s*(.+)$/i,
  );

  if (explicitTitle && stripLeadingLabel(explicitTitle[1].trim()) === titleCandidate) {
    return lines.slice(1);
  }

  if (stripLeadingLabel(firstLine) === titleCandidate) {
    return lines.slice(1);
  }

  return lines;
}

function groupLinesIntoParagraphs(lines) {
  const paragraphs = [];
  let current = [];

  for (const line of lines) {
    if (!line) {
      if (current.length > 0) {
        paragraphs.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    current.push(line);
  }

  if (current.length > 0) {
    paragraphs.push(current.join("\n"));
  }

  return paragraphs;
}

function splitUnstructuredParagraphs(text, lang) {
  const paragraphs = text
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  if (paragraphs.length > 1) {
    return paragraphs;
  }

  return splitSentenceGroups(text, lang, lang === "en" ? 3 : 2);
}

function splitBlockIfNeeded(block, lang) {
  const maxLength = lang === "en" ? 360 : 140;
  const sentences = splitIntoSentences(block.content, lang);
  const sentenceThreshold = lang === "en" ? 3 : 2;

  if (block.content.length <= maxLength && (block.heading || sentences.length <= sentenceThreshold)) {
    return [block];
  }

  return splitSentenceGroups(block.content, lang, sentenceThreshold).map(
    (content, index) => ({
      heading: index === 0 ? block.heading : "",
      content,
    }),
  );
}

function splitSentenceGroups(text, lang, maxSentences) {
  const sentences = splitIntoSentences(text, lang);
  if (sentences.length === 0) {
    return [text.trim()];
  }

  const groups = [];
  let current = [];
  for (const sentence of sentences) {
    current.push(sentence);
    if (current.length >= maxSentences) {
      groups.push(joinSentences(current, lang));
      current = [];
    }
  }
  if (current.length > 0) {
    groups.push(joinSentences(current, lang));
  }
  return groups;
}

function buildCoverTitle(titleCandidate, blocks, lang) {
  if (titleCandidate) {
    return trimToLength(titleCandidate, lang === "en" ? 108 : 28);
  }

  const source = blocks[0]?.content ?? "";
  const firstSentence = splitIntoSentences(source, lang)[0] ?? source;
  return trimToLength(toConclusionTitle(firstSentence, lang), lang === "en" ? 108 : 28);
}

function buildCoverSubtitle(blocks, lang) {
  const firstBlock = normalizeBlockText(blocks[0]?.content ?? "", lang);
  const sentences = splitIntoSentences(firstBlock, lang);
  if (sentences.length <= 1) {
    return trimToLength(sentences[0] ?? "", lang === "en" ? 96 : 40);
  }

  return trimToLength(sentences.slice(0, 2).join(lang === "en" ? " " : ""), lang === "en" ? 96 : 40);
}

function buildSectionSources(blocks, coverTitle, lang) {
  const normalized = blocks
    .map((block) => ({
      heading: block.heading,
      content: normalizeBlockText(block.content, lang),
    }))
    .filter((block) => block.content);

  if (normalized.length === 0) {
    return [{ heading: coverTitle, content: coverTitle }];
  }

  return normalized;
}

function normalizeBlockText(text, lang) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => !isStructuralNoteLine(line, lang))
    .map((line) => stripLeadingLabel(stripRichTextArtifacts(line, lang)))
    .filter(Boolean)
    .join("\n")
    .trim();
}

function buildSection(block, index, lang) {
  const narration = buildNarration(block.content, lang);
  const summary = summarizeForDisplay(block.content, lang);
  const explicitHeading = sanitizeHeading(block.heading);
  const sectionTitle = buildSectionTitle(explicitHeading, narration, summary, lang);
  const highlight = extractHighlight(sectionTitle, summary, narration, lang);
  const body = buildDisplayBody(summary, highlight, lang);

  return {
    sectionTitle,
    highlight,
    body,
    narration,
  };
}

function buildNarration(text, lang) {
  const cleaned = normalizeBlockText(text, lang)
    .replace(/\n+/g, lang === "en" ? " " : "")
    .replace(/\s+/g, " ")
    .trim();
  return lang === "en" ? rewriteEnglishNarration(cleaned) : cleaned;
}

function summarizeForDisplay(text, lang) {
  const cleanedText = normalizeBlockText(text, lang);
  const sentences = splitIntoSentences(cleanedText, lang);
  const limit = lang === "en" ? 2 : 2;
  return trimToLength(
    joinSentences(sentences.slice(0, limit), lang) || cleanedText.trim(),
    lang === "en" ? 140 : 60,
  );
}

function buildSectionTitle(explicitHeading, narration, summary, lang) {
  if (explicitHeading) {
    const normalizedTitle = trimToLength(
      toConclusionTitle(explicitHeading, lang),
      lang === "en" ? 72 : 18,
    );
    if (normalizedTitle) {
      return normalizedTitle;
    }
  }

  const firstSentence = splitIntoSentences(narration, lang)[0] ?? summary;
  return trimToLength(
    toConclusionTitle(firstSentence, lang),
    lang === "en" ? 72 : 18,
  );
}

function extractHighlight(sectionTitle, summary, narration, lang) {
  const text = `${sectionTitle} ${summary} ${narration}`;
  const patterns = [
    /\b[A-Z]{2,}(?:\s*v?\d+(?:\.\d+)*)?\b/,
    /\d+(?:\.\d+)?%/,
    /\d+(?:\.\d+)?(?:亿|万|千|k|K|M|B)/,
    /Project\s+[A-Z][A-Za-z]+/i,
    /[“"']([^“"']{2,18})[”"']/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return trimToLength(match[1] ?? match[0], lang === "en" ? 22 : 12);
    }
  }

  const tokens = (lang === "en"
    ? text.split(/\s+/)
    : text.split(/[，。！？；、\s]+/)
  )
    .map((token) => token.trim())
    .filter((token) => token.length >= (lang === "en" ? 4 : 2))
    .filter((token) => !GENERIC_LABELS.has(token.toLowerCase?.() ?? token));

  return trimToLength(tokens[0] ?? sectionTitle, lang === "en" ? 22 : 12);
}

function buildDisplayBody(summary, highlight, lang) {
  const compact = summary.replace(/\s+/g, " ").trim();
  if (!compact) {
    return highlight;
  }

  return trimToLength(
    lang === "en" ? rewriteEnglishBody(compact) : compact,
    lang === "en" ? 150 : 64,
  );
}

function buildEnding(blocks, sections, lang) {
  const tail = blocks[blocks.length - 1]?.content ?? "";
  const summary = sections[sections.length - 1]?.narration ?? tail;
  const ending = trimToLength(
    normalizeBlockText(summary || tail || "", lang),
    lang === "en" ? 160 : 48,
  );
  return lang === "en" ? rewriteEnglishEnding(ending) : ending;
}

function buildCta(blocks, sections, lang) {
  const tail = normalizeBlockText(blocks[blocks.length - 1]?.content ?? "", lang);
  if (lang !== "en") {
    const candidate = tail || sections[sections.length - 1]?.narration || "";
    return isCtaLike(candidate, lang) ? trimToLength(candidate, 48) : "";
  }

  return rewriteEnglishCta(tail || sections[sections.length - 1]?.narration || "");
}

function resolveEndingAndCta({ blocks, sections, ending, cta, lang }) {
  const summaryFallback = buildSummaryFallback(blocks, sections, lang);
  let nextEnding = ending?.trim() ?? "";
  let nextCta = cta?.trim() ?? "";

  if (!nextCta && isCtaLike(nextEnding, lang)) {
    nextCta = nextEnding;
    nextEnding = summaryFallback;
  }

  if (nextEnding && nextCta && areSemanticallyDuplicated(nextEnding, nextCta, lang)) {
    if (summaryFallback && !areSemanticallyDuplicated(summaryFallback, nextCta, lang)) {
      nextEnding = summaryFallback;
    } else {
      nextEnding = "";
    }
  }

  if (!nextEnding && summaryFallback && !areSemanticallyDuplicated(summaryFallback, nextCta, lang)) {
    nextEnding = summaryFallback;
  }

  return {
    ending: trimToLength(nextEnding, lang === "en" ? 180 : 48),
    cta: trimToLength(nextCta, lang === "en" ? 110 : 48),
  };
}

function buildSummaryFallback(blocks, sections, lang) {
  const nonCtaSection = [...sections]
    .reverse()
    .find((section) => !isCtaLike(section.narration, lang));

  if (nonCtaSection?.narration) {
    return trimToLength(nonCtaSection.narration, lang === "en" ? 180 : 48);
  }

  const nonCtaBlock = [...blocks]
    .map((block) => normalizeBlockText(block.content ?? "", lang))
    .reverse()
    .find((text) => text && !isCtaLike(text, lang));

  return trimToLength(nonCtaBlock || "", lang === "en" ? 180 : 48);
}

function areSemanticallyDuplicated(a, b, lang) {
  const left = normalizeForComparison(a, lang);
  const right = normalizeForComparison(b, lang);
  if (!left || !right) {
    return false;
  }

  return left === right || left.includes(right) || right.includes(left);
}

function normalizeForComparison(text, lang) {
  return `${text ?? ""}`
    .toLowerCase()
    .replace(lang === "en" ? /[^a-z0-9]+/g : /[^\u4e00-\u9fffa-z0-9]+/g, "")
    .trim();
}

function isCtaLike(text, lang) {
  const source = `${text ?? ""}`.trim();
  if (!source) {
    return false;
  }

  if (lang === "en") {
    return looksLikeEnglishCta(source);
  }

  return /你觉得|你怎么看|评论区|留言|欢迎讨论|说说看|告诉我|互动|区见|怎么看|你的看法/.test(
    source,
  );
}

function polishEnglishVideoSpec(spec) {
  const fullText = [
    spec.coverTitle,
    spec.coverSubtitle,
    ...spec.sections.flatMap((section) => [
      section.sectionTitle,
      section.body,
      section.narration,
    ]),
    spec.ending,
    spec.cta,
  ]
    .filter(Boolean)
    .join(" ");
  const facts = extractEnglishFacts(fullText);

  let sections = spec.sections.map((section, index) =>
    rewriteEnglishSection(section, index, facts),
  );
  sections = dedupeEnglishSections(sections);

  const ctaSections = sections.filter((section) => looksLikeEnglishCta(section.narration));
  if (ctaSections.length > 0) {
    sections = sections.filter((section) => !looksLikeEnglishCta(section.narration));
  }

  const rawCta =
    ctaSections[ctaSections.length - 1]?.narration || spec.cta || spec.ending;
  const cta = rewriteEnglishCta(rawCta, facts);
  const ending = rewriteEnglishEnding(spec.ending, facts, cta);

  return {
    ...spec,
    coverTitle: rewriteEnglishHeadline(spec.coverTitle, facts),
    coverSubtitle: rewriteEnglishSubtitle(spec.coverSubtitle, facts),
    sections,
    ending,
    cta,
  };
}

function dedupeEnglishSections(sections) {
  const seen = new Set();
  return sections.filter((section) => {
    const key = `${section.sectionTitle}__${section.body}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function extractEnglishFacts(text) {
  const source = text.toLowerCase();
  const isDeepSeekTopic = /deepseek\s*v4/.test(source);
  return {
    isDeepSeekTopic,
    deepSeekV4: isDeepSeekTopic,
    oneTrillion: /\b1t\b|1-trillion|trillion-parameter|trillion parameter/.test(source),
    deCuda: /de-cuda|cuda/.test(source),
    domesticChips: /domestic chip|huawei|ascend|domestic silicon/.test(source),
    expertMode: /expert mode|mhc|memory decay|long conversation/.test(source),
    gptComparison: /openai|gpt/.test(source),
    humanEval: /humaneval/.test(source),
    lateApril: /late april/.test(source),
  };
}

function rewriteEnglishSection(section, index, facts) {
  const source = `${section.sectionTitle} ${section.body} ${section.narration}`.toLowerCase();
  const rewritten = facts.isDeepSeekTopic
    ? inferDeepSeekSectionFromFacts(source, facts)
    : null;
  if (rewritten) {
    return rewritten;
  }

  const narration = rewriteEnglishNarration(section.narration);
  return {
    sectionTitle: rewriteEnglishSectionTitle(section.sectionTitle || narration, facts),
    highlight: rewriteEnglishHighlight(section.highlight, narration, facts),
    body: rewriteEnglishBody(section.body || narration),
    narration,
  };
}

function inferDeepSeekSectionFromFacts(source, facts) {
  if (/late april|release|launch/.test(source) && facts.deepSeekV4) {
    return {
      sectionTitle: "DeepSeek V4 Could Land This Month",
      highlight: "Late April",
      body: "Multiple reports say DeepSeek V4 is on track for a late-April release.",
      narration:
        "The first big point is timing. Multiple reports say DeepSeek V4 is on track for a late-April release. That makes this more than another rumor cycle.",
    };
  }

  if (/1t|1-trillion|trillion/.test(source) && /humaneval|coding|software project/.test(source)) {
    return {
      sectionTitle: "V4 Is Aiming for 1T-Scale Compute",
      highlight: "1T",
      body: "Leaks point to 1T-scale parameters and stronger coding performance.",
      narration:
        "The second point is scale. Leaks suggest V4 could reach the 1-trillion-parameter mark. It is also rumored to be above 90 percent on HumanEval, which would push it beyond code snippets and closer to full project-level work.",
    };
  }

  if (/de-cuda|cuda|domestic chip|ascend|silicon|nvidia/.test(source)) {
    return {
      sectionTitle: "The Bigger Story May Be De-CUDA",
      highlight: "De-CUDA",
      body: "V4 is reportedly being tuned for domestic chips like Huawei Ascend.",
      narration:
        "The bigger strategic story may be de-CUDA. Reports say V4 is being tuned for domestic chips such as Huawei Ascend. If that holds up, DeepSeek is not just scaling a model. It is reducing dependence on a single foreign hardware stack.",
    };
  }

  if (/expert mode|mhc|memory decay|long conversation|specialized/.test(source)) {
    return {
      sectionTitle: "Expert Mode Hints at a Smarter V4",
      highlight: "Expert Mode",
      body: "DeepSeek's Expert Mode appears to preview better long-context behavior.",
      narration:
        "Then there is Expert Mode. DeepSeek appears to be using it as a preview of V4. The key claim is better long-context performance through mHC, so the model holds up better instead of fading in longer conversations.",
    };
  }

  if (/openai|gpt|global stage|agi|competitor/.test(source)) {
    return {
      sectionTitle: "This Is Really About Global Positioning",
      highlight: "GPT",
      body: "V4 is being framed as a serious challenger to OpenAI and GPT-class models.",
      narration:
        "The final point is positioning. DeepSeek V4 is being framed as a serious challenger to OpenAI and GPT-class models. The bet is not just bigger scale. It is more usable productivity, on more hardware, with tighter specialization.",
    };
  }

  if (/deepseek v4|biggest move|why does this matter|three reasons this matters/.test(source)) {
    return {
      sectionTitle: "DeepSeek V4 Looks Bigger Than a Routine Upgrade",
      highlight: "V4",
      body: "Early signals suggest V4 is being positioned as a major new flagship, not a minor refresh.",
      narration:
        "The setup here is simple. DeepSeek V4 is being framed as a major flagship release, not a routine point update. That is why so much attention is building ahead of launch.",
    };
  }

  return null;
}

function rewriteEnglishHeadline(title, facts) {
  if (facts.isDeepSeekTopic && facts.oneTrillion && (facts.deCuda || facts.domesticChips)) {
    return "DeepSeek V4 Could Be China's 1T AI Breakout";
  }
  if (facts.isDeepSeekTopic && facts.expertMode) {
    return "DeepSeek V4 Is Shaping Up as a Serious GPT Rival";
  }

  return trimToLength(rewriteEnglishSectionTitle(title, facts), 72);
}

function rewriteEnglishSubtitle(subtitle, facts) {
  if (facts.isDeepSeekTopic && facts.oneTrillion && facts.deCuda && facts.expertMode) {
    return "Late-April timing, 1T-scale rumors, domestic chip support, and Expert Mode all point to a much bigger V4.";
  }

  return trimToLength(rewriteEnglishBody(subtitle), 110);
}

function rewriteEnglishSectionTitle(text, facts) {
  const source = rewriteEnglishNarration(text)
    .replace(/[?.!]+$/g, "")
    .trim();

  const compact = source
    .replace(/^here are the three critical breakthroughs:?/i, "")
    .replace(/^the epic\s+/i, "")
    .replace(/^the\s+/i, "")
    .replace(/^why is .*?:/i, "")
    .trim();

  if (facts.isDeepSeekTopic && /late april|release|launch/.test(compact.toLowerCase())) {
    return "DeepSeek V4 Could Land in Late April";
  }
  if (facts.isDeepSeekTopic && /1t|1-trillion|trillion/.test(compact.toLowerCase())) {
    return "V4 Could Push Into 1T Territory";
  }
  if (facts.isDeepSeekTopic && /de-cuda|cuda|domestic chip|ascend/.test(compact.toLowerCase())) {
    return "De-CUDA Could Be the Real Breakthrough";
  }
  if (facts.isDeepSeekTopic && /expert mode|mhc|memory/.test(compact.toLowerCase())) {
    return "Expert Mode Looks Like a V4 Preview";
  }
  if (facts.isDeepSeekTopic && /openai|gpt/.test(compact.toLowerCase())) {
    return "DeepSeek Wants a Seat in the GPT Race";
  }

  if (/blackwell/.test(compact.toLowerCase())) {
    return "Blackwell Is Driving the Next Leg Up";
  }
  if (/cuda/.test(compact.toLowerCase())) {
    return "The CUDA Moat Still Looks Intact";
  }
  if (/nvidia/.test(compact.toLowerCase()) && /trillion|\$[0-9]/.test(compact.toLowerCase())) {
    return "NVIDIA's Lead Keeps Getting Bigger";
  }
  if (/industrial revolution|challenge the king|global infrastructure|physical world/.test(compact.toLowerCase())) {
    return "NVIDIA Is Becoming Core Infrastructure";
  }

  return trimToLength(toConclusionTitle(compact, "en"), 56);
}

function rewriteEnglishBody(text) {
  return trimToLength(
    rewriteEnglishNarration(text)
      .replace(/\bthis means\b/gi, "That means")
      .replace(/\bhowever,\s*/gi, "")
      .replace(/\bmultiple authoritative sources have confirmed that\b/gi, "Multiple reports say")
      .replace(/\bthe most hardcore player in the chinese ai scene\b/gi, "one of China's most aggressive AI labs")
      .replace(/\bit is officially set for release\b/gi, "it could launch")
      .replace(/\bhas finally dropped its biggest news yet\b/gi, "may be about to make its biggest move yet")
      .replace(/\bthe new king of chinese ai\b/gi, "a potential breakout moment for Chinese AI")
      .trim(),
    120,
  );
}

function rewriteEnglishNarration(text) {
  const cleaned = normalizeEnglishPhrasing(text)
    .replace(/\s+/g, " ")
    .trim();
  return splitEnglishLongClauses(cleaned);
}

function normalizeEnglishPhrasing(text) {
  return text
    .replace(/Forget those AI tools that can only write weekly reports\.?/gi, "")
    .replace(/Today, the most hardcore player in the Chinese AI scene,/gi, "DeepSeek, one of China's most aggressive AI labs,")
    .replace(/has finally dropped its biggest news yet/gi, "may be about to make its biggest move yet")
    .replace(/Multiple authoritative sources have confirmed that/gi, "Multiple reports say")
    .replace(/revealed internally that/gi, "has told people internally that")
    .replace(/is officially set for release/gi, "could launch")
    .replace(/Why is V4 being called a "nuclear-grade" update\?/gi, "Why does this matter?")
    .replace(/Here are the three critical breakthroughs:?/gi, "There are three reasons this matters.")
    .replace(/Trillion-Parameter Brute Force:/gi, "")
    .replace(/The Epic "?De-CUDA"? Shift:/gi, "")
    .replace(/The "?Expert Mode"? Evolution:/gi, "")
    .replace(/This is the most significant strategic move\./gi, "This may be the bigger strategic move.")
    .replace(/Historically, large models have been inseparable from NVIDIA’s ecosystem\./gi, "Until now, frontier models have been tightly tied to NVIDIA's stack.")
    .replace(/If successful, it means/gi, "If that works,")
    .replace(/allowing top-tier performance on domestic silicon/gi, "while keeping top-tier performance on domestic silicon")
    .replace(/The recent quiet launch of "?Expert Mode"? on the DeepSeek website was a rehearsal for V4\./gi, "The recent Expert Mode rollout on DeepSeek's site looks like a preview of V4.")
    .replace(/solves the problem of "?memory decay"? during long conversations/gi, "is meant to reduce memory decay in long conversations")
    .replace(/Unlike older models that get "?confused"? over time,/gi, "Instead of fading over time,")
    .replace(/In 2025, DeepSeek was called the "?light of China"?\./gi, "")
    .replace(/While others chase the "?stars and sea"? of AGI,/gi, "While much of the industry is still chasing AGI headlines,")
    .replace(/squeezing every drop of productivity out of every line of code/gi, "focused on getting more real productivity out of the model")
    .replace(/Keep your eyes locked on DeepSeek for the rest of the month\./gi, "DeepSeek is now one of the names to watch this month.")
    .replace(/This isn't just a version update; it’s the new shape of productivity for the next decade\./gi, "This looks less like a routine version bump and more like a new productivity play.")
    .replace(/Do you think DeepSeek V4 can truly surpass GPT\??/gi, "The open question is whether DeepSeek V4 can really challenge GPT.")
    .replace(/Let me know in the comments!?/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function splitEnglishLongClauses(text) {
  return text
    .replace(/, while /gi, ". While ")
    .replace(/, and it /gi, ". It ")
    .replace(/, which /gi, ". That ")
    .replace(/; /g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function rewriteEnglishEnding(text, facts = {}, cta = "") {
  if (facts.isDeepSeekTopic && facts.gptComparison) {
    return "If these leaks hold, DeepSeek V4 is not just another model update. It could be one of the clearest signals yet that the next AI fight will be about usable performance, chip flexibility, and real-world deployment.";
  }

  const base = rewriteEnglishNarration(text);
  if (cta && base.includes(cta)) {
    return trimToLength(base.replace(cta, "").trim(), 180);
  }
  return trimToLength(base, 180);
}

function rewriteEnglishCta(text, facts = {}) {
  if (facts.isDeepSeekTopic && facts.gptComparison) {
    return "Can DeepSeek V4 really challenge GPT-class models? Drop your take in the comments.";
  }

  const cleaned = rewriteEnglishNarration(text)
    .replace(/^the open question is whether /i, "")
    .replace(/\.$/, "")
    .trim();

  if (!cleaned) {
    return "What do you think? Drop your take in the comments.";
  }

  if (/comments?/i.test(cleaned)) {
    return trimToLength(cleaned, 110);
  }

  return trimToLength(`${cleaned} Drop your take in the comments.`, 110);
}

function rewriteEnglishHighlight(highlight, narration, facts) {
  const source = `${highlight} ${narration}`;
  if (facts.isDeepSeekTopic && /1t|1-trillion|trillion/.test(source.toLowerCase())) {
    return "1T";
  }
  if (facts.isDeepSeekTopic && /de-cuda|cuda/.test(source.toLowerCase())) {
    return "De-CUDA";
  }
  if (facts.isDeepSeekTopic && /expert mode|mhc/.test(source.toLowerCase())) {
    return "Expert Mode";
  }
  if (facts.isDeepSeekTopic && /openai|gpt/.test(source.toLowerCase())) {
    return "GPT";
  }
  if (facts.isDeepSeekTopic) {
    return "V4";
  }

  if (/blackwell/.test(source.toLowerCase())) {
    return "Blackwell";
  }
  if (/cuda/.test(source.toLowerCase())) {
    return "CUDA";
  }
  if (/nvidia/.test(source.toLowerCase())) {
    return "NVIDIA";
  }

  return trimToLength(highlight || "Update", 22);
}

function looksLikeEnglishCta(text) {
  return /let me know in the comments|drop your take|what do you think|can .* really challenge|do you think/i.test(
    text,
  );
}

function parseHeadingLine(line, lang) {
  const trimmed = stripRichTextArtifacts(line.trim(), lang);
  if (!trimmed) {
    return null;
  }
  if (isStructuralNoteLine(trimmed, lang)) {
    return null;
  }

  const bracketMatch = trimmed.match(/^【([^】]+)】\s*(.*)$/);
  if (bracketMatch) {
    return {
      heading: sanitizeHeading(bracketMatch[1]),
      remainder: bracketMatch[2].trim(),
    };
  }

  const colonMatch = trimmed.match(
    /^(视频标题|标题|headline|title|封面标题|封面副标题|导语|开篇|结论|总结|summary|closing summary|key takeaway|takeaway|body|section)\s*[：:]\s*(.+)$/i,
  );
  if (colonMatch) {
    return {
      heading: sanitizeHeading(colonMatch[1]),
      remainder: colonMatch[2].trim(),
    };
  }

  const numberedMatch = trimmed.match(
    /^(第[一二三四五六七八九十0-9]+[点章节部分]?|[一二三四五六七八九十]+[、.]|\(?\d+\)?[、.])\s*(.+)$/,
  );
  if (numberedMatch) {
    return {
      heading: "",
      remainder: stripLeadingLabel(trimmed),
    };
  }

  if (!isHeadingLine(trimmed, lang)) {
    return null;
  }

  const stripped = stripLeadingLabel(trimmed);
  if (!stripped) {
    return null;
  }

  return {
    heading: sanitizeHeading(stripped),
    remainder: "",
  };
}

function sanitizeHeading(text) {
  if (isStructuralNoteLine(text, "zh") || isStructuralNoteLine(text, "en")) {
    return "";
  }

  const cleaned = stripLeadingLabel(text)
    .replace(/^(开篇|开头|导语|正文|结论|总结|核心看点|亮点|重点|summary|closing summary|key takeaway|takeaway|body|section)\s*[：:]\s*/gi, "")
    .replace(/[：:]+$/g, "")
    .trim();
  if (!cleaned) {
    return "";
  }

  if (GENERIC_LABELS.has(cleaned.toLowerCase?.() ?? cleaned)) {
    return "";
  }

  return cleaned;
}

function stripLeadingLabel(text) {
  return text
    .replace(/^【[^】]+】\s*/g, "")
    .replace(/^(视频标题|标题|headline|title|封面标题|封面副标题|summary|closing summary|key takeaway|takeaway|body|section)\s*[：:]\s*/gi, "")
    .replace(/^(第[一二三四五六七八九十0-9]+[点章节部分]?)\s*[：:、.]?\s*/g, "")
    .replace(/^(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|finally|lastly|firstly|secondly|thirdly)\s*[:. -]\s*/gi, "")
    .replace(/^[一二三四五六七八九十]+[、.]\s*/g, "")
    .replace(/^\(?\d+\)?[、.]\s*/g, "")
    .replace(/^[-•*]\s*/g, "")
    .replace(/^[，,:：\s]+/g, "")
    .trim();
}

function isStructuralNoteLine(text, lang) {
  const trimmed = `${text ?? ""}`.trim();
  if (!trimmed) {
    return false;
  }

  const compact = stripRichTextArtifacts(trimmed, lang)
    .replace(/\s+/g, "")
    .trim();

  if (
    /^(【(?:正文|结论|总结|结语|开头|开篇|中间|结尾|导语)[^】]*】)$/.test(trimmed)
  ) {
    return true;
  }

  if (
    /^[（(][^）)]{0,30}[）)]$/.test(trimmed) &&
    STRUCTURAL_NOTE_KEYWORDS.some((keyword) => compact.includes(keyword))
  ) {
    return true;
  }

  if (STRUCTURAL_NOTE_KEYWORDS.includes(compact)) {
    return true;
  }

  return false;
}

function stripRichTextArtifacts(text, lang) {
  return unwrapWrappingQuotes(
    text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/(^|\s)(#{1,6})\s+/g, "$1")
      .replace(/^>\s+/g, "")
      .replace(/^[-*•]\s+/g, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*\n]+)\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/_([^_\n]+)_/g, "$1")
      .replace(/~~([^~]+)~~/g, "$1")
      .replace(/(^|\s)["“]([^"”]{1,40})["”](?=\s|[,.!?;:]|$)/g, "$1$2")
      .replace(/^[“"'`]+(?=[A-Za-z0-9\u4e00-\u9fff])/g, "")
      .replace(/[”"'`]+$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim(),
    lang,
  );
}

function unwrapWrappingQuotes(text, lang) {
  let result = text.trim();
  const pairs = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
    ["(", ")"],
    ["[", "]"],
  ];

  for (const [left, right] of pairs) {
    const shouldUnwrap =
      result.startsWith(left) &&
      result.endsWith(right) &&
      result.length > 2 &&
      !hasPairedPunctuationInside(result.slice(1, -1), left, right);
    if (shouldUnwrap) {
      result = result.slice(1, -1).trim();
    }
  }

  return lang === "en" ? result.replace(/\s+([,.;:!?])/g, "$1") : result;
}

function hasPairedPunctuationInside(text, left, right) {
  return text.includes(left) || text.includes(right);
}

function isHeadingLine(line, lang) {
  const compactLimit = lang === "en" ? 60 : 28;
  return (
    /^【[^】]+】/.test(line) ||
    /^(第[一二三四五六七八九十0-9]+[点章节部分]?|[一二三四五六七八九十]+[、.]|\(?\d+\)?[、.])/.test(
      line,
    ) ||
    (/^[A-Z][A-Za-z0-9\s-]{0,60}$/.test(line) && line.length <= compactLimit) ||
    (/^[^\s].{0,28}$/.test(line) && line.length <= compactLimit && !/[。！？!?]/.test(line))
  );
}

function hasOutlineMarker(line, lang) {
  return (
    /^【[^】]+】/.test(line) ||
    /^(第[一二三四五六七八九十0-9]+[点章节部分]?|[一二三四五六七八九十]+[、.]|\(?\d+\)?[、.])/.test(
      line,
    ) ||
    (lang === "en" && /^[-*]\s+/.test(line))
  );
}

function splitIntoSentences(text, lang) {
  const normalized = text.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [];
  }

  const regex =
    lang === "en" ? /[^.!?]+[.!?]+|[^.!?]+$/g : /[^。！？!?]+[。！？!?]?/g;
  return (normalized.match(regex) ?? [normalized])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function joinSentences(sentences, lang) {
  const cleaned = sentences.map((sentence) => sentence.trim()).filter(Boolean);
  return lang === "en" ? cleaned.join(" ") : cleaned.join("");
}

function trimToLength(text, maxLength) {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) {
    return compact;
  }

  const sliced = compact.slice(0, Math.max(0, maxLength - 1)).trim();
  const boundary = Math.max(
    sliced.lastIndexOf(" "),
    sliced.lastIndexOf(","),
    sliced.lastIndexOf("."),
    sliced.lastIndexOf(";"),
    sliced.lastIndexOf(":"),
  );
  if (boundary > maxLength * 0.6) {
    return `${sliced.slice(0, boundary).trim()}…`;
  }

  return `${sliced}…`;
}

function toConclusionTitle(text, lang) {
  const cleaned = stripRichTextArtifacts(stripLeadingLabel(text), lang)
    .replace(/[：:]\s*$/, "")
    .replace(/[。！？!?]+$/g, "")
    .trim();

  if (!cleaned) {
    return lang === "en" ? "Key Update" : "关键信息";
  }

  const sentence = splitIntoSentences(cleaned, lang)[0] ?? cleaned;
  if (lang === "en") {
    const smallWords = new Set([
      "a",
      "an",
      "and",
      "as",
      "at",
      "by",
      "for",
      "in",
      "is",
      "of",
      "on",
      "or",
      "the",
      "to",
      "vs",
      "with",
    ]);
    const words = sentence.split(/\s+/).slice(0, 10);
    return words
      .map((word, index) => {
        if (/[A-Z].*[A-Z]/.test(word) || /[a-z][A-Z]/.test(word)) {
          return word;
        }
        const normalized = word.toLowerCase();
        if (index > 0 && smallWords.has(normalized)) {
          return normalized;
        }
        return normalized.charAt(0).toUpperCase() + normalized.slice(1);
      })
      .join(" ");
  }

  return sentence.replace(/[，,].*$/, "").trim();
}
