// Bảng điều khiển chung: kết nối live, luật, thử nghiệm, thống kê, hướng dẫn. Tự đọc theme đang chạy.

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('vi-VN');

let ws;
let theme = null;
let rules = null;
let gifts = [];       // quà đã gặp thật trên live
let presetGifts = []; // vài quà phổ biến để thử khi chưa gặp quà thật
const send = (m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));

const OV = location.origin + '/overlay';
$('ovUrl').textContent = OV;
$('copyOv').onclick = () => navigator.clipboard?.writeText(OV);
document.querySelectorAll('.origin').forEach((el) => (el.textContent = location.origin));
document.querySelectorAll('.ovlink').forEach((el) => (el.textContent = OV));
document.querySelectorAll('[data-ov]').forEach((a) => (a.href = OV + a.dataset.ov));
document.querySelectorAll('[data-copy-prompt]').forEach((b) => (b.onclick = () => {
  navigator.clipboard?.writeText(b.previousElementSibling.textContent);
  b.textContent = 'Đã chép ✓';
  setTimeout(() => (b.textContent = 'Chép'), 2000);
}));

// ---------- Tab ----------
function showTab(id) {
  if (!document.querySelector(`[data-pane="${id}"]`)) id = 'live';
  document.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== id));
  document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === id));
  try { localStorage.setItem('kit.tab', id); } catch {}
}
$('tabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); };
let savedTab = 'live';
try { savedTab = localStorage.getItem('kit.tab') || 'live'; } catch {}
showTab(savedTab);

// ---------- Kết nối live ----------
$('btnConnect').onclick = () => send({ type: 'connect', username: $('user').value, provider: $('provider').value });
$('btnStop').onclick = () => send({ type: 'disconnect' });
$('themeSel').onchange = () => send({ type: 'setTheme', id: $('themeSel').value });
$('btnReset').onclick = () => { if (confirm('Bắt đầu phiên mới? Bảng xếp hạng và số liệu phiên này sẽ về 0 (tải CSV trước nếu cần).')) send({ type: 'reset' }); };
$('btnPeriodic').onclick = () => send({ type: 'periodicNow' });

const STATE_LABEL = { idle: 'Chưa kết nối', connecting: 'Đang kết nối…', reconnecting: 'Đang thử lại…', connected: 'Đã kết nối' };
const PROVIDER_LABEL = { tikfinity: 'TikFinity', connector: 'trực tiếp' };

// Bảng xếp hạng mượt: giữ lại phần tử DOM theo ID để chạy FLIP khi đổi hạng + keyframe highlight khi đổi điểm
function createLeaderboard(ol) {
  const ROW_CLASSES = ['lb-score-up', 'lb-rank-up', 'lb-rank-down', 'lb-enter'];
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  let initialized = false;
  const prev = new Map();  // id -> { coins, rank }
  const nodes = new Map(); // id -> { li, nameEl, titleEl, mvEl, deltaEl, coinsEl, raf, shownCoins }
  let emptyEl = null;

  ol.addEventListener('animationend', (e) => {
    const el = e.target;
    if (el.tagName === 'LI') el.classList.remove(...ROW_CLASSES);
    else if (el.classList.contains('c')) el.classList.remove('lb-pop');
    else if (el.classList.contains('d')) { el.classList.remove('lb-delta-show'); el.textContent = ''; }
    else if (el.classList.contains('mv')) { el.classList.remove('lb-mv-up', 'lb-mv-down'); el.textContent = ''; }
  });
  ol.addEventListener('transitionend', (e) => {
    if (e.propertyName === 'transform' && e.target.tagName === 'LI') e.target.classList.remove('lb-moving');
  });

  function showEmpty() {
    if (!emptyEl) {
      emptyEl = document.createElement('li');
      emptyEl.className = 'lb-empty muted';
      emptyEl.textContent = 'Chưa có ai tặng quà';
    }
    if (!emptyEl.parentNode) ol.appendChild(emptyEl);
  }

  function animateCoins(rec, from, to) {
    if (rec.raf) cancelAnimationFrame(rec.raf);
    if (from === to || ol.offsetParent === null || reducedMotion()) {
      rec.shownCoins = to;
      rec.coinsEl.textContent = fmt(to);
      rec.raf = 0;
      return;
    }
    const start = performance.now();
    const dur = 360;
    const step = (now) => {
      const k = Math.min(1, (now - start) / dur);
      const val = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      rec.shownCoins = val;
      rec.coinsEl.textContent = fmt(val);
      if (k < 1) rec.raf = requestAnimationFrame(step);
      else rec.raf = 0;
    };
    rec.raf = requestAnimationFrame(step);
  }

  function createRow(id) {
    const li = document.createElement('li');
    li.dataset.id = id;
    const nameEl = document.createElement('span'); nameEl.className = 'n';
    const titleEl = document.createElement('span'); titleEl.className = 't';
    const mvEl = document.createElement('span'); mvEl.className = 'mv';
    const scoreWrap = document.createElement('span'); scoreWrap.className = 'score';
    const deltaEl = document.createElement('span'); deltaEl.className = 'd';
    const coinsEl = document.createElement('span'); coinsEl.className = 'c';
    scoreWrap.append(deltaEl, coinsEl);
    li.append(nameEl, titleEl, mvEl, scoreWrap);
    return { li, nameEl, titleEl, mvEl, deltaEl, coinsEl, raf: 0, shownCoins: 0 };
  }

  return function update(list = []) {
    const items = list || [];
    const visible = ol.offsetParent !== null;

    if (!items.length) {
      for (const rec of nodes.values()) {
        if (rec.raf) cancelAnimationFrame(rec.raf);
        rec.li.remove();
      }
      nodes.clear();
      prev.clear();
      showEmpty();
      initialized = true;
      return;
    }

    if (emptyEl && emptyEl.parentNode) emptyEl.remove();

    // 1. FIRST: đo vị trí hiện tại (kể cả khi đang trượt giữa chừng)
    const firstTop = new Map();
    if (visible && initialized && !reducedMotion()) {
      for (const [id, rec] of nodes) {
        const rect = rec.li.getBoundingClientRect();
        if (rect.height > 0) firstTop.set(id, rect.top);
      }
    }

    const nextIds = new Set();
    const pendingAnims = [];

    // 2. Cập nhật & sắp xếp lại các nút DOM theo thứ tự mới
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const id = String(p.id || p.name || i);
      const rank = i + 1;
      const coins = Number(p.coins || 0);
      nextIds.add(id);

      let rec = nodes.get(id);
      const old = prev.get(id);
      const isNew = !rec;

      if (!rec) {
        rec = createRow(id);
        rec.shownCoins = coins;
        rec.coinsEl.textContent = fmt(coins);
        nodes.set(id, rec);
      }

      rec.nameEl.textContent = p.name || '';
      rec.titleEl.textContent = p.title || '';
      rec.titleEl.hidden = !p.title;

      const at = ol.children[i];
      if (at !== rec.li) ol.insertBefore(rec.li, at || null);

      if (initialized && visible) {
        if (isNew) {
          pendingAnims.push({ rec, rowCls: 'lb-enter', popScore: true, delta: coins > 0 ? coins : 0, mv: '', mvUp: false });
        } else if (old) {
          const diff = coins - old.coins;
          const rankDiff = old.rank - rank; // > 0 là thăng hạng
          if (diff !== 0 || rankDiff !== 0) {
            const rowCls = rankDiff > 0 ? 'lb-rank-up' : diff > 0 ? 'lb-score-up' : rankDiff < 0 ? 'lb-rank-down' : '';
            const mv = rankDiff > 0 ? `▲${rankDiff > 1 ? rankDiff : ''}` : rankDiff < 0 ? `▼${-rankDiff > 1 ? -rankDiff : ''}` : '';
            pendingAnims.push({ rec, rowCls, popScore: diff > 0, delta: diff > 0 ? diff : 0, mv, mvUp: rankDiff > 0 });
          }
          if (diff !== 0) animateCoins(rec, rec.shownCoins, coins);
          else if (!rec.raf) { rec.shownCoins = coins; rec.coinsEl.textContent = fmt(coins); }
        } else {
          rec.shownCoins = coins;
          rec.coinsEl.textContent = fmt(coins);
        }
      } else {
        if (rec.raf) { cancelAnimationFrame(rec.raf); rec.raf = 0; }
        rec.shownCoins = coins;
        rec.coinsEl.textContent = fmt(coins);
      }

      prev.set(id, { coins, rank });
    }

    for (const [id, rec] of nodes) {
      if (!nextIds.has(id)) {
        if (rec.raf) cancelAnimationFrame(rec.raf);
        rec.li.remove();
        nodes.delete(id);
        prev.delete(id);
      }
    }

    // 3. LAST + INVERT: đặt lại transform tạm để đo đúng vị trí đích rồi bù ngược về vị trí cũ
    const moved = [];
    if (firstTop.size) {
      const candidates = [];
      for (const [id, topBefore] of firstTop) {
        const rec = nodes.get(id);
        if (!rec) continue;
        rec.li.style.transition = 'none';
        rec.li.style.transform = '';
        candidates.push([rec.li, topBefore]);
      }
      for (const [li, topBefore] of candidates) {
        const dy = topBefore - li.getBoundingClientRect().top;
        if (Math.abs(dy) > 0.5) {
          li.style.transform = `translateY(${dy}px)`;
          moved.push(li);
        } else {
          li.style.transition = '';
        }
      }
    }

    // 4. Gỡ class animation cũ trước 1 lần reflow duy nhất để các lần cộng điểm liên tiếp vẫn nháy lại mượt mà
    for (const a of pendingAnims) {
      a.rec.li.classList.remove(...ROW_CLASSES);
      if (a.popScore) a.rec.coinsEl.classList.remove('lb-pop');
      if (a.delta > 0) a.rec.deltaEl.classList.remove('lb-delta-show');
      if (a.mv) a.rec.mvEl.classList.remove('lb-mv-up', 'lb-mv-down');
    }

    if (moved.length || pendingAnims.length) void ol.offsetHeight;

    // 5. PLAY: thả transform để trượt mượt sang vị trí mới + chạy keyframe highlight
    for (const li of moved) {
      li.classList.add('lb-moving');
      li.style.transition = '';
      li.style.transform = '';
    }
    for (const a of pendingAnims) {
      if (a.rowCls) a.rec.li.classList.add(a.rowCls);
      if (a.popScore) a.rec.coinsEl.classList.add('lb-pop');
      if (a.delta > 0) {
        a.rec.deltaEl.textContent = `+${fmt(a.delta)}`;
        a.rec.deltaEl.classList.add('lb-delta-show');
      }
      if (a.mv) {
        a.rec.mvEl.textContent = a.mv;
        a.rec.mvEl.classList.add(a.mvUp ? 'lb-mv-up' : 'lb-mv-down');
      }
    }

    initialized = true;
  };
}

