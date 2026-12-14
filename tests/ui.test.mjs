import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './helpers.mjs';

const withPage = (fn) => async () => {
  const { page, browser } = await openPage();
  try {
    await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
    await fn(page);
    assert.deepEqual(page.errors, []);
  } finally { await browser.close(); }
};
const pages = (page) => page.locator('#print-root .doc-page').count();
const prints = (page) => page.evaluate(() => window.__prints);

test('home lists a card for every report, grouped', withPage(async (page) => {
  const reports = await page.evaluate(() => REPORTS.map((r) => ({ id: r.id, group: r.group })));
  const ids = await page.locator('#home [data-report-id]').evaluateAll((els) => els.map((e) => e.dataset.reportId));
  assert.deepEqual(ids.sort(), reports.map((r) => r.id).sort());
  const groups = await page.locator('#home [data-group]').evaluateAll((els) => els.map((e) => e.dataset.group));
  assert.deepEqual([...new Set(reports.map((r) => r.group))].sort(), groups.sort());
  assert.equal(await page.locator('#report-view').isVisible(), false);
}));

test('opening a report builds one input per field plus the shared fields', withPage(async (page) => {
  await page.locator('#home [data-report-id="academic-delay"]').click();
  assert.equal(await page.locator('#home').isVisible(), false);
  assert.equal(await page.locator('#report-view').isVisible(), true);
  for (const id of ['studentName', 'studentClass', 'noticeDate', 'academicYear', 'semester', 'period', 'subjects']) {
    assert.equal(await page.locator('#f-' + id).count(), 1, id);
  }
}));

test('issue without a name shows a message and prints nothing', withPage(async (page) => {
  await page.evaluate(() => openReport('academic-delay'));
  await page.locator('#issue-btn').click();
  assert.ok((await page.locator('#message').innerText()).includes('اسم الطالب'));
  assert.equal(await prints(page), 0);
  assert.equal(await pages(page), 0);
}));

test('issue with a name and a subject prints once with one page', withPage(async (page) => {
  await page.evaluate(() => openReport('academic-delay'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-subjects .subject-input').first().fill('الرياضيات');
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
  assert.equal(await pages(page), 1);
  assert.ok((await page.locator('#print-root .doc-page').innerText()).includes('سالم أحمد'));
}));

test('reopening a report clears the previous values', withPage(async (page) => {
  await page.evaluate(() => openReport('academic-delay'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-subjects .subject-input').first().fill('الرياضيات');
  await page.locator('#back-btn').click();
  assert.equal(await page.locator('#home').isVisible(), true);
  await page.locator('#home [data-report-id="academic-delay"]').click();
  assert.equal(await page.locator('#f-studentName').inputValue(), '');
  assert.equal(await page.locator('#f-subjects .subject-input').first().inputValue(), '');
}));

test('text too long for one page is refused with a message, never clipped', withPage(async (page) => {
  await page.evaluate(() => openReport('behavior'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-incidentDate').fill('1448/6/12 هـ');
  await page.locator('#f-incident').fill('وصف طويل جداً للمخالفة. '.repeat(400));
  await page.locator('#f-action').fill('إجراء');
  await page.locator('#issue-btn').click();
  assert.ok((await page.locator('#message').innerText()).includes('صفحة واحدة'));
  assert.equal(await prints(page), 0);
}));

test('a normal-length behavior letter still prints', withPage(async (page) => {
  await page.evaluate(() => openReport('behavior'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-incidentDate').fill('1448/6/12 هـ');
  await page.locator('#f-incident').fill('وصف قصير للمخالفة.');
  await page.locator('#f-action').fill('إجراء');
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
  assert.equal(await pages(page), 1);
}));
