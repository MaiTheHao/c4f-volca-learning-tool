/**
 * Web Speech API wrapper.
 * Đọc từ tiếng Anh, tự thay "sth/sb" bằng "something/somebody" cho dễ nghe.
 */

const REPLACEMENTS = [
  [/\bsth\/sb\b/g, 'something or somebody'],
  [/\bsth\b/g, 'something'],
  [/\bsb\b/g, 'somebody']
];

export function isSpeechSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakWord(text) {
  if (!isSpeechSupported() || !text) return false;

  const clean = REPLACEMENTS.reduce((acc, [pattern, replacement]) => acc.replace(pattern, replacement), String(text))
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return false;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = 'en-US';
  utterance.rate = 0.92;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
  return true;
}
