/**
 * Client-side text-to-speech using Kokoro (82M param, Apache-2.0), run
 * entirely in the browser via kokoro-js/Transformers.js — no backend call,
 * no per-request cost. Chosen over ElevenLabs for in-app chat because:
 *   - ElevenLabs' free tier blocks "library" voices via the API (402
 *     payment_required) — see git history for that dead end.
 *   - Running it in the browser instead of on the backend sidesteps
 *     Render's free-tier limits (512 MB RAM / 0.1 CPU) entirely: the model
 *     downloads and runs on the visitor's own device.
 *
 * Why this loads kokoro-js from a CDN via an injected <script type="module">
 * instead of a normal `import('kokoro-js')`: kokoro-js's published dist
 * (kokoro.web.js) contains a dynamic `import(variableName)` — valid, native
 * browser JS, but Metro's bundler statically analyzes every import() call
 * and hard-fails on a non-literal argument ("Invalid call... import(e)").
 * Loading it as a real <script type="module"> sidesteps Metro's bundler
 * altogether; the browser's own native ESM loader handles the dynamic
 * import just fine. The kokoro-js npm package stays a devDependency purely
 * for its TypeScript types (import type below — erased at compile time,
 * so Metro never sees a value-import of the real module).
 *
 * Trade-offs, by design:
 *   - First use downloads the quantized model (~100-150 MB for q8), cached
 *     by the browser afterwards (transformers.js uses the Cache API /
 *     IndexedDB under the hood) — later loads are fast.
 *   - Web only, like the rest of the voice-reply feature (speech.ts) — no
 *     WASM runtime on the native app build, so this is a no-op there.
 *   - Speed depends on the visitor's own device (WASM, no GPU requirement).
 */
import type { KokoroTTS as KokoroTTSClass } from 'kokoro-js';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const KOKORO_MODULE_CDN_URL = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.0/+esm';

/** Graded C+ (the best grade among Kokoro's male voices) — see kokoro-js's voice list. */
export const KOKORO_VOICE = 'am_michael';

type KokoroModule = { KokoroTTS: typeof KokoroTTSClass };
type KokoroTTSInstance = InstanceType<typeof KokoroTTSClass>;
type KokoroVoice = NonNullable<Parameters<KokoroTTSInstance['generate']>[1]>['voice'];

let modulePromise: Promise<KokoroModule> | null = null;
let modelPromise: Promise<KokoroTTSInstance> | null = null;

function isWeb(): boolean {
  // Mirrors the Platform.OS !== 'web' gate used elsewhere in speech.ts —
  // kept independent of react-native's Platform import so this file has no
  // native-side dependency at all.
  return typeof document !== 'undefined' && typeof window !== 'undefined';
}

function loadKokoroModule(): Promise<KokoroModule> {
  if (!modulePromise) {
    modulePromise = new Promise<KokoroModule>((resolve, reject) => {
      const callbackName = `__kokoroModuleLoaded_${Math.random().toString(36).slice(2)}`;
      const globalScope = window as unknown as Record<string, (mod: KokoroModule) => void>;
      const script = document.createElement('script');
      script.type = 'module';

      const cleanup = () => {
        delete globalScope[callbackName];
        script.remove();
      };
      globalScope[callbackName] = (mod) => {
        cleanup();
        resolve(mod);
      };
      script.onerror = () => {
        cleanup();
        reject(new Error('Failed to load the Kokoro TTS module from the CDN.'));
      };
      // Runs as a real browser ES module — native dynamic import() inside
      // kokoro-js's own dist works here even though it would fail Metro's
      // bundler (see file header).
      script.textContent = `
        import * as mod from '${KOKORO_MODULE_CDN_URL}';
        window.${callbackName}(mod);
      `;
      document.head.appendChild(script);
    }).catch((err) => {
      modulePromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return modulePromise;
}

function loadModel(): Promise<KokoroTTSInstance> {
  if (!modelPromise) {
    modelPromise = loadKokoroModule()
      .then(({ KokoroTTS }) =>
        KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: 'q8', // good quality/size balance; smaller than fp32, broadly compatible
          device: 'wasm', // works without WebGPU support; no GPU requirement
        }),
      )
      .catch((err) => {
        modelPromise = null; // allow a retry on the next call instead of caching a permanent failure
        throw err;
      });
  }
  return modelPromise;
}

/**
 * Pre-warms the model download/load in the background (e.g. once voice is
 * switched on), so the first spoken reply doesn't pay the full load latency.
 * Safe to call multiple times; errors are swallowed here since
 * synthesizeWithKokoro() below will surface them when actually needed.
 */
export function prewarmKokoro(): void {
  if (!isWeb()) return;
  loadModel().catch(() => {
    /* surfaced to the caller on the next real synthesize() call instead */
  });
}

/**
 * Synthesizes one chat reply with the Kokoro voice, returning a playable
 * audio Blob (a wav Blob, which <audio>/speakBlob() play just as well).
 * Throws on failure — callers should fall back to the browser's built-in
 * speechSynthesis voice, same as every other TTS provider in this app.
 */
export async function synthesizeWithKokoro(text: string, voice: string = KOKORO_VOICE): Promise<Blob> {
  if (!isWeb()) {
    throw new Error('Kokoro TTS runs in the browser only.');
  }
  const tts = await loadModel();
  const audio = await tts.generate(text, { voice: voice as KokoroVoice });
  return audio.toBlob();
}
