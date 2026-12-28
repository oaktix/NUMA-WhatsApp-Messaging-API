// Fails when a tracked file contains a deployment URL or something that looks like a real secret.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const RULES = [
  ['deployment URL', /\b[a-z0-9-]+\.(?:onrender\.com|vercel\.app)\b/gi],
  ['Supabase project URL', /\bhttps:\/\/(?!your-project\.)[a-z0-9-]+\.supabase\.co\b/gi],
  ['Supabase secret key', /\bsb_secret_(?!your_key)[A-Za-z0-9_-]{8,}/g],
  ['Numa API key', /\bnuma_live_[a-f0-9]{16,}/g],
  ['webhook secret', /\bwhsec_[a-f0-9]{16,}/g],
  ['JSON web token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}/g],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
  ['local user path', /[A-Z]:\\Users\\[^\\\s]+/g],
];

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
let problems = 0;

for (const file of files) {
  if (file === 'pnpm-lock.yaml' || file === 'scripts/check-private-data.mjs') continue;
  if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith('.env.example')) {
    console.error(`${file}: environment files must not be committed`);
    problems++;
  }
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const [label, pattern] of RULES) {
      if (line.search(pattern) !== -1) {
        // The value itself is not printed, so it cannot leak into CI logs.
        console.error(`${file}:${index + 1}: possible ${label}`);
        problems++;
      }
    }
  });
}

if (problems > 0) process.exit(1);
console.log(`Checked ${files.length} files: no private data found.`);
