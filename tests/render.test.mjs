import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage, pdfPages } from './helpers.mjs';

const DELAY = {academicYear:'1448 هـ', semester:'الأول', period:'الفترة الأولى', subjects:'الرياضيات\nالفيزياء', noticeDate:'1 رجب 1448 هـ'};
const render = (page, id, v, students) => page.evaluate(([id, v, s]) => { renderAll(REPORTS.find(r => r.id === id), v, s); }, [id, v, students]);

test('delay notice renders one page with name and subjects', async () => {
  const { page, browser } = await openPage();
  try {
    await render(page, 'academic-delay', DELAY, [{ name: 'محمد عبدالله', cls: '', detail: '' }]);
    assert.equal(await page.locator('#print-root .doc-page').count(), 1);
    const text = await page.locator('#print-root .doc-page').innerText();
    for (const s of ['محمد عبدالله', 'تأخر دراسي', 'الرياضيات', 'الفيزياء', 'أ. هزان العثمان', 'أ. زيد آل داود']) assert.ok(text.includes(s), s);
    assert.equal(await pdfPages(page), 1);
  } finally { await browser.close(); }
});

test('escapes markup in name', async () => {
  const { page, browser } = await openPage();
  try {
    const name = '<img src=x onerror=1>&';
    await render(page, 'academic-delay', DELAY, [{ name, cls: '', detail: '' }]);
    assert.equal(await page.locator('#print-root .doc-page img').count(), 0);
    assert.ok((await page.locator('#print-root .doc-page').innerText()).includes(name));
  } finally { await browser.close(); }
});
