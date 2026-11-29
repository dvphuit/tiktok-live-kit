import test from 'node:test';
import assert from 'node:assert/strict';
import '../themes/boss-raid/boss-gift-combo.js';

const GC = globalThis.BossRaidGiftCombo;

test('boss-gift-combo: nhận diện đúng chuỗi quà liên tiếp và nâng bậc qua đủ 5 mốc', () => {
  const tracker = GC.createGiftComboTracker({ windowMs: 10000 });
  const u = { id: 'u1', name: 'Minh Khôi' };

  // Quà đơn đầu tiên chưa bật thông báo Combo đặc biệt
  const r1 = tracker.recordGift({ user: u, count: 1, totalCoins: 1, giftName: 'Hoa Hồng' }, 1000);
  assert.equal(r1.shouldAnnounce, false);
  assert.equal(r1.streak.giftCount, 1);
  assert.equal(r1.bonusDmgMult, 1);

  // Quà thứ 2 liên tiếp trong cửa sổ 10s → kích hoạt Bậc 1 LIÊN HOÀN QUÀ
  const r2 = tracker.recordGift({ user: u, count: 1, totalCoins: 1, giftName: 'Hoa Hồng' }, 2500);
  assert.equal(r2.shouldAnnounce, true);
  assert.equal(r2.tierUp, true);
  assert.equal(r2.tier.rank, 1);
  assert.equal(r2.tier.title, 'LIÊN HOÀN QUÀ');
  assert.equal(r2.bonusDmgMult, 1.15);
  assert.equal(r2.streak.giftCount, 2);
  assert.equal(r2.streak.sendWaves, 2);

  // Đẩy lên 5 → Bậc 2 BÃO QUÀ TẶNG
  const r3 = tracker.recordGift({ user: u, count: 3, totalCoins: 30, giftName: 'Hoa Hồng' }, 4000);
  assert.equal(r3.tier.rank, 2);
  assert.equal(r3.tier.title, 'BÃO QUÀ TẶNG');
  assert.equal(r3.tierUp, true);
  assert.equal(r3.bonusDmgMult, 1.3);

  // Đẩy lên 10 → Bậc 3 CUỒNG PHONG QUÀ
  const r4 = tracker.recordGift({ user: u, count: 5, totalCoins: 50, giftName: 'Hoa Hồng' }, 5500);
  assert.equal(r4.tier.rank, 3);
  assert.equal(r4.tier.title, 'CUỒNG PHONG QUÀ');
  assert.equal(r4.bonusDmgMult, 1.5);

  // Đẩy lên 20 → Bậc 4 ĐẠI GIA BÙNG NỔ
  const r5 = tracker.recordGift({ user: u, count: 10, totalCoins: 200, giftName: 'Vương Miện' }, 7000);
  assert.equal(r5.tier.rank, 4);
  assert.equal(r5.tier.title, 'ĐẠI GIA BÙNG NỔ');
  assert.equal(r5.bonusDmgMult, 1.75);

  // Đẩy lên 50 → Bậc 5 HUYỀN THOẠI LIÊN QUÀ
  const r6 = tracker.recordGift({ user: u, count: 30, totalCoins: 1500, giftName: 'Siêu Xe' }, 8500);
  assert.equal(r6.tier.rank, 5);
  assert.equal(r6.tier.title, 'HUYỀN THOẠI LIÊN QUÀ');
  assert.equal(r6.bonusDmgMult, 2.0);
  assert.equal(r6.streak.totalCoins, 1782);
});

test('boss-gift-combo: nhận diện thi đua bám đuổi (HEAD_TO_HEAD) và soán ngôi (NEW_KING)', () => {
  const tracker = GC.createGiftComboTracker({ windowMs: 10000 });
  const a = { id: 'a', name: 'Minh Khôi' };
  const b = { id: 'b', name: 'Linh Chi' };

  // Minh Khôi gửi 6 quà → giữ ngôi Vua Combo ×6
  const ra = tracker.recordGift({ user: a, count: 6, totalCoins: 60, giftName: 'Hoa Hồng' }, 1000);
  assert.equal(ra.shouldAnnounce, true);
  assert.equal(ra.record.userId, 'a');
  assert.equal(ra.record.giftCount, 6);

  // Linh Chi gửi 4 quà → kích hoạt bám đuổi, cần thêm 3 quà để soán ngôi (vượt 6 lên 7)
  const rb1 = tracker.recordGift({ user: b, count: 4, totalCoins: 40, giftName: 'Hoa Hồng' }, 2200);
  assert.equal(rb1.shouldAnnounce, true);
  assert.equal(rb1.isNewKing, false);
  assert.equal(rb1.rivalry.kind, 'HEAD_TO_HEAD');
  assert.equal(rb1.rivalry.gap, 3);
  assert.match(rb1.rivalry.headline, /Minh Khôi/);

  // Linh Chi gửi tiếp 3 quà (tổng 7 > 6) → SOÁN NGÔI!
  const rb2 = tracker.recordGift({ user: b, count: 3, totalCoins: 30, giftName: 'Hoa Hồng' }, 3400);
  assert.equal(rb2.isNewKing, true);
  assert.equal(rb2.isMilestone, true);
  assert.equal(rb2.rivalry.kind, 'NEW_KING');
  assert.equal(rb2.record.userId, 'b');
  assert.equal(rb2.record.giftCount, 7);
  assert.match(rb2.rivalry.headline, /SOÁN NGÔI/);
  assert.match(rb2.rivalry.headline, /Minh Khôi/);
});

test('boss-gift-combo: hết cửa sổ 10s thì reset chuỗi cá nhân nhưng giữ nguyên kỷ lục phòng & giới hạn bộ nhớ phòng đông', () => {
  const tracker = GC.createGiftComboTracker({ windowMs: 10000, maxTracked: 20 });
  const u = { id: 'u1', name: 'Quang Huy' };

  tracker.recordGift({ user: u, count: 5, totalCoins: 50, giftName: 'Hoa Hồng' }, 1000);
  const spotActive = tracker.getSpotlightState(6000);
  assert.equal(spotActive.active, true);
  assert.equal(spotActive.remainingRatio, 0.5);

  // Sau 12s (quá 10s) → chuỗi cá nhân hết hạn, gửi 1 quà bắt đầu lại từ 1 nhưng kỷ lục ×5 vẫn còn
  const afterExpire = tracker.recordGift({ user: u, count: 1, totalCoins: 1, giftName: 'Hoa Hồng' }, 13000);
  assert.equal(afterExpire.streak.giftCount, 1);
  assert.equal(afterExpire.shouldAnnounce, false);
  assert.equal(afterExpire.record.giftCount, 5);

  // Phòng đông: đẩy 40 người xem khác nhau, số bản ghi active luôn được giới hạn an toàn
  for (let i = 0; i < 40; i++) {
    tracker.recordGift({ user: { id: `v${i}`, name: `Khách ${i}` }, count: 2, totalCoins: 2, giftName: 'Hoa' }, 14000 + i * 10);
  }
  assert.ok(tracker.getActiveCount() <= 20);
});
