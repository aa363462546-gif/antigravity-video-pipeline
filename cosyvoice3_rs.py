import argparse
import os
import struct
import wave


PROMPT_TEXT_ENV = "COSYVOICE3_RS_PROMPT_TEXT"
PROMPT_WAV_ENV = "COSYVOICE3_RS_PROMPT_WAV"
MODEL_DIR_ENV = "COSYVOICE3_RS_MODEL_DIR"


def parse_args():
    parser = argparse.ArgumentParser(description="Generate speech via cosyvoice3.rs.")
    parser.add_argument("--text", help="Inline text to synthesize.")
    parser.add_argument("--text-file", help="Path to UTF-8 text file.")
    parser.add_argument("--output", required=True, help="Output wav path.")
    parser.add_argument(
        "--model-dir",
        default=os.environ.get(MODEL_DIR_ENV, ""),
        help="Path to CosyVoice3 Candle model directory.",
    )
    parser.add_argument(
        "--prompt-text",
        default=os.environ.get(PROMPT_TEXT_ENV, ""),
        help="Transcript of reference prompt audio.",
    )
    parser.add_argument(
        "--prompt-wav",
        default=os.environ.get(PROMPT_WAV_ENV, ""),
        help="Reference prompt wav path.",
    )
    parser.add_argument(
        "--device",
        default=os.environ.get("COSYVOICE3_RS_DEVICE", "metal"),
        help="Device name such as metal or cpu.",
    )
    return parser.parse_args()


def read_text(args):
    text = args.text
    if args.text_file:
        with open(args.text_file, "r", encoding="utf-8") as file:
            text = file.read()

    if not text or not text.strip():
        raise ValueError("No synthesis text provided.")

    return text.strip()


def write_wav(output_path, samples, sample_rate):
    audio_int16 = [int(max(-32768, min(32767, sample * 32767))) for sample in samples]
    with wave.open(output_path, "w") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(sample_rate)
        file.writeframes(struct.pack(f"{len(audio_int16)}h", *audio_int16))


def main():
    args = parse_args()
    text = read_text(args)
    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)

    if not args.model_dir:
        raise RuntimeError(
            f"{MODEL_DIR_ENV} is required to use cosyvoice3.rs."
        )
    if not args.prompt_text or not args.prompt_wav:
        raise RuntimeError(
            f"{PROMPT_TEXT_ENV} and {PROMPT_WAV_ENV} are required for cosyvoice3.rs zero-shot inference."
        )

    try:
        from cosyvoice3 import CosyVoice3, PyDevice
    except ImportError as error:
        raise RuntimeError(
            "cosyvoice3 is not installed. Install the Metal wheel or build from source first."
        ) from error

    print("🚀 Loading cosyvoice3.rs model...")
    model = CosyVoice3(
        os.path.abspath(args.model_dir),
        device=PyDevice(args.device),
        use_f16=args.device == "metal",
    )
    print("🎙️ Running cosyvoice3.rs zero-shot inference...")
    audio = model.inference_zero_shot(
        text=text,
        prompt_text=args.prompt_text,
        prompt_wav=os.path.abspath(args.prompt_wav),
    )
    write_wav(output_path, audio, model.sample_rate)
    print(f"🎉 cosyvoice3.rs audio saved to: {output_path}")


if __name__ == "__main__":
    main()
