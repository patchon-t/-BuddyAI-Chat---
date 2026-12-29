// หน้าทดสอบโฆษณา: ลำดับการเรียกเหมือน prepareAdsenseReward / watchAdsense ใน public/app.js
// ต่างกันที่ใช้โฆษณาจำลอง (data-adbreak-test="on") ไม่เรียก API ของแอป และไม่แจกเหรียญ
const $ = (id) => document.getElementById(id);
const button = $('watch');
const ad = { pending: false, ready: false, show: null, run: null, timer: 0 };
let setUp = false;

function push(o) { (window.adsbygoogle = window.adsbygoogle || []).push(o); }

function log(text, code = '') {
  const li = document.createElement('li');
  li.textContent = text;
  if (code) {
    const small = document.createElement('small');
    small.textContent = ` (${code})`;
    li.append(small);
  }
  $('log').append(li);
}

function show(text, label, enabled, tone = '') {
  $('state').textContent = text;
  $('state').className = tone;
  button.textContent = label;
  button.disabled = !enabled;
}

// ความหมายของผลที่ Google ส่งกลับมาใน adBreakDone
const RESULT = {
  viewed: 'ดูโฆษณาจนจบ',
  dismissed: 'ปิดโฆษณาก่อนจบ',
  notReady: 'ระบบโฆษณายังโหลดไม่เสร็จ',
  noAdPreloaded: 'รอบนี้ไม่มีโฆษณา',
  timeout: 'รอโฆษณานานเกินไป',
  frequencyCapped: 'กดถี่เกินไป',
  ignored: 'ผู้ใช้ไม่ได้กดดู',
  error: 'ระบบโฆษณาผิดพลาด',
  other: 'ไม่ได้แสดงโฆษณา',
};

function prepare() {
  if (ad.pending || ad.ready) return;
  if (!setUp) {
    setUp = true;
    push({ preloadAdBreaks: 'on', sound: 'on', onReady: () => log('ระบบโฆษณาของ Google พร้อมแล้ว', 'onReady') });
  }
  const run = { shown: false, viewed: false };
  Object.assign(ad, { pending: true, ready: false, show: null, run });
  show('กำลังหาโฆษณา…', 'กำลังหาโฆษณา…', false);
  clearTimeout(ad.timer);
  ad.timer = setTimeout(() => {
    if (ad.run !== run || ad.ready) return;
    Object.assign(ad, { pending: false, run: null });
    log('ครบ 12 วินาทีแล้ว Google ยังไม่ตอบ');
    show('ไม่ได้คำตอบจาก Google ถ้าเปิดตัวบล็อกโฆษณาไว้ ให้ปิดก่อนแล้วลองใหม่', 'หาโฆษณาใหม่', true, 'bad');
  }, 12000);
  push({
    type: 'reward',
    name: 'buddy-coins-test',
    beforeReward: (showAdFn) => {
      if (ad.run !== run) return;
      clearTimeout(ad.timer);
      Object.assign(ad, { pending: false, ready: true, show: showAdFn });
      log('ได้โฆษณามาแล้ว', 'beforeReward');
      show('โฆษณาพร้อมแล้ว กดปุ่มเพื่อดู', 'ดูโฆษณาทดสอบ', true);
    },
    beforeAd: () => log('โฆษณาเริ่มเล่น', 'beforeAd'),
    afterAd: () => log('โฆษณาปิดแล้ว', 'afterAd'),
    adViewed: () => { run.viewed = true; log('ดูครบ ในแอปจริงจะได้เหรียญตรงนี้', 'adViewed'); },
    adDismissed: () => log('ปิดก่อนจบ ในแอปจริงจะไม่ได้เหรียญ', 'adDismissed'),
    adBreakDone: (info) => {
      const status = info?.breakStatus || '';
      if (status === 'viewed') run.viewed = true;
      log(`จบรอบ: ${RESULT[status] || 'ไม่ทราบผล'}`, status || 'adBreakDone');
      if (ad.run !== run) return;
      clearTimeout(ad.timer);
      Object.assign(ad, { pending: false, ready: false, show: null, run: null });
      if (run.viewed) show('ผ่าน ปุ่มทำงานครบและโฆษณาเล่นจนจบ', 'ลองอีกรอบ', true, 'ok');
      else if (run.shown) show('โฆษณาขึ้นแล้ว แต่ปิดก่อนจบ', 'ลองอีกรอบ', true);
      else show('รอบนี้ไม่มีโฆษณา โหมดทดสอบของ Google สลับแบบมีกับไม่มีให้ลองทั้งสองแบบ', 'หาโฆษณาใหม่', true);
    },
  });
}

button.addEventListener('click', () => {
  if (!ad.ready || !ad.show) return prepare();
  ad.run.shown = true;
  button.disabled = true;
  log('กดปุ่มดูโฆษณา');
  ad.show(); // ต้องเรียกทันทีในจังหวะที่กด
});

$('ads-js').addEventListener('error', () => log('โหลดสคริปต์โฆษณาไม่ได้ อาจถูกตัวบล็อกโฆษณากันไว้'));
prepare();
