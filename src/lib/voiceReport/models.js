/** Pinned Hugging Face revision for Telegram TinyASR models. */
export const HF_REPO = 'TelegramMessenger/TinyASR'
export const HF_REVISION = '0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239'

export const MODEL_FILE = 'hi-mr-ur.tzf'
export const MODEL_LANG = 'hi' // Hindi with inline English (Hinglish plant terms)

export const MODEL_URL =
  `https://huggingface.co/${HF_REPO}/resolve/${HF_REVISION}/models/${MODEL_FILE}.gz`
export const VAD_URL =
  `https://huggingface.co/${HF_REPO}/resolve/${HF_REVISION}/models/silero_vad.onnx.gz`

/** Gzip download sizes from the official web demo / HF card. */
export const MODEL_BYTES_HINT = 31.8e6
export const VAD_BYTES_HINT = 1.9e6

export const WASM_URL = '/tinyasr/tinyasr.wasm'
export const WASM_RELAXED_URL = '/tinyasr/tinyasr-relaxed.wasm'
export const WASM_BYTES_HINT = 885977
export const WASM_RELAXED_BYTES_HINT = 881201

export const CACHE_NAME = 'kanoz-tinyasr-v1'
export const IDB_NAME = 'kanoz-tinyasr'
export const IDB_STORE = 'files'
