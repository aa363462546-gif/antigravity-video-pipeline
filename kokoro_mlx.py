import argparse
import os
import sys


def parse_args():
    parser = argparse.ArgumentParser(description="Generate Kokoro speech through MLX-Audio.")
    parser.add_argument("--text", help="Inline text to synthesize.")
    parser.add_argument("--text-file", help="Path to UTF-8 text file.")
    parser.add_argument("--output", required=True, help="Output wav path.")
    parser.add_argument(
        "--model",
        default=os.environ.get("KOKORO_MLX_MODEL", "mlx-community/Kokoro-82M-bf16"),
        help="MLX model id.",
    )
    parser.add_argument("--voice", default="af_heart", help="Voice preset.")
    parser.add_argument("--lang-code", default="a", help="Kokoro language code.")
    parser.add_argument("--speed", type=float, default=1.0, help="Speech speed.")
    return parser.parse_args()


def read_text(args):
    text = args.text
    if args.text_file:
        with open(args.text_file, "r", encoding="utf-8") as file:
            text = file.read()

    if not text or not text.strip():
        raise ValueError("No synthesis text provided.")

    return text.strip()


def main():
    args = parse_args()
    text = read_text(args)
    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    try:
        from mlx_audio.tts.utils import load_model
        import numpy as np
        import soundfile as sf
    except ImportError as error:
        raise RuntimeError(
            "mlx-audio is not installed. Install it first to enable Kokoro-MLX."
        ) from error

    print("🚀 Loading Kokoro-MLX model...")
    model = load_model(args.model)
    chunks = []
    sample_rate = None
    for result in model.generate(
        text=text,
        voice=args.voice,
        speed=args.speed,
        lang_code=args.lang_code,
    ):
        sample_rate = sample_rate or getattr(result, "sample_rate", 24000)
        audio = result.audio
        if hasattr(audio, "tolist"):
            chunks.extend(audio.tolist())
        else:
            chunks.extend(list(audio))

    if not chunks:
        raise RuntimeError("Kokoro-MLX returned no audio.")

    waveform = np.asarray(chunks, dtype=np.float32)
    sf.write(output_path, waveform, sample_rate or 24000)
    print(f"🎉 Kokoro-MLX audio saved to: {output_path}")


if __name__ == "__main__":
    main()
