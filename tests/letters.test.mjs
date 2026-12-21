import test from 'node:test';
import assert from 'node:assert/strict';
import { openPage, pdfPages } from './helpers.mjs';

const COMMON = { noticeDate: '1 رجب 1448 هـ', academicYear: '1448 هـ', semester: 'الأول' };
const SIGS = ['الموجه الطلابي', 'أ. هزان العثمان', 'مدير المدرسة', 'أ. زيد آل داود'];
const S1 = { name: 'سالم أحمد', cls: 'أول ثانوي/2', detail: '' };

const SAMPLES = {
  absence: { v: { excuse: 'بدون عذر', warning: 'الإنذار الأول' }, detail: 'الأحد والاثنين', expect: ['بدون عذر', 'الأحد والاثنين', 'الإنذار الأول'] },
  tardiness: { v: { dates: 'الأحد 1448/6/10 هـ\nالاثنين 1448/6/11 هـ', warning: 'بدون إنذار' }, detail: '4', expect: ['4', 'الأحد 1448/6/10 هـ', 'الاثنين 1448/6/11 هـ'] },
  behavior: { v: { incident: 'الإخلال بنظام الصف', incidentDate: '1448/6/12 هـ', action: 'التوجيه الفردي وأخذ التعهد' }, detail: '', expect: ['الإخلال بنظام الصف', '1448/6/12 هـ', 'التوجيه الفردي وأخذ التعهد'] },
  summons: { v: { reason: 'متابعة مستوى الطالب', visitDay: 'الثلاثاء', visitDate: '1448/6/20 هـ', visitTime: '7:30 صباحاً' }, detail: '', expect: ['متابعة مستوى الطالب', 'الثلاثاء', '1448/6/20 هـ', '7:30 صباحاً'] },
  appreciation: { v: { reason: 'تفوقه الدراسي ومشاركته الفاعلة' }, detail: '', expect: ['تفوقه الدراسي ومشاركته الفاعلة'] }
};

const withPage = (fn) => async () => {
  const { page, browser } = await openPage();
  try { await fn(page); assert.deepEqual(page.errors, []); } finally { await browser.close(); }
};
const render = (page, id, v, student) => page.evaluate(([id, v, s]) => { renderAll(REPORTS.find((r) => r.id === id), v, [s]); }, [id, { ...COMMON, ...v }, student]);
const pageText = (page) => page.locator('#print-root .doc-page').innerText();

for (const [id, smp] of Object.entries(SAMPLES)) {
  test(`${id}: one A4 page with its values, title and signatures`, withPage(async (page) => {
    await render(page, id, smp.v, { ...S1, detail: smp.detail });
    const text = await pageText(page);
    const title = await page.locator('#print-root [data-f="title"]').innerText();
    assert.ok(title.length > 5);
    for (const s of [S1.name, ...smp.expect, ...SIGS]) assert.ok(text.includes(s), s);
    assert.equal(await page.locator('#print-root .doc-page').count(), 1);
    assert.equal(await pdfPages(page), 1);
  }));
}

test('absence wording follows the excuse choice', withPage(async (page) => {
  await render(page, 'absence', { excuse: 'بعذر', warning: 'بدون إنذار' }, { ...S1, detail: 'الأحد' });
  const t = await pageText(page);
  assert.ok(t.includes('بعذر') && !t.includes('بدون عذر'));
}));

test('warning levels give distinct closings for absence and tardiness', withPage(async (page) => {
  for (const id of ['absence', 'tardiness']) {
    const closings = await page.evaluate((id) => {
      const r = REPORTS.find((x) => x.id === id);
      return ['بدون إنذار', 'الإنذار الأول', 'الإنذار الثاني', 'الإنذار الثالث']
        .map((w) => r.closing({ warning: w, excuse: 'بدون عذر', semester: 'الأول', academicYear: '1448 هـ' }, { name: 'x', cls: '', detail: '1' }));
    }, id);
    assert.equal(new Set(closings).size, 4, id);
    assert.ok(closings[2].includes('الثاني') && closings[3].includes('الثالث'), id);
  }
}));

test('longest realistic inputs stay on one readable page', withPage(async (page) => {
  const long = 'يتكرر منه الإخلال بنظام الصف وعدم الالتزام بتعليمات المعلم. '.repeat(13);
  const dates = Array.from({ length: 31 }, (_, i) => `يوم ${i + 1} رجب 1448 هـ`).join('\n');
  const cases = [
    ['behavior', { incident: long, incidentDate: '1448/6/12 هـ', action: long.slice(0, 400) }, ''],
    ['tardiness', { dates, warning: 'الإنذار الثالث' }, '31'],
    ['absence', { excuse: 'بدون عذر', warning: 'الإنذار الثالث' }, Array.from({ length: 20 }, (_, i) => `${i + 1}/6`).join('، ')],
    ['summons', { reason: long.slice(0, 600), visitDay: 'الأحد', visitDate: '1448/6/20 هـ', visitTime: '7:30 صباحاً' }, ''],
    ['appreciation', { reason: long }, '']
  ];
  for (const [id, v, detail] of cases) {
    await render(page, id, v, { ...S1, detail });
    const fit = await page.evaluate(() => {
      const root = document.getElementById('print-root'); root.classList.add('measuring');
      const p = root.querySelector('.doc-page'), f = p.querySelector('.official-frame, .cert-frame');
      const r = { fits: f.scrollHeight <= f.clientHeight + 1, s: parseFloat(p.style.getPropertyValue('--s')) };
      root.classList.remove('measuring'); return r;
    });
    assert.ok(fit.fits, id + ' overflows');
    assert.ok(fit.s >= 0.6, id + ' font scale ' + fit.s);
    assert.equal(await pdfPages(page), 1, id);
  }
}));

test('free text is escaped and keeps its line breaks', withPage(async (page) => {
  await render(page, 'behavior', { incident: '<b>x</b>&\nسطر ثان', incidentDate: 'اليوم', action: '<i>y</i>' }, S1);
  assert.equal(await page.locator('#print-root .doc-page b, #print-root .doc-page i').count(), 0);
  const t = await pageText(page);
  assert.ok(t.includes('<b>x</b>&') && t.includes('<i>y</i>'));
  assert.ok(await page.locator('#print-root .doc-page br').count() >= 1);
}));

test('home offers the six reports in the agreed groups', withPage(async (page) => {
  const got = await page.evaluate(() => REPORTS.map((r) => r.id + ':' + r.group));
  assert.deepEqual(got, ['absence:الغياب', 'tardiness:التأخر الصباحي', 'behavior:السلوك', 'summons:التواصل', 'appreciation:التقدير', 'academic-delay:الدراسي']);
}));
