#!/bin/bash
API_KEY="${PEXELS_API_KEY:-}"
if [ -z "$API_KEY" ]; then
  echo "❌ Missing PEXELS_API_KEY"
  exit 1
fi
PUBLIC_DIR="/Users/hx7/反重力项目。/remotion-demo/public"

# 1. 音频生成 (使用 python 运行 edge-tts)
python3 -m edge_tts --text "特斯拉再次向自动驾驶的终极形态发起冲锋。本周，特斯拉正式推送了 FSD v14.3 版本。马斯克亲自下场背书，称其为实现全无人监督自动驾驶的关键一步。这次更新的核心在于底层的技术大换血，反应速度提升百分之二十。系统决策更加果断，越来越像一位经验丰富的老司机。同时，新版本特别强化了对校车、救护车以及路面目标的处理逻辑。随着 FSD 在北美累计里程突破 80 亿英里，特斯拉正在用数据和算力定义出行的未来。" --write-media "$PUBLIC_DIR/tesla_voice.mp3"

# 2. 视频搜索 (使用更通用的关键词)
download_video() {
  local query="$1"
  local filename="$2"
  local response=$(curl -s -H "Authorization: $API_KEY" "https://api.pexels.com/videos/search?query=$(echo $query | tr ' ' '+')&per_page=3&orientation=landscape")
  local video_url=$(echo "$response" | python3 -c "import json, sys; data = json.load(sys.stdin); print(next((f['link'] for v in data.get('videos', []) for f in v.get('video_files', []) if f.get('width', 0) >= 1280), ''))")
  if [ -n "$video_url" ]; then
    curl -s -L -o "$PUBLIC_DIR/$filename" "$video_url"
    echo "✅ Downloaded $filename"
  fi
}

download_video "self driving car interior" "tesla_s1.mp4"
download_video "digital cyber neural network" "tesla_s2.mp4"
download_video "urban traffic ambulance" "tesla_s3.mp4"
download_video "world map technology blue" "tesla_s4.mp4"
download_video "electric vehicle futuristic" "tesla_s5.mp4"
