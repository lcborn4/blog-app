#!/usr/bin/env node
/**
 * Captures README demo GIFs against a running `npm start` (demo mode).
 * Usage: npm start  (other terminal) →  npm run capture:gifs
 */
import { spawn } from 'node:child_process';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'docs', 'gifs');
const tmpDir = path.join(root, 'docs', '.gif-tmp');
const base = process.env.BLOG_DEMO_URL || 'http://localhost:4200/blog/';

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, attempts = 90) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 200) return;
    } catch {
      // retry
    }
    await sleep(1000);
  }
  throw new Error(`Server not reachable at ${url}`);
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', ...opts });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

async function videoToGif(webm, gif) {
  // Slow playback (~2.5x) and lower fps so README demos are easy to follow.
  const palette = webm.replace(/\.webm$/, '-palette.png');
  const vf =
    'setpts=2.5*PTS,fps=8,scale=960:-1:flags=lanczos';
  await run('ffmpeg', [
    '-y',
    '-i',
    webm,
    '-vf',
    `${vf},palettegen=stats_mode=diff`,
    palette
  ]);
  await run('ffmpeg', [
    '-y',
    '-i',
    webm,
    '-i',
    palette,
    '-lavfi',
    `${vf}[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=5`,
    gif
  ]);
  await rm(palette, { force: true });
}

async function withVideoContext(browser, name, fn) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 720 },
    recordVideo: { dir: tmpDir, size: { width: 1100, height: 720 } },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();
  try {
    await fn(page);
  } finally {
    const video = page.video();
    await context.close();
    const src = await video.path();
    const destWebm = path.join(tmpDir, `${name}.webm`);
    if (path.resolve(src) !== path.resolve(destWebm)) {
      await rename(src, destWebm);
    }
    const gif = path.join(outDir, `${name}.gif`);
    await videoToGif(destWebm, gif);
    console.log('wrote', gif);
  }
}

async function main() {
  await mkdir(outDir, { recursive: true });
  await rm(tmpDir, { recursive: true, force: true });
  await mkdir(tmpDir, { recursive: true });

  console.log('Waiting for', base);
  await waitForServer(base);

  const browser = await chromium.launch({ channel: 'chrome', headless: true });

  await withVideoContext(browser, 'browse-index', async (page) => {
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Demo Blog' }).waitFor();
    await sleep(1400);
    await page.getByRole('button', { name: /Daily/ }).click();
    await sleep(1600);
    await page.getByRole('button', { name: 'All', exact: true }).first().click();
    await sleep(1000);
    await page.getByRole('button', { name: '2026' }).click();
    await sleep(1400);
    await page.getByRole('button', { name: 'December' }).click();
    await sleep(1600);
    await page.getByRole('button', { name: 'All', exact: true }).last().click();
    await sleep(1000);
    await page.getByRole('button', { name: /Sort & dates|Hide sort/ }).click();
    await sleep(1600);
    await page.getByRole('button', { name: /Sort & dates|Hide sort/ }).click();
    await sleep(1000);
  });

  await withVideoContext(browser, 'open-post', async (page) => {
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: 'Eleven stops' }).click();
    await page.getByRole('heading', { name: 'Eleven stops' }).waitFor();
    await sleep(1200);
    await page.mouse.wheel(0, 360);
    await sleep(1600);
    await page.getByRole('heading', { name: 'Stop 2' }).scrollIntoViewIfNeeded();
    await sleep(1400);
    await page.getByRole('link', { name: 'Demo Blog', exact: true }).click();
    await page.getByRole('heading', { name: 'Demo Blog' }).waitFor();
    await sleep(800);
    await page.getByRole('link', { name: 'Two across' }).click();
    await page.getByRole('heading', { name: 'Two across' }).waitFor();
    await sleep(1800);
  });

  await withVideoContext(browser, 'admin-posts', async (page) => {
    await page.goto(`${base}admin`, { waitUntil: 'networkidle' });
    const signIn = page.getByRole('button', { name: 'Sign in with Google' });
    if (await signIn.isVisible().catch(() => false)) {
      await signIn.click();
    }
    await page.getByRole('heading', { name: 'Blog Admin' }).waitFor();
    await sleep(1400);
    await page.mouse.wheel(0, 280);
    await sleep(1200);
    await page.getByRole('link', { name: /Eleven stops/ }).click();
    await page.getByRole('heading', { name: 'Eleven stops' }).waitFor();
    await page.getByText('Parent', { exact: true }).waitFor();
    await sleep(1400);
    await page.mouse.wheel(0, 320);
    await sleep(1400);
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('heading', { name: 'Settings' }).waitFor();
    await sleep(1600);
    await page.getByRole('link', { name: 'Back to posts' }).click();
    await page.getByRole('link', { name: /Eleven stops/ }).click();
    await page.getByRole('link', { name: 'Edit' }).click();
    await sleep(1800);
  });

  await browser.close();
  await rm(tmpDir, { recursive: true, force: true });
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
