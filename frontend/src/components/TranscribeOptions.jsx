import { SelectField, TextArea } from './ui/Field';
import { OnOff } from './ui/WordToggle';

export const GEMINI_MISSING =
  'Gemini is not configured. Set GEMINI_API_KEY on the server to turn on clean-up and translation.';

export const TRANSLATION_OPTIONS = [
  { value: '', label: 'Don’t translate' },
  { value: 'en', label: 'English' },
  { value: 'ko', label: 'Korean' },
  { value: 'ja', label: 'Japanese' },
  { value: 'zh', label: 'Chinese' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
];

// Sent as-is to POST /api/transcribe (chunk fields are ignored by both
// Whisper engines; they segment long audio themselves).
export const DEFAULT_TRANSCRIBE_OPTIONS = {
  enable_timestamp: true,
  enable_chunked: false,
  chunk_length: 30,
  auto_enhance: false,
  translate_to: '',
  enhancement_prompt: '',
};

// Controlled options form.
export const TranscribeOptions = ({ value, onChange, engineInfo }) => {
  const set = (patch) => onChange({ ...value, ...patch });
  const enhancerUnavailable = engineInfo?.enhancer_configured === false;

  return (
    <div className="flex flex-col gap-6">
      <OnOff
        legend="Timestamps"
        help={`Click a line to hear it; lines carry [00:01:23] markers.${
          engineInfo?.engine === 'Qwen3-ASR' ? ' Loads a 0.6B aligner (about +1.2 GB VRAM).' : ''
        }`}
        checked={value.enable_timestamp}
        onChange={(v) => set({ enable_timestamp: v })}
      />
      <OnOff
        legend="Clean up with Gemini"
        help={enhancerUnavailable ? GEMINI_MISSING : 'Fixes punctuation, drops filler words, adds structure.'}
        checked={value.auto_enhance}
        disabled={enhancerUnavailable}
        onChange={(v) => set({ auto_enhance: v, ...(v ? {} : { translate_to: '' }) })}
      />
      {value.auto_enhance && (
        <>
          <SelectField
            label="Translate to"
            help="Done by Gemini during clean-up."
            value={value.translate_to}
            onChange={(e) => set({ translate_to: e.target.value })}
            options={TRANSLATION_OPTIONS}
          />
          <TextArea
            label="Extra instructions for Gemini (optional)"
            help="Added to the default clean-up instructions, e.g. “Keep speaker names; spell product names as written.”"
            rows={3}
            value={value.enhancement_prompt}
            onChange={(e) => set({ enhancement_prompt: e.target.value })}
          />
        </>
      )}
    </div>
  );
};
