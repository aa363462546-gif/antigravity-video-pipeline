import argparse
import os

import numpy as np
import soundfile as sf
from kokoro import KPipeline


def parse_args():
    parser = argparse.ArgumentParser(description='Generate English speech with Kokoro.')
    parser.add_argument('--text', help='Inline text to synthesize.')
    parser.add_argument('--text-file', help='Path to a UTF-8 text file to synthesize.')
    parser.add_argument('--output', required=True, help='Output audio path.')
    parser.add_argument('--voice', default='am_adam', help='Kokoro voice preset.')
    parser.add_argument('--speed', type=float, default=1.0, help='Speech speed multiplier.')
    return parser.parse_args()


def read_text(args):
    text = args.text
    if args.text_file:
        with open(args.text_file, 'r', encoding='utf-8') as file:
            text = file.read()

    if not text or not text.strip():
        raise ValueError('No synthesis text provided. Use --text or --text-file.')

    return text.strip()


def main():
    args = parse_args()
    text = read_text(args)
    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    print('🚀 Initializing Kokoro pipeline for American English...')
    pipeline = KPipeline(lang_code='a')

    print(f"🎙️ Generating audio with Kokoro voice '{args.voice}'...")
    audio_segments = []
    for _, _, audio in pipeline(text, voice=args.voice, speed=args.speed):
        audio_segments.append(np.asarray(audio))

    if not audio_segments:
        raise RuntimeError('Kokoro returned no audio segments.')

    audio_data = np.concatenate(audio_segments)
    sf.write(output_path, audio_data, 24000)
    print(f'🎉 Kokoro English audio saved to: {output_path}')


if __name__ == '__main__':
    main()
