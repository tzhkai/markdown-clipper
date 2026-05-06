// Markdown Clipper — popup.js

var mdText = '';
var pageTitle = '';
var pageUrl = '';

// ── Extract content from current tab ──
async function extract() {
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tabs.length) return showError();
  
  pageUrl = tabs[0].url;
  pageTitle = tabs[0].title || 'Untitled';
  
  try {
    var results = await chrome.scripting.executeScript({
      target: { tabId: tabs[0].id },
      func: extractContent
    });
    
    if (results && results[0] && results[0].result) {
      var data = results[0].result;
      mdText = data.markdown;
      pageTitle = data.title || pageTitle;
      showPreview();
    } else {
      showError();
    }
  } catch (e) {
    console.error('Extract error:', e);
    showError();
  }
}

// ── Content extraction (runs in page context) ──
function extractContent() {
  var title = document.title || '';
  
  // Find main content area
  var main = document.querySelector('article') || 
             document.querySelector('[role="main"]') ||
             document.querySelector('main') ||
             document.querySelector('.post-content') ||
             document.querySelector('.article-content') ||
             document.querySelector('.entry-content') ||
             document.querySelector('#content') ||
             document.querySelector('.content');
  
  if (!main) {
    // Fallback: find the largest text block
    var body = document.body.cloneNode(true);
    // Remove clearly non-content elements
    var remove = body.querySelectorAll('script, style, nav, header, footer, aside, .sidebar, .nav, .footer, .header, .menu, .ad, .advertisement, [class*="comment"], [id*="comment"], .related, .recommend, .share, .social');
    remove.forEach(function(el) { el.remove(); });
    main = body;
  }
  
  // Clone to avoid modifying original DOM
  var clone = main.cloneNode(true);
  
  // Clean up: remove nav, scripts, styles, iframes, forms, hidden elements
  var junk = clone.querySelectorAll('script, style, noscript, iframe, form, input, button, select, textarea, [style*="display:none"], [style*="display: none"], [hidden], [aria-hidden="true"], .hidden, .sr-only, nav, .nav, .sidebar, .footer-nav');
  junk.forEach(function(el) { el.remove(); });
  
  // Convert to Markdown
  function htmlToMd(el) {

  var result = '';
  var stack = [];
  
  function walk(node) {
    if (node.nodeType === 3) { // Text node
      var text = node.textContent;
      // Trim whitespace around block elements handled by parent
      if (stack.length === 0) text = text.trim();
      if (text) result += text;
      return;
    }
    
    if (node.nodeType !== 1) return; // Not element
    
    var tag = node.tagName.toLowerCase();
    var children = Array.from(node.childNodes);
    
    // Skip empty or whitespace-only elements (unless they contain images or other meaningful content)
    var inner = node.textContent.trim();
    var hasImg = node.querySelector('img');
    var hasCode = node.querySelector('code, pre');
    if (!inner && !hasImg && !hasCode) return;
    
    var before = '', after = '', wrap = '';
    
    switch (tag) {
      case 'h1': before = '\n\n# '; after = '\n\n'; break;
      case 'h2': before = '\n\n## '; after = '\n\n'; break;
      case 'h3': before = '\n\n### '; after = '\n\n'; break;
      case 'h4': before = '\n\n#### '; after = '\n\n'; break;
      case 'h5': before = '\n\n##### '; after = '\n\n'; break;
      case 'h6': before = '\n\n###### '; after = '\n\n'; break;
      case 'p': before = '\n\n'; after = '\n\n'; break;
      case 'br': result += '\n'; return;
      case 'hr': result += '\n\n---\n\n'; return;
      case 'strong': case 'b': wrap = '**'; break;
      case 'em': case 'i': wrap = '*'; break;
      case 'code':
        if (node.parentNode && node.parentNode.tagName === 'PRE') {
          // code inside pre will be handled by pre
          result += node.textContent;
          return;
        }
        wrap = '`'; break;
      case 'pre':
        var codeEl = node.querySelector('code');
        var lang = '';
        if (codeEl) {
          var cls = codeEl.className || '';
          var m = cls.match(/language-(\w+)/);
          if (m) lang = m[1];
        }
        before = '\n\n```' + lang + '\n';
        after = '\n```\n\n';
        break;
      case 'a':
        var href = node.getAttribute('href') || '';
        // Skip empty links, javascript links, anchor links
        if (!href || href.startsWith('javascript:') || href === '#') {
          // Just process children without link wrapper
          break;
        }
        // Make relative URLs absolute
        if (href.startsWith('/')) {
          href = window.location.origin + href;
        } else if (!href.startsWith('http')) {
          href = window.location.origin + '/' + href;
        }
        var linkText = (node.textContent || '').trim();
        if (linkText) {
          result += '[' + linkText + '](' + href + ')';
        }
        return; // Don't recurse into children
      case 'img':
        var alt = node.getAttribute('alt') || '';
        var src = node.getAttribute('src') || node.getAttribute('data-src') || '';
        if (src) {
          if (src.startsWith('/')) src = window.location.origin + src;
          else if (src.startsWith('data:')) src = ''; // Skip data URIs
          else if (!src.startsWith('http')) src = window.location.origin + '/' + src;
          if (src) result += '\n\n![' + alt + '](' + src + ')\n\n';
        }
        return;
      case 'blockquote': before = '\n\n> '; after = '\n\n'; break;
      case 'ul':
        result += '\n';
        children.forEach(function(li) {
          if (li.tagName === 'LI') {
            result += '- ';
            stack.push('li');
            Array.from(li.childNodes).forEach(function(c) { walk(c); });
            stack.pop();
            result += '\n';
          }
        });
        result += '\n';
        return;
      case 'ol':
        result += '\n';
        var idx = 1;
        children.forEach(function(li) {
          if (li.tagName === 'LI') {
            result += (idx++) + '. ';
            stack.push('li');
            Array.from(li.childNodes).forEach(function(c) { walk(c); });
            stack.pop();
            result += '\n';
          }
        });
        result += '\n';
        return;
      case 'li':
        // Handled by ul/ol
        return;
      case 'div': case 'section': case 'article': case 'span':
      case 'header': case 'footer': case 'aside': case 'nav':
      case 'main':
        // Block containers — add spacing
        before = ''; after = '';
        break;
      case 'table':
        // Simple table conversion
        var rows = node.querySelectorAll('tr');
        if (rows.length > 0) {
          result += '\n\n';
          rows.forEach(function(row, ri) {
            var cells = row.querySelectorAll('td, th');
            result += '| ' + Array.from(cells).map(function(c) {
              return (c.textContent || '').trim().replace(/\|/g, '\\|');
            }).join(' | ') + ' |\n';
            if (ri === 0) {
              result += '| ' + Array.from(cells).map(function() { return '---'; }).join(' | ') + ' |\n';
            }
          });
          result += '\n';
        }
        return;
      default: break;
    }
    
    result += before;
    if (wrap) result += wrap;
    var prevLen = result.length;
    children.forEach(function(child) { walk(child); });
    // If nothing was added (empty children), don't add wrap/after
    if (wrap && result.length > prevLen) result += wrap;
    if (after && result.length > prevLen) result += after;
  }
  
  walk(el);
  
  // Final cleanup
  return result
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '\n')
    .trim();
}
  var md = '# ' + title + '\n\n' + htmlToMd(clone);
  
  // Clean up excessive blank lines
  md = md.replace(/\n{3,}/g, '\n\n').trim();
  
  return { markdown: md, title: title };
}

