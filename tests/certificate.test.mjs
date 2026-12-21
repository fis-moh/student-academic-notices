import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage, pdfPages } from './helpers.mjs';

const V = { noticeDate: '1 رجب 1448 هـ', academicYear: '1448 هـ', semester: 'الأول', reason: 'تفوقه الدراسي ومشاركته الفاعلة' };
const S = { name: 'سالم أحمد', cls: 'أول ثانوي/2', detail: '' };
// صورة PNG صغيرة (1x1) بصيغة data URL
const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const withPage = (fn) => async () => {
  const { page, browser } = await openPage();
  try {
    await page.evaluate(() => { window.__prints = 0; window.print = () => { window.__prints++; }; });
    await fn(page);
    assert.deepEqual(page.errors, []);
  } finally { await browser.close(); }
};
const render = (page, v, students = [S]) => page.evaluate(([v, s]) => renderAll(REPORTS.find((r) => r.id === 'appreciation'), v, s), [{ ...V, ...v }, students]);
const pngBuffer = Buffer.from(PX.split(',')[1], 'base64');

for (const design of ['classic', 'green', 'fun']) {
  test(`certificate ${design}: one A4 page with name, class, phrase, signatures, no ministry letterhead`, withPage(async (page) => {
    await render(page, { design });
    const text = await page.locator('#print-root .doc-page').innerText();
    for (const s of ['شهادة شكر وتقدير', 'سالم أحمد', 'أول ثانوي/2', V.reason, 'أ. هزان العثمان', 'أ. زيد آل داود']) assert.ok(text.includes(s), s);
    assert.ok(!text.includes('وزارة التعليم') && !text.includes('المكرم ولي أمر'));
    assert.equal(await page.locator('#print-root .cert-' + design).count(), 1);
    assert.equal(await page.locator('#print-root .doc-page img').count(), 0, 'no photo box when none attached');
    assert.equal(await page.locator('#print-root .cert-photo').count(), 0);
    assert.equal(await pdfPages(page), 1);
  }));
}

test('certificate: unknown design falls back to the first design', withPage(async (page) => {
  await render(page, { design: 'nope' });
  assert.equal(await page.locator('#print-root .cert-classic').count(), 1);
}));

test('certificate: photo is a small square in the left corner', withPage(async (page) => {
  await render(page, { design: 'green', photo: PX });
  const box = await page.locator('#print-root .cert-photo').boundingBox();
  const pg = await page.locator('#print-root .doc-page').boundingBox().catch(() => null);
  assert.equal(await page.locator('#print-root .cert-photo img').count(), 1);
  const r = await page.evaluate(() => {
    const root = document.getElementById('print-root');
    root.classList.add('measuring'); root.style.left = '0'; root.style.visibility = 'visible';
    const p = root.querySelector('.doc-page').getBoundingClientRect();
    const b = root.querySelector('.cert-photo').getBoundingClientRect();
    return { px: b.left - p.left, py: b.top - p.top, w: b.width, h: b.height, pw: p.width, ph: p.height };
  });
  assert.ok(Math.abs(r.w - r.h) < 1, 'square');
  assert.ok(r.w < r.pw * 0.2, 'small');
  assert.ok(r.px < r.pw / 2 - r.w, 'left side');
  assert.ok(r.py < r.ph * 0.2, 'top corner');
  assert.equal(await pdfPages(page), 1);
}));

test('certificate: markup in name and phrase is escaped', withPage(async (page) => {
  await render(page, { design: 'fun', reason: '<img src=x onerror=1>' }, [{ name: '<b>x</b>', cls: '', detail: '' }]);
  assert.equal(await page.locator('#print-root .doc-page img').count(), 0);
  assert.equal(await page.locator('#print-root .doc-page b').count(), 0);
}));

test('certificate: batch pages share the design and carry each student', withPage(async (page) => {
  await render(page, { design: 'green' }, [S, { name: 'خالد علي', cls: '', detail: '' }]);
  assert.equal(await page.locator('#print-root .cert-green').count(), 2);
  assert.equal(await pdfPages(page), 2);
}));

test('form: three design cards, first selected, plus an optional photo input', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  assert.equal(await page.locator('#f-design input[type=radio]').count(), 3);
  assert.equal(await page.locator('#f-design input:checked').getAttribute('value'), 'classic');
  assert.equal(await page.locator('#f-design .design-thumb').count(), 3);
  assert.equal(await page.locator('#f-photo-file').count(), 1);
  assert.ok((await page.locator('label[for="f-photo"]').innerText()).includes('اختياري'));
}));

test('issue without a photo works; chosen design is used', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-reason').fill('حسن خلقه');
  await page.locator('#f-design input[value="fun"]').check({ force: true });
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
  assert.equal(await page.locator('#print-root .cert-fun').count(), 1);
  assert.equal(await page.locator('#print-root .cert-photo').count(), 0);
}));

test('attaching a photo previews it, prints it, and it can be removed', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-reason').fill('حسن خلقه');
  await page.locator('#f-photo-file').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: pngBuffer });
  await page.waitForSelector('#f-photo .photo-prev img');
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
  assert.equal(await page.locator('#print-root .cert-photo img').count(), 1);
  assert.ok((await page.locator('#print-root .cert-photo img').getAttribute('src')).startsWith('data:image/jpeg'));
  // إزالة الصورة
  await page.locator('#f-photo button:has-text("إزالة")').click();
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 2);
  assert.equal(await page.locator('#print-root .cert-photo').count(), 0);
}));

test('a file that is not an image shows a message and no photo', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  await page.locator('#f-photo-file').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await page.waitForFunction(() => !document.getElementById('message').hidden);
  assert.ok((await page.locator('#message').innerText()).includes('الصورة'));
  assert.equal(await page.locator('#f-photo .photo-prev img').count(), 0);
}));

test('batch mode hides the photo field but keeps the design choice', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  await page.locator('#mode-batch').click();
  assert.equal(await page.locator('#f-photo').isVisible(), false);
  assert.equal(await page.locator('#f-design').isVisible(), true);
}));

test('reopening the report resets design and photo', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  await page.locator('#f-design input[value="green"]').check({ force: true });
  await page.locator('#f-photo-file').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: pngBuffer });
  await page.waitForSelector('#f-photo .photo-prev img');
  await page.evaluate(() => openReport('appreciation'));
  assert.equal(await page.locator('#f-design input:checked').getAttribute('value'), 'classic');
  assert.equal(await page.locator('#f-photo .photo-prev img').count(), 0);
}));

test('very long phrase is refused with a message, a normal one prints', withPage(async (page) => {
  await page.evaluate(() => openReport('appreciation'));
  await page.locator('#f-studentName').fill('سالم أحمد');
  await page.locator('#f-reason').fill('تفوقه الدراسي. '.repeat(500));
  await page.locator('#issue-btn').click();
  assert.ok((await page.locator('#message').innerText()).includes('صفحة واحدة'));
  assert.equal(await page.evaluate(() => window.__prints), 0);
  await page.locator('#f-reason').fill('تفوقه الدراسي ومشاركته الفاعلة. '.repeat(6));
  await page.locator('#issue-btn').click();
  await page.waitForFunction(() => window.__prints === 1);
}));
