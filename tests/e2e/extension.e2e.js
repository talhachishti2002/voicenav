import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const PAGES_DIR = path.join(ROOT, 'tests', 'pages');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
].filter(Boolean);

function findChromePath() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Google Chrome executable not found. Set CHROME_PATH env var.');
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const fileName = cleanUrl === '/' ? 'login.html' : cleanUrl.replace(/^\/+/, '');
    const filePath = path.join(PAGES_DIR, fileName);
    if (!filePath.startsWith(PAGES_DIR) || !fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(filePath).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function sendVoiceCommand(sidePanelPage, commandText) {
  const prevCount = await sidePanelPage.evaluate(() => document.querySelectorAll('#command-log li').length);
  await sidePanelPage.evaluate((cmd) => {
    const input = document.getElementById('manual-cmd-input');
    const btn = document.querySelector('#manual-cmd-form button[type="submit"]');
    input.value = cmd;
    btn.click();
  }, commandText);

  try {
    await sidePanelPage.waitForFunction(
      (expectedMin) => document.querySelectorAll('#command-log li').length >= expectedMin,
      { timeout: 6000, polling: 100 },
      prevCount + 1
    );
  } catch (err) {
    const diag = await sidePanelPage.evaluate(() => ({
      transcript: document.getElementById('transcript-box')?.textContent,
      intentMeta: document.getElementById('intent-meta')?.textContent,
      error: document.getElementById('error-banner')?.textContent,
      logLen: document.querySelectorAll('#command-log li').length
    }));
    throw new Error(`Command "${commandText}" timed out. SidePanel diag: ${JSON.stringify(diag)}`);
  }

  return sidePanelPage.evaluate(() => {
    const first = document.querySelector('#command-log li');
    return {
      text: first?.querySelector('strong')?.textContent || '',
      detail: first?.querySelector('.vn-log-meta')?.textContent || '',
      ok: first?.classList.contains('is-ok') || false
    };
  });
}

async function run() {
  const chromePath = findChromePath();
  const { server, baseUrl } = await startStaticServer();
  const extensionErrors = [];

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    pipe: true,
    enableExtensions: [ROOT],
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox'
    ]
  });

  try {
    const swTarget = await browser.waitForTarget(
      (t) => t.type() === 'service_worker' && t.url().includes('service-worker.js'),
      { timeout: 10000 }
    );
    const extId = new URL(swTarget.url()).hostname;
    assert.ok(extId, 'Extension ID should be resolved from service worker URL');

    const sidePanelPage = await browser.newPage();
    sidePanelPage.on('pageerror', (err) => extensionErrors.push(`SidePanel pageerror: ${err.message}`));
    sidePanelPage.on('console', (msg) => {
      if (msg.type() === 'error') extensionErrors.push(`SidePanel console.error: ${msg.text()}`);
    });
    await sidePanelPage.goto(`chrome-extension://${extId}/src/sidepanel/sidepanel.html`, {
      waitUntil: 'load'
    });
    await sidePanelPage.waitForSelector('#manual-cmd-input');

    const testPage = await browser.newPage();
    await testPage.setViewport({ width: 1280, height: 720 });

    // --- Page 1: login.html ---
    await testPage.goto(`${baseUrl}/login.html`, { waitUntil: 'networkidle0' });
    await testPage.bringToFront();

    let res = await sendVoiceCommand(sidePanelPage, 'type alice@example.com into email');
    assert.equal(res.ok, true, `Expected type into email to succeed: ${JSON.stringify(res)}`);
    const emailVal = await testPage.$eval('#email', (el) => el.value);
    assert.equal(emailVal, 'alice@example.com');

    res = await sendVoiceCommand(sidePanelPage, 'click sign in');
    assert.equal(res.ok, true, `Expected click sign in to succeed: ${JSON.stringify(res)}`);
    const statusText = await testPage.$eval('#status-msg', (el) => el.textContent);
    assert.equal(statusText, 'Signed in: alice@example.com');

    // Destructive safety guard test: click delete account must NOT execute without confirm
    res = await sendVoiceCommand(sidePanelPage, 'click delete account');
    assert.equal(res.ok, false, 'Destructive button should require confirmation first');
    const afterGuardText = await testPage.$eval('#status-msg', (el) => el.textContent);
    assert.equal(afterGuardText, 'Signed in: alice@example.com');

    res = await sendVoiceCommand(sidePanelPage, 'confirm');
    assert.equal(res.ok, true, `Expected confirm to execute pending action: ${JSON.stringify(res)}`);
    const afterConfirmText = await testPage.$eval('#status-msg', (el) => el.textContent);
    assert.equal(afterConfirmText, 'Account deleted');

    // --- Page 2: shop.html ---
    await testPage.goto(`${baseUrl}/shop.html`, { waitUntil: 'networkidle0' });
    await testPage.bringToFront();

    res = await sendVoiceCommand(sidePanelPage, 'search for running shoes');
    assert.equal(res.ok, true, `Expected search to succeed: ${JSON.stringify(res)}`);
    const shopStatus = await testPage.$eval('#shop-status', (el) => el.textContent);
    assert.equal(shopStatus, 'Searched: running shoes');

    res = await sendVoiceCommand(sidePanelPage, 'click shopping bag');
    assert.equal(res.ok, true, `Expected aria-label click to succeed: ${JSON.stringify(res)}`);
    assert.equal(await testPage.$eval('#shop-status', (el) => el.textContent), 'Bag opened');

    res = await sendVoiceCommand(sidePanelPage, 'go to customer reviews section');
    assert.equal(res.ok, true, `Expected go_to_section to succeed: ${JSON.stringify(res)}`);

    // --- Page 3: article.html ---
    await testPage.goto(`${baseUrl}/article.html`, { waitUntil: 'networkidle0' });
    await testPage.bringToFront();

    res = await sendVoiceCommand(sidePanelPage, 'show numbers');
    assert.equal(res.ok, true, `Expected show numbers to succeed: ${JSON.stringify(res)}`);
    const badgeCount = await testPage.$$eval('.voicenav-number-badge', (els) => els.length);
    assert.ok(badgeCount >= 2, `Expected >=2 numbered badges, got ${badgeCount}`);

    res = await sendVoiceCommand(sidePanelPage, 'click number 1');
    assert.equal(res.ok, true, `Expected click number 1 to succeed: ${JSON.stringify(res)}`);
    assert.equal(await testPage.$eval('#article-status', (el) => el.textContent), 'Clicked Read More');

    res = await sendVoiceCommand(sidePanelPage, 'scroll down');
    assert.equal(res.ok, true);
    await new Promise((r) => setTimeout(r, 450));
    const scrollAfterDown = await testPage.evaluate(() => window.scrollY);
    assert.ok(scrollAfterDown > 100, `Expected window.scrollY > 100, got ${scrollAfterDown}`);

    res = await sendVoiceCommand(sidePanelPage, 'undo');
    assert.equal(res.ok, true);
    await new Promise((r) => setTimeout(r, 450));
    const scrollAfterUndo = await testPage.evaluate(() => window.scrollY);
    assert.ok(scrollAfterUndo < scrollAfterDown, `Expected undo to scroll back up (${scrollAfterUndo} < ${scrollAfterDown})`);

    assert.equal(extensionErrors.length, 0, `Unexpected extension errors: ${extensionErrors.join('; ')}`);
    console.log('E2E PASS: All Chrome extension integration tests passed across login.html, shop.html, and article.html with 0 errors!');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error('E2E FAIL:', err);
  process.exit(1);
});
