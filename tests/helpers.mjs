import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = createRequire('/opt/npm-tools/')('playwright'); }

const HTML = join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

export async function openPage({ width = 1000, height = 900 } = {}) {
  const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.route(/^(?!file:)/, r => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('file://' + HTML);
  page.errors = errors;
  return { page, browser };
}

export async function pdfPages(page) {
  const buf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const f = join(mkdtempSync(join(tmpdir(), 'pdf-')), 'o.pdf');
  writeFileSync(f, buf);
  const out = execFileSync('pdfinfo', [f]).toString();
  return Number(/Pages:\s+(\d+)/.exec(out)[1]);
}
