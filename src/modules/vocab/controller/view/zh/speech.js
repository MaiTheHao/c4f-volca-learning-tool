/**
 * Web Speech API wrapper cho tiếng Trung.
 * Ưu tiên voice zh-CN, fallback voice bất kỳ bắt đầu bằng "zh".
 * Không có giọng Trung -> trả thông báo tiếng Việt rõ ràng, không crash.
 */

export const ZH_NO_VOICE_NOTICE =
  'Trình duyệt chưa có giọng đọc tiếng Trung (zh-CN). Bạn vẫn có thể học bình thường bằng pinyin và chữ Hán.';

export const ZH_UNSUPPORTED_NOTICE =
  'Trình duyệt không hỗ trợ đọc văn bản (Web Speech API). Bạn vẫn có thể học bình thường bằng pinyin và chữ Hán.';

let cachedVoices = [];
let listening = false;

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function loadVoices() {
  if (!isSpeechSupported()) return [];
  try {
    cachedVoices = window.speechSynthesis.getVoices?.() ?? [];
  } catch {
    cachedVoices = [];
  }
  return cachedVoices;
}

function ensureVoiceListener() {
  if (listening || !isSpeechSupported()) return;
  listening = true;
  const synth = window.speechSynthesis;
  try {
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', () => {
        loadVoices();
      });
    } else {
      synth.onvoiceschanged = () => {
        loadVoices();
      };
    }
  } catch {
    // Một số trình duyệt không cho đăng ký sự kiện: bỏ qua an toàn.
  }
}

/**
 * Chọn giọng tiếng Trung: ưu tiên đúng zh-CN, sau đó zh-* bất kỳ.
 * @param {SpeechSynthesisVoice[]} voices
 * @returns {SpeechSynthesisVoice | null}
 */
export function findChineseVoice(voices = loadVoices()) {
  const list = Array.isArray(voices) ? voices : [];
  const exact = list.find((voice) => String(voice?.lang ?? '').toLowerCase() === 'zh-cn');
  if (exact) return exact;
  return list.find((voice) => String(voice?.lang ?? '').toLowerCase().startsWith('zh')) ?? null;
}

/**
 * Đọc chữ Hán bằng giọng tiếng Trung.
 * @param {string} text
 * @param {{ onNotice?: (message: string) => void }} options
 * @returns {{ ok: boolean, message?: string }}
 */
export function speakChinese(text, { onNotice } = {}) {
  const clean = String(text ?? '').trim();

  if (!isSpeechSupported()) {
    onNotice?.(ZH_UNSUPPORTED_NOTICE);
    return { ok: false, message: ZH_UNSUPPORTED_NOTICE };
  }
  if (!clean) return { ok: false };

  ensureVoiceListener();
  const voices = loadVoices();
  const voice = findChineseVoice(voices);
  if (!voice) {
    onNotice?.(ZH_NO_VOICE_NOTICE);
    return { ok: false, message: ZH_NO_VOICE_NOTICE };
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const Utterance = window.SpeechSynthesisUtterance;
    if (typeof Utterance !== 'function') {
      onNotice?.(ZH_UNSUPPORTED_NOTICE);
      return { ok: false, message: ZH_UNSUPPORTED_NOTICE };
    }
    const utterance = new Utterance(clean);
    utterance.lang = voice.lang || 'zh-CN';
    utterance.voice = voice;
    utterance.rate = 0.9;
    utterance.pitch = 1;
    synth.speak(utterance);
    return { ok: true };
  } catch {
    onNotice?.(ZH_NO_VOICE_NOTICE);
    return { ok: false, message: ZH_NO_VOICE_NOTICE };
  }
}
