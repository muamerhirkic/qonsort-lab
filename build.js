const fs = require('fs'), path = require('path');
const qs = fs.readFileSync('qstats.js', 'utf8').replace("if (typeof module !== 'undefined') module.exports = QS;\n", '');
const app = fs.readFileSync('app.js', 'utf8');
const tpl = fs.readFileSync('shell.html', 'utf8'), fill = t => t.replace('/*QSTATS*/', () => qs).replace('/*APP*/', () => app);
const shell = fill(tpl);
// 1) Claude artifact prototype
fs.writeFileSync('index.html', shell);
// 2) self-hosted package
const D = 'dist/qonsort'; fs.rmSync('dist', { recursive: true, force: true });
for (const d of ['', 'fonts', 'legal', 'data']) fs.mkdirSync(path.join(D, d), { recursive: true });
// Font: npm install @fontsource/plus-jakarta-sans (SIL Open Font License)
const FONTDIR = ['node_modules/@fontsource/plus-jakarta-sans'].find(d => fs.existsSync(d));
if (!FONTDIR) throw new Error('Run: npm install @fontsource/plus-jakarta-sans');
let css = '';
for (const w of [400, 500, 600, 700, 800]) {
  const src = fs.readFileSync(`${FONTDIR}/${w}.css`, 'utf8');
  for (const block of src.split('/* ').slice(1)) if (/-(latin|latin-ext)-\d+-normal \*\//.test(block)) {
    const name = block.match(/(plus-jakarta-sans-latin(?:-ext)?-\d+-normal)/)[1];
    fs.copyFileSync(`${FONTDIR}/files/${name}.woff2`, `${D}/fonts/${name}.woff2`);
    css += '/* ' + block.replace(/src:[^;]+;/, `src: url(fonts/${name}.woff2) format('woff2');`);
  }
}
fs.writeFileSync(`${D}/fonts.css`, css);
const own = fill(tpl.replace('<script>\n/*QSTATS*/', "<script>window.QONSORT_API = 'api.php';</script>\n<script>\n/*QSTATS*/"))
  .replace(/<link rel="preconnect"[^>]*>\n/, '')
  .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis[^>]*>/, '<link rel="stylesheet" href="fonts.css">')
;
if (!own.includes("QONSORT_API = 'api.php'")) throw new Error('API marker not injected');
const SITE = 'https://qonsortlab.com', DESC = 'Free online tool for Q methodology: set up a Q study, share one link with participants and analyse the sorts. Results validated against the R package qmethod. No hidden fees.';
const headExtra = `<meta name="description" content="${DESC}">
<link rel="canonical" href="${SITE}/">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon-180.png">
<meta name="theme-color" content="#22090f">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Qonsort Lab">
<meta property="og:title" content="Qonsort Lab: free online tool for Q methodology">
<meta property="og:description" content="${DESC}">
<meta property="og:url" content="${SITE}/">
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebApplication","name":"Qonsort Lab","url":"${SITE}/","applicationCategory":"Research tool","operatingSystem":"Web browser","description":"${DESC}","offers":{"@type":"Offer","price":"0","priceCurrency":"EUR"},"sameAs":["https://www.linkedin.com/company/qonsort-lab-a-free-online-tool-for-q-methodology/"],"author":{"@type":"Person","name":"Muamer Hirkić"}}</script>
`;
if (own.includes('googleapis')) throw new Error('google fonts still referenced');
const PAGES = { 'about-q': 'what-is-q-methodology', fields: 'q-methodology-fields', resources: 'q-resources', methods: 'methods' };
const realLinks = t => t.replace(/href="#(about-q|fields|resources|methods)"/g, (m, k) => `href="/${PAGES[k]}/"`);
fs.writeFileSync(`${D}/index.html`, realLinks(own).replace('<title>Qonsort Lab: Q methodology</title>', '<title>Qonsort Lab: free online tool for Q methodology</title>\n' + headExtra));
for (const f of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon-180.png', 'og-image.png']) fs.copyFileSync(`assets/${f}`, `${D}/${f}`);
fs.writeFileSync(`${D}/robots.txt`, `User-agent: *\nAllow: /\nDisallow: /api.php\nDisallow: /data/\nSitemap: ${SITE}/sitemap.xml\n`);
// sitemap.xml and the static info pages are written by prerender.py (run after this script)
if (0) fs.writeFileSync(`${D}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE}/</loc></url></urlset>\n`);
for (const f of ['api.php', 'config.sample.php', '.htaccess']) fs.copyFileSync(`server/${f}`, `${D}/${f}`);
fs.copyFileSync('server/data/.htaccess', `${D}/data/.htaccess`);
for (const f of fs.readdirSync('server/legal')) fs.copyFileSync(`server/legal/${f}`, `${D}/legal/${f}`);
if (fs.existsSync('server/UPUTSTVO.md')) fs.copyFileSync('server/UPUTSTVO.md', `${D}/UPUTSTVO.md`);
if (fs.existsSync('server/INSTALL_EN.md')) fs.copyFileSync('server/INSTALL_EN.md', `${D}/INSTALL_EN.md`);
console.log('built', fs.readdirSync(D));