const updateTop = createLeaderboard($('top'));
const updateTopMini = createLeaderboard($('topMini'));

function renderState(s) {
  const live = s.live || {};
  const label = (STATE_LABEL[live.state] || live.state) + (live.provider ? ` · ${PROVIDER_LABEL[live.provider] || live.provider}` : '');
  $('dot').className = $('dotTop').className = 'dot ' + (live.state || 'idle');
  $('statusText').textContent = label + (live.message ? ` · ${live.message}` : '');
  $('statusTop').textContent = label + (s.demo ? ' · đang tự chạy' : '');
  $('lastEv').textContent = s.lastEventAgo != null ? `· sự kiện cuối ${Math.round(s.lastEventAgo / 1000)}s trước` : '';
  const t = s.totals || {};
  $('stats').innerHTML = $('stats2').innerHTML = [['Đang xem', s.viewers], ['Vào sân', t.joins], ['Tim', t.likes], ['Xu', t.coins], ['Lượt quà', t.gifts], ['Bình luận', t.chats], ['Theo dõi', t.follows]]
    .map(([k, v]) => `<div><b>${fmt(v)}</b>${k}</div>`).join('');
  updateTop(s.top || []);
  updateTopMini((s.top || []).slice(0, 3));
  $('goals').innerHTML = (s.goals || []).map((g) => `<div class="goal">${esc(g.label)}: ${fmt(g.value)} / ${fmt(g.target)}<div class="bar"><div style="width:${Math.round(g.progress * 100)}%"></div></div></div>`).join('') || '<span class="muted">Theme không đặt mục tiêu</span>';
  if (!s.demo) document.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('on', b.dataset.rate === '0'));
}

