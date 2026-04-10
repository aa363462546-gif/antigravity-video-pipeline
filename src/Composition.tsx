import React from "react";
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export interface SceneConfig {
  title: string;
  body: string;
  highlight?: string;
  bgVideo: string;
  accentColor: string;
  startMs: number;
  endMs: number;
}

export interface SubtitleCue {
  text: string;
  startMs: number;
  endMs: number;
}

export interface CompositionProps extends Record<string, unknown> {
  videoSpec?: {
    inputType: string;
    coverTitle: string;
    coverSubtitle: string;
    sections: Array<{
      sectionTitle: string;
      highlight: string;
      body: string;
      narration: string;
    }>;
    ending: string;
    cta?: string;
  };
  scenes: SceneConfig[];
  subtitles: SubtitleCue[];
  introFrames: number;
  outroFrames: number;
  audioFile: string;
  videoTitle: string;
  coverSubtitle?: string;
  endingText?: string;
  ctaText?: string;
  brandName: string;
  language: "zh" | "en";
  audioDurationMs: number;
}

const SANS_FONT = '"Inter", "Noto Sans SC", "PingFang SC", sans-serif';
const MONO_FONT = '"JetBrains Mono", monospace';

const getTitleLayout = (
  text: string,
  language: "zh" | "en",
  variant: "cover" | "section" | "outro",
) => {
  const compact = text.replace(/\s+/g, " ").trim();
  const length = compact.length;

  if (language === "zh") {
    if (variant === "cover") {
      return { fontSize: 72, lineHeight: 1.3, letterSpacing: "2px", maxWidth: 980 };
    }
    if (variant === "section") {
      return { fontSize: 68, lineHeight: 1.3, letterSpacing: "2px", maxWidth: 1200 };
    }
    return { fontSize: 48, lineHeight: 1.4, letterSpacing: "0px", maxWidth: 900 };
  }

  if (variant === "cover") {
    if (length <= 40) {
      return { fontSize: 68, lineHeight: 1.12, letterSpacing: "0.4px", maxWidth: 1120 };
    }
    if (length <= 70) {
      return { fontSize: 58, lineHeight: 1.14, letterSpacing: "0.2px", maxWidth: 1160 };
    }
    if (length <= 100) {
      return { fontSize: 50, lineHeight: 1.16, letterSpacing: "0px", maxWidth: 1180 };
    }
    return { fontSize: 44, lineHeight: 1.18, letterSpacing: "0px", maxWidth: 1180 };
  }

  if (variant === "section") {
    if (length <= 36) {
      return { fontSize: 60, lineHeight: 1.14, letterSpacing: "0.2px", maxWidth: 1220 };
    }
    if (length <= 60) {
      return { fontSize: 52, lineHeight: 1.16, letterSpacing: "0px", maxWidth: 1260 };
    }
    return { fontSize: 46, lineHeight: 1.18, letterSpacing: "0px", maxWidth: 1280 };
  }

  if (length <= 44) {
    return { fontSize: 44, lineHeight: 1.16, letterSpacing: "0.2px", maxWidth: 920 };
  }
  if (length <= 72) {
    return { fontSize: 38, lineHeight: 1.18, letterSpacing: "0px", maxWidth: 960 };
  }
  return { fontSize: 34, lineHeight: 1.2, letterSpacing: "0px", maxWidth: 980 };
};

