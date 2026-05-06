// Markdown Clipper — i18n
var _lang = (navigator.language || 'en').startsWith('zh') ? 'zh' : 'en';
var T = {
  zh: {
    title: 'Markdown Clipper',
    extracting: '正在提取页面内容…',
    copy: '📋 复制',
    download: '💾 下载 .md',
    open_editor: '📝 打开编辑器',
    copied: '已复制 ✓',
    error: '提取失败，请刷新页面后重试',
    chars: '字',
    filename: '页面标题'
  },
  en: {
    title: 'Markdown Clipper',
    extracting: 'Extracting page content…',
    copy: '📋 Copy',
    download: '💾 Download .md',
    open_editor: '📝 Open in Editor',
    copied: 'Copied ✓',
    error: 'Extraction failed. Please refresh and try again.',
    chars: 'chars',
    filename: 'page-title'
  }
};

function t(key) { return (T[_lang] || T.en)[key] || key; }

// Apply i18n to all [data-i18n] elements
document.addEventListener('DOMContentLoaded', function() {
  document.querySelectorAll('[data-i18n]').forEach(function(el) {
    el.textContent = t(el.dataset.i18n);
  });
});
