#!/bin/bash
API_KEY="${PEXELS_API_KEY:-}"
if [ -z "$API_KEY" ]; then
  echo "❌ Missing PEXELS_API_KEY"
  exit 1
fi
PUBLIC_DIR="/Users/hx7/反重力项目。/remotion-demo/public"

# Function: search Pexels and download HD video (1080p preferred)
download_video() {
  local query="$1"
  local filename="$2"
  echo "🔍 Searching: $query"
  
  # Get video list
  local response=$(curl -s -H "Authorization: $API_KEY" \
    "https://api.pexels.com/videos/search?query=$(echo $query | tr ' ' '+')&per_page=3&orientation=landscape&size=medium")
  
  # Extract HD (1920x1080) video URL - prefer HD quality
  local video_url=$(echo "$response" | python3 -c "
import json, sys
data = json.load(sys.stdin)
for video in data.get('videos', []):
    files = video.get('video_files', [])
    # Prefer HD (1080p)
    for f in files:
        if f.get('quality') == 'hd' and f.get('width', 0) >= 1920:
            print(f['link'])
            sys.exit(0)
    # Fallback to any HD
    for f in files:
        if f.get('quality') == 'hd':
            print(f['link'])
            sys.exit(0)
    # Fallback to SD
    for f in files:
        if f.get('quality') == 'sd':
            print(f['link'])
            sys.exit(0)
print('')
")
  
  if [ -z "$video_url" ]; then
    echo "❌ No video found for: $query"
    return 1
  fi
  
  echo "⬇️  Downloading: $video_url"
  curl -s -L -o "$PUBLIC_DIR/$filename" "$video_url"
  local size=$(ls -lh "$PUBLIC_DIR/$filename" | awk '{print $5}')
  echo "✅ Saved: $filename ($size)"
}

# Scene 1: AI / Robot technology
download_video "artificial intelligence robot technology" "broll_scene1.mp4"

# Scene 2: Data neural network code
download_video "data visualization technology code" "broll_scene2.mp4"

# Scene 3: Smart factory automation
download_video "robot factory automation manufacturing" "broll_scene3.mp4"

echo ""
echo "🎬 All B-roll videos downloaded!"
ls -lh "$PUBLIC_DIR"/broll_*.mp4
