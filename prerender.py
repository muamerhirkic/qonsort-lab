"""Static copies of the info pages for search engines. Run after `node build.js`.
Renders each page in English with the artifact build, then writes dist/qonsort/<slug>/index.html
(same app, plus the rendered content, its own title, description and canonical URL) and sitemap.xml."""
import asyncio, re, html, pathlib
from playwright.async_api import async_playwright
SITE = 'https://qonsortlab.com'; D = pathlib.Path('dist/qonsort'); ROOT = pathlib.Path(__file__).resolve().parent
PAGES = {'about-q': 'what-is-q-methodology', 'fields': 'q-methodology-fields', 'resources': 'q-resources', 'methods': 'methods'}
META = {
 'about-q': ('What is Q methodology? | Qonsort Lab', 'Q methodology in plain words: the concourse, the Q-set, Q-sorting and by-person factor analysis, step by step.'),
 'fields': ('Q methodology across fields | Qonsort Lab', 'How Q methodology is used in health care, education, environment, politics, urban planning and other fields.'),
 'resources': ('Q methodology resources: books, articles, software | Qonsort Lab', 'Key books, articles, the journal, the community and other software for Q methodology.'),
 'methods': ('Methods and validation | Qonsort Lab', 'How Qonsort Lab computes Q factor analysis, the formulas it uses, and how results were validated against the R package qmethod 1.8.4.'),
}
def real(t): return re.sub(r'href="#(about-q|fields|resources|methods)"', lambda m: f'href="/{PAGES[m.group(1)]}/"', t)
async def main():
    base = (D / 'index.html').read_text()
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page()
        await pg.route('**/fonts.*/**', lambda r: r.abort())
        await pg.goto((ROOT / 'index.html').as_uri()); await pg.wait_for_timeout(400)
        await pg.click('#lang [data-l=en]')
        for k in PAGES:
            await pg.evaluate(f"location.hash = '{k}'"); await pg.wait_for_timeout(500)
            out[k] = await pg.inner_html('#app')
        await b.close()
    urls = [SITE + '/']
    for k, slug in PAGES.items():
        title, desc = META[k]; url = f'{SITE}/{slug}/'
        body = real(re.sub(r'\s(style="--[^"]*")', '', out[k]))
        t = base.replace('<head>', '<head>\n<base href="/">', 1)
        t = re.sub(r'<title>.*?</title>', f'<title>{html.escape(title)}</title>', t, 1)
        t = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + html.escape(desc), t, 1)
        t = re.sub(r'(<meta property="og:description" content=")[^"]*', lambda m: m.group(1) + html.escape(desc), t, 1)
        t = re.sub(r'(<meta property="og:title" content=")[^"]*', lambda m: m.group(1) + html.escape(title), t, 1)
        t = t.replace(f'<link rel="canonical" href="{SITE}/">', f'<link rel="canonical" href="{url}">').replace(f'<meta property="og:url" content="{SITE}/">', f'<meta property="og:url" content="{url}">')
        t = re.sub(r'<main id="app">.*?</main>', lambda m: f'<main id="app">{body}</main>', t, 1, flags=re.S)
        assert url in t and '<base href="/">' in t
        (D / slug).mkdir(exist_ok=True); (D / slug / 'index.html').write_text(t); urls.append(url)
    (D / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + ''.join(f'<url><loc>{u}</loc></url>' for u in urls) + '</urlset>\n')
    print('prerendered', list(PAGES.values()))
asyncio.run(main())
