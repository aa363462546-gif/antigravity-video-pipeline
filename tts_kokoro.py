#!/usr/bin/env python3
"""
Kokoro-82M TTS 配音引擎
用法: python3 tts_kokoro.py "你的文案" output.wav
"""
import sys
import os
import time

def generate_voice(text: str, output_path: str, voice: str = "zf_xiaobei", speed: float = 1.0):
    """使用 Kokoro-82M 生成中文配音"""
    start = time.time()
    print(f"🎙️  Kokoro-82M 引擎启动...")
    print(f"📝 文本长度: {len(text)} 字")
    print(f"🎤 音色: {voice}")
    
    from kokoro import KPipeline
    
    # 初始化中文 pipeline（lang_code='z' 表示中文普通话）
    pipeline = KPipeline(lang_code='z')
    
    # 生成所有音频段
    import soundfile as sf
    import numpy as np
    
    all_audio = []
    for i, (gs, ps, audio) in enumerate(pipeline(text, voice=voice, speed=speed)):
        all_audio.append(audio)
        duration = len(audio) / 24000
        print(f"   ✅ 段落 {i+1}: {duration:.1f}s")
    
    # 合并所有音频段
    combined = np.concatenate(all_audio)
    total_duration = len(combined) / 24000
    
    # 保存为 WAV
    sf.write(output_path, combined, 24000)
    
    elapsed = time.time() - start
    print(f"\n🎬 总时长: {total_duration:.1f}s")
    print(f"⚡ 生成耗时: {elapsed:.1f}s (RTF: {elapsed/total_duration:.3f})")
    print(f"📁 保存至: {output_path}")
    return total_duration

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("用法: python3 tts_kokoro.py '你的文案' output.wav")
        sys.exit(1)
    
    text = sys.argv[1]
    output = sys.argv[2]
    voice = sys.argv[3] if len(sys.argv) > 3 else "zf_xiaobei"
    
    generate_voice(text, output, voice)