// ── HTML to Markdown converter ──


// ── Show preview ──
function showPreview() {
  document.getElementById('loading').style.display = 'none';
  document.getElementById('preview-wrap').style.display = '';
  document.getElementById('preview').textContent = mdText;
  
  var chars = mdText.replace(/\s/g, '').length;
  document.getElementById('stat').textContent = chars + ' ' + t('chars') + ' · ' + pageTitle;
  
  // Buttons
  document.getElementById('btn-copy').onclick = copyMd;
  document.getElementById('btn-download').onclick = downloadMd;
  document.getElementById('btn-open').onclick = openEditor;
}

function showError() {
  document.getElementById('loading').style.display = 'none';
  document.getElementById('error').style.display = '';
}

// ── Copy to clipboard ──
function copyMd() {
  navigator.clipboard.writeText(mdText).then(function() {
    var btn = document.getElementById('btn-copy');
    btn.textContent = t('copied');
    setTimeout(function() { btn.textContent = t('copy'); }, 1500);
  });
}

// ── Download as .md file ──
function downloadMd() {
  var safeName = (pageTitle || t('filename')).replace(/[\/:*?"<>|]/g, '-').substring(0, 60);
  var blob = new Blob([mdText], { type: 'text/markdown' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = safeName + '.md';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Open in MarkdownMaster ──
function openEditor() {
  // Copy to clipboard as backup
  navigator.clipboard.writeText(mdText).catch(function(){});
  
  // Pass content via URL param — editor.v2.js handles ?text= prefill
  var text = mdText.length > 1500 ? mdText.substring(0, 1500) + '\n\n> ⚠️ 内容较长已截断，完整内容已复制到剪贴板，请 Cmd+V 粘贴' : mdText;
  var url = 'https://markdownmaster.site/editor/?text=' + encodeURIComponent(text);
  window.open(url, '_blank');
}

// ── Start ──
extract();
