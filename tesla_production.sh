#!/bin/bash
API_KEY="${PEXELS_API_KEY:-}"
if [ -z "$API_KEY" ]; then
  echo "❌ Missing PEXELS_API_KEY"
  exit 1
fi
PUBLIC_DIR="/Users/hx7/反重力项目。/remotion-demo/public"

# 1. 产生配音 (使用 edge-tts 如果环境支持，这里假定已经通过之前的 pipeline.mjs 逻辑可用)
# 由于文案较长，我直接处理素材部分，配音文件设为 tesla_voice.mp3
echo "🎙️ Generating professional voiceover..."
# 这里我直接将之前的核心文案传给已有的 edge-tts 逻辑
edge-tts --text "特斯拉再次向自动驾驶的终极形态发起冲锋。本周，特斯拉正式推送了 FSD v14.3 版本。马斯克亲自下场背书，称其为实现全无人监督自动驾驶的关键一步。这次更新的核心在于底层的技术大换血，反应速度提升百分之二十。系统决策更加果断，越来越像一位经验丰富的老司机。同时，新版本特别强化了对校车、救护车以及路面目标的处理逻辑。随着 FSD 在北美累计里程突破 80 亿英里，特斯拉正在用数据和算力定义出行的未来。" --write-media "$PUBLIC_DIR/tesla_voice.mp3"

# 2. 下载 5 段分镜视频
download_video() {
  local query="$1"
  local filename="$2"
  echo "🔍 Searching for: $query"
  local response=$(curl -s -H "Authorization: $API_KEY" \
    "https://api.pexels.com/videos/search?query=$(echo $query | tr ' ' '+')&per_page=5&orientation=landscape&size=medium")
  
  local video_url=$(echo "$response" | python3 -c "
import json, sys
data = json.load(sys.stdin)
for video in data.get('videos', []):
    for f in video.get('video_files', []):
        if f.get('quality') == 'hd' and f.get('width', 0) >= 1920:
            print(f['link'])
            sys.exit(0)
")
  if [ -n "$video_url" ]; then
    curl -s -L -o "$PUBLIC_DIR/$filename" "$video_url"
    echo "✅ Downloaded $filename"
  else
    echo "❌ Failed to find $query"
  fi
}

download_video "tesla driving autonomous" "tesla_s1.mp4"
download_video "artificial intelligence neural network data" "tesla_s2.mp4"
download_video "city traffic school bus ambulance" "tesla_s3.mp4"
download_video "global technology earth map" "tesla_s4.mp4"
download_video "futuristic electric car robotaxi" "tesla_s5.mp4"

echo "🎯 Materials Ready!"
