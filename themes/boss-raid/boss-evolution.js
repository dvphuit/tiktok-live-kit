// Hệ thống Tiến Hóa Boss theo Level & Pha chiến đấu (pure logic — chạy chung cho trình duyệt & unit test Node)
(function (root) {
  const EVOLUTION_TIERS = [
    {
      rank: 0,
      minLevel: 1,
      roman: 'I',
      badge: 'BẬC I',
      title: 'NGUYÊN THỂ',
      shortLabel: 'BẬC I · NGUYÊN THỂ',
      scaleMul: 1.0,
      hpBonusMul: 1.0,
      skillCdMul: 1.0,
      specialCdMul: 1.0,
      orbBonus: 0,
      shardCount: 0,
      wingStyle: 'none',
      crownStyle: 'none',
      runeRings: 1,
      accentColor: null,
      accentRgb: null,
      unlockLabel: 'Triệu hồi Lính · Vùng Lửa · Khiên Hắc Ám',
    },
    {
      rank: 1,
      minLevel: 3,
      roman: 'II',
      badge: 'BẬC II',
      title: 'GIÁC NGỘ',
      shortLabel: 'BẬC II · GIÁC NGỘ',
      scaleMul: 1.06,
      hpBonusMul: 1.12,
      skillCdMul: 0.9,
      specialCdMul: 0.88,
      orbBonus: 1,
      shardCount: 3,
      wingStyle: 'aura',
      crownStyle: 'sigil',
      runeRings: 2,
      accentColor: '#f59e0b',
      accentRgb: '245,158,11',
      unlockLabel: 'Mở khóa Ma Trận Pháo Quang + 3 Ấn Thạch Hộ Thể',
    },
    {
      rank: 2,
      minLevel: 5,
      roman: 'III',
      badge: 'BẬC III',
      title: 'CHÂN THỂ',
      shortLabel: 'BẬC III · CHÂN THỂ',
      scaleMul: 1.12,
      hpBonusMul: 1.26,
      skillCdMul: 0.82,
      specialCdMul: 0.78,
      orbBonus: 2,
      shardCount: 4,
      wingStyle: 'energy',
      crownStyle: 'crown',
      runeRings: 2,
      accentColor: '#e879f9',
      accentRgb: '232,121,249',
      unlockLabel: 'Mở khóa Cánh Năng Lượng + Vương Miện Cổ Thần',
    },
    {
      rank: 3,
      minLevel: 8,
      roman: 'IV',
      badge: 'BẬC IV',
      title: 'THẦN HÓA',
      shortLabel: 'BẬC IV · THẦN HÓA',
      scaleMul: 1.18,
      hpBonusMul: 1.45,
      skillCdMul: 0.72,
      specialCdMul: 0.68,
      orbBonus: 3,
      shardCount: 6,
      wingStyle: 'sovereign',
      crownStyle: 'halo_crown',
      runeRings: 3,
      accentColor: '#fde047',
      accentRgb: '253,224,71',
      unlockLabel: 'Tối Thượng Thần Hóa · 6 Thánh Ấn · Ma Trận Diệt Thế',
    },
  ];

  // Tên tuyệt chiêu đặc trưng tiến hóa theo từng Boss (rank 0 → 3)
  const BOSS_SIGNATURE_SKILLS = {
    golem: [
      'HỎA DIỆM XUNG KÍCH',
      'DUNG NHAM PHÁ ĐỊA',
      'THIÊN THẠCH NÚI LỬA',
      'DIỆT THẾ HỎA NGỤC',
    ],
    wolf: [
      'LÔI ĐÌNH BĂNG PHÁP',
      'BĂNG LÔI LIÊN TRẢM',
      'BÃO TUYẾT THIÊN LÔI',
      'TUYỆT BĂNG CỬU THIÊN',
    ],
    treant: [
      'U MINH ĐỊA CHẤN',
      'RỄ QUỶ TRÓI HỒN',
      'RỪNG MA PHỆ HỒN',
      'CỔ THẦN VĨNH DẠ',
    ],
    dragon: [
      'HẮC LONG HỦY DIỆT',
      'LONG VIÊM QUÉT CÁNH',
      'LONG HỒN HỦY DIỆT',
      'HẮC LONG DIỆT THẾ',
    ],
    apex: [
      'VÔ CỰC THIÊN PHẠT',
      'THÁNH KIẾM HƯ KHÔNG',
      'TINH TÚ PHÁN QUYẾT',
      'VÔ CỰC TỐI THƯỢNG',
    ],
  };

  function clampRank(rank) {
    return Math.max(0, Math.min(EVOLUTION_TIERS.length - 1, Math.floor(Number(rank) || 0)));
  }

  function levelForStage(stage) {
    return Math.max(1, Math.floor(Number(stage) || 1));
  }

  function baseRankForLevel(level) {
    const lv = levelForStage(level);
    let rank = 0;
    for (let i = 0; i < EVOLUTION_TIERS.length; i++) {
      if (lv >= EVOLUTION_TIERS[i].minLevel) rank = i;
    }
    return rank;
  }

  function getBossSignatureSkill(bossId, effectiveRank = 0) {
    const list = BOSS_SIGNATURE_SKILLS[bossId] || BOSS_SIGNATURE_SKILLS.golem;
    return list[clampRank(effectiveRank)] || list[0];
  }

  function getUnlockedSpecialSkills(effectiveRank = 0) {
    const r = clampRank(effectiveRank);
    const list = ['summon_minions', 'aoe_hazard_zones', 'dark_shield_nova'];
    if (r >= 1) list.push('orbital_barrage');
    return list;
  }

  function getNextEvolutionLevel(level) {
    const lv = levelForStage(level);
    for (let i = 0; i < EVOLUTION_TIERS.length; i++) {
      if (EVOLUTION_TIERS[i].minLevel > lv) return EVOLUTION_TIERS[i].minLevel;
    }
    return null;
  }

  // 5 hình thái biến đổi ngoại hình theo cấp độ (Lv.1 → Lv.2 → Lv.3-4 → Lv.5-7 → Lv.8+)
  const MORPHOLOGY_FORMS = [
    {
      stage: 0,
      name: 'Nguyên Thể',
      hornStyle: 'none',
      shoulderStyle: 'none',
      chestCore: 'none',
      backSpines: 0,
      spriteFilter: 'none',
      rimColor: null,
      rimRgb: null,
      rimAlpha: 0,
    },
    {
      stage: 1,
      name: 'Cường Hóa',
      hornStyle: 'buds',
      shoulderStyle: 'spikes',
      chestCore: 'ember',
      backSpines: 2,
      spriteFilter: 'none',
      rimColor: '#fb923c',
      rimRgb: '251,146,60',
      rimAlpha: 0.24,
    },
    {
      stage: 2,
      name: 'Giác Ngộ',
      hornStyle: 'curved',
      shoulderStyle: 'pauldrons',
      chestCore: 'sigil',
      backSpines: 4,
      spriteFilter: 'none',
      rimColor: '#f59e0b',
      rimRgb: '245,158,11',
      rimAlpha: 0.38,
    },
    {
      stage: 3,
      name: 'Chân Thể',
      hornStyle: 'sovereign',
      shoulderStyle: 'mantle',
      chestCore: 'arcane_star',
      backSpines: 6,
      spriteFilter: 'none',
      rimColor: '#e879f9',
      rimRgb: '232,121,249',
      rimAlpha: 0.50,
    },
    {
      stage: 4,
      name: 'Thần Hóa',
      hornStyle: 'celestial',
      shoulderStyle: 'seraph_armor',
      chestCore: 'solar_core',
      backSpines: 8,
      spriteFilter: 'none',
      rimColor: '#fde047',
      rimRgb: '253,224,71',
      rimAlpha: 0.62,
    },
  ];

  // Bảng tăng trưởng kích thước liên tục theo từng Level (Lv.1 gọn gàng 0.78× → Lv.8+ khổng lồ 1.21×..1.32×)
  const LEVEL_SCALE_TABLE = [0.78, 0.85, 0.93, 0.99, 1.06, 1.11, 1.16, 1.21];

  function calcLevelScaleMultiplier(level = 1, effectiveRank = 0, awakenedInFight = false) {
    const lv = levelForStage(level);
    let mul = lv <= LEVEL_SCALE_TABLE.length
      ? LEVEL_SCALE_TABLE[lv - 1]
      : Math.min(1.32, LEVEL_SCALE_TABLE[LEVEL_SCALE_TABLE.length - 1] + (lv - LEVEL_SCALE_TABLE.length) * 0.025);
    if (awakenedInFight) {
      mul = Math.min(1.34, mul + 0.06);
    } else if (clampRank(effectiveRank) > baseRankForLevel(lv)) {
      mul = Math.min(1.34, mul + 0.05);
    }
    return Math.round(mul * 1000) / 1000;
  }

  // Dịch chân Boss tiến nhẹ xuống bậc đá phía trước khi kích thước tăng lớn (tạo chiều sâu 2.5D & tránh đè thanh máu HUD)
  function calcEvolutionFeetOffsetY(scaleMul = 0.78) {
    const delta = Math.max(0, Number(scaleMul || 0.78) - LEVEL_SCALE_TABLE[0]);
    return Math.min(112, Math.round(delta * 235));
  }

  function getMorphologyForm(level = 1, effectiveRank = 0) {
    const lv = levelForStage(level);
    const rank = clampRank(effectiveRank);
    let formIdx = 0;
    if (rank >= 3) formIdx = 4;
    else if (rank === 2) formIdx = 3;
    else if (rank === 1) formIdx = 2;
    else if (lv >= 2) formIdx = 1;
    else formIdx = 0;
    return MORPHOLOGY_FORMS[formIdx] || MORPHOLOGY_FORMS[0];
  }

  // Tính toàn bộ trạng thái tiến hóa của Boss theo ải (level), pha máu và Berserk
  function computeBossEvolution(stage = 1, phaseTier = 1, isBerserk = false, bossId = 'golem') {
    const level = levelForStage(stage);
    const baseRank = baseRankForLevel(level);
    // Khi Boss vào Pha 3 (<25% HP) hoặc Berserk (<10% HP) sẽ bùng phát thức tỉnh +1 bậc tiến hóa tạm thời (tối đa Bậc IV)
    const combatSurge = (isBerserk || Number(phaseTier) >= 3) ? 1 : 0;
    const effectiveRank = clampRank(baseRank + combatSurge);
    const awakenedInFight = effectiveRank > baseRank;
    const tier = EVOLUTION_TIERS[effectiveRank];
    const baseTier = EVOLUTION_TIERS[baseRank];
    const scaleMul = calcLevelScaleMultiplier(level, effectiveRank, awakenedInFight);
    const feetOffsetY = calcEvolutionFeetOffsetY(scaleMul);
    const growthPct = Math.round((scaleMul / LEVEL_SCALE_TABLE[0]) * 100);
    const morphology = getMorphologyForm(level, effectiveRank);

    return {
      level,
      baseRank,
      effectiveRank,
      awakenedInFight,
      tier,
      baseTier,
      badge: tier.badge,
      title: tier.title,
      label: `LV.${level} · ${tier.badge} ${tier.title}`,
      shortLabel: `LV.${level} · ${tier.badge}`,
      scaleMul,
      growthPct,
      feetOffsetY,
      formStage: morphology.stage,
      formName: morphology.name,
      hornStyle: morphology.hornStyle,
      shoulderStyle: morphology.shoulderStyle,
      chestCore: morphology.chestCore,
      backSpines: morphology.backSpines,
      spriteFilter: morphology.spriteFilter,
      rimColor: morphology.rimColor,
      rimRgb: morphology.rimRgb,
      rimAlpha: morphology.rimAlpha,
      morphology,
      skillCdMul: tier.skillCdMul,
      specialCdMul: tier.specialCdMul,
      orbBonus: tier.orbBonus,
      shardCount: tier.shardCount,
      wingStyle: tier.wingStyle,
      crownStyle: tier.crownStyle,
      runeRings: tier.runeRings,
      accentColor: tier.accentColor,
      accentRgb: tier.accentRgb,
      signatureSkill: getBossSignatureSkill(bossId, effectiveRank),
      unlockedSpecials: getUnlockedSpecialSkills(effectiveRank),
      nextEvoLevel: getNextEvolutionLevel(level),
    };
  }

  // Tính máu tối đa Boss có tính chu kỳ ải & bậc tiến hóa theo level
  function calcEvolvedBossMaxHp(baseHp, stage = 1, hpScalePct = 100, bossCount = 5) {
    const lv = levelForStage(stage);
    const extraCycles = Math.max(0, lv - Math.max(1, bossCount));
    const scaleFactor = Math.max(0.25, (Number(hpScalePct) || 100) / 100);
    const baseRank = baseRankForLevel(lv);
    const evoHpMul = EVOLUTION_TIERS[baseRank]?.hpBonusMul || 1;
    // Giữ nguyên độ trâu cân bằng ở Lv.1-2, tăng rõ rệt từ bậc tiến hóa Lv.3+ và chu kỳ sau
    const cycleMul = Math.pow(1.38, extraCycles);
    return Math.max(500, Math.round(Number(baseHp || 5000) * cycleMul * (extraCycles > 0 ? evoHpMul : 1 + (evoHpMul - 1) * 0.45) * scaleFactor));
  }

  root.BossRaidEvolution = {
    EVOLUTION_TIERS,
    MORPHOLOGY_FORMS,
    LEVEL_SCALE_TABLE,
    BOSS_SIGNATURE_SKILLS,
    levelForStage,
    baseRankForLevel,
    calcLevelScaleMultiplier,
    calcEvolutionFeetOffsetY,
    getMorphologyForm,
    getBossSignatureSkill,
    getUnlockedSpecialSkills,
    getNextEvolutionLevel,
    computeBossEvolution,
    calcEvolvedBossMaxHp,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