const IntroScene: React.FC<{
  title: string;
  subtitle?: string;
  durationInFrames: number;
  language: "zh" | "en";
}> = ({ title, subtitle, durationInFrames, language }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const titleLayout = getTitleLayout(title, language, "cover");

  const titleOpacity = interpolate(frame, [0, 20], [0, 1], {
    extrapolateRight: "clamp",
  });
  const titleY = spring({
    frame,
    fps,
    config: { damping: 30, stiffness: 120 },
  });
  const lineWidth = interpolate(frame, [15, 40], [0, 120], {
    extrapolateRight: "clamp",
  });
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 15, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill
      style={{
        background:
          "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 50%, #16213e 100%)",
        justifyContent: "center",
        alignItems: "center",
        opacity: fadeOut,
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 600,
          height: 600,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(227,25,55,0.15) 0%, transparent 70%)",
          top: "10%",
          left: "60%",
          filter: "blur(80px)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 400,
          height: 400,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(59,130,246,0.12) 0%, transparent 70%)",
          bottom: "20%",
          left: "15%",
          filter: "blur(60px)",
        }}
      />

      <div
        style={{
          opacity: titleOpacity,
          transform: `translateY(${interpolate(titleY, [0, 1], [40, 0])}px)`,
          textAlign: "center",
          padding: "0 120px",
        }}
      >
        <h1
          style={{
            fontFamily: SANS_FONT,
            fontSize: titleLayout.fontSize,
            fontWeight: 900,
            color: "#ffffff",
            lineHeight: titleLayout.lineHeight,
            margin: 0,
            letterSpacing: titleLayout.letterSpacing,
            textShadow: "0 4px 30px rgba(0,0,0,0.5)",
            maxWidth: titleLayout.maxWidth,
            marginLeft: "auto",
            marginRight: "auto",
            whiteSpace: "normal",
            wordBreak: language === "en" ? "normal" : "break-word",
            overflowWrap: "break-word",
            hyphens: "auto",
          }}
        >
          {title}
        </h1>
        <div
          style={{
            width: lineWidth,
            height: 4,
            background: "linear-gradient(90deg, #E31937, #3B82F6)",
            margin: "30px auto 0",
            borderRadius: 2,
          }}
        />
        {subtitle ? (
          <p
            style={{
              margin: "24px auto 0",
              maxWidth: 960,
              fontFamily: SANS_FONT,
              fontSize: 28,
              lineHeight: 1.6,
              color: "rgba(255,255,255,0.72)",
            }}
          >
            {subtitle}
          </p>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const ContentScene: React.FC<{
  scene: SceneConfig;
  sceneIndex: number;
  totalScenes: number;
  durationInFrames: number;
  language: "zh" | "en";
}> = ({ scene, sceneIndex, totalScenes, durationInFrames, language }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const titleLayout = getTitleLayout(scene.title, language, "section");

  const fadeIn = interpolate(frame, [0, 12], [0, 1], {
    extrapolateRight: "clamp",
  });
  const slideUp = spring({
    frame,
    fps,
    config: { damping: 28, stiffness: 100 },
  });
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 10, durationInFrames],
    [1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const progress = interpolate(frame, [0, durationInFrames], [0, 100], {
    extrapolateRight: "clamp",
  });

  const renderBody = () => {
    if (!scene.highlight || !scene.body.includes(scene.highlight)) {
      return scene.body;
    }

    const parts = scene.body.split(scene.highlight);
    return (
      <>
        {parts[0]}
        <span
          style={{
            color: scene.accentColor,
            fontWeight: 800,
            textShadow: `0 0 20px ${scene.accentColor}40`,
          }}
        >
          {scene.highlight}
        </span>
        {parts.slice(1).join(scene.highlight)}
      </>
    );
  };

  return (
    <AbsoluteFill style={{ opacity: fadeIn * fadeOut }}>
      <AbsoluteFill>
        <OffthreadVideo
          src={staticFile(scene.bgVideo)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
          volume={0}
          startFrom={sceneIndex * 90}
        />
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          background: `linear-gradient(
						180deg,
						rgba(0,0,0,0.3) 0%,
						rgba(0,0,0,0.6) 40%,
						rgba(0,0,0,0.85) 100%
					)`,
        }}
      />

      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.4) 100%)",
        }}
      />

      <div
        style={{
          position: "absolute",
          top: 35,
          left: 45,
          fontFamily: MONO_FONT,
          fontSize: 16,
          color: scene.accentColor,
          opacity: 0.8,
          letterSpacing: "3px",
        }}
      >
        ● {String(sceneIndex + 1).padStart(2, "0")} /{" "}
        {String(totalScenes).padStart(2, "0")}
      </div>

      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <div
          style={{
            transform: `translateY(${interpolate(slideUp, [0, 1], [30, 0])}px)`,
            maxWidth: 1500,
            width: "85%",
            padding: "70px 90px",
            background: "rgba(255,255,255,0.06)",
            backdropFilter: "blur(30px)",
            WebkitBackdropFilter: "blur(30px)",
            borderRadius: 24,
            border: "1px solid rgba(255,255,255,0.1)",
            boxShadow: "0 25px 60px rgba(0,0,0,0.4)",
          }}
        >
          {scene.title ? (
            <>
              <h2
                style={{
                  fontFamily: SANS_FONT,
                  fontSize: titleLayout.fontSize,
                  fontWeight: 900,
                  color: "#ffffff",
                  margin: "0 0 30px 0",
                  lineHeight: titleLayout.lineHeight,
                  letterSpacing: titleLayout.letterSpacing,
                  maxWidth: titleLayout.maxWidth,
                  whiteSpace: "normal",
                  wordBreak: language === "en" ? "normal" : "break-word",
                  overflowWrap: "break-word",
                  hyphens: "auto",
                }}
              >
                {scene.title}
              </h2>
              <div
                style={{
                  width: 80,
                  height: 4,
                  background: scene.accentColor,
                  borderRadius: 2,
                  marginBottom: 25,
                }}
              />
            </>
          ) : null}

          <p
            style={{
              fontFamily: SANS_FONT,
              fontSize: 48,
              color: "rgba(255,255,255,0.95)",
              lineHeight: 1.8,
              margin: 0,
              fontWeight: 400,
            }}
          >
            {renderBody()}
          </p>
        </div>
      </AbsoluteFill>

      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: `${progress}%`,
          height: 4,
          background: `linear-gradient(90deg, ${scene.accentColor}, ${scene.accentColor}80)`,
        }}
      />
    </AbsoluteFill>
  );
};