// ---------- Thử nghiệm ----------
const SIMS = [
  ['+1 người vào', { kind: 'member' }], ['Bình luận', { kind: 'chat' }], ['Thả tim', { kind: 'like' }],
  ['Theo dõi', { kind: 'follow' }], ['Chia sẻ', { kind: 'share' }], ['Combo 1 xu ×10', { kind: 'gift', arg: 1, arg2: 10 }],
];
$('simRow').innerHTML = SIMS.map(([label], i) => `<button data-sim="${i}">${label}</button>`).join('');
$('simRow').onclick = (e) => { const sim = SIMS[e.target.dataset.sim]?.[1]; if (sim) send({ type: 'sim', ...sim }); };
document.querySelectorAll('[data-crowd]').forEach((b) => (b.onclick = () => send({ type: 'crowd', n: Number(b.dataset.crowd) })));
$('btnVoice').onclick = () => send({ type: 'testVoice', text: $('voiceText').value });
document.querySelectorAll('[data-rate]').forEach((b) => b.onclick = () => {
  document.querySelectorAll('[data-rate]').forEach((x) => x.classList.toggle('on', x === b));
  send({ type: 'demo', rate: Number(b.dataset.rate) });
});

function renderActions() {
  $('actionRow').innerHTML = theme.actions.map((a) => `<button data-action="${esc(a.id)}" title="${esc(a.description || '')}">${iconHtml(a)} ${esc(a.label)}</button>`).join('')
    + '<label class="inline"><input type="checkbox" id="bigTest"> quà lớn</label>';
  $('actionRow').onclick = (e) => { const id = e.target.closest('[data-action]')?.dataset.action; if (id) send({ type: 'test', action: id, big: $('bigTest').checked }); };
}

