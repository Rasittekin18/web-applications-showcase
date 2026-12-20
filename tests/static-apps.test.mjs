import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function loadBrowserModule(relPath, extraGlobals = {}) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const storage = new Map();
  const docEl = {
    attrs: new Map(),
    styleProps: new Map(),
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
    getAttribute(k) { return this.attrs.get(k) ?? null; },
    style: { setProperty(k, v) { docEl.styleProps.set(k, String(v)); } },
  };
  const document = {
    readyState: 'complete',
    documentElement: docEl,
    addEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  const windowObj = {
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    document,
    Intl,
    Math,
    Date,
    Object,
    JSON,
    Array,
    Number,
    String,
    Set,
    Map,
    ...extraGlobals,
  };
  windowObj.window = windowObj;
  windowObj.globalThis = windowObj;
  const ctx = vm.createContext({ ...windowObj, document });
  vm.runInContext(code, ctx, { filename: relPath });
  return { window: windowObj, storage, docEl };
}

test('all static JS files in photo-to-pdf and planner-app pass node --check', () => {
  const jsFiles = [
    path.join(ROOT, 'photo-to-pdf', 'app.js'),
    ...fs.readdirSync(path.join(ROOT, 'photo-to-pdf', 'js'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => path.join(ROOT, 'photo-to-pdf', 'js', f)),
    ...fs.readdirSync(path.join(ROOT, 'planner-app'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => path.join(ROOT, 'planner-app', f)),
  ];
  assert.ok(jsFiles.length >= 6);
  for (const file of jsFiles) {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  }
});

test('local script and stylesheet references in HTML pages exist on disk', () => {
  const htmlTargets = [
    path.join(ROOT, 'photo-to-pdf', 'index.html'),
    ...fs.readdirSync(path.join(ROOT, 'planner-app'))
      .filter((f) => f.endsWith('.html'))
      .map((f) => path.join(ROOT, 'planner-app', f)),
  ];

  for (const htmlFile of htmlTargets) {
    const dir = path.dirname(htmlFile);
    const html = fs.readFileSync(htmlFile, 'utf8');
    for (const m of html.matchAll(/<(?:script[^>]+src|link[^>]+href)=["']([^"']+)["']/gi)) {
      const ref = m[1];
      if (/^(https?:)?\/\//i.test(ref) || ref.startsWith('data:') || ref.startsWith('#')) continue;
      const cleanRef = ref.split('?')[0];
      assert.ok(fs.existsSync(path.join(dir, cleanRef)), `Missing asset "${cleanRef}" referenced in ${htmlFile}`);
    }
  }
});

test('PhotoPDF core helpers: natural path sort, page ranges, sanitization, and file detection', () => {
  const { window } = loadBrowserModule('photo-to-pdf/js/core.js');
  const { PhotoPDF } = window;
  assert.ok(PhotoPDF, 'PhotoPDF global must be exposed');

  const sorted = ['10.jpg', '2.jpg', '1 (2).jpg', '1.jpg'].sort(PhotoPDF.comparePathsNatural);
  assert.deepEqual(sorted, ['1.jpg', '1 (2).jpg', '2.jpg', '10.jpg']);

  const clone = (v) => JSON.parse(JSON.stringify(v));
  assert.deepEqual(clone(PhotoPDF.parsePageRanges('1-3, 5, 4-2', 6)), {
    pages: [1, 2, 3, 5, 4, 3, 2],
    groups: [[1, 2, 3], [5], [4, 3, 2]],
    error: null,
  });
  assert.deepEqual(clone(PhotoPDF.parsePageRanges('all', 3).pages), [1, 2, 3]);
  assert.ok(PhotoPDF.parsePageRanges('1-9', 5).error);

  assert.equal(PhotoPDF.sanitizeFilename('Rapor/2026:Türkçe.pdf'), 'Rapor_2026_Türkçe');
  assert.equal(PhotoPDF.formatBytes(0), '0 B');
  assert.equal(PhotoPDF.formatBytes(1536), '1.50 KB');
  assert.equal(PhotoPDF.escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');

  assert.equal(PhotoPDF.isImageFile({ name: 'sayfa_1.png', type: '' }), true);
  assert.equal(PhotoPDF.isImageFile({ name: 'Thumbs.db', type: 'image/png' }), false);
  assert.equal(PhotoPDF.isPdfFile({ name: 'belge.pdf', type: '' }), true);

  assert.equal(
    PhotoPDF.extractRootFolderName([
      { relativePath: 'Notlar/1.jpg' },
      { relativePath: 'Notlar/2.jpg' },
    ]),
    'Notlar'
  );
  assert.equal(PhotoPDF.deriveDisplayName('Notlar/alt/1.jpg', 'Notlar', '1.jpg'), 'alt/1.jpg');
});

test('Planner app_common GTK helpers: XSS escaping, luminance check, and profile formatting', () => {
  const { window, storage } = loadBrowserModule('planner-app/app_common.js');
  const { GTK } = window;
  assert.ok(GTK, 'GTK global must be exposed');

  assert.equal(GTK.escHtml(`<img onerror='x'>"&`), '&lt;img onerror=&#39;x&#39;&gt;&quot;&amp;');
  assert.equal(GTK.isLightColor('#ffffff'), true);
  assert.equal(GTK.isLightColor('#0f172a'), false);
  assert.equal(GTK.isLightColor('invalid'), false);

  storage.set('gtk_session', 'rasit@example.com');
  const saved = GTK.saveProfile({ fn: 'Raşit', ln: 'Tekin' });
  assert.equal(GTK.getProfileDisplayName(saved), 'Raşit Tekin');
  assert.equal(GTK.getProfileInitials(saved), 'RT');
});

test('learnlanguage package scripts and README monorepo clone link are valid', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'learnlanguage', 'package.json'), 'utf8'));
  for (const script of ['dev', 'build', 'lint', 'test']) {
    assert.ok(pkg.scripts?.[script], `Missing script "${script}" in learnlanguage/package.json`);
  }
  const readme = fs.readFileSync(path.join(ROOT, 'learnlanguage', 'README.md'), 'utf8');
  assert.ok(readme.includes('web-applications-showcase.git'), 'learnlanguage/README.md should reference monorepo clone URL');
});

test('every showcase project directory includes a README.md', () => {
  for (const dir of ['learnlanguage', 'photo-to-pdf', 'planner-app', 'planner-app-showcase']) {
    const entries = fs.readdirSync(path.join(ROOT, dir));
    assert.ok(entries.includes('README.md'), `Missing exact-case README.md in ${dir}`);
  }
});

test('planner-app firebase_sync.js keeps placeholder key and safe guest fallback', () => {
  const syncSrc = fs.readFileSync(path.join(ROOT, 'planner-app', 'firebase_sync.js'), 'utf8');
  assert.ok(
    syncSrc.includes('YOUR_FIREBASE_API_KEY'),
    'planner-app/firebase_sync.js must keep sanitized placeholder fallback'
  );
  assert.ok(
    syncSrc.includes('window.firebaseConfigured'),
    'planner-app/firebase_sync.js must expose window.firebaseConfigured flag'
  );
});