const SubtitleOverlay: React.FC<{
  subtitles: SubtitleCue[];
  language: "zh" | "en";
}> = ({ subtitles, language }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (language === "zh") {
    return null;
  }

  const currentMs = (frame / fps) * 1000;
  const activeSubtitle = subtitles.find(
    (subtitle) => currentMs >= subtitle.startMs && currentMs < subtitle.endMs,
  );

  if (!activeSubtitle) {
    return null;
  }

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        pointerEvents: "none",
        paddingBottom: 90,
      }}
    >
      <div
        style={{
          maxWidth: "72%",
          padding: "18px 28px",
          background: "rgba(0,0,0,0.62)",
          borderRadius: 18,
          border: "1px solid rgba(255,255,255,0.12)",
          boxShadow: "0 18px 40px rgba(0,0,0,0.35)",
        }}
      >
        <p
          style={{
            margin: 0,
            fontFamily: SANS_FONT,
            fontSize: 34,
            fontWeight: 700,
            lineHeight: 1.5,
            color: "#ffffff",
            textAlign: "center",
          }}
        >
          {activeSubtitle.text}
        </p>
      </div>
    </AbsoluteFill>
  );
};

const OutroScene: React.FC<{
  videoTitle: string;
  endingText?: string;
  ctaText?: string;
  language: "zh" | "en";
}> = ({ videoTitle, endingText, ctaText, language }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const titleLayout = getTitleLayout(videoTitle, language, "outro");

  const fadeIn = interpolate(frame, [0, 20], [0, 1], {
    extrapolateRight: "clamp",
  });
  const titleSpring = spring({
    frame,
    fps,
    config: { damping: 30, stiffness: 80 },
  });

  const closingLabel = language === "en" ? "THANKS FOR WATCHING" : "感谢观看";

  return (
    <AbsoluteFill
      style={{
        background:
          "linear-gradient(135deg, #0a0a0a 0%, #1a1a2e 50%, #0d1117 100%)",
        justifyContent: "center",
        alignItems: "center",
        opacity: fadeIn,
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 500,
          height: 500,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(139,92,246,0.1) 0%, transparent 70%)",
          top: "20%",
          right: "10%",
          filter: "blur(80px)",
        }}
      />

      <div
        style={{
          textAlign: "center",
          transform: `translateY(${interpolate(titleSpring, [0, 1], [30, 0])}px)`,
          padding: "0 100px",
        }}
      >
        <p
          style={{
            fontFamily: SANS_FONT,
            fontSize: 28,
            color: "rgba(255,255,255,0.5)",
            letterSpacing: "6px",
            margin: "0 0 20px 0",
          }}
        >
          {closingLabel}
        </p>
        <h1
          style={{
            fontFamily: SANS_FONT,
            fontSize: titleLayout.fontSize,
            fontWeight: 800,
            color: "#ffffff",
            lineHeight: titleLayout.lineHeight,
            margin: 0,
            letterSpacing: titleLayout.letterSpacing,
            maxWidth: titleLayout.maxWidth,
            marginLeft: "auto",
            marginRight: "auto",
            whiteSpace: "normal",
            wordBreak: language === "en" ? "normal" : "break-word",
            overflowWrap: "break-word",
            hyphens: "auto",
          }}
        >
          {videoTitle}
        </h1>
        <div
          style={{
            width: 100,
            height: 3,
            background: "linear-gradient(90deg, #E31937, #8B5CF6)",
            margin: "25px auto 0",
            borderRadius: 2,
          }}
        />
        {endingText ? (
          <p
            style={{
              margin: "28px auto 0",
              maxWidth: 920,
              fontFamily: SANS_FONT,
              fontSize: 24,
              lineHeight: 1.6,
              color: "rgba(255,255,255,0.72)",
            }}
          >
            {endingText}
          </p>
        ) : null}
        {ctaText ? (
          <div
            style={{
              margin: "34px auto 0",
              maxWidth: 980,
              padding: "18px 24px",
              borderRadius: 18,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(255,255,255,0.06)",
              boxShadow: "0 18px 50px rgba(0,0,0,0.18)",
            }}
          >
            <div
              style={{
                fontFamily: MONO_FONT,
                fontSize: 13,
                letterSpacing: "3px",
                textTransform: "uppercase",
                color: "#E31937",
                opacity: 0.9,
                marginBottom: 10,
              }}
            >
              {language === "en" ? "Join The Debate" : "继续讨论"}
            </div>
            <p
              style={{
                margin: 0,
                fontFamily: SANS_FONT,
                fontSize: language === "en" ? 28 : 24,
                lineHeight: 1.45,
                color: "#ffffff",
                fontWeight: 700,
              }}
            >
              {ctaText}
            </p>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export const MyComposition: React.FC<CompositionProps> = ({
  scenes,
  subtitles,
  introFrames,
  outroFrames,
  audioFile,
  videoTitle,
  coverSubtitle,
  endingText,
  ctaText,
  language,
  audioDurationMs,
}) => {
  const { fps } = useVideoConfig();
  const safeScenes =
    scenes.length > 0
      ? scenes
      : [
          {
            title: videoTitle,
            body: videoTitle,
            highlight: "",
            bgVideo: "tesla_s1.mp4",
            accentColor: "#E31937",
            startMs: 0,
            endMs: Math.max(audioDurationMs, 3000),
          },
        ];
  const contentDurationFrames = Math.max(
    1,
    Math.ceil((audioDurationMs / 1000) * fps),
  );
  const outroStartFrame = Math.round(
    (safeScenes[safeScenes.length - 1].endMs / 1000) * fps,
  );

  return (
    <AbsoluteFill style={{ backgroundColor: "#0a0a0a" }}>
      <Sequence>
        <Audio src={staticFile(audioFile)} volume={1} />
      </Sequence>

      <Sequence durationInFrames={introFrames}>
        <IntroScene
          title={videoTitle}
          subtitle={coverSubtitle}
          durationInFrames={introFrames}
          language={language}
        />
      </Sequence>

      {safeScenes.map((scene, index) => {
        const sceneStartFrame = Math.round((scene.startMs / 1000) * fps);
        const sceneDurationFrames = Math.max(
          1,
          Math.round(((scene.endMs - scene.startMs) / 1000) * fps),
        );

        return (
          <Sequence
            key={`${scene.title}-${scene.startMs}-${index}`}
            from={sceneStartFrame}
            durationInFrames={sceneDurationFrames}
          >
            <ContentScene
              scene={scene}
              sceneIndex={index}
              totalScenes={safeScenes.length}
              durationInFrames={sceneDurationFrames}
              language={language}
            />
          </Sequence>
        );
      })}

      <Sequence durationInFrames={contentDurationFrames}>
        <SubtitleOverlay subtitles={subtitles} language={language} />
      </Sequence>

      <Sequence from={outroStartFrame} durationInFrames={outroFrames}>
        <OutroScene
          videoTitle={videoTitle}
          endingText={endingText}
          ctaText={ctaText}
          language={language}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
