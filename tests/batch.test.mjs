import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage, pdfPages } from './helpers.mjs';

const withPage = (fn) => async () => {
  const { page, browser } = await openPage();
  try {
    await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
    await fn(page);
    assert.deepEqual(page.errors, []);
  } finally { await browser.close(); }
};

test('parseStudents splits tabs, trims, drops blanks and exact duplicates', withPage(async (page) => {
  const r = await page.evaluate(() => parseStudents('أحمد\tأول ثانوي/1\t3\r\n\r\nسالم\tأول ثانوي/2\t1\nأحمد\tأول ثانوي/1\t3\n   \n'));
  assert.deepEqual(r, [{ name: 'أحمد', cls: 'أول ثانوي/1', detail: '3' }, { name: 'سالم', cls: 'أول ثانوي/2', detail: '1' }]);
}));

test('parseStudents accepts " | " columns and names only', withPage(async (page) => {
  const r = await page.evaluate(() => parseStudents('خالد | ثاني ثانوي/4 | يومان\nفهد'));
  assert.deepEqual(r, [{ name: 'خالد', cls: 'ثاني ثانوي/4', detail: 'يومان' }, { name: 'فهد', cls: '', detail: '' }]);
}));

async function batchOf3(page) {
  await page.evaluate(() => openReport('academic-delay'));
  await page.locator('#mode-batch').click();
  await page.locator('#f-subjects .subject-input').first().fill('الرياضيات');
  await page.locator('#batch-paste').fill('أحمد\tأول/1\nسالم\tأول/2\nفهد\tأول/3');
  await page.locator('#batch-load').click();
}

test('batch of 3 yields 3 pages and a 3-page PDF', withPage(async (page) => {
  await batchOf3(page);
  assert.equal(await page.locator('#batch-table .batch-row').count(), 3);
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
  assert.equal(await page.locator('#print-root .doc-page').count(), 3);
  const texts = await page.locator('#print-root .doc-page').allInnerTexts();
  assert.ok(texts[0].includes('أحمد') && !texts[0].includes('سالم'));
  assert.ok(texts[2].includes('فهد') && texts[2].includes('أول/3'));
  assert.equal(await pdfPages(page), 3);
}));

test('batch with no valid rows shows a message and does not print', withPage(async (page) => {
  await page.evaluate(() => openReport('academic-delay'));
  await page.locator('#mode-batch').click();
  await page.locator('#f-subjects .subject-input').first().fill('الرياضيات');
  await page.locator('#issue-btn').click();
  assert.ok((await page.locator('#message').innerText()).includes('طالب'));
  assert.equal(await page.evaluate(() => window.__prints), 0);
}));

test('shared fields survive toggling modes; single mode needs the name again', withPage(async (page) => {
  await page.evaluate(() => openReport('academic-delay'));
  await page.locator('#f-academicYear').fill('1449 هـ');
  await page.locator('#mode-batch').click();
  assert.equal(await page.locator('#f-academicYear').inputValue(), '1449 هـ');
  assert.equal(await page.locator('#f-studentName').isVisible(), false);
  assert.equal(await page.locator('#batch-panel').isVisible(), true);
  await page.locator('#mode-single').click();
  assert.equal(await page.locator('#f-academicYear').inputValue(), '1449 هـ');
  assert.equal(await page.locator('#f-studentName').isVisible(), true);
  assert.equal(await page.locator('#batch-panel').isVisible(), false);
}));

test('batch row missing the required per-student detail is reported by name', withPage(async (page) => {
  await page.evaluate(() => openReport('absence'));
  await page.locator('#mode-batch').click();
  await page.locator('#batch-paste').fill('أحمد\tأول/1\tالأحد\nسالم\tأول/2');
  await page.locator('#batch-load').click();
  await page.locator('#issue-btn').click();
  const msg = await page.locator('#message').innerText();
  assert.ok(msg.includes('سالم') && !msg.includes('أحمد'));
  assert.equal(await page.evaluate(() => window.__prints), 0);
}));

test('batch absence prints each student detail on their own page only', withPage(async (page) => {
  await page.evaluate(() => openReport('absence'));
  await page.locator('#mode-batch').click();
  await page.locator('#batch-paste').fill('أحمد\tأول/1\tالأحد\nسالم\tأول/2\tالثلاثاء');
  await page.locator('#batch-load').click();
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
  const [a, b] = await page.locator('#print-root .doc-page').allInnerTexts();
  assert.ok(a.includes('أحمد') && a.includes('الأحد') && !a.includes('الثلاثاء'));
  assert.ok(b.includes('سالم') && b.includes('الثلاثاء') && !b.includes('الأحد'));
}));
