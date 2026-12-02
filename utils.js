const sanitizeHtml = require('sanitize-html');

// Fångar fel i async-routes
exports.h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

exports.str = (v, n = 500) => String(v == null ? '' : v).trim().slice(0, n);

exports.isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());

// Tillåt endast bilder från databasen, egna bilder eller https-bilder
exports.safeImage = (v) => {
  v = String(v || '').trim();
  return /^(\/api\/media\/|\/images\/|https:\/\/)[^\s"'<>]+$/.test(v) ? v.slice(0, 500) : '';
};

exports.safeUrl = (v) => {
  v = String(v || '').trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(v) ? v.slice(0, 500) : '';
};

// Rensar artikelinnehåll från osäker HTML
exports.cleanHtml = (html) =>
  sanitizeHtml(String(html || ''), {
    allowedTags: ['h2', 'h3', 'p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'blockquote', 'a', 'img', 'figure', 'figcaption'],
    allowedAttributes: { a: ['href', 'target', 'rel'], img: ['src', 'alt'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    transformTags: {
      div: 'p',
      a: (tag, attribs) => ({ tagName: 'a', attribs: { href: attribs.href || '#', target: '_blank', rel: 'noopener noreferrer' } }),
    },
  });
