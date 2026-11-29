import test from 'node:test';
import assert from 'node:assert/strict';

await import('../themes/boss-raid/boss-scoreboard.js');
const SB = globalThis.BossRaidScoreboard;

test('boss-scoreboard: buildGiftSkillCatalog hiển thị đủ 4 mốc quà kể cả Hoa Hồng theo đúng thứ tự', () => {
  const catalog = SB.buildGiftSkillCatalog([
    { id: 'meteor', label: 'Long Viêm Thiên Thạch', icon: '☄️', card: '100+ XU', giftName: 'Quà lớn', effect: 'Mưa lửa · Toàn phòng' },
    { id: 'slash', label: 'Liên Hoàn Trảm', icon: '⚔️', card: '1+ XU', giftName: 'Quà nhỏ', effect: 'Kiếm quang · +150/món' },
    { id: 'cmd-attack', label: 'Đòn đánh' },
    { id: 'rose-blade', label: 'Kiếm Hoa Xuyên Phá', icon: '🌹', card: '1 XU', giftName: 'Hoa Hồng', effect: 'Chí mạng ×1,5' },
    { id: 'thunder', label: 'Lôi Đình Kích', icon: '⚡', card: '10+ XU', giftName: 'Quà vừa', effect: 'Sấm sét · +600/xu' },
  ]);

  assert.equal(catalog.length, 4);
  assert.deepEqual(
    catalog.map((c) => c.id),
    ['rose-blade', 'slash', 'thunder', 'meteor'],
  );
  assert.equal(catalog[0].giftName, 'Hoa Hồng');
  assert.equal(catalog[0].effect, 'Chí mạng ×1,5');
});

test('boss-scoreboard: buildPostGameSummary tạo đúng bục Top 1-3, Top 4-5, Last Hit và Top Toàn Phiên', () => {
  const summary = SB.buildPostGameSummary({
    stage: 2,
    bossName: 'Băng Sương Lang Vương',
    bossEvoLabel: 'LV.2 · BẬC I',
    bossMaxHp: 12000,
    clearTimeSec: 78,
    lastHitBy: 'Minh Khôi',
    nextStage: 3,
    nextBossName: 'Ảnh Ma Cổ Thụ',
    nextEvoLabel: 'LV.3 · BẬC II GIÁC NGỘ',
    roundEntries: [
      { id: 'u2', name: 'Lan Anh', damage: 3500, hits: 14 },
      { id: 'u1', name: 'Hoàng Long', damage: 6000, hits: 22 },
      { id: 'u4', name: 'Gia Huy', damage: 900, hits: 5 },
      { id: 'u3', name: 'Minh Khôi', damage: 2100, hits: 9 },
      { id: 'u5', name: 'Thu Hà', damage: 500, hits: 3 },
    ],
    sessionEntries: [
      { id: 'u2', name: 'Lan Anh', damage: 18400, kills: 1, mvps: 1 },
      { id: 'u1', name: 'Hoàng Long', damage: 15200, kills: 1, mvps: 1 },
      { id: 'u3', name: 'Minh Khôi', damage: 8900, kills: 1, mvps: 0 },
    ],
  });

  assert.equal(summary.podium.length, 3);
  assert.equal(summary.podium[0].name, 'Hoàng Long');
  assert.equal(summary.podium[0].title, 'MVP Sát Long');
  assert.equal(summary.podium[0].sharePct, 46);
  assert.equal(summary.runnersUp.length, 2);
  assert.equal(summary.runnersUp[0].rank, 4);
  assert.equal(summary.sessionTop[0].name, 'Lan Anh');
  assert.equal(summary.lastHit.name, 'Minh Khôi');
  assert.equal(summary.stats.clearTimeText, '1p 18s');
  assert.equal(summary.nextPreview.stage, 3);
  assert.equal(summary.nextPreview.bossName, 'Ảnh Ma Cổ Thụ');
});

test('boss-scoreboard: formatClearDuration & formatTimerMMSS xử lý gọn giây và phút', () => {
  assert.equal(SB.formatClearDuration(9), '9s');
  assert.equal(SB.formatClearDuration(65), '1p 05s');
  assert.equal(SB.formatClearDuration(0), '1s');
  assert.equal(SB.formatTimerMMSS(180), '03:00');
  assert.equal(SB.formatTimerMMSS(9.2), '00:10');
  assert.equal(SB.formatTimerMMSS(0), '00:00');
});

test('boss-scoreboard: buildPostGameSummary tạo đúng màn hình Thất Bại (Lose) khi hết giờ còn máu Boss', () => {
  const summary = SB.buildPostGameSummary({
    outcome: 'lose',
    stage: 3,
    bossName: 'Ảnh Ma Cổ Thụ',
    bossEvoLabel: 'BẬC II · GIÁC NGỘ',
    bossMaxHp: 20000,
    bossRemainingHp: 4600,
    timeLimitSec: 180,
    roundEntries: [
      { id: 'u1', name: 'Quang Huy', damage: 9200, hits: 20 },
      { id: 'u2', name: 'Thảo My', damage: 6200, hits: 14 },
    ],
  });

  assert.equal(summary.outcome, 'lose');
  assert.match(summary.kicker, /THẤT BẠI/);
  assert.match(summary.headline, /THOÁT THÂN/);
  assert.equal(summary.bossHp.remaining, 4600);
  assert.equal(summary.bossHp.remainingPct, 23);
  assert.equal(summary.podium[0].title, 'Chủ Lực Tấn Công');
  assert.equal(summary.nextPreview.stage, 3);
  assert.equal(summary.nextPreview.actionLabel, 'Tái đấu ngay');
  assert.equal(summary.stats.clearTimeText, 'Hết 03:00');
});

test('boss-scoreboard: assignLeaderboardTitles gắn đúng danh hiệu Chiến Thần, Đại Gia, Người Cứu Thế', () => {
  const ranked = SB.assignLeaderboardTitles([
    { id: 'u2', name: 'Linh Chi', damage: 5600, giftCoins: 150, hits: 10 },
    { id: 'u1', name: 'Minh Khôi', damage: 8400, giftCoins: 20, hits: 18 },
    { id: 'u3', name: 'Quang Huy', damage: 4100, kills: 1, clutchDamage: 1800, hits: 12 },
    { id: 'u4', name: 'Bảo Trâm', damage: 2900, hits: 8 },
    { id: 'u5', name: 'Hoàng Nam', damage: 800, hits: 4 },
  ]);

  assert.equal(ranked[0].name, 'Minh Khôi');
  assert.equal(ranked[0].honorTitle.label, 'Chiến Thần');
  assert.equal(ranked[1].name, 'Linh Chi');
  assert.equal(ranked[1].honorTitle.label, 'Đại Gia');
  assert.equal(ranked[2].name, 'Quang Huy');
  assert.equal(ranked[2].honorTitle.label, 'Người Cứu Thế');
  assert.equal(ranked[3].honorTitle.label, 'Chủ Lực');
  assert.equal(ranked[4].honorTitle, null);

  // Khi không có quà/kết liễu, Top 2 & Top 3 nhận Chiến Tướng & Dũng Sĩ
  const pureDps = SB.assignLeaderboardTitles([
    { id: 'a', name: 'An', damage: 3000 },
    { id: 'b', name: 'Bình', damage: 2000 },
    { id: 'c', name: 'Chi', damage: 1000 },
  ]);
  assert.equal(pureDps[0].honorTitle.label, 'Chiến Thần');
  assert.equal(pureDps[1].honorTitle.label, 'Chiến Tướng');
  assert.equal(pureDps[2].honorTitle.label, 'Dũng Sĩ');
});

