const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const publicRoot = path.join(root, 'public');
let failures = 0;
function pass(message) { console.log(`PASS ${message}`); }
function fail(message) { failures += 1; console.error(`FAIL ${message}`); }
function assert(condition, message) { condition ? pass(message) : fail(message); }
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}
function publicPathFromUrl(url, pageFile) {
  if (!url || /^(https?:|data:|mailto:|tel:|javascript:|\/\/|#)/i.test(url)) return null;
  const clean = decodeURIComponent(url.split(/[?#]/, 1)[0]);
  const resolved = clean.startsWith('/') ? path.join(publicRoot, clean.slice(1)) : path.resolve(path.dirname(pageFile), clean);
  if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) return path.join(resolved, 'index.html');
  return resolved;
}

console.log('CareTrack + FastAid deployment checks');
const required = [
  'public/index.html','public/login.html','public/login.css','public/login.js','public/register.html','public/register.js',
  'public/caretrack/index.html','public/caretrack/script.js','public/caretrack/style.css',
  'public/fastaid/index.html','public/fastaid/assets/js/api.js','public/fastaid/assets/js/auth-guard.js',
  'public/fastaid/change-password.html','public/fastaid/manifest.json','public/fastaid/sw.js',
  'api/api.js','sql/001_initial_schema.sql','vercel.json','.env.example','package.json'
];
for (const file of required) assert(fs.existsSync(path.join(root, file)), `required deployment file exists: ${file}`);

const phpFiles = walk(root).filter(file => file.endsWith('.php') && !file.includes(`${path.sep}.git${path.sep}`) && !file.includes(`${path.sep}node_modules${path.sep}`));
assert(phpFiles.length === 0, phpFiles.length ? `PHP files remain: ${phpFiles.map(x => path.relative(root, x)).join(', ')}` : 'no PHP runtime or PHP source/test files remain');

const deployedFiles = walk(publicRoot).filter(file => /\.(html|js|css)$/.test(file));
const htmlFiles = deployedFiles.filter(file => file.endsWith('.html'));
const loginFormCount = htmlFiles.reduce((count, file) => count + (fs.readFileSync(file, 'utf8').match(/<form\b[^>]*\bid=["']loginForm["']/gi) || []).length, 0);
assert(loginFormCount === 1, `only one login form exists across deployed pages (found ${loginFormCount})`);
const registerFormCount = htmlFiles.reduce((count, file) => count + (fs.readFileSync(file, 'utf8').match(/<form\b[^>]*\bid=["']registerForm["']/gi) || []).length, 0);
assert(registerFormCount === 1, `only one registration form exists across deployed pages (found ${registerFormCount})`);
const sharedLogin = fs.readFileSync(path.join(publicRoot, 'login.html'), 'utf8');
assert(/<form\b[^>]*\bid=["']loginForm["']/i.test(sharedLogin) && /id=["']password["']/i.test(sharedLogin), 'the shared /login.html contains the sole sign-in form');
const fastaidLogin = fs.readFileSync(path.join(publicRoot, 'fastaid/login.html'), 'utf8');
assert(fastaidLogin.includes("window.location.replace('/login.html')"), 'FastAid legacy login URL redirects to the shared login page');
assert(fastaidLogin.includes('http-equiv="refresh" content="0; url=/login.html"') && fastaidLogin.includes('href="/login.html"'), 'FastAid redirect has refresh and fallback links to the shared page');
const sharedRegister = fs.readFileSync(path.join(publicRoot, 'register.html'), 'utf8');
assert(/<form\b[^>]*\bid=["']registerForm["']/i.test(sharedRegister), 'the shared /register.html contains the sole registration form');
const fastaidRegister = fs.readFileSync(path.join(publicRoot, 'fastaid/register.html'), 'utf8');
assert(fastaidRegister.includes("window.location.replace('/register.html' + window.location.search)"), 'FastAid legacy registration URL redirects to the shared page and preserves role selection');
assert(fastaidRegister.includes('http-equiv="refresh" content="0; url=/register.html"') && fastaidRegister.includes('href="/register.html"'), 'FastAid registration redirect has refresh and fallback links');
const fastaidAuthGuard = fs.readFileSync(path.join(publicRoot, 'fastaid/assets/js/auth-guard.js'), 'utf8');
assert((fastaidAuthGuard.match(/['"]\/login\.html['"]/g) || []).length >= 3, 'FastAid auth-guard fallbacks point to the shared login page');
for (const file of ['fastaid/admin.html', 'fastaid/patient-dashboard.html', 'fastaid/volunteer-dashboard.html']) {
  const source = fs.readFileSync(path.join(publicRoot, file), 'utf8');
  assert(source.includes("'/login.html'") || source.includes('"/login.html"'), `FastAid logout routes to shared login: ${file}`);
}
for (const file of ['fastaid/patient-dashboard.html', 'fastaid/volunteer-dashboard.html']) {
  const source = fs.readFileSync(path.join(publicRoot, file), 'utf8');
  assert(/<a\b[^>]*href=["']\/login\.html["'][^>]*>Logout<\/a>/i.test(source), `FastAid logout fallback link routes to shared login: ${file}`);
}
assert(!/<a\b[^>]*href=["'](?:\.\/)?login\.html["'][^>]*>Logout<\/a>/i.test(
  ['fastaid/admin.html', 'fastaid/patient-dashboard.html', 'fastaid/volunteer-dashboard.html']
    .map(file => fs.readFileSync(path.join(publicRoot, file), 'utf8')).join('\n')
), 'FastAid logout links do not point to a feature-local login page');
assert(!/<a\b[^>]*href=["'](?:\.\/)?index\.html["'][^>]*>\s*(?:←\s*)?Back to Home\s*<\/a>/i.test(
  walk(path.join(publicRoot, 'fastaid')).filter(file => file.endsWith('.html')).map(file => fs.readFileSync(file, 'utf8')).join('\n')
), 'FastAid Back to Home links do not route to feature-local home');
assert(sharedLogin.includes('CareTrack + FastAid | Account Sign-in') && sharedLogin.includes('Sign in to your account'), 'shared sign-in text identifies both products and uses account wording');
for (const file of deployedFiles) {
  const source = fs.readFileSync(file, 'utf8');
  if (/<\?php|<\?=|\?>|[\w/-]+\.php(?:[?#/"'\s]|$)/i.test(source)) fail(`no PHP fragments or PHP URL in ${path.relative(root, file)}`);
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(match => match[1]).filter(code => code.trim());
  for (const code of scripts) {
    try { new vm.Script(code, { filename: path.relative(root, file) }); }
    catch (error) { fail(`inline JavaScript parses in ${path.relative(root, file)}: ${error.message}`); }
  }
}
pass(`scanned ${deployedFiles.length} deployed HTML/JS/CSS files for PHP remnants and inline JavaScript syntax`);

for (const file of htmlFiles) {
  const source = fs.readFileSync(file, 'utf8');
  const refs = [
    ...[...source.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map(x => x[1])
  ];
  for (const ref of refs) {
    const local = publicPathFromUrl(ref, file);
    if (local && !fs.existsSync(local)) fail(`local asset/page reference resolves: ${path.relative(root, file)} -> ${ref}`);
  }
}
pass('checked local HTML asset and page references');

const client = fs.readFileSync(path.join(root, 'public/fastaid/assets/js/api.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'api/api.js'), 'utf8');
const clientActions = [...client.matchAll(/(?:post|get)\('([a-z_]+)'/g)].map(x => x[1]);
for (const action of new Set(clientActions)) assert(server.includes(`action === '${action}'`), `frontend API action is explicitly handled: ${action}`);
assert(!server.includes('createHash') && !server.includes('password_hash'), 'no custom weak password hashing or stored password hashes');
assert(server.includes("auth.getUser(token)"), 'API validates Supabase Auth access tokens');
assert(server.includes('SUPABASE_SERVICE_ROLE_KEY'), 'service key is server-side environment-only');
assert(!server.includes("message: 'Endpoint handled") && !server.includes('success: true, action'), 'unknown API actions are not reported as fake success');
assert(client.includes("'/api'") && !client.includes("'/api/api'"), 'frontend uses the public /api route');

const schema = fs.readFileSync(path.join(root, 'sql/001_initial_schema.sql'), 'utf8');
assert(!/using\s*\(\s*true\s*\)/i.test(schema), 'SQL has no permissive USING (true) policies');
assert((schema.match(/enable row level security/gi) || []).length >= 6, 'RLS enabled on each private application table');
assert(schema.includes('revoke all on table public.profiles from anon, authenticated'), 'direct browser access to private tables is revoked');
assert(!/create\s+table(?:\s+if\s+not\s+exists)?\s+public\.users\b/i.test(schema), 'passwords are managed by Supabase Auth, not an application users table');

const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
assert(envExample.includes('SUPABASE_URL') && envExample.includes('SUPABASE_ANON_KEY') && envExample.includes('SUPABASE_SERVICE_ROLE_KEY'), 'environment template lists required Supabase settings');
assert(fs.readFileSync(path.join(root, '.gitignore'), 'utf8').includes('!.env.example'), 'real environment files are ignored while the placeholder template is allowed');
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
assert(vercel.outputDirectory === 'public' && vercel.buildCommand === 'node scripts/build-static.js', 'Vercel serves the static public output and runs the login asset copy step');
assert(vercel.rewrites.some(route => route.source === '/api' && route.destination === '/api/api'), 'the public /api route rewrites to the Vercel function');
const fastaidHome = fs.readFileSync(path.join(publicRoot, 'fastaid/index.html'), 'utf8');
assert((fastaidHome.match(/href="\/register\.html\?role=/g) || []).length >= 3, 'FastAid sign-up calls route to the main CareTrack registration page');
assert(!/href="(?:\.\/)?(?:login|register)\.html/i.test(fastaidHome), 'FastAid home has no feature-local authentication links');

if (failures) {
  console.error(`\n${failures} deployment check(s) failed.`);
  process.exit(1);
}
console.log('\nAll local static/API-contract checks passed. Live Supabase auth, RLS, and persistence still require a configured test project.');
