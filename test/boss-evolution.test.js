import test from 'node:test';
import assert from 'node:assert/strict';

await import('../themes/boss-raid/boss-evolution.js');
const Evo = globalThis.BossRaidEvolution;

test('boss-evolution: ánh xạ level sang đúng 4 bậc tiến hóa cơ bản', () => {
  assert.equal(Evo.baseRankForLevel(1), 0);
  assert.equal(Evo.baseRankForLevel(2), 0);
  assert.equal(Evo.baseRankForLevel(3), 1);
  assert.equal(Evo.baseRankForLevel(4), 1);
  assert.equal(Evo.baseRankForLevel(5), 2);
  assert.equal(Evo.baseRankForLevel(7), 2);
  assert.equal(Evo.baseRankForLevel(8), 3);
  assert.equal(Evo.baseRankForLevel(15), 3);
});

test('boss-evolution: thức tỉnh giữa trận ở Pha 3 / Berserk nâng +1 bậc tiến hóa (tối đa Bậc IV)', () => {
  const p1 = Evo.computeBossEvolution(1, 1, false, 'golem');
  assert.equal(p1.baseRank, 0);
  assert.equal(p1.effectiveRank, 0);
  assert.equal(p1.awakenedInFight, false);
  assert.equal(p1.shardCount, 0);
  assert.deepEqual(p1.unlockedSpecials, ['summon_minions', 'aoe_hazard_zones', 'dark_shield_nova']);

  const p3 = Evo.computeBossEvolution(1, 3, false, 'golem');
  assert.equal(p3.baseRank, 0);
  assert.equal(p3.effectiveRank, 1);
  assert.equal(p3.awakenedInFight, true);
  assert.equal(p3.badge, 'BẬC II');
  assert.equal(p3.shardCount, 3);
  assert.ok(p3.unlockedSpecials.includes('orbital_barrage'));

  const lv5P3 = Evo.computeBossEvolution(5, 3, true, 'apex');
  assert.equal(lv5P3.baseRank, 2);
  assert.equal(lv5P3.effectiveRank, 3);
  assert.equal(lv5P3.badge, 'BẬC IV');
  assert.equal(lv5P3.wingStyle, 'sovereign');
  assert.equal(lv5P3.shardCount, 6);

  // Không vượt quá Bậc IV ở level cao
  const lv10Berserk = Evo.computeBossEvolution(10, 3, true, 'apex');
  assert.equal(lv10Berserk.effectiveRank, 3);
  assert.equal(lv10Berserk.awakenedInFight, false);
});

test('boss-evolution: mỗi Boss có tên tuyệt chiêu tiến hóa riêng theo bậc', () => {
  const bosses = ['golem', 'wolf', 'treant', 'dragon', 'apex'];
  for (const id of bosses) {
    const names = [0, 1, 2, 3].map((r) => Evo.getBossSignatureSkill(id, r));
    assert.equal(new Set(names).size, 4, `Boss ${id} phải có 4 tên chiêu tiến hóa khác nhau`);
  }
});

test('boss-evolution: máu Boss & mốc tiến hóa tiếp theo tăng đều và hợp lệ', () => {
  const hp1 = Evo.calcEvolvedBossMaxHp(5000, 1, 100, 5);
  const hp3 = Evo.calcEvolvedBossMaxHp(25000, 3, 100, 5);
  const hp6 = Evo.calcEvolvedBossMaxHp(80000, 6, 100, 5);
  const hp8 = Evo.calcEvolvedBossMaxHp(80000, 8, 100, 5);
  assert.equal(hp1, 5000);
  assert.ok(hp3 > 25000);
  assert.ok(hp6 > 80000);
  assert.ok(hp8 > hp6);

  assert.equal(Evo.getNextEvolutionLevel(1), 3);
  assert.equal(Evo.getNextEvolutionLevel(3), 5);
  assert.equal(Evo.getNextEvolutionLevel(5), 8);
  assert.equal(Evo.getNextEvolutionLevel(8), null);
});

test('boss-evolution: kích thước (scaleMul) và chiều sâu (feetOffsetY) tăng dần đều sau mỗi level', () => {
  const levels = [1, 2, 3, 4, 5, 6, 7, 8, 10];
  const evos = levels.map((lv) => Evo.computeBossEvolution(lv, 1, false, 'apex'));
  for (let i = 1; i < evos.length; i++) {
    assert.ok(
      evos[i].scaleMul > evos[i - 1].scaleMul,
      `LV.${levels[i]} scaleMul (${evos[i].scaleMul}) phải lớn hơn LV.${levels[i - 1]} (${evos[i - 1].scaleMul})`
    );
    assert.ok(evos[i].growthPct > evos[i - 1].growthPct);
    assert.ok(evos[i].feetOffsetY >= evos[i - 1].feetOffsetY);
  }
  assert.equal(evos[0].growthPct, 100);
  assert.ok(evos[evos.length - 1].growthPct >= 155, 'Boss cấp cao phải lớn hơn ít nhất +55% so với LV.1');
  assert.ok(evos[evos.length - 1].feetOffsetY <= 112, 'feetOffsetY phải nằm trong giới hạn bệ đá');
});

test('boss-evolution: hình thái ngoại hình (sừng, giáp vai, lõi ngực, màu viền) biến đổi rõ rệt theo từng mốc level', () => {
  const lv1 = Evo.computeBossEvolution(1, 1, false, 'golem');
  const lv2 = Evo.computeBossEvolution(2, 1, false, 'wolf');
  const lv3 = Evo.computeBossEvolution(3, 1, false, 'treant');
  const lv5 = Evo.computeBossEvolution(5, 1, false, 'apex');
  const lv8 = Evo.computeBossEvolution(8, 1, false, 'apex');

  assert.equal(lv1.formStage, 0);
  assert.equal(lv1.hornStyle, 'none');
  assert.equal(lv1.shoulderStyle, 'none');

  assert.equal(lv2.formStage, 1);
  assert.equal(lv2.hornStyle, 'buds');
  assert.equal(lv2.shoulderStyle, 'spikes');
  assert.equal(lv2.chestCore, 'ember');

  assert.equal(lv3.formStage, 2);
  assert.equal(lv3.hornStyle, 'curved');
  assert.equal(lv3.shoulderStyle, 'pauldrons');

  assert.equal(lv5.formStage, 3);
  assert.equal(lv5.hornStyle, 'sovereign');
  assert.equal(lv5.shoulderStyle, 'mantle');

  assert.equal(lv8.formStage, 4);
  assert.equal(lv8.hornStyle, 'celestial');
  assert.equal(lv8.shoulderStyle, 'seraph_armor');
  assert.equal(lv8.chestCore, 'solar_core');

  // Thức tỉnh Pha 3 ở LV.1 phải tăng kích thước & nâng cấp ngoại hình ngay lập tức
  const lv1Awakened = Evo.computeBossEvolution(1, 3, false, 'golem');
  assert.ok(lv1Awakened.scaleMul > lv1.scaleMul);
  assert.equal(lv1Awakened.formStage, 2);
  assert.equal(lv1Awakened.hornStyle, 'curved');
});
