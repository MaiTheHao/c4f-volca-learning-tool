/**
 * Cầu nối Lucide dùng chung cho toàn bộ UI.
 *
 * - HTML tĩnh: <i data-lucide="search"></i>
 * - HTML render từ JS: icon('search') rồi gọi renderIcons(root) sau khi gán innerHTML.
 */
export function icon(name, className = '') {
  const classAttr = className ? ` class="${className}"` : '';
  return `<i data-lucide="${name}"${classAttr}></i>`;
}

let warned = false;

export function renderIcons(root = document) {
  const lucide = window.lucide;
  if (!lucide?.createIcons) {
    if (!warned) {
      console.warn('[icons] Không tìm thấy Lucide — kiểm tra ./vendor/lucide.min.js');
      warned = true;
    }
    return;
  }

  lucide.createIcons({ root });
}