const giftImg = (g) => g.image ? `<img src="${esc(g.image)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : '<span class="noimg">🎁</span>';
const GROUPS = [['Quà nhỏ', 1, 9, 1], ['Quà vừa', 10, 99, 50], ['Quà lớn', 100, Infinity, 500]]; // tên, từ, đến, giá của nút "quà bất kỳ"

function renderGiftTests() {
  const all = new Map();
  for (const g of [...presetGifts, ...gifts]) all.set(g.id, g);
  const list = [...all.values()].sort((a, b) => a.coins - b.coins || a.name.localeCompare(b.name));
  $('giftTests').innerHTML = GROUPS.map(([label, lo, hi, any]) => {
    const items = list.filter((g) => g.coins >= lo && g.coins <= hi);
    return `<h3>${label} <span class="muted">· ${hi === Infinity ? `${lo}+` : `${lo}–${hi}`} xu</span></h3><div class="gifts">`
      + items.map((g) => `<button class="gift" data-gtest="${esc(g.id)}">${giftImg(g)}<span>${esc(g.name)}</span><small>${fmt(g.coins)} xu</small></button>`).join('')
      + `<button class="gift" data-gcoins="${any}"><span class="noimg">＋</span><span>Quà bất kỳ</span><small>${fmt(any)} xu</small></button></div>`;
  }).join('');
}
$('giftTests').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.gcoins) return send({ type: 'sim', kind: 'gift', arg: Number(b.dataset.gcoins) });
  const g = [...gifts, ...presetGifts].find((x) => x.id === b.dataset.gtest);
  if (g) send({ type: 'sim', kind: 'gift', arg: g.coins, gift: { id: g.id, name: g.name, coins: g.coins, image: g.image || '' } });
};

// ---------- Luật ----------
// icon của hành động có thể là emoji hoặc đường dẫn ảnh của theme
const isImg = (icon) => /[./]/.test(icon || '');
const iconText = (a) => (a.icon && !isImg(a.icon) ? a.icon + ' ' : '');
const iconHtml = (a) => (isImg(a.icon) ? `<img class="ico" src="/themes/${esc(theme.id)}/${esc(a.icon)}" alt="">` : esc(a.icon || ''));
const actionOptions = (sel) => theme.actions.map((a) => `<option value="${esc(a.id)}"${a.id === sel ? ' selected' : ''}>${iconText(a)}${esc(a.label)}</option>`).join('');
const tail = '<td class="act"><button class="ghost sm" data-try title="Xem hiệu ứng của dòng này">▶</button><button class="ghost sm" data-del title="Xoá dòng">✕</button></td>';

function rowTier(t = {}) { return `<tr><td class="n"><input type="number" min="1" data-k="minCoins" value="${t.minCoins || 1}"></td><td><select data-k="action">${actionOptions(t.action)}</select></td><td><input data-k="label" value="${esc(t.label)}"></td>${tail}</tr>`; }
function rowOverride(o = {}) { return `<tr><td class="n"><input data-k="giftId" value="${esc(o.giftId)}"></td><td><input data-k="names" value="${esc((o.names || []).join(', '))}"></td><td><select data-k="action">${actionOptions(o.action)}</select></td><td><input data-k="label" value="${esc(o.label)}"></td>${tail}</tr>`; }
function rowCommand(c = {}) {
  return `<tr><td><input data-k="keywords" value="${esc((c.keywords || []).join(', '))}"></td><td><select data-k="match"><option value="exact"${c.match !== 'contains' ? ' selected' : ''}>đúng cả câu</option><option value="contains"${c.match === 'contains' ? ' selected' : ''}>có chứa</option></select></td><td><select data-k="action">${actionOptions(c.action)}</select></td><td><input data-k="label" value="${esc(c.label)}"></td><td class="n"><input type="number" min="0" data-k="cooldown" value="${Math.round((c.cooldownMs || 0) / 1000)}"></td>${tail}</tr>`;
}

function renderRules() {
  $('joinMode').value = rules.joinMode;
  $('joinKeywords').value = rules.joinKeywords.join(', ');
  $('bigGiftCoins').value = rules.bigGiftCoins;
  $('tiers').innerHTML = rules.giftTiers.map(rowTier).join('');
  $('overrides').innerHTML = rules.giftOverrides.map(rowOverride).join('');
  $('commands').innerHTML = rules.chatCommands.map(rowCommand).join('');
  renderCatalog();
}

function renderCatalog() {
  if (!gifts.length) { $('catalog').innerHTML = '<p class="muted">Chưa gặp quà thật nào. Kết nối một buổi live, quà nào người xem tặng sẽ tự hiện ở đây kèm ảnh, tên, giá.</p>'; return; }
  const used = new Set(rowsOf('overrides').map((r) => r.giftId));
  $('catalog').innerHTML = gifts.map((g) => `<button class="gift${used.has(g.id) ? ' used' : ''}" data-gift="${esc(g.id)}" title="ID ${esc(g.id)}">${giftImg(g)}<span>${esc(g.name)}</span><small>${fmt(g.coins)} xu${used.has(g.id) ? ' · có luật' : ''}</small></button>`).join('');
}
$('catalog').onclick = (e) => {
  const g = gifts.find((x) => x.id === e.target.closest('[data-gift]')?.dataset.gift);
  if (!g) return;
  const row = [...$('overrides').querySelectorAll('tr')].find((tr) => tr.querySelector('[data-k="giftId"]').value === g.id);
  if (row) { row.querySelector('select').focus(); return; }
  $('overrides').insertAdjacentHTML('beforeend', rowOverride({ giftId: g.id, names: [g.name], action: theme.actions[0]?.id, label: g.name }));
  $('overrides').lastElementChild.querySelector('select').focus();
  renderCatalog();
  $('rulesMsg').textContent = `Đã thêm dòng cho ${g.name}: chọn hành động rồi bấm Lưu luật.`;
};

const rowData = (tr) => Object.fromEntries([...tr.querySelectorAll('[data-k]')].map((el) => [el.dataset.k, el.value]));
const rowsOf = (id) => [...$(id).querySelectorAll('tr')].map(rowData);

function collectRules() {
  return {
    joinMode: $('joinMode').value,
    joinKeywords: $('joinKeywords').value,
    bigGiftCoins: Number($('bigGiftCoins').value),
    giftTiers: rowsOf('tiers').map((r) => ({ ...r, minCoins: Number(r.minCoins) })),
    giftOverrides: rowsOf('overrides'),
    chatCommands: rowsOf('commands').map((r) => ({ ...r, cooldownMs: Number(r.cooldown) * 1000 })),
  };
}

document.addEventListener('click', (e) => {
  if (e.target.matches('[data-del]')) { e.target.closest('tr').remove(); renderCatalog(); return; }
  if (!e.target.matches('[data-try]')) return;
  // Thử dòng đang sửa (chưa cần lưu): bắn thẳng hành động của dòng, kèm tên quà / chữ của dòng
  const r = rowData(e.target.closest('tr'));
  const g = gifts.find((x) => x.id === r.giftId);
  const coins = Number(r.minCoins) || g?.coins || 1;
  send({ type: 'test', action: r.action, label: r.label, giftName: g?.name || (r.names || '').split(',')[0].trim() || undefined, giftImage: g?.image, coins, big: coins >= Number($('bigGiftCoins').value) });
});
$('addTier').onclick = () => $('tiers').insertAdjacentHTML('beforeend', rowTier({ action: theme.actions[0]?.id }));
$('addOverride').onclick = () => $('overrides').insertAdjacentHTML('beforeend', rowOverride({ action: theme.actions[0]?.id }));
$('addCommand').onclick = () => $('commands').insertAdjacentHTML('beforeend', rowCommand({ action: theme.actions[0]?.id }));
$('overrides').addEventListener('change', renderCatalog);
$('saveRules').onclick = () => { send({ type: 'saveRules', rules: collectRules() }); $('rulesMsg').textContent = 'Đã lưu ✓'; };
$('resetRules').onclick = () => { if (confirm('Bỏ luật đã chỉnh, dùng lại luật mặc định của theme?')) send({ type: 'resetRules' }); };

// ---------- Cài đặt theme ----------
function renderSettings(values, keepFocus = false) {
  const fields = theme.settings || [];
  $('settingsBox').hidden = !fields.length;
  if (keepFocus && $('settings').contains(document.activeElement)) return;
  $('settings').innerHTML = fields.map((f) => {
    const v = values[f.id];
    if (f.type === 'toggle') return `<label class="inline"><input type="checkbox" data-set="${esc(f.id)}"${v ? ' checked' : ''}> ${esc(f.label)}</label>`;
    if (f.type === 'select') return `<label>${esc(f.label)}<select data-set="${esc(f.id)}">${(f.options || []).map((o) => `<option value="${esc(o.value)}"${o.value === v ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
    if (f.type === 'range') return `<label>${esc(f.label)} <output>${v}</output><input type="range" data-set="${esc(f.id)}" min="${f.min ?? 0}" max="${f.max ?? 100}" step="${f.step ?? 1}" value="${v}"></label>`;
    return `<label>${esc(f.label)}<input data-set="${esc(f.id)}" value="${esc(v)}"></label>`;
  }).join('');
}
let settingsTimer;
$('settings').addEventListener('input', (e) => {
  const el = e.target.closest('[data-set]');
  if (!el) return;
  if (el.type === 'range') el.previousElementSibling.textContent = el.value;
  const value = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => send({ type: 'saveSettings', values: { [el.dataset.set]: value } }), 150);
});

// ---------- Nhật ký ----------
function log(text) {
  const el = document.createElement('div');
  el.textContent = new Date().toLocaleTimeString('vi-VN') + '  ' + text;
  $('log').prepend(el);
  while ($('log').children.length > 300) $('log').lastChild.remove();
}
function describe(ev) {
  const n = ev.user?.name || '';
  switch (ev.kind) {
    case 'join': return `${n} vào sân`;
    case 'chat': return `${n}: ${ev.text}`;
    case 'gift': return `${ev.test ? '[thử] ' : ''}${n} tặng ${ev.gift?.name} ×${ev.count} (${ev.total} xu) → ${ev.label}${ev.big ? ' · QUÀ LỚN' : ''}`;
    case 'command': return `${n} gõ lệnh "${ev.text}" → ${ev.label || ev.action}`;
    case 'follow': return `${n} theo dõi`;
    case 'share': return `${n} chia sẻ`;
    case 'title': return `${n} lên danh hiệu ${ev.title}`;
    case 'goal': return `🎯 Đạt mục tiêu ${ev.label}: ${fmt(ev.value)}`;
    case 'streamEnd': return 'Buổi live đã kết thúc';
    default: return null;
  }
}

// ---------- WebSocket ----------
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => send({ type: 'hello', role: 'control' });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.type === 'init') {
      const changed = theme && theme.id !== msg.theme.id;
      theme = msg.theme; rules = msg.rules; gifts = msg.gifts || []; presetGifts = msg.presetGifts || [];
      document.title = `${theme.name} · TikTok Live Kit`;
      document.querySelectorAll('[data-starter]').forEach((el) => (el.hidden = !theme.id.startsWith('template'))); // khung trống: gợi ý làm theme riêng
      $('themeSel').innerHTML = msg.themes.map((t) => `<option value="${esc(t.id)}"${t.id === theme.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
      $('provider').value = msg.config.provider;
      if (!$('user').value) $('user').value = msg.config.tiktokUsername;
      renderActions(); renderRules(); renderGiftTests(); renderState(msg.state); renderSettings(msg.settings || {});
      if (changed) setTimeout(() => ($('preview').src = '/overlay?quiet&mute'), 300);
    } else if (msg.type === 'state') renderState(msg);
    else if (msg.type === 'rules') { rules = msg.rules; renderRules(); }
    else if (msg.type === 'settings') renderSettings(msg.values, true);
    else if (msg.type === 'gifts') { gifts = msg.gifts; renderCatalog(); renderGiftTests(); log('Gặp quà mới, đã thêm vào thư viện quà'); }
    else if (msg.type === 'event' && msg.ev.kind !== 'like') { const t = describe(msg.ev); if (t) log(t); }
    else if (msg.type === 'error') log('Lỗi: ' + msg.message);
  };
  ws.onclose = () => { $('statusText').textContent = $('statusTop').textContent = 'Mất kết nối tới server, đang nối lại…'; $('dot').className = $('dotTop').className = 'dot'; setTimeout(connect, 1500); };
}
connect();
