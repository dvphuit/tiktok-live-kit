// Săn Boss Liên Phòng (boss-raid):
// - 5 ải Boss tăng tiến (Hỏa Diệm Ma Tượng → Lôi Đình Băng Lang → Ảnh Ma Cổ Thụ → Hắc Long Hủy Diệt → Ma Thần Vô Cực)
// - Máy trạng thái: PHASE_1 (>=50%) → PHASE_2 (<50% HP) → PHASE_3 (<25% HP) → BOSS_DEFEATED (MVP 6s) → NEXT_BOSS_ENTRANCE
// - Hệ thống đòn đánh bay (kiếm quang, sét, thiên thạch, cánh hoa, tim, đòn thường) + số sát thương nổi
// - Giao diện chiến đấu chuẩn vùng an toàn TikTok 1080×1920 (Kit.safe)
// - Bộ tổng hợp âm thanh chiến đấu Web Audio (ưu tiên file assets/sfx/*.mp3 nếu có)

(function () {
  const K = window.Kit;
  const THEME_BASE = (() => {
    try {
      const src = document.currentScript?.src;
      if (src) return new URL('.', src).href;
    } catch {}
    return '';
  })();
  const resolveAssetUrl = (rel) => {
    if (!rel) return '';
    if (/^(https?:|data:|blob:|\/)/i.test(rel)) return rel;
    if (THEME_BASE) {
      try { return new URL(rel, THEME_BASE).href; } catch {}
    }
    return rel;
  };
  const W = 1080;
  const H = 1920;
  const BOSS_X = 540;
  const BOSS_FEET_Y = 836;
  const BOSS_TARGET_Y = 625;
  const STORAGE_KEY = 'tlk.bossRaid.state.v1';
  const INTERACTION_WINDOW_MS = 5000;
  const COMBO_WINDOW_MS = 4500;
  const VIEWER_COMBO_WINDOW_MS = 6000;

  // Các mốc Combo liên tiếp của người xem → hệ số nhân sát thương Boss nhận vào
  const COMBO_TIERS = [
    { min: 50, tier: 5, mult: 2.5, label: 'THẦN CẤP', color: '#e879f9', rgb: '232,121,249' },
    { min: 30, tier: 4, mult: 2.0, label: 'CUỒNG PHONG', color: '#fb7185', rgb: '251,113,133' },
    { min: 15, tier: 3, mult: 1.6, label: 'SIÊU COMBO', color: '#fb923c', rgb: '251,146,60' },
    { min: 8, tier: 2, mult: 1.35, label: 'BÙNG NỔ', color: '#fde047', rgb: '253,224,71' },
    { min: 3, tier: 1, mult: 1.15, label: 'LIÊN KÍCH', color: '#38bdf8', rgb: '56,189,248' },
    { min: 0, tier: 0, mult: 1.0, label: 'KHỞI ĐỘNG', color: '#cbd5e1', rgb: '203,213,225' },
  ];

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(Number(n || 0)).toLocaleString('vi-VN');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const BOSS_ATTACK_INTERVAL_MS = 18000;
  const BOSS_RAGE_ATTACK_INTERVAL_MS = 11500;
  const BOSS_ATTACK_COOLDOWN_MS = 6500;
  const BOSS_CHARGE_MS = 950;
  const BOSS_BLAST_MS = 1150;
  const BOSS_DAMAGE_WINDOW_MS = 3500;
  const BOSS_REGEN_DELAY_MS = 30000;   // Sau 30 giây không nhận sát thương, Boss bắt đầu tự hồi máu
  const BOSS_REGEN_WARN_MS = 22000;    // Cảnh báo đếm ngược 8 giây cuối trước khi hồi máu
  const BOSS_REGEN_TICK_MS = 1000;     // Nhịp hồi máu mỗi 1 giây
  const BOSS_REGEN_PCT_PER_SEC = 0.02; // Hồi 2% HP tối đa mỗi giây khi không bị đánh
  const BOSS_BERSERK_RATIO = 0.1;      // Dưới 10% HP kích hoạt trạng thái Berserk (Cuồng nộ)
  const BOSS_BERSERK_INTERVAL_MUL = 0.52; // Tăng gần gấp đôi tốc độ tung đòn phản công
  const BOSS_BERSERK_CHARGE_MUL = 0.72;   // Rút ngắn thời gian tụ chưởng khi Berserk
  const BOSS_BERSERK_RETALIATE_CD_MS = 2800;

  // Kỹ năng đặc biệt ngẫu nhiên định kỳ của Boss (triệu hồi lính nhỏ / vùng sát thương diện rộng / khiên hắc ám)
  const BOSS_SPECIAL_MIN_MS = 16000;
  const BOSS_SPECIAL_MAX_MS = 24000;
  const MAX_BOSS_MINIONS = 5;
  const MAX_HAZARD_ZONES = 4;
  const MINION_DAMAGE_REDUCTION_EACH = 0.14; // Mỗi lính nhỏ còn sống giảm 14% sát thương lên Boss (tối đa 45%)
  const MINION_DAMAGE_REDUCTION_CAP = 0.45;
  const DARK_SHIELD_DURATION_MS = 10500;

  // Cấu hình tỉ lệ & hệ số sát thương Critical Hit (Đòn Chí Mạng)
  const CRIT_BASE_CHANCE = 0.14;        // Tỉ lệ chí mạng cơ bản 14%
  const CRIT_MAX_CHANCE = 0.65;         // Trần tỉ lệ chí mạng 65%
  const CRIT_COMBO_TIER_BONUS = 0.035;  // Mỗi bậc Combo cộng +3.5% tỉ lệ chí mạng
  const CRIT_RAGE_BONUS = 0.1;          // Cuồng nộ x2 phòng cộng +10% tỉ lệ chí mạng
  const CRIT_DAMAGE_MULT = 2.0;         // Hệ số sát thương chí mạng (×2.0)
  const CRIT_HEAVY_MULT = 2.25;         // Hệ số sát thương chí mạng chiêu nặng (×2.25)
  const CRIT_SOURCE_BONUS = { gift: 0.12, command: 0.08, chat: 0.03, default: 0 };

  // Ngưỡng sát thương lớn từ quà tặng để kích hoạt bùng nổ hạt & rung màn hình kịch tính
  const HEAVY_GIFT_DMG_MIN = 800;       // Sát thương quà >= 800 hoặc >= 4% HP tối đa (hoặc chiêu heavy / quà >= 10 xu)
  const HEAVY_GIFT_HP_RATIO = 0.04;
  const MASSIVE_GIFT_DMG_MIN = 4000;    // Sát thương quà cực đại >= 4.000 hoặc >= 12% HP tối đa (hoặc quà >= 100 xu)
  const MASSIVE_GIFT_HP_RATIO = 0.12;

  // ---------- Danh sách 5 Boss leo thang (mỗi Boss có sprite sheet 4 khung hình sắc nét: 0=idle1, 1=idle2, 2=attack, 3=damage) ----------
  const Evo = window.BossRaidEvolution || {
    computeBossEvolution: (stage = 1) => ({
      level: Math.max(1, stage),
      baseRank: 0,
      effectiveRank: 0,
      awakenedInFight: false,
      badge: 'BẬC I',
      title: 'NGUYÊN THỂ',
      label: `LV.${stage} · BẬC I NGUYÊN THỂ`,
      shortLabel: `LV.${stage} · BẬC I`,
      scaleMul: 0.78,
      growthPct: 100,
      feetOffsetY: 0,
      formStage: 0,
      formName: 'Nguyên Thể',
      hornStyle: 'none',
      shoulderStyle: 'none',
      chestCore: 'none',
      backSpines: 0,
      spriteFilter: 'none',
      rimColor: null,
      rimRgb: null,
      rimAlpha: 0,
      skillCdMul: 1,
      specialCdMul: 1,
      orbBonus: 0,
      shardCount: 0,
      wingStyle: 'none',
      crownStyle: 'none',
      runeRings: 1,
      accentColor: null,
      accentRgb: null,
      signatureSkill: '',
      unlockedSpecials: ['summon_minions', 'aoe_hazard_zones', 'dark_shield_nova'],
      nextEvoLevel: 3,
      tier: { badge: 'BẬC I', title: 'NGUYÊN THỂ', unlockLabel: '' },
    }),
    calcEvolvedBossMaxHp: (baseHp, stage, hpScalePct, bossCount) => {
      const extraCycles = Math.max(0, stage - bossCount);
      const scaleFactor = (Number(hpScalePct) || 100) / 100;
      return Math.round(baseHp * Math.pow(1.4, extraCycles) * scaleFactor);
    },
  };

  const SB = window.BossRaidScoreboard || {
    buildGiftSkillCatalog: (actions = []) => (Array.isArray(actions) ? actions.filter((a) => a && a.card).slice(0, 4) : []),
    formatClearDuration: (sec) => `${Math.max(1, Math.round(Number(sec) || 0))}s`,
    assignLeaderboardTitles: (entries = []) => entries
      .slice()
      .sort((a, b) => (Number(b.damage) || 0) - (Number(a.damage) || 0))
      .map((e, i) => ({
        ...e,
        rank: i + 1,
        honorTitle: i === 0 ? { id: 'war_god', label: 'Chiến Thần', icon: '⚔️', color: '#fde047' } : null,
      })),
    buildPostGameSummary: () => ({
      stage: 1,
      bossName: 'Boss',
      bossEvoLabel: '',
      durationMs: 8600,
      flipAtMs: 4400,
      podium: [],
      runnersUp: [],
      sessionTop: [],
      lastHit: { name: 'Đội Quân Liên Phòng', badge: 'Đòn Kết Liễu' },
      stats: { totalDamage: 0, clearTimeText: '1s', warriorsCount: 0 },
      nextPreview: { stage: 2, bossName: 'Boss Kế Tiếp', evoLabel: '' },
    }),
  };


  const GC = window.BossRaidGiftCombo || {
    GIFT_COMBO_WINDOW_MS: 10000,
    GIFT_COMBO_TIERS: [],
    getGiftComboTier: () => null,
    createGiftComboTracker: () => ({
      recordGift: () => ({
        shouldAnnounce: false,
        isMilestone: false,
        tierUp: false,
        prevTierRank: 0,
        isNewKing: false,
        bonusDmgMult: 1,
        tier: null,
        streak: { userId: '', userName: 'Chiến binh', giftCount: 1, sendWaves: 1, totalCoins: 1, lastGiftName: 'Quà tặng', expiresAt: 0, windowMs: 10000 },
        record: null,
        rivalry: { kind: 'BUILDING', headline: '', leaderName: '', leaderCount: 0, gap: 0, rivalName: '', rivalCount: 0 },
        activeRivals: [],
      }),
      getSpotlightState: () => ({ active: false, remainingMs: 0, remainingRatio: 0, record: null, activeCount: 0 }),
      getActiveLeaderboard: () => [],
      getRecord: () => null,
      getActiveCount: () => 0,
      reset: () => {},
    }),
  };
  const giftComboTracker = GC.createGiftComboTracker({ windowMs: GC.GIFT_COMBO_WINDOW_MS || 10000 });
  const giftComboEventCache = new WeakMap();
  let lastGiftComboFireworkAt = -1e9;
  let lastGiftComboSpotlight = null;

  const BOSSES = [
    {
      id: 'golem',
      name: 'Hỏa Diệm Ma Tượng',
      subtitle: 'Người Gác Đền Núi Lửa',
      skillName: 'HỎA DIỆM XUNG KÍCH',
      baseHp: 5000,
      image: 'assets/boss-golem-sheet.png',
      frames: 4,
      color: '#f97316',
      rgb: '249,115,22',
      glow: 'rgba(249, 115, 22, 0.56)',
      scale: 404,
    },
    {
      id: 'wolf',
      name: 'Lôi Đình Băng Lang',
      subtitle: 'Ác Thú Sấm Sét Tuyết Nguyên',
      skillName: 'LÔI ĐÌNH BĂNG PHÁP',
      baseHp: 12000,
      image: 'assets/boss-wolf-sheet.png',
      frames: 4,
      color: '#38bdf8',
      rgb: '56,189,248',
      glow: 'rgba(56, 189, 248, 0.56)',
      scale: 396,
    },
    {
      id: 'treant',
      name: 'Ảnh Ma Cổ Thụ',
      subtitle: 'Cổ Thần Rừng U Minh',
      skillName: 'U MINH ĐỊA CHẤN',
      baseHp: 25000,
      image: 'assets/boss-treant-sheet.png',
      frames: 4,
      color: '#2dd4bf',
      rgb: '45,212,191',
      glow: 'rgba(45, 212, 191, 0.54)',
      scale: 416,
    },
    {
      id: 'dragon',
      name: 'Hắc Long Hủy Diệt',
      subtitle: 'Chúa Tể Hắc Diệm',
      skillName: 'HẮC LONG HỦY DIỆT CHƯỞNG',
      baseHp: 50000,
      image: 'assets/boss-dragon-sheet.png',
      frames: 4,
      color: '#ef4444',
      rgb: '239,68,68',
      glow: 'rgba(239, 68, 68, 0.62)',
      scale: 428,
    },
    {
      id: 'apex',
      name: 'Ma Thần Vô Cực',
      subtitle: 'Chúa Tể Tinh Tú Vĩnh Hằng',
      skillName: 'VÔ CỰC THIÊN PHẠT',
      baseHp: 80000,
      image: 'assets/boss-apex-sheet.png',
      frames: 4,
      color: '#f5c451',
      rgb: '245,196,81',
      glow: 'rgba(245, 196, 81, 0.68)',
      scale: 438,
      ascended: false,
    },
  ];

  // ---------- Cấu hình 3 Pha Boss (Pha 1: 100-50%, Pha 2: <50% Thức Tỉnh, Pha 3: <25% Cuồng Nộ Hủy Diệt) ----------
  const BOSS_PHASES = {
    1: {
      tier: 1,
      key: 'PHASE_1',
      label: 'PHA 1 · ĐANG GIAO CHIẾN',
      shortLabel: 'PHA 1',
      pattern: 'cone',
      patternName: 'CHƯỞNG LỰC ĐƠN TUYẾN',
      scaleMul: 1,
      breatheMs: 520,
      bobAmp: 5,
      attackIntervalMs: BOSS_ATTACK_INTERVAL_MS,
      chargeMs: BOSS_CHARGE_MS,
      blastMs: BOSS_BLAST_MS,
      orbCount: 3,
      retaliateBurstPct: 0.14,
      critBonus: 0,
    },
    2: {
      tier: 2,
      key: 'PHASE_2',
      label: 'PHA 2 · THỨC TỈNH (<50%)',
      shortLabel: 'PHA 2 · THỨC TỈNH',
      pattern: 'twin_sweep',
      patternName: 'CHƯỞNG LỰC SONG TUYẾN',
      scaleMul: 1.06,
      breatheMs: 360,
      bobAmp: 7,
      attackIntervalMs: 13500,
      chargeMs: 800,
      blastMs: 1200,
      orbCount: 5,
      retaliateBurstPct: 0.12,
      critBonus: 0.1,
    },
    3: {
      tier: 3,
      key: 'PHASE_3',
      label: 'PHA 3 · CUỒNG NỘ (<25%)',
      shortLabel: 'PHA 3 · CUỒNG NỘ',
      pattern: 'apocalypse_barrage',
      patternName: 'LIÊN HOÀN HỦY DIỆT',
      scaleMul: 1.12,
      breatheMs: 210,
      bobAmp: 10,
      attackIntervalMs: 9500,
      chargeMs: 650,
      blastMs: 1320,
      orbCount: 7,
      retaliateBurstPct: 0.1,
      critBonus: 0.2,
    },
  };

  // ---------- Hệ thống Hàng Đợi Kỹ Năng Boss (Skill Queue) tăng tính chiến thuật & đa dạng phản công ----------
  const BOSS_SKILLS = {
    cone_crush: {
      id: 'cone_crush',
      icon: '💥',
      name: 'CHƯỞNG LỰC XUNG KÍCH',
      shortName: 'Xung Kích',
      pattern: 'cone',
      chargeMul: 1.0,
      blastMul: 1.0,
      orbDelta: 0,
      boltBonus: 0,
      shakeBonus: 0,
      sfx: 'bossBlast',
      useBossSignature: false,
    },
    twin_sweep: {
      id: 'twin_sweep',
      icon: '⚡',
      name: 'SONG TUYẾN QUÉT CÁNH',
      shortName: 'Song Tuyến',
      pattern: 'twin_sweep',
      chargeMul: 0.92,
      blastMul: 1.04,
      orbDelta: 1,
      boltBonus: 1,
      shakeBonus: 2,
      sfx: 'bossBlast',
      useBossSignature: false,
    },
    thunder_rain: {
      id: 'thunder_rain',
      icon: '🌩️',
      name: 'LÔI ĐÌNH THIÊN GIÁNG',
      shortName: 'Thiên Lôi',
      pattern: 'thunder_rain',
      chargeMul: 0.85,
      blastMul: 0.96,
      orbDelta: 2,
      boltBonus: 2,
      shakeBonus: 3,
      sfx: 'thunder',
      color: '#38bdf8',
      rgb: '56,189,248',
      useBossSignature: false,
    },
    shock_ring: {
      id: 'shock_ring',
      icon: '🌀',
      name: 'ĐỊA CHẤN VÒNG XOÁY',
      shortName: 'Địa Chấn',
      pattern: 'shock_ring',
      chargeMul: 1.04,
      blastMul: 1.1,
      orbDelta: 2,
      boltBonus: 1,
      shakeBonus: 4,
      sfx: 'bossBlast',
      useBossSignature: false,
    },
    cross_beam: {
      id: 'cross_beam',
      icon: '⚔️',
      name: 'THẬP TỰ HỦY DIỆT',
      shortName: 'Thập Tự',
      pattern: 'cross_beam',
      chargeMul: 0.9,
      blastMul: 1.06,
      orbDelta: 2,
      boltBonus: 1,
      shakeBonus: 3,
      sfx: 'bossBlast',
      useBossSignature: false,
    },
    apocalypse_barrage: {
      id: 'apocalypse_barrage',
      icon: '🔥',
      name: 'LIÊN HOÀN TUYỆT DIỆT',
      shortName: 'Tuyệt Diệt',
      pattern: 'apocalypse_barrage',
      chargeMul: 1.08,
      blastMul: 1.16,
      orbDelta: 3,
      boltBonus: 2,
      shakeBonus: 5,
      sfx: 'bossBlast',
      useBossSignature: true,
    },
  };

  // Chuỗi luân phiên chiêu thức chiến thuật theo từng Boss & từng Pha chiến đấu
  const BOSS_PHASE_ROTATIONS = {
    1: {
      default: ['cone_crush', 'shock_ring', 'twin_sweep'],
      golem: ['cone_crush', 'shock_ring', 'twin_sweep'],
      wolf: ['thunder_rain', 'twin_sweep', 'cone_crush'],
      treant: ['shock_ring', 'cone_crush', 'twin_sweep'],
      dragon: ['cone_crush', 'cross_beam', 'shock_ring'],
      apex: ['cross_beam', 'thunder_rain', 'shock_ring'],
    },
    2: {
      default: ['twin_sweep', 'thunder_rain', 'cross_beam', 'shock_ring'],
      golem: ['shock_ring', 'twin_sweep', 'cross_beam', 'thunder_rain'],
      wolf: ['thunder_rain', 'cross_beam', 'twin_sweep', 'shock_ring'],
      treant: ['shock_ring', 'cross_beam', 'thunder_rain', 'twin_sweep'],
      dragon: ['cross_beam', 'twin_sweep', 'thunder_rain', 'apocalypse_barrage'],
      apex: ['cross_beam', 'thunder_rain', 'apocalypse_barrage', 'shock_ring'],
    },
    3: {
      default: ['apocalypse_barrage', 'cross_beam', 'thunder_rain', 'shock_ring'],
      golem: ['apocalypse_barrage', 'shock_ring', 'cross_beam', 'thunder_rain'],
      wolf: ['thunder_rain', 'apocalypse_barrage', 'cross_beam', 'twin_sweep'],
      treant: ['shock_ring', 'apocalypse_barrage', 'thunder_rain', 'cross_beam'],
      dragon: ['apocalypse_barrage', 'cross_beam', 'thunder_rain', 'shock_ring'],
      apex: ['apocalypse_barrage', 'thunder_rain', 'cross_beam', 'shock_ring'],
    },
    berserk: ['apocalypse_barrage', 'thunder_rain', 'cross_beam', 'shock_ring'],
  };

  const BOSS_SKILL_QUEUE_MIN = 4;
  const BOSS_SKILL_QUEUE_MAX = 6;
  const THUNDER_RAIN_COLS = [190, 420, 660, 890];

  function phaseTierForRatio(ratio) {
    if (ratio < 0.25) return 3;
    if (ratio < 0.5) return 2;
    return 1;
  }

  function isBossCombatPhase(phase = boss.phase) {
    return phase === 'PHASE_1' || phase === 'PHASE_2' || phase === 'PHASE_3';
  }

  function isBossEndedPhase(phase = boss.phase) {
    return phase === 'BOSS_DEFEATED' || phase === 'BOSS_ESCAPED';
  }

  function stageTimeLimitMs() {
    return clamp(Number(settings.stageTimeLimitSec) || 180, 30, 900) * 1000;
  }

  function isBossBerserkRatio(ratio) {
    return ratio > 0 && ratio < BOSS_BERSERK_RATIO;
  }

  function currentBossPhase() {
    return BOSS_PHASES[boss.phaseTier] || BOSS_PHASES[1];
  }

  function currentBossEvolution(stage = boss.stage, tier = boss.phaseTier, isBerserk = boss.berserk) {
    const idx = Math.min(Math.max(0, stage - 1), BOSSES.length - 1);
    const bossId = BOSSES[idx]?.id || 'golem';
    return Evo.computeBossEvolution(stage, tier, isBerserk, bossId);
  }

  function currentBossCombatStats() {
    const base = currentBossPhase();
    const evo = currentBossEvolution();
    const cdMul = evo.skillCdMul || 1;
    if (!boss.berserk) {
      return {
        ...base,
        attackIntervalMs: Math.max(5800, Math.round(base.attackIntervalMs * cdMul)),
        orbCount: base.orbCount + (evo.orbBonus || 0),
        retaliateCooldownMs: boss.phaseTier >= 3 ? 4500 : Math.round(BOSS_ATTACK_COOLDOWN_MS * cdMul),
      };
    }
    return {
      ...base,
      scaleMul: base.scaleMul * 1.05,
      breatheMs: 210,
      bobAmp: 12,
      attackIntervalMs: Math.max(3400, Math.round(base.attackIntervalMs * BOSS_BERSERK_INTERVAL_MUL * cdMul)),
      chargeMs: Math.max(420, Math.round(base.chargeMs * BOSS_BERSERK_CHARGE_MUL)),
      blastMs: Math.max(980, Math.round(base.blastMs * 0.88)),
      orbCount: base.orbCount + 2 + (evo.orbBonus || 0),
      retaliateBurstPct: 0.06,
      retaliateCooldownMs: BOSS_BERSERK_RETALIATE_CD_MS,
      critBonus: base.critBonus + 0.08,
    };
  }

  // Tạo chuỗi CSS filter cho sprite Boss (kết hợp sắc độ tiến hóa theo Level + trạng thái Pha / Berserk)
  // Giữ chuỗi ổn định theo trạng thái để cache sprite đã lọc sẵn (offscreen), tránh chạy filter CPU mỗi khung hình
  function getBossSpriteCssFilter(def, tier, isBerserk, evo = null) {
    if (isBerserk) {
      return 'sepia(0.92) hue-rotate(-52deg) saturate(4.2) contrast(1.28) brightness(1.08)';
    }
    const evoFilter = evo && evo.spriteFilter && evo.spriteFilter !== 'none' ? evo.spriteFilter : '';
    if (tier >= 3) {
      const base = def.ascended
        ? 'hue-rotate(-10deg) saturate(1.75) contrast(1.22) brightness(1.1)'
        : 'hue-rotate(-16deg) saturate(1.65) contrast(1.2) brightness(1.06)';
      return evoFilter ? `${base} brightness(1.04)` : base;
    }
    if (tier === 2) {
      return evoFilter || (def.ascended
        ? 'hue-rotate(12deg) saturate(1.5) contrast(1.12) brightness(1.1)'
        : 'saturate(1.38) contrast(1.12) brightness(1.06)');
    }
    if (evoFilter) return evoFilter;
    return def.ascended ? 'hue-rotate(18deg) saturate(1.35) brightness(1.08)' : 'none';
  }

  // ---------- Trạng thái game ----------
  let settings = { bossHpScale: 100, stageTimeLimitSec: 180, showDamageNumbers: true, synthSfx: true, sfxVolume: 60 };
  let bossCanvas = null;
  let bctx = null;
  let startedAt = Date.now();
  let lastSessionTotals = 0;

  const boss = {
    stage: 1,
    hp: 5000,
    displayHp: 5000,
    maxHp: 5000,
    phaseTier: 1, // 1 (>=50%), 2 (<50%), 3 (<25%)
    phase: 'PHASE_1', // PHASE_1 | PHASE_2 | PHASE_3 | BOSS_DEFEATED | BOSS_ESCAPED | NEXT_BOSS_ENTRANCE
    berserk: false,   // true khi HP < 10% (trạng thái Berserk Cuồng nộ)
    spriteFilter: 'none',
    phaseUntil: 0,
    hitFlash: 0,
    recoilY: 0,
    staggerUntil: 0,
    heavyHitPulse: 0,
    heavyHitRgb: '251,146,60',
    animState: 'idle',      // idle | charge | attack | damage
    damageUntil: 0,         // thời điểm kết thúc hoạt ảnh trúng đòn (frame 3)
    damageStartedAt: 0,
    damageDir: 1,           // hướng nghiêng khi bị giật lùi (-1 | 1)
    attackPoseUntil: 0,     // giữ tư thế tung chiêu (frame 2)
    headY: 380,
    lastHitAt: performance.now(),
    regenerating: false,
    lastRegenTickAt: 0,
    regenCarry: 0,
    rageModeUntil: 0,
    lastHitBy: '',
    bossKills: 0,
    entranceK: 1,
    attackState: 'IDLE', // IDLE | CHARGING | RELEASING
    attackStartedAt: 0,
    attackReason: 'timer', // timer | retaliate | phase_shift
    activeChargeMs: BOSS_CHARGE_MS,
    activeBlastMs: BOSS_BLAST_MS,
    skillQueue: [],        // hàng đợi kỹ năng FIFO (id trong BOSS_SKILLS)
    rotationCursor: 0,     // con trỏ chu kỳ chiêu thức của Pha hiện tại
    currentSkill: null,    // kỹ năng đang tụ / đang tung
    lastSkillId: '',       // kỹ năng vừa dùng để tránh lặp vô vị ở ranh giới chu kỳ
    nextAttackAt: performance.now() + BOSS_ATTACK_INTERVAL_MS,
    lastAttackAt: -1e9,
    lastAuraEmitAt: 0,
    nextSpecialAt: performance.now() + 14000, // Lịch kích hoạt kỹ năng đặc biệt ngẫu nhiên định kỳ
    lastSpecialId: '',
    shieldHp: 0,
    shieldMaxHp: 0,
    shieldUntil: 0,
    shieldStartedAt: 0,
    evoRank: 0,             // Bậc tiến hóa đang hoạt động (0..3)
    visualScaleMul: 0.78,   // Hệ số kích thước hiển thị (nội suy mượt khi Boss lớn lên theo level)
    visualFeetOffsetY: 0,   // Độ tiến chân xuống bậc đá theo kích thước Boss (chiều sâu 2.5D)
    renderedSize: 315,      // Kích thước hiển thị thực tế (px) phục vụ hiệu ứng & kiểm thử
    renderedFeetY: BOSS_FEET_Y,
    evoBurstUntil: 0,       // Thời điểm kết thúc hào quang biến hình tiến hóa
    evoBurstStartedAt: 0,
    evoBurstColor: '#f5c451',
    evoBurstRgb: '245,196,81',
    specialCastId: '',       // Kỹ năng đặc biệt vừa kích hoạt để phát hào quang báo hiệu
    specialCastStartedAt: 0,
    specialCastUntil: 0,
    specialCastColor: '#fde047',
    specialCastRgb: '253,224,71',
    specialCastCoreRgb: '255,250,210',
    stageStartedAt: performance.now(),
    stageDeadlineAt: performance.now() + 180000,
    lastCountdownWarnSec: 999,
    resultOutcome: '',       // '' | 'win' | 'lose'
    resultStartedAt: 0,
  };

  // Mảng giới hạn kích thước cho Lính nhỏ triệu hồi, Vùng sát thương diện rộng & Ma Trận Pháo Quang (tiến hóa)
  const bossMinions = [];
  const hazardZones = [];
  const orbitalBeams = [];
  const MAX_ORBITAL_BEAMS = 5;
  let minionSeq = 0;

  const MINION_THEMES = {
    golem: { name: 'Tiểu Ma Nham', shape: 'imp', color: '#fb923c', rgb: '251,146,60' },
    wolf: { name: 'Băng Hồn Lang', shape: 'hound', color: '#38bdf8', rgb: '56,189,248' },
    treant: { name: 'Đèn Hồn Cổ Thụ', shape: 'lantern', color: '#2dd4bf', rgb: '45,212,191' },
    dragon: { name: 'Hắc Long Con', shape: 'drake', color: '#f87171', rgb: '248,113,113' },
    apex: { name: 'Thánh Kiếm Hộ Vệ', shape: 'sentinel', color: '#facc15', rgb: '250,204,21' },
  };

  function nextSpecialDelayMs() {
    const evo = currentBossEvolution();
    const tierMul = boss.berserk ? 0.62 : boss.phaseTier >= 3 ? 0.74 : boss.phaseTier === 2 ? 0.86 : 1;
    const raw = BOSS_SPECIAL_MIN_MS + Math.random() * (BOSS_SPECIAL_MAX_MS - BOSS_SPECIAL_MIN_MS);
    return Math.max(8500, Math.round(raw * tierMul * (evo.specialCdMul || 1)));
  }

  function clearBossSpecialEntities() {
    bossMinions.length = 0;
    hazardZones.length = 0;
    orbitalBeams.length = 0;
    boss.shieldHp = 0;
    boss.shieldMaxHp = 0;
    boss.shieldUntil = 0;
    boss.shieldStartedAt = 0;
    boss.specialCastUntil = 0;
    boss.specialCastStartedAt = 0;
    boss.specialCastId = '';
  }

  function getBossSkillRotation(bossId, tier, isBerserk) {
    if (isBerserk) return BOSS_PHASE_ROTATIONS.berserk;
    const byPhase = BOSS_PHASE_ROTATIONS[tier] || BOSS_PHASE_ROTATIONS[1];
    return byPhase[bossId] || byPhase.default;
  }

  function resolveBossSkill(skillId, def = currentBossDef()) {
    const base = BOSS_SKILLS[skillId] || BOSS_SKILLS.cone_crush;
    const tier = boss.phaseTier;
    const isBerserk = boss.berserk;
    const evo = currentBossEvolution();
    const defaultColor = isBerserk ? '#ff1e1e' : tier >= 3 ? '#ef4444' : tier === 2 ? '#f59e0b' : def.color;
    const defaultRgb = isBerserk ? '255,30,30' : tier >= 3 ? '239,68,68' : tier === 2 ? '245,158,11' : def.rgb;
    const useOverride = !isBerserk && base.color && base.rgb;
    const sigName = evo.signatureSkill || def?.skillName || base.name;
    return {
      ...base,
      displayName: base.useBossSignature ? sigName : base.name,
      color: useOverride ? base.color : defaultColor,
      rgb: useOverride ? base.rgb : defaultRgb,
    };
  }

  function refillBossSkillQueue(minSize = BOSS_SKILL_QUEUE_MIN, bossId = currentBossDef().id, tier = boss.phaseTier, isBerserk = boss.berserk) {
    const rotation = getBossSkillRotation(bossId, tier, isBerserk);
    if (!rotation || rotation.length === 0) return;
    let guard = 0;
    while (boss.skillQueue.length < minSize && guard < 16) {
      guard += 1;
      const nextId = rotation[boss.rotationCursor % rotation.length];
      boss.rotationCursor = (boss.rotationCursor + 1) % rotation.length;
      const tailId = boss.skillQueue.length > 0 ? boss.skillQueue[boss.skillQueue.length - 1] : boss.lastSkillId;
      // Tránh xếp 2 chiêu giống hệt nhau liền kề khi xoay vòng
      if (rotation.length > 1 && nextId === tailId && guard < rotation.length + 2) continue;
      boss.skillQueue.push(nextId);
    }
  }

  function resetBossSkillQueue(tier = boss.phaseTier, isBerserk = boss.berserk, bossId = currentBossDef().id) {
    boss.skillQueue.length = 0;
    boss.rotationCursor = 0;
    refillBossSkillQueue(BOSS_SKILL_QUEUE_MIN, bossId, tier, isBerserk);
  }

  function enqueuePriorityBossSkill(skillId) {
    if (!BOSS_SKILLS[skillId]) return;
    // Nếu chiêu ưu tiên đã ở đầu hàng đợi thì không chèn trùng
    if (boss.skillQueue[0] === skillId) return;
    boss.skillQueue.unshift(skillId);
    if (boss.skillQueue.length > BOSS_SKILL_QUEUE_MAX) {
      boss.skillQueue.length = BOSS_SKILL_QUEUE_MAX;
    }
  }

  function peekNextBossSkill(def = currentBossDef()) {
    if (boss.skillQueue.length === 0) {
      refillBossSkillQueue(BOSS_SKILL_QUEUE_MIN, def.id, boss.phaseTier, boss.berserk);
    }
    return resolveBossSkill(boss.skillQueue[0] || 'cone_crush', def);
  }

  function dequeueNextBossSkill(def = currentBossDef()) {
    if (boss.skillQueue.length === 0) {
      refillBossSkillQueue(BOSS_SKILL_QUEUE_MIN, def.id, boss.phaseTier, boss.berserk);
    }
    const nextId = boss.skillQueue.shift() || 'cone_crush';
    boss.lastSkillId = nextId;
    refillBossSkillQueue(BOSS_SKILL_QUEUE_MIN, def.id, boss.phaseTier, boss.berserk);
    return resolveBossSkill(nextId, def);
  }

  // Khởi tạo sẵn hàng đợi kỹ năng cho Boss ải 1 ngay lúc khởi chạy
  resetBossSkillQueue(1, false, BOSSES[0].id);

  const damageMap = new Map(); // userId -> { id, name, damage, hits, kills, mvps } (toàn phiên live)
  const roundDamageMap = new Map(); // userId -> { id, name, damage, hits, kills } (riêng ải Boss hiện tại)
  const interactionEvents = []; // cửa sổ trượt 5 giây đo tần suất tương tác (tối đa 160 mục)
  const viewerCombos = new Map(); // userId -> { name, count, lastAt } (tối đa 80 người gần nhất)
  const combo = {
    count: 0,
    maxCount: 0,
    tier: 0,
    mult: 1,
    label: 'KHỞI ĐỘNG',
    color: '#cbd5e1',
    rgb: '203,213,225',
    expiresAt: 0,
    lastAt: 0,
    lastUser: '',
    lastUserStreak: 0,
  };
  const bossDamageBursts = []; // cửa sổ trượt 3.5 giây đo sát thương dồn để Boss phản công

  // ---------- Hệ thống Object Pooling tái sử dụng đối tượng hiệu ứng hình ảnh (giảm GC & chống lag) ----------
  const BOSS_BLAST_MAX_ORBS = 12;
  const SCREEN_BOLT_SEGS = 12;
  const SCREEN_BOLT_MAX_BRANCHES = 3;
  const SCREEN_BOLT_BRANCH_PTS = 4;

  function createObjectPool({ create, reset, initialSize = 0, maxActive = Infinity }) {
    const active = [];
    const free = [];
    let created = 0;
    let reused = 0;

    for (let i = 0; i < initialSize; i++) {
      free.push(create());
      created += 1;
    }

    return {
      active,
      acquire(recycleOldest = true) {
        if (active.length >= maxActive) {
          if (!recycleOldest) return null;
          let oldestIdx = 0;
          let oldestBorn = active[0].born ?? 0;
          for (let i = 1; i < active.length; i++) {
            const b = active[i].born ?? 0;
            if (b < oldestBorn) {
              oldestBorn = b;
              oldestIdx = i;
            }
          }
          const recycled = active[oldestIdx];
          if (reset) reset(recycled);
          reused += 1;
          return recycled;
        }
        let item;
        if (free.length > 0) {
          item = free.pop();
          reused += 1;
        } else {
          item = create();
          created += 1;
        }
        active.push(item);
        return item;
      },
      releaseAt(index) {
        if (index < 0 || index >= active.length) return;
        const item = active[index];
        const lastIdx = active.length - 1;
        if (index !== lastIdx) active[index] = active[lastIdx];
        active.pop();
        if (reset) reset(item);
        free.push(item);
      },
      releaseAll() {
        while (active.length > 0) {
          const item = active.pop();
          if (reset) reset(item);
          free.push(item);
        }
      },
      stats() {
        return { active: active.length, free: free.length, created, reused, maxActive };
      },
    };
  }

  // Pool 1: Luồng chưởng lực Boss + các slot cầu năng lượng cấp phát sẵn
  const bossBlastPool = createObjectPool({
    initialSize: 3,
    maxActive: 2,
    create: () => {
      const orbs = new Array(BOSS_BLAST_MAX_ORBS);
      for (let i = 0; i < BOSS_BLAST_MAX_ORBS; i++) {
        orbs[i] = { tx: 0, ty: 0, delay: 0, burstDone: false };
      }
      return {
        born: 0,
        dur: 0,
        pattern: 'cone',
        phaseTier: 1,
        berserk: false,
        color: '#ef4444',
        rgb: '239,68,68',
        skillName: '',
        strong: false,
        orbCount: 0,
        orbs,
      };
    },
    reset: (bl) => {
      bl.born = 0;
      bl.dur = 0;
      bl.pattern = 'cone';
      bl.phaseTier = 1;
      bl.berserk = false;
      bl.skillName = '';
      bl.strong = false;
      for (let i = 0; i < bl.orbCount; i++) {
        bl.orbs[i].burstDone = false;
      }
      bl.orbCount = 0;
    },
  });

  // Pool 2: Tia sét rạch toàn màn hình & tia sét đánh xuống sân đấu (kèm điểm nổ điện trên sàn)
  const screenBoltPool = createObjectPool({
    initialSize: 6,
    maxActive: 8,
    create: () => {
      const pts = new Array(SCREEN_BOLT_SEGS + 1);
      for (let i = 0; i <= SCREEN_BOLT_SEGS; i++) pts[i] = { x: 0, y: 0 };
      const branches = new Array(SCREEN_BOLT_MAX_BRANCHES);
      for (let b = 0; b < SCREEN_BOLT_MAX_BRANCHES; b++) {
        const bPts = new Array(SCREEN_BOLT_BRANCH_PTS);
        for (let p = 0; p < SCREEN_BOLT_BRANCH_PTS; p++) bPts[p] = { x: 0, y: 0 };
        branches[b] = bPts;
      }
      return {
        born: 0,
        dur: 0,
        rgb: '125,211,252',
        ptCount: 0,
        branchCount: 0,
        hasImpact: false,
        impactX: 0,
        impactY: 0,
        impactR: 96,
        pts,
        branches,
      };
    },
    reset: (sb) => {
      sb.born = 0;
      sb.dur = 0;
      sb.ptCount = 0;
      sb.branchCount = 0;
      sb.hasImpact = false;
      sb.impactX = 0;
      sb.impactY = 0;
      sb.impactR = 96;
    },
  });

  // Pool 3: Đòn đánh bay từ người xem về phía Boss (tối đa 28 đòn đồng thời)
  const projectilePool = createObjectPool({
    initialSize: 28,
    maxActive: 28,
    create: () => ({
      kind: 'slash',
      fxKind: 'slash',
      fxSource: '',
      sx: 0,
      sy: 0,
      tx: 0,
      ty: 0,
      arc: 0,
      born: 0,
      dur: 460,
      color: '#f5c451',
      user: null,
      dmg: 0,
      heavy: false,
      forceCrit: false,
      critChance: undefined,
      comboMult: 1,
      giftCoins: 0,
    }),
    reset: (pr) => {
      pr.kind = 'slash';
      pr.fxKind = 'slash';
      pr.fxSource = '';
      pr.user = null;
      pr.dmg = 0;
      pr.heavy = false;
      pr.forceCrit = false;
      pr.critChance = undefined;
      pr.comboMult = 1;
      pr.giftCoins = 0;
      pr.born = 0;
    },
  });

  // Pool 4: Vòng sóng xung kích / vụ nổ / vết chém tại Boss (tối đa 22 đồng thời)
  const impactPool = createObjectPool({
    initialSize: 22,
    maxActive: 22,
    create: () => ({ type: 'slash', x: 0, y: 0, color: '#ffffff', born: 0, life: 340 }),
    reset: (im) => {
      im.type = 'slash';
      im.born = 0;
      im.life = 340;
    },
  });

  // Pool 5: Con số sát thương & hồi máu nổi trên Boss (tối đa 14 đồng thời)
  const dmgPopupPool = createObjectPool({
    initialSize: 16,
    maxActive: 14,
    create: () => ({ x: 0, y: 0, text: '', color: '#ffffff', size: 28, born: 0, life: 880 }),
    reset: (pop) => {
      pop.text = '';
      pop.born = 0;
      pop.life = 880;
    },
  });

  const bossBlasts = bossBlastPool.active;
  const screenBolts = screenBoltPool.active;
  const projectiles = projectilePool.active;
  const impacts = impactPool.active;
  const dmgPopups = dmgPopupPool.active;

  function bossDefForStage(stage) {
    const safeStage = Math.max(1, Math.floor(Number(stage) || 1));
    const idx = Math.min(safeStage - 1, BOSSES.length - 1);
    const base = BOSSES[idx];
    const extraCycles = Math.max(0, safeStage - BOSSES.length);
    const maxHp = Evo.calcEvolvedBossMaxHp(base.baseHp, safeStage, settings.bossHpScale, BOSSES.length);
    const evo = Evo.computeBossEvolution(safeStage, 1, false, base.id);
    const name = extraCycles > 0 ? `${base.name} +${extraCycles}` : base.name;
    return { ...base, stage: safeStage, level: evo.level, evo, name, maxHp };
  }

  function currentBossDef() {
    return bossDefForStage(boss.stage);
  }

  let saveProgressTimer = null;
  function flushBossProgress() {
    saveProgressTimer = null;
    try {
      const topDmg = [...damageMap.values()].sort((a, b) => b.damage - a.damage).slice(0, 30);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        stage: boss.stage,
        hp: boss.hp,
        maxHp: boss.maxHp,
        bossKills: boss.bossKills,
        lastSessionTotals,
        topDmg,
      }));
    } catch {}
  }

  function saveBossProgress(immediate = false) {
    if (immediate) {
      if (saveProgressTimer) { clearTimeout(saveProgressTimer); saveProgressTimer = null; }
      flushBossProgress();
      return;
    }
    if (saveProgressTimer) return;
    saveProgressTimer = setTimeout(flushBossProgress, 2000);
  }

  function spawnImpact(type, x, y, color, born, life) {
    const im = impactPool.acquire(true);
    im.type = type;
    im.x = x;
    im.y = y;
    im.color = color;
    im.born = born;
    im.life = life;
    return im;
  }

  function spawnDmgPopup(x, y, text, color, size, born, life) {
    const pop = dmgPopupPool.acquire(true);
    pop.x = x;
    pop.y = y;
    pop.text = text;
    pop.color = color;
    pop.size = size;
    pop.born = born;
    pop.life = life;
    return pop;
  }

  function loadBossProgress() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || !raw.stage) return;
      boss.stage = Math.max(1, Number(raw.stage) || 1);
      const def = currentBossDef();
      boss.maxHp = Math.max(100, Number(raw.maxHp) || def.maxHp);
      boss.hp = clamp(Number(raw.hp ?? boss.maxHp), 1, boss.maxHp);
      boss.displayHp = boss.hp;
      boss.headY = 340;
      boss.bossKills = Number(raw.bossKills) || 0;
      boss.phaseTier = phaseTierForRatio(boss.hp / boss.maxHp);
      boss.phase = BOSS_PHASES[boss.phaseTier].key;
      boss.berserk = isBossBerserkRatio(boss.hp / boss.maxHp);
      const loadedEvo = currentBossEvolution();
      boss.evoRank = loadedEvo.effectiveRank;
      boss.visualScaleMul = loadedEvo.scaleMul || 0.78;
      boss.visualFeetOffsetY = loadedEvo.feetOffsetY || 0;
      boss.lastHitAt = performance.now();
      boss.stageStartedAt = boss.lastHitAt;
      boss.stageDeadlineAt = boss.lastHitAt + stageTimeLimitMs();
      boss.lastCountdownWarnSec = 999;
      boss.resultOutcome = '';
      boss.regenerating = false;
      boss.regenCarry = 0;
      boss.currentSkill = null;
      boss.lastSkillId = '';
      resetBossSkillQueue(boss.phaseTier, boss.berserk, def.id);
      lastSessionTotals = Number(raw.lastSessionTotals) || 0;
      if (Array.isArray(raw.topDmg)) {
        for (const d of raw.topDmg) {
          if (d?.id) {
            damageMap.set(d.id, {
              giftCoins: 0,
              clutchDamage: 0,
              maxGiftCombo: 0,
              ...d,
            });
          }
        }
      }
    } catch {}
  }

  function triggerBossEvolutionBurst(evo, nowT = performance.now(), announce = true) {
    const def = currentBossDef();
    boss.evoRank = evo.effectiveRank;
    boss.evoBurstStartedAt = nowT;
    boss.evoBurstUntil = nowT + 1700;
    boss.evoBurstColor = evo.accentColor || evo.rimColor || def.color;
    boss.evoBurstRgb = evo.accentRgb || evo.rimRgb || def.rgb;
    const fxY = BOSS_TARGET_Y + (boss.visualFeetOffsetY || 0) * 0.45;
    const fxFeetY = BOSS_FEET_Y + (boss.visualFeetOffsetY || 0);
    playSynth('evo');
    if (K.fx) {
      K.fx.shake({ intensity: 11 + evo.effectiveRank * 3, duration: 480 });
      K.fx.flash({ color: boss.evoBurstRgb, strength: 0.28 + evo.effectiveRank * 0.04, duration: 360 });
      if (K.fx.count < 360) {
        K.fx.halo(BOSS_X, fxY, { radius: 245 + evo.effectiveRank * 26, color: boss.evoBurstRgb, duration: 1150, layer: 'bossFx' });
        K.fx.rays({ x: BOSS_X, y: fxY - 24, color: boss.evoBurstRgb, count: 10 + evo.effectiveRank * 2, duration: 1300 });
        K.fx.emit('star', { x: BOSS_X, y: fxY, count: 16 + evo.effectiveRank * 4, spread: 130, color: boss.evoBurstRgb, strong: true, layer: 'bossFx' });
      }
    }
    spawnImpact('summon', BOSS_X, fxFeetY, boss.evoBurstColor, nowT, 1200);
    const scaleTag = evo.growthPct > 100 ? ` · ×${(evo.growthPct / 100).toFixed(2)}` : '';
    if (settings.showDamageNumbers !== false) {
      spawnDmgPopup(BOSS_X, fxY - 115, `✦ TIẾN HÓA ${evo.badge} · ${evo.formName.toUpperCase()}${scaleTag}`, boss.evoBurstColor, 34, nowT, 1450);
    }
    if (announce) {
      K.hud.toast(`✦ ${def.name.toUpperCase()} TIẾN HÓA ${evo.badge} · ${evo.formName.toUpperCase()}${scaleTag} (${evo.tier.unlockLabel})!`, 4000);
    }
  }

  function spawnStage(stage, announce = true) {
    clearVictoryTimers();
    clearLightningTimers();
    clearHeavyFxTimers();
    boss.stage = stage;
    const def = currentBossDef();
    const evo = currentBossEvolution(stage, 1, false);
    boss.maxHp = def.maxHp;
    boss.hp = def.maxHp;
    boss.displayHp = def.maxHp;
    boss.phaseTier = 1;
    boss.phase = 'NEXT_BOSS_ENTRANCE';
    boss.berserk = false;
    boss.evoRank = evo.effectiveRank;
    boss.visualScaleMul = Math.max(0.72, (evo.scaleMul || 0.78) * 0.86);
    boss.visualFeetOffsetY = evo.feetOffsetY || 0;
    boss.spriteFilter = 'none';
    const nowT = performance.now();
    roundDamageMap.clear();
    boss.stageStartedAt = nowT;
    boss.stageDeadlineAt = nowT + stageTimeLimitMs();
    boss.lastCountdownWarnSec = 999;
    boss.resultOutcome = '';
    boss.phaseUntil = nowT + 1400;
    boss.entranceK = 0;
    boss.hitFlash = 0;
    boss.recoilY = 0;
    boss.staggerUntil = 0;
    boss.heavyHitPulse = 0;
    boss.animState = 'idle';
    boss.damageUntil = 0;
    boss.damageStartedAt = 0;
    boss.attackPoseUntil = 0;
    boss.lastHitAt = nowT;
    boss.regenerating = false;
    boss.lastRegenTickAt = 0;
    boss.regenCarry = 0;
    boss.attackState = 'IDLE';
    boss.attackStartedAt = 0;
    boss.currentSkill = null;
    boss.lastSkillId = '';
    boss.activeChargeMs = BOSS_PHASES[1].chargeMs;
    boss.activeBlastMs = BOSS_PHASES[1].blastMs;
    resetBossSkillQueue(1, false, def.id);
    boss.nextAttackAt = nowT + currentBossCombatStats().attackIntervalMs;
    bossDamageBursts.length = 0;
    bossBlastPool.releaseAll();
    screenBoltPool.releaseAll();
    clearBossSpecialEntities();
    boss.lastSpecialId = '';
    boss.nextSpecialAt = nowT + Math.round(13500 * (evo.specialCdMul || 1));
    boss.headY = 340;
    spawnImpact('summon', BOSS_X, BOSS_FEET_Y + (evo.feetOffsetY || 0), def.color, nowT, 1300);
    if (evo.effectiveRank >= 1 || evo.formStage >= 1) {
      triggerBossEvolutionBurst(evo, nowT, false);
    } else {
      boss.evoBurstUntil = 0;
      playSynth('roar');
    }
    if (announce) {
      const evoTag = evo.formStage >= 1 ? ` · ${evo.badge} ${evo.formName.toUpperCase()} (×${(evo.growthPct / 100).toFixed(2)})` : '';
      K.hud.toast(`ẢI ${stage} · LV.${evo.level}${evoTag} · ${def.name.toUpperCase()} XUẤT HIỆN!`, 3800);
    }
    syncBossHud(false, true);
    saveBossProgress(true);
  }

  // ---------- Tách khung hình & Cache sprite đã lọc màu cho Boss (hỗ trợ sprite sheet 4 frame: idle1, idle2, attack, damage) ----------
  const bossSprites = new Map(); // imageUrl -> { ready, frames, frameCanvases[], canvas, w, h, failed, variants: Map }
  const orbSprites = new Map();  // rgb -> 64x64 offscreen glow canvas

  function getFilteredBossSprite(sp, def, tier, isBerserk, frameIdx = 0, evo = null) {
    const framesList = sp?.frameCanvases;
    const baseCanvas = (framesList && framesList.length)
      ? framesList[clamp(frameIdx, 0, framesList.length - 1)]
      : sp?.canvas;
    if (!baseCanvas) return null;
    const filter = getBossSpriteCssFilter(def, tier, isBerserk, evo);
    if (!filter || filter === 'none') return baseCanvas;
    if (!sp.variants) sp.variants = new Map();
    const cacheKey = `${filter}|${frameIdx}`;
    let cached = sp.variants.get(cacheKey);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = baseCanvas.width;
    c.height = baseCanvas.height;
    const g = c.getContext('2d');
    if (g) {
      g.filter = filter;
      g.drawImage(baseCanvas, 0, 0);
      g.filter = 'none';
    }
    if (sp.variants.size >= 36) sp.variants.clear();
    sp.variants.set(cacheKey, c);
    return c;
  }

  // Tạo & cache khung hình ánh quang tiến hóa bám theo silhouette Boss (màu sắc biến đổi theo cấp độ tiến hóa)
  function getEvolvedBossRimFrame(sp, evo, frameIdx = 0) {
    if (!evo || !evo.rimRgb || (evo.rimAlpha || 0) <= 0) return null;
    const framesList = sp?.frameCanvases;
    const baseCanvas = (framesList && framesList.length)
      ? framesList[clamp(frameIdx, 0, framesList.length - 1)]
      : sp?.canvas;
    if (!baseCanvas) return null;
    if (!sp.evoRimFrames) sp.evoRimFrames = new Map();
    const cacheKey = `${evo.formStage}|${evo.rimRgb}|${frameIdx}`;
    let cached = sp.evoRimFrames.get(cacheKey);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = baseCanvas.width;
    c.height = baseCanvas.height;
    const g = c.getContext('2d');
    if (g) {
      g.drawImage(baseCanvas, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      const grad = g.createLinearGradient(0, 0, 0, c.height);
      grad.addColorStop(0, `rgba(255, 250, 220, 0.92)`);
      grad.addColorStop(0.32, `rgba(${evo.rimRgb}, 0.85)`);
      grad.addColorStop(0.72, `rgba(${evo.rimRgb}, 0.42)`);
      grad.addColorStop(1, `rgba(${evo.rimRgb}, 0.14)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-over';
    }
    if (sp.evoRimFrames.size >= 24) sp.evoRimFrames.clear();
    sp.evoRimFrames.set(cacheKey, c);
    return c;
  }

  // Tạo & cache khung hình phủ sắc đỏ rực (dùng source-atop theo đúng silhouette từng frame Boss)
  // giúp mọi Boss (kể cả Sói Băng xanh / Cổ Thụ lục) đều đỏ rực tự nhiên khi cạn máu mà không tốn CPU lọc mỗi frame
  function getCrimsonBossFrame(sp, frameIdx = 0) {
    const framesList = sp?.frameCanvases;
    const baseCanvas = (framesList && framesList.length)
      ? framesList[clamp(frameIdx, 0, framesList.length - 1)]
      : sp?.canvas;
    if (!baseCanvas) return null;
    if (!sp.crimsonFrames) sp.crimsonFrames = new Map();
    let cached = sp.crimsonFrames.get(frameIdx);
    if (cached) return cached;
    const c = document.createElement('canvas');
    c.width = baseCanvas.width;
    c.height = baseCanvas.height;
    const g = c.getContext('2d');
    if (g) {
      g.drawImage(baseCanvas, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      const grad = g.createLinearGradient(0, 0, 0, c.height);
      grad.addColorStop(0, '#ff4d2e');
      grad.addColorStop(0.55, '#ef1a1a');
      grad.addColorStop(1, '#990a14');
      g.fillStyle = grad;
      g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-over';
    }
    sp.crimsonFrames.set(frameIdx, c);
    return c;
  }

  function getOrbSprite(rgb) {
    const key = rgb || '255,140,60';
    let c = orbSprites.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    if (g) {
      const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.42, `rgba(${key}, 0.92)`);
      gr.addColorStop(1, `rgba(${key}, 0)`);
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    }
    if (orbSprites.size >= 16) orbSprites.clear();
    orbSprites.set(key, c);
    return c;
  }

  function stripBackground(img) {
    const maxDim = 440;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, w, h);

    let imgData;
    try {
      imgData = g.getImageData(0, 0, w, h);
    } catch {
      return c;
    }
    const d = imgData.data;

    // Lấy mẫu 4 góc để nhận diện nền trắng hay nền đen
    const sample = (x, y) => {
      const i = (y * w + x) * 4;
      return (d[i] + d[i + 1] + d[i + 2]) / 3;
    };
    const cornerAvg = (sample(2, 2) + sample(w - 3, 2) + sample(2, h - 3) + sample(w - 3, h - 3)) / 4;
    const isWhiteBg = cornerAvg > 195;
    const isBlackBg = cornerAvg < 45;
    if (!isWhiteBg && !isBlackBg) return c;

    const visited = new Uint8Array(w * h);
    const bgMask = new Uint8Array(w * h);
    const q = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isBgPixel = (idx) => {
      const i = idx * 4;
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      if (isWhiteBg) {
        const minC = Math.min(r, gr, b);
        const maxC = Math.max(r, gr, b);
        return minC > 218 && (maxC - minC) < 28;
      }
      const maxC = Math.max(r, gr, b);
      return maxC < 26;
    };

    const push = (x, y) => {
      const idx = y * w + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      if (isBgPixel(idx)) {
        bgMask[idx] = 1;
        q[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
    for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }

    while (head < tail) {
      const cur = q[head++];
      const cx = cur % w;
      const cy = (cur / w) | 0;
      if (cx > 0) push(cx - 1, cy);
      if (cx < w - 1) push(cx + 1, cy);
      if (cy > 0) push(cx, cy - 1);
      if (cy < h - 1) push(cx, cy + 1);
    }

    // Xóa nền ngoài và làm mềm viền 1px
    for (let i = 0; i < w * h; i++) {
      if (bgMask[i]) {
        d[i * 4 + 3] = 0;
        continue;
      }
      const x = i % w;
      const y = (i / w) | 0;
      let bgNeighbors = 0;
      if (x > 0 && bgMask[i - 1]) bgNeighbors++;
      if (x < w - 1 && bgMask[i + 1]) bgNeighbors++;
      if (y > 0 && bgMask[i - w]) bgNeighbors++;
      if (y < h - 1 && bgMask[i + w]) bgNeighbors++;
      if (bgNeighbors > 0) {
        const p = i * 4;
        const lum = (d[p] + d[p + 1] + d[p + 2]) / 3;
        if (isWhiteBg && lum > 175) {
          d[p + 3] = Math.round(d[p + 3] * clamp((245 - lum) / 70, 0.12, 0.85));
        } else if (isBlackBg && lum < 60) {
          d[p + 3] = Math.round(d[p + 3] * clamp(lum / 60, 0.15, 0.85));
        }
      }
    }

    g.putImageData(imgData, 0, 0);
    return c;
  }

  function sliceBossSheet(img, frameCount) {
    const count = Math.max(1, Number(frameCount) || 1);
    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const cellW = Math.max(1, Math.floor(iw / count));
    const maxDim = 540;
    const scale = Math.min(1, maxDim / Math.max(cellW, ih));
    const dw = Math.max(1, Math.round(cellW * scale));
    const dh = Math.max(1, Math.round(ih * scale));
    const frames = [];
    for (let i = 0; i < count; i++) {
      const c = document.createElement('canvas');
      c.width = dw;
      c.height = dh;
      const g = c.getContext('2d');
      if (g) {
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, i * cellW, 0, cellW, ih, 0, 0, dw, dh);
      }
      frames.push(c);
    }
    return { frames, w: dw, h: dh };
  }

  function ensureBossSprite(imagePath, delay = 0, frameCount = 1) {
    if (!imagePath) return null;
    const existing = bossSprites.get(imagePath);
    if (existing) return existing;
    const inferredFrames = frameCount > 1 ? frameCount : (/-sheet\.png(\?|$)/i.test(imagePath) ? 4 : 1);
    const entry = {
      ready: false,
      failed: false,
      retries: 0,
      frames: inferredFrames,
      frameCanvases: [],
      canvas: null,
      w: 0,
      h: 0,
      variants: new Map(),
    };
    bossSprites.set(imagePath, entry);
    const baseUrl = resolveAssetUrl(imagePath);
    const isPreCutPng = /\.png(\?|$)/i.test(imagePath);
    const loadOne = () => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (entry.frames > 1 && isPreCutPng) {
          const sliced = sliceBossSheet(img, entry.frames);
          entry.frameCanvases = sliced.frames;
          entry.canvas = sliced.frames[0] || null;
          entry.w = sliced.w;
          entry.h = sliced.h;
        } else if (isPreCutPng) {
          const sliced = sliceBossSheet(img, 1);
          entry.frameCanvases = sliced.frames;
          entry.canvas = sliced.frames[0] || null;
          entry.w = sliced.w;
          entry.h = sliced.h;
        } else {
          const processed = stripBackground(img);
          entry.frameCanvases = [processed];
          entry.canvas = processed;
          entry.w = processed.width;
          entry.h = processed.height;
        }
        entry.failed = false;
        entry.ready = Boolean(entry.canvas);
      };
      img.onerror = () => {
        if (entry.retries < 3) {
          entry.retries += 1;
          const waitMs = entry.retries === 1 ? 800 : entry.retries === 2 ? 2000 : 4000;
          setTimeout(loadOne, waitMs);
        } else {
          entry.failed = true;
        }
      };
      img.src = entry.retries > 0
        ? `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}r=${entry.retries}&t=${Date.now()}`
        : baseUrl;
    };
    if (delay <= 0) loadOne();
    else setTimeout(loadOne, delay);
    return entry;
  }

  function preloadBossSprites() {
    let idx = 0;
    for (const b of BOSSES) {
      if (bossSprites.has(b.image)) continue;
      const delay = idx === 0 ? 0 : idx * 220;
      idx += 1;
      ensureBossSprite(b.image, delay, b.frames || 1);
    }
  }

  // ---------- Bộ tổng hợp âm thanh chiến đấu Web Audio (có giới hạn chống ồn) ----------
  const sfxLast = new Map();
  let sfxBurst = [];

  function playSynth(kind, level = 1) {
    if (Live.muted || settings.synthSfx === false) return;
    if (K.audio?.has?.(kind)) { K.audio.sfx(kind); return; }
    const ctx = Live.audio?.();
    if (!ctx || ctx.state !== 'running') return;

    const nowMs = performance.now();
    const cd = { hit: 140, slash: 180, crit: 360, thunder: 650, meteor: 1400, buff: 600, chest: 700, combo: 420, giftCombo: 260, giftKing: 900, heal: 1200, victory: 2000, defeat: 2000, countdown: 550, roar: 1200, bossBlast: 1400 }[kind] ?? 220;
    if (nowMs - (sfxLast.get(kind) || -1e9) < cd) return;
    sfxBurst = sfxBurst.filter((t) => nowMs - t < 1500);
    if (sfxBurst.length >= (kind === 'victory' || kind === 'defeat' || kind === 'meteor' || kind === 'bossBlast' || kind === 'crit' || kind === 'giftKing' ? 6 : 4)) return;
    sfxLast.set(kind, nowMs);
    sfxBurst.push(nowMs);

    const vol = clamp((settings.sfxVolume ?? 60) / 100, 0, 1) * 0.24;
    if (vol <= 0.005) return;
    const t = ctx.currentTime;

    const tone = (type, f0, f1, dur, gainMul = 1, delay = 0) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t + delay);
      if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(24, f1), t + delay + dur);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(vol * gainMul, t + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    };

    if (kind === 'hit') {
      tone('triangle', 260, 95, 0.11, 0.7);
    } else if (kind === 'slash') {
      tone('sawtooth', 720, 180, 0.16, 0.75);
      tone('triangle', 480, 220, 0.12, 0.5, 0.04);
    } else if (kind === 'crit') {
      // Âm thanh đòn Chí Mạng đặc biệt: cú nổ trầm + tia chém kim loại sắc + hòa âm cao ngân vang
      tone('sine', 190, 44, 0.34, 1.15, 0);
      tone('sawtooth', 1680, 420, 0.16, 0.85, 0);
      tone('triangle', 1046.5, 1567.98, 0.24, 0.9, 0.04);
      tone('sine', 1318.5, 2093.0, 0.34, 0.82, 0.09);
    } else if (kind === 'thunder') {
      tone('sawtooth', 980, 140, 0.28, 0.9);
      tone('square', 190, 55, 0.36, 0.8, 0.05);
    } else if (kind === 'meteor') {
      tone('sawtooth', 320, 48, 0.55, 1.0);
      tone('triangle', 140, 38, 0.65, 1.0, 0.08);
      tone('sine', 560, 280, 0.32, 0.55, 0.14);
    } else if (kind === 'buff') {
      tone('triangle', 440, 660, 0.22, 0.65);
      tone('triangle', 660, 880, 0.25, 0.6, 0.08);
    } else if (kind === 'chest') {
      tone('sine', 523.25, 523.25, 0.16, 0.7, 0);
      tone('sine', 659.25, 659.25, 0.16, 0.7, 0.09);
      tone('sine', 783.99, 1046.5, 0.32, 0.85, 0.18);
    } else if (kind === 'roar') {
      tone('sawtooth', 145, 62, 0.52, 0.85);
      tone('triangle', 95, 42, 0.62, 0.8, 0.06);
    } else if (kind === 'bossBlast') {
      tone('sawtooth', 240, 42, 0.68, 1.05, 0);
      tone('square', 120, 34, 0.78, 0.9, 0.04);
      tone('triangle', 520, 110, 0.45, 0.7, 0.1);
    } else if (kind === 'combo') {
      const baseF = 440 + Math.min(5, combo.tier || 1) * 75;
      tone('triangle', baseF, baseF * 1.25, 0.14, 0.65, 0);
      tone('sine', baseF * 1.25, baseF * 1.5, 0.18, 0.72, 0.06);
    } else if (kind === 'heal') {
      tone('sine', 330, 440, 0.28, 0.55, 0);
      tone('triangle', 440, 659.25, 0.34, 0.5, 0.09);
    } else if (kind === 'evo') {
      tone('sawtooth', 160, 88, 0.48, 0.85, 0);
      [392, 493.88, 587.33, 783.99, 1046.5].forEach((f, i) => tone('triangle', f, f * 1.06, 0.34, 0.72, i * 0.075));
    } else if (kind === 'countdown') {
      // Nhịp đồng hồ đếm ngược kịch tính 5 giây cuối
      const leftSec = Math.max(0, Math.ceil((boss.stageDeadlineAt - performance.now()) / 1000));
      const freq = leftSec <= 3 ? 1174.66 : 880;
      tone('triangle', freq, freq * 0.96, 0.11, 0.75, 0);
      tone('sine', freq * 0.5, freq * 0.48, 0.14, 0.45, 0.01);
    } else if (kind === 'victory') {
      // Khúc khải hoàn đa tầng: trống trầm timpani + kèn đồng arpeggio + hợp âm ngân vang + chuông sáng
      tone('sine', 130.81, 55, 0.55, 1.15, 0);
      tone('triangle', 261.63, 261.63, 0.42, 0.68, 0);
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
        tone('triangle', f, f * 1.006, 0.36, 0.78, i * 0.095);
        tone('sawtooth', f * 0.5, f * 0.5, 0.28, 0.32, i * 0.095);
      });
      // Hợp âm chiến thắng kết ngân sáng rực
      tone('triangle', 523.25, 523.25, 0.95, 0.58, 0.58);
      tone('triangle', 659.25, 659.25, 0.95, 0.52, 0.58);
      tone('sine', 1046.5, 1046.5, 1.05, 0.65, 0.6);
      tone('sine', 2093.0, 2093.0, 0.65, 0.42, 0.66);
    } else if (kind === 'defeat') {
      // Khúc bi tráng khi hết giờ: còi chiến trầm rền + hợp âm thứ trượt xuống + tiếng chuông u ám
      tone('sine', 135, 34, 0.85, 1.15, 0);
      tone('sawtooth', 293.66, 261.63, 0.36, 0.62, 0.04);
      tone('sawtooth', 261.63, 233.08, 0.38, 0.64, 0.34);
      tone('sawtooth', 233.08, 220.0, 0.46, 0.68, 0.66);
      tone('sawtooth', 146.83, 73.42, 1.05, 0.88, 0.98);
      tone('triangle', 110.0, 55.0, 1.1, 0.82, 1.02);
      tone('sine', 293.66, 277.18, 0.88, 0.45, 0.98);
    } else if (kind === 'giftCombo') {
      // Âm thanh hợp âm leo thang phấn khích theo bậc Combo Quà (1 → 5)
      const rank = clamp(Math.round(Number(level) || 1), 1, 5);
      const baseHz = 523.25 * Math.pow(1.06, (rank - 1) * 2);
      tone('triangle', baseHz, baseHz * 1.25, 0.14, 0.78, 0);
      tone('sine', baseHz * 1.25, baseHz * 1.5, 0.18, 0.74, 0.065);
      if (rank >= 2) tone('triangle', baseHz * 1.5, baseHz * 2.0, 0.24, 0.82, 0.13);
      if (rank >= 4) tone('sine', baseHz * 2.0, baseHz * 2.5, 0.3, 0.75, 0.19);
    } else if (kind === 'giftKing') {
      // Tiếng kèn hào quang soán ngôi Vua Combo Quà
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        tone('triangle', f, f * 1.02, 0.24, 0.82, idx * 0.06);
        tone('sine', f * 2, f * 2, 0.18, 0.36, idx * 0.06 + 0.02);
      });
    }
  }

  // ---------- Gây sát thương, Tần suất tương tác & Đòn bay ----------
  function isRoomRageActive(t = performance.now()) {
    return boss.rageModeUntil > t;
  }

  function pruneInteractions(nowT = performance.now()) {
    const cutoff = nowT - INTERACTION_WINDOW_MS;
    while (interactionEvents.length > 0 && interactionEvents[0].t < cutoff) {
      interactionEvents.shift();
    }
  }

  function recordInteraction(weight = 1, nowT = performance.now()) {
    pruneInteractions(nowT);
    const w = clamp(Number(weight) || 1, 1, 8);
    interactionEvents.push({ t: nowT, weight: w });
    if (interactionEvents.length > 160) {
      interactionEvents.splice(0, interactionEvents.length - 160);
    }
  }

  function getInteractionMetrics(nowT = performance.now()) {
    pruneInteractions(nowT);
    let score = 0;
    for (let i = 0; i < interactionEvents.length; i++) {
      score += interactionEvents[i].weight;
    }
    const rate = Math.round(score);
    let freqMult = 1;
    if (rate >= 25) freqMult = 2.0;
    else if (rate >= 12) freqMult = 1.5;
    else if (rate >= 5) freqMult = 1.25;
    return { rate, count: interactionEvents.length, freqMult };
  }

  function comboTierForCount(count) {
    for (let i = 0; i < COMBO_TIERS.length; i++) {
      if (count >= COMBO_TIERS[i].min) return COMBO_TIERS[i];
    }
    return COMBO_TIERS[COMBO_TIERS.length - 1];
  }

  function resetComboState() {
    combo.count = 0;
    combo.tier = 0;
    combo.mult = 1;
    combo.label = 'KHỞI ĐỘNG';
    combo.color = '#cbd5e1';
    combo.rgb = '203,213,225';
    combo.expiresAt = 0;
    combo.lastAt = 0;
    combo.lastUser = '';
    combo.lastUserStreak = 0;
    K.hud.comboUpdate?.(null);
  }

  function getComboState(nowT = performance.now()) {
    if (combo.count > 0 && nowT >= combo.expiresAt) {
      resetComboState();
    }
    const remainingMs = combo.count > 0 ? Math.max(0, combo.expiresAt - nowT) : 0;
    return {
      count: combo.count,
      maxCount: combo.maxCount,
      tier: combo.tier,
      mult: combo.mult,
      label: combo.label,
      color: combo.color,
      rgb: combo.rgb,
      remainingMs,
      remainingRatio: clamp(remainingMs / COMBO_WINDOW_MS, 0, 1),
      lastUser: combo.lastUser,
      lastUserStreak: combo.lastUserStreak,
    };
  }

  function registerComboHit(user, steps = 1, nowT = performance.now()) {
    if (combo.count > 0 && nowT >= combo.expiresAt) {
      combo.count = 0;
      combo.tier = 0;
    }
    const inc = clamp(Math.round(Number(steps) || 1), 1, 5);
    const prevTier = combo.tier;
    combo.count += inc;
    combo.maxCount = Math.max(combo.maxCount, combo.count);
    combo.lastAt = nowT;
    combo.expiresAt = nowT + COMBO_WINDOW_MS;

    // Theo dõi chuỗi liên tiếp riêng của từng người xem (giới hạn 80 người để tối ưu phòng đông)
    const uid = user?.id || user?.name || '';
    const uname = String(user?.name || 'Chiến binh').trim() || 'Chiến binh';
    let personalStreak = inc;
    if (uid) {
      let vc = viewerCombos.get(uid);
      if (vc && nowT - vc.lastAt <= VIEWER_COMBO_WINDOW_MS) {
        vc.count += inc;
        vc.lastAt = nowT;
        vc.name = uname;
      } else {
        vc = { name: uname, count: inc, lastAt: nowT };
        viewerCombos.set(uid, vc);
      }
      personalStreak = vc.count;
      if (viewerCombos.size > 80) {
        for (const [k, v] of viewerCombos) {
          if (nowT - v.lastAt > VIEWER_COMBO_WINDOW_MS || viewerCombos.size > 80) {
            viewerCombos.delete(k);
          }
          if (viewerCombos.size <= 64) break;
        }
      }
    }
    combo.lastUser = uname;
    combo.lastUserStreak = personalStreak;

    const nextTier = comboTierForCount(combo.count);
    const tierUp = nextTier.tier > prevTier;
    combo.tier = nextTier.tier;
    combo.mult = nextTier.mult;
    combo.label = nextTier.label;
    combo.color = nextTier.color;
    combo.rgb = nextTier.rgb;

    if (tierUp && nextTier.tier >= 1) {
      playSynth('combo');
      if (K.fx && K.fx.count < 360) {
        K.fx.emit('star', {
          x: BOSS_X,
          y: BOSS_TARGET_Y - 20,
          count: 8 + nextTier.tier * 3,
          spread: 70,
          color: nextTier.rgb,
          strong: nextTier.tier >= 3,
          layer: 'bossFx',
        });
      }
      if (nextTier.tier >= 3) {
        K.hud.toast(`⚡ COMBO ×${fmt(combo.count)} (${nextTier.label}) · SÁT THƯƠNG ×${nextTier.mult}!`, 2600);
      }
    }

    const state = getComboState(nowT);
    K.hud.comboUpdate?.(state, { bump: true, tierUp });
    return state;
  }

  function giftCoinValue(ev, fallbackPerItem = 1) {
    const count = Math.max(1, Number(ev?.count) || 1);
    const unitCoins = Math.max(0, Number(ev?.gift?.coins) || 0);
    const totalCoins = Math.max(
      1,
      Number(ev?.total) || (unitCoins > 0 ? unitCoins * count : fallbackPerItem * count)
    );
    return { count, totalCoins };
  }

  // Ghi nhận chuỗi gửi quà liên tiếp (chống đếm trùng giữa action skill* và K.hud.giftCard)
  function registerGiftComboEvent(ev, fallbackPerItem = 1, nowT = performance.now()) {
    if (ev && typeof ev === 'object' && giftComboEventCache.has(ev)) {
      return giftComboEventCache.get(ev);
    }
    const { count, totalCoins } = giftCoinValue(ev, fallbackPerItem);
    const res = giftComboTracker.recordGift({
      user: ev?.user,
      count,
      totalCoins,
      giftName: ev?.gift?.name || ev?.label || 'Quà tặng',
      action: ev?.action || '',
    }, nowT);
    if (ev && typeof ev === 'object') {
      giftComboEventCache.set(ev, res);
    }

    // Ghi nhận đóng góp quà tặng & chuỗi combo để vinh danh danh hiệu Đại Gia trên bảng xếp hạng
    recordGiftContribution(ev?.user, totalCoins, res.streak?.giftCount || count);

    if (res.shouldAnnounce) {
      lastGiftComboSpotlight = res;
      K.hud.giftComboUpdate?.(res, { bump: true, milestone: res.isMilestone });

      const rank = res.tier?.rank || 1;
      if (res.isNewKing) {
        playSynth('giftKing', rank);
      } else {
        playSynth('giftCombo', rank);
      }

      // Hiệu ứng Canvas + pháo sáng có giới hạn hạt cho phòng đông khi thăng bậc hoặc soán ngôi
      const fxRgb = res.isNewKing ? '253,224,71' : (res.tier?.rgb || '245,158,11');
      if (K.fx && K.fx.count < 340) {
        K.fx.emit('star', {
          x: BOSS_X,
          y: BOSS_TARGET_Y - 12,
          count: res.isNewKing ? 22 : (res.isMilestone ? 14 + rank * 3 : 7 + rank),
          spread: res.isMilestone ? 125 : 75,
          color: fxRgb,
          strong: res.isNewKing || rank >= 3,
          layer: 'bossFx',
        });
        if (res.isNewKing || res.tierUp) {
          K.fx.halo(BOSS_X, BOSS_TARGET_Y, {
            radius: 175 + rank * 26,
            color: fxRgb,
            duration: 900,
            layer: 'bossFx',
          });
        }
        if ((res.isNewKing && res.streak.giftCount >= 5 || rank >= 4) && nowT - lastGiftComboFireworkAt >= 2600) {
          lastGiftComboFireworkAt = nowT;
          K.fx.fireworks?.({ bursts: res.isNewKing || rank >= 5 ? 3 : 2, fountains: 1 });
        }
      }

      if (res.isNewKing) {
        K.fx?.shake?.({ intensity: 11, duration: 360 });
        spawnDmgPopup(BOSS_X, BOSS_TARGET_Y - 135, `👑 SOÁN NGÔI COMBO ×${fmt(res.streak.giftCount)}!`, '#fde047', 34, nowT, 1350);
      } else if (res.tierUp) {
        K.fx?.shake?.({ intensity: 6 + rank * 1.4, duration: 240 });
        spawnDmgPopup(BOSS_X, BOSS_TARGET_Y - 130, `✦ ${res.tier.title} ×${fmt(res.streak.giftCount)}!`, res.tier.color, 32, nowT, 1250);
      }
    }
    return res;
  }

  function ensureDamageRecord(map, user, withMvps = false) {
    let rec = map.get(user.id);
    if (!rec) {
      rec = {
        id: user.id,
        name: user.name || 'Chiến binh',
        damage: 0,
        hits: 0,
        kills: 0,
        giftCoins: 0,
        clutchDamage: 0,
        maxGiftCombo: 0,
      };
      if (withMvps) rec.mvps = 0;
      map.set(user.id, rec);
    }
    if (user.name) rec.name = user.name;
    return rec;
  }

  function recordGiftContribution(user, coins = 0, comboCount = 0) {
    if (!user?.id) return;
    const addCoins = Math.max(0, Math.round(Number(coins) || 0));
    const comboNum = Math.max(0, Math.round(Number(comboCount) || 0));
    if (addCoins <= 0 && comboNum <= 0) return;

    const rec = ensureDamageRecord(damageMap, user, true);
    rec.giftCoins = (rec.giftCoins || 0) + addCoins;
    rec.maxGiftCombo = Math.max(rec.maxGiftCombo || 0, comboNum);

    const rRec = ensureDamageRecord(roundDamageMap, user, false);
    rRec.giftCoins = (rRec.giftCoins || 0) + addCoins;
    rRec.maxGiftCombo = Math.max(rRec.maxGiftCombo || 0, comboNum);
  }

  function recordDamage(user, dmg, killed = false, meta = {}) {
    if (!user?.id) return;
    const addClutch = Math.max(0, Math.round(Number(meta.clutchDamage) || 0));
    const addGiftCoins = Math.max(0, Math.round(Number(meta.giftCoins) || 0));
    const maxCombo = Math.max(0, Math.round(Number(meta.maxGiftCombo) || 0));

    const rec = ensureDamageRecord(damageMap, user, true);
    rec.damage += dmg;
    rec.hits += 1;
    if (killed) rec.kills += 1;
    if (addClutch > 0) rec.clutchDamage = (rec.clutchDamage || 0) + addClutch;
    if (addGiftCoins > 0) rec.giftCoins = (rec.giftCoins || 0) + addGiftCoins;
    if (maxCombo > 0) rec.maxGiftCombo = Math.max(rec.maxGiftCombo || 0, maxCombo);

    const rRec = ensureDamageRecord(roundDamageMap, user, false);
    rRec.damage += dmg;
    rRec.hits += 1;
    if (killed) rRec.kills += 1;
    if (addClutch > 0) rRec.clutchDamage = (rRec.clutchDamage || 0) + addClutch;
    if (addGiftCoins > 0) rRec.giftCoins = (rRec.giftCoins || 0) + addGiftCoins;
    if (maxCombo > 0) rRec.maxGiftCombo = Math.max(rRec.maxGiftCombo || 0, maxCombo);
  }

  // Tính toán tỉ lệ Critical Hit theo nguồn tương tác, bậc Combo, Pha Boss / Berserk và Cuồng nộ x2
  function calculateCriticalHit(opts = {}, liveCombo = null, nowT = performance.now()) {
    const base = opts.critChance ?? CRIT_BASE_CHANCE;
    const sourceBonus = CRIT_SOURCE_BONUS[opts.fxSource] ?? CRIT_SOURCE_BONUS.default;
    const comboBonus = Math.max(0, Number(liveCombo?.tier) || 0) * CRIT_COMBO_TIER_BONUS;
    const bossBonus = currentBossCombatStats().critBonus || 0;
    const rageBonus = isRoomRageActive(nowT) ? CRIT_RAGE_BONUS : 0;
    const chance = clamp(base + sourceBonus + comboBonus + bossBonus + rageBonus, 0.05, CRIT_MAX_CHANCE);
    const isCrit = Boolean(opts.forceCrit || Math.random() < chance);
    const mult = isCrit ? (opts.heavy ? CRIT_HEAVY_MULT : CRIT_DAMAGE_MULT) : 1;
    return { isCrit, chance, mult };
  }

  function applyDamageToBoss(user, rawDmg, opts = {}) {
    if (isBossEndedPhase()) return 0;
    const nowT = performance.now();
    const { freqMult } = getInteractionMetrics(nowT);
    const liveCombo = getComboState(nowT);
    const comboMult = Math.max(1, Number(opts.comboMult) || 1, liveCombo.mult || 1);
    let mult = freqMult * comboMult;
    if (isRoomRageActive(nowT)) mult *= 2;
    const critResult = calculateCriticalHit(opts, liveCombo, nowT);
    const crit = critResult.isCrit;
    if (crit) mult *= critResult.mult;

    let dmg = Math.max(1, Math.round(rawDmg * mult));

    // 1. Đánh lan vào Lính Nhỏ triệu hồi nếu đang tồn tại trên đấu trường
    if (bossMinions.length > 0 && !opts.skipMinionCleave) {
      damageBossMinions(user, dmg, Boolean(opts.heavy || opts.fxSource === 'gift'), nowT);
    }

    // 2. Nếu còn Lính Nhỏ bảo vệ, Boss được giảm một phần sát thương (khuyến khích cả phòng hạ lính nhanh!)
    const aliveMinions = bossMinions.length;
    if (aliveMinions > 0 && !opts.ignoreShield) {
      const dr = Math.min(MINION_DAMAGE_REDUCTION_CAP, aliveMinions * MINION_DAMAGE_REDUCTION_EACH);
      dmg = Math.max(1, Math.round(dmg * (1 - dr)));
    }

    // 3. Nếu Boss đang có Khiên Hắc Ám, sát thương ưu tiên phá Khiên trước
    let shieldAbsorbed = 0;
    if (boss.shieldHp > 0 && !opts.ignoreShield) {
      shieldAbsorbed = Math.min(boss.shieldHp, dmg);
      boss.shieldHp = Math.max(0, boss.shieldHp - shieldAbsorbed);
      dmg = Math.max(0, dmg - shieldAbsorbed);
      boss.hitFlash = Math.min(1, boss.hitFlash + 0.45);
      boss.lastHitAt = nowT;
      if (settings.showDamageNumbers !== false && shieldAbsorbed > 0) {
        spawnDmgPopup(
          BOSS_X + (Math.random() - 0.5) * 180,
          BOSS_TARGET_Y - 110 + (Math.random() - 0.5) * 45,
          `🛡️ KHIÊN -${fmt(shieldAbsorbed)}`,
          '#c084fc',
          30,
          nowT,
          820,
        );
      }
      if (boss.shieldHp <= 0) {
        onBossShieldBroken(user, nowT);
      }
      if (dmg <= 0) {
        recordDamage(user, shieldAbsorbed, false, { clutchDamage: shieldAbsorbed });
        syncBossHud(true);
        return shieldAbsorbed;
      }
    }

    const wasRegenerating = Boolean(boss.regenerating);
    const prevHp = boss.hp;
    boss.hp = Math.max(0, boss.hp - dmg);
    const hpLost = prevHp - boss.hp;
    boss.hitFlash = Math.min(1, boss.hitFlash + (opts.heavy ? 0.95 : crit ? 0.85 : 0.55));
    boss.recoilY = Math.min(26, boss.recoilY + (opts.heavy ? 18 : crit ? 14 : 7));
    if (hpLost > 0) {
      const dmgAnimMs = opts.heavy ? 430 : crit ? 320 : 210;
      boss.damageStartedAt = nowT;
      boss.damageUntil = Math.max(boss.damageUntil, nowT + dmgAnimMs);
      boss.damageDir = boss.damageDir >= 0 ? -1 : 1;
      boss.lastHitAt = nowT;
      if (boss.regenerating) {
        boss.regenerating = false;
        boss.regenCarry = 0;
        if (allowFx('regen:interrupt', 3000, 999)) {
          K.hud.toast('⚔️ ĐÃ NGẮT HỒI MÁU CỦA BOSS!', 2200);
        }
      }
    }

    const killed = boss.hp <= 0;
    const isClutchHit = Boolean(killed || opts.isShieldBreak || shieldAbsorbed > 0 || wasRegenerating || boss.berserk || boss.phaseTier >= 3);
    recordDamage(user, dmg + shieldAbsorbed, killed, {
      clutchDamage: isClutchHit ? (dmg + shieldAbsorbed) : 0,
    });

    const hitX = opts.hitX ?? BOSS_X + (Math.random() - 0.5) * 110;
    const hitY = opts.hitY ?? BOSS_TARGET_Y + (Math.random() - 0.5) * 90;

    if (hpLost > 0) {
      triggerBossHitFx({
        x: hitX,
        y: hitY,
        dmg: hpLost,
        heavy: Boolean(opts.heavy),
        crit,
        killed,
      });

      // Sát thương lớn từ quà tặng: kích hoạt bùng nổ hạt + mảnh vỡ + sóng xung kích + rung màn hình mạnh
      if (opts.fxSource === 'gift') {
        const giftCoins = Number(opts.giftCoins) || 0;
        const hpRatioLost = hpLost / Math.max(1, boss.maxHp);
        const heavyGiftTier = (giftCoins >= 100 || dmg >= MASSIVE_GIFT_DMG_MIN || hpRatioLost >= MASSIVE_GIFT_HP_RATIO)
          ? 2
          : (opts.heavy || giftCoins >= 10 || dmg >= HEAVY_GIFT_DMG_MIN || hpRatioLost >= HEAVY_GIFT_HP_RATIO ? 1 : 0);
        if (heavyGiftTier > 0) {
          triggerHeavyGiftDamageFx({
            x: hitX,
            y: hitY,
            dmg,
            tier: heavyGiftTier,
            color: opts.color,
            killed,
          });
        }
      }

      if (crit) {
        triggerCriticalHitFx({
          x: hitX,
          y: hitY,
          dmg,
          user,
          heavy: Boolean(opts.heavy),
          mult: critResult.mult,
          killed,
        });
      }
    }

    if (settings.showDamageNumbers !== false) {
      const comboTag = comboMult >= 1.35 ? ` ×${comboMult}` : '';
      spawnDmgPopup(
        BOSS_X + (Math.random() - 0.5) * 190,
        BOSS_TARGET_Y - 70 + (Math.random() - 0.5) * 70,
        crit ? `CHÍ MẠNG -${fmt(dmg)}` : `-${fmt(dmg)}${comboTag}`,
        crit ? '#fde047' : comboMult >= 2 ? '#fb7185' : opts.color || '#ffffff',
        opts.heavy ? 44 : crit ? 38 : comboMult >= 1.6 ? 31 : 28,
        nowT,
        opts.heavy ? 1250 : crit ? 1050 : 880,
      );
    }

    if (killed) {
      handleBossDefeated(user);
    } else {
      const hpRatio = boss.hp / Math.max(1, boss.maxHp);
      const nextTier = phaseTierForRatio(hpRatio);
      const shiftedPhase = nextTier > boss.phaseTier;
      const enteredBerserk = !boss.berserk && isBossBerserkRatio(hpRatio);
      if (shiftedPhase) {
        transitionBossPhase(nextTier, nowT);
      }
      if (enteredBerserk) {
        activateBossBerserk(nowT);
      } else if (!shiftedPhase && hpLost > 0) {
        // Kiểm tra sát thương dồn quá lớn để Boss tung đòn phản công tức thì
        maybeTriggerDamageRetaliation(hpLost, nowT);
      }
    }

    syncBossHud(true, killed);
    saveBossProgress(killed);
    return dmg;
  }

  function transitionBossPhase(nextTier, nowT = performance.now()) {
    const def = currentBossDef();
    const phaseCfg = BOSS_PHASES[nextTier] || BOSS_PHASES[1];
    boss.phaseTier = nextTier;
    if (!isBossEndedPhase() && boss.phase !== 'NEXT_BOSS_ENTRANCE') {
      boss.phase = phaseCfg.key;
    }

    const isPhase3 = nextTier >= 3;
    const fxRgb = isPhase3 ? '239,68,68' : '245,158,11';
    playSynth(isPhase3 ? 'bossBlast' : 'roar');
    if (K.fx) {
      K.fx.shake({ intensity: isPhase3 ? 16 : 11, duration: isPhase3 ? 580 : 420 });
      K.fx.flash({ color: fxRgb, strength: isPhase3 ? 0.36 : 0.24, duration: isPhase3 ? 440 : 320 });
      if (K.fx.count < 380) {
        K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: isPhase3 ? 250 : 195, color: fxRgb, duration: 1100, layer: 'bossFx' });
        K.fx.rays({ x: BOSS_X, y: BOSS_TARGET_Y - 40, color: fxRgb, count: isPhase3 ? 12 : 8, duration: 1400 });
        K.fx.emit(isPhase3 ? 'ember' : 'spark', {
          x: BOSS_X,
          y: BOSS_TARGET_Y,
          count: isPhase3 ? 26 : 18,
          spread: 95,
          color: fxRgb,
          strong: true,
          layer: 'bossFx',
        });
      }
    }
    spawnImpact('summon', BOSS_X, BOSS_FEET_Y, isPhase3 ? '#ef4444' : '#f59e0b', nowT, 1100);

    // Kiểm tra thức tỉnh tiến hóa giữa trận khi bước sang Pha 3 (<25% HP)
    const evo = currentBossEvolution(boss.stage, nextTier, boss.berserk);
    if (evo.effectiveRank > boss.evoRank) {
      triggerBossEvolutionBurst(evo, nowT, false);
    }

    // Chuyển đổi hàng đợi kỹ năng sang chuỗi chiêu thức chiến thuật của Pha mới
    resetBossSkillQueue(nextTier, boss.berserk, def.id);
    const opener = peekNextBossSkill(def);

    const evoHint = evo.awakenedInFight ? ` · TIẾN HÓA ${evo.badge} ${evo.title}` : '';
    const toastMsg = isPhase3
      ? `🔥 PHA 3 (<25% HP)${evoHint} · ${def.name.toUpperCase()} SẮP TUNG ${opener.icon} ${opener.displayName}!`
      : `⚡ PHA 2 (<50% HP) · ${def.name.toUpperCase()} THỨC TỈNH · SẮP TUNG ${opener.icon} ${opener.displayName}!`;
    K.hud.toast(toastMsg, 3900);

    // Đẩy lịch tung tuyệt chiêu mới của Pha sớm hơn để người xem thấy ngay sự thay đổi
    if (boss.attackState === 'IDLE') {
      boss.nextAttackAt = Math.min(boss.nextAttackAt, nowT + (isPhase3 ? 1800 : 2400));
    }
  }

  // Kích hoạt trạng thái Berserk (Cuồng nộ) khi máu Boss dưới 10%
  function activateBossBerserk(nowT = performance.now()) {
    const def = currentBossDef();
    boss.berserk = true;
    resetBossSkillQueue(boss.phaseTier, true, def.id);
    enqueuePriorityBossSkill('apocalypse_barrage');
    playSynth('bossBlast');
    playSynth('roar');
    if (K.fx) {
      K.fx.shake({ intensity: 20, duration: 680 });
      K.fx.flash({ color: '255,35,35', strength: 0.48, duration: 480 });
      if (K.fx.count < 400) {
        K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 280, color: '255,35,35', duration: 1200, layer: 'bossFx' });
        K.fx.rays({ x: BOSS_X, y: BOSS_TARGET_Y - 40, color: '255,55,55', count: 14, duration: 1500 });
        K.fx.emit('ember', {
          x: BOSS_X,
          y: BOSS_TARGET_Y,
          count: 34,
          spread: 115,
          color: '255,40,40',
          strong: true,
          layer: 'bossFx',
        });
      }
    }
    const evo = currentBossEvolution(boss.stage, boss.phaseTier, true);
    if (evo.effectiveRank > boss.evoRank) {
      triggerBossEvolutionBurst(evo, nowT, false);
    }
    spawnImpact('defeat', BOSS_X, BOSS_TARGET_Y, '#ff2a2a', nowT, 1100);
    K.hud.toast(`🩸 BERSERK (<10% HP) · ${def.name.toUpperCase()} [${evo.badge} ${evo.title}] PHẢN CÔNG ×2!`, 4000);
    if (boss.attackState === 'IDLE') {
      boss.nextAttackAt = Math.min(boss.nextAttackAt, nowT + 1100);
    }
  }

  const victoryTimers = [];
  let victoryFlipTimer = null;
  let victoryTickTimer = null;
  let lastVictorySummary = null;
  let victoryActiveView = 'round';
  function clearVictoryTimers() {
    while (victoryTimers.length > 0) clearTimeout(victoryTimers.pop());
    if (victoryFlipTimer) { clearTimeout(victoryFlipTimer); victoryFlipTimer = null; }
    if (victoryTickTimer) { clearInterval(victoryTickTimer); victoryTickTimer = null; }
  }

  const lightningTimers = [];
  function clearLightningTimers() {
    while (lightningTimers.length > 0) clearTimeout(lightningTimers.pop());
  }

  const heavyFxTimers = [];
  function clearHeavyFxTimers() {
    while (heavyFxTimers.length > 0) clearTimeout(heavyFxTimers.pop());
  }

  // Hiệu ứng pháo hoa chiến thắng nhiều đợt rực rỡ từ fx.js khi hạ gục Boss (tối ưu số hạt chống lag)
  function triggerBossVictoryFireworks(def) {
    clearVictoryTimers();
    if (!K.fx) return;

    // Đợt 1: Pháo hoa khai hỏa + 2 vòi pháo lạnh sân khấu + mưa confetti + tia vàng vinh quang
    K.fx.fireworks({ bursts: 5, fountains: 2, fountainY: H * 0.66, fountainMs: 3200 });
    K.fx.rays({ x: BOSS_X, y: BOSS_TARGET_Y - 60, color: '255,220,120', count: 10, duration: 3200 });
    K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 260, color: def.rgb || '255,215,100', duration: 1500, layer: 'bossFx' });
    K.fx.rain('confetti', { count: 42, duration: 3600, x0: 80, x1: W - 80, layer: 'top' });
    K.fx.flash({ color: '255,235,165', strength: 0.45, duration: 600 });
    K.fx.shake({ intensity: 18, duration: 680 });
    if (K.fx.count < 260) {
      K.fx.emit('star', { x: BOSS_X, y: BOSS_TARGET_Y, count: 18, spread: 145, color: '253,224,71', strong: true, layer: 'bossFx' });
      K.fx.emit('coin', { x: BOSS_X, y: BOSS_TARGET_Y + 20, count: 16, spread: 125, strong: true, layer: 'bossFx' });
    }

    // Cho các chiến binh trên sàn ăn mừng rộn ràng
    const people = K.scene?.people?.() || [];
    const cheers = ['CHIẾN THẮNG RỒI!', 'QUÁ ĐỈNH ANH EM ƠI!', 'HẠ BOSS RỒI!', 'NỔ PHÁO HOA!'];
    const cheerCount = Math.min(5, people.length);
    for (let i = 0; i < cheerCount; i++) {
      const p = people[Math.floor(Math.random() * people.length)];
      if (!p) continue;
      K.scene.P.boost(p, 1.18, 2800);
      K.scene.P.say(p, cheers[i % cheers.length], 2800);
    }

    // Đợt 2 (+1.7s): Pháo hoa nối tiếp rực sáng bầu trời
    victoryTimers.push(setTimeout(() => {
      if (boss.phase !== 'BOSS_DEFEATED' || !K.fx) return;
      K.fx.fireworks({ bursts: 4, fountains: 1, fountainY: H * 0.58, fountainMs: 2200 });
      if (K.fx.count < 260) {
        K.fx.emit('star', { x: BOSS_X, y: 420, count: 14, spread: 240, color: '255,230,130', strong: true, layer: 'bossFx' });
      }
      playSynth('chest');
    }, 1700));

    // Đợt 3 (+4.4s — đúng nhịp lật sang Top Toàn Phiên): Pháo hoa tôn vinh bảng tổng kết
    victoryTimers.push(setTimeout(() => {
      if (boss.phase !== 'BOSS_DEFEATED' || !K.fx) return;
      K.fx.fireworks({ bursts: 3, fountains: 0 });
      K.fx.flash({ color: '255,240,180', strength: 0.24, duration: 420 });
      if (K.fx.count < 260) {
        K.fx.emit('confetti', { x: BOSS_X, y: 480, count: 24, spread: 260, strong: true, layer: 'top' });
      }
    }, 4400));
  }

  // Hiệu ứng thị giác bi tráng khi hết giờ mà Boss vẫn còn máu (LOSE)
  function triggerBossDefeatSequence(def, nowT = performance.now()) {
    clearVictoryTimers();
    if (K.fx) {
      K.fx.shake({ intensity: 18, duration: 720 });
      K.fx.flash({ color: '239,35,60', strength: 0.42, duration: 600 });
      K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 280, color: '255,40,68', duration: 1500, layer: 'bossFx' });
      K.fx.rain('ember', { count: 30, duration: 3400, x0: 70, x1: W - 70, color: '255,58,82', layer: 'top' });
    }
    // Sấm sét đỏ giáng xuống sân đấu khẳng định uy quyền Boss
    spawnArenaLightningStrike(BOSS_X - 240, 1280, '255,56,82', nowT, 125);
    spawnArenaLightningStrike(BOSS_X + 240, 1320, '255,56,82', nowT, 125);
    spawnImpact('defeat', BOSS_X, BOSS_FEET_Y, '#ef4444', nowT, 1450);

    // Các chiến binh trên sàn hò reo kêu gọi phục thù
    const people = K.scene?.people?.() || [];
    const cries = ['HẾT GIỜ RỒI!', 'PHỤC THÙ THÔI!', 'SUÝT HẠ ĐƯỢC RỒI!', 'TÁI ĐẤU NGAY!'];
    const cnt = Math.min(5, people.length);
    for (let i = 0; i < cnt; i++) {
      const p = people[Math.floor(Math.random() * people.length)];
      if (!p) continue;
      K.scene.P.say(p, cries[i % cries.length], 2800);
    }

    // Đợt 2 (+1.8s): Boss gầm vang + sét đỏ thứ hai
    victoryTimers.push(setTimeout(() => {
      if (boss.phase !== 'BOSS_ESCAPED') return;
      playSynth('roar');
      if (K.fx) {
        K.fx.shake({ intensity: 11, duration: 420 });
        K.fx.flash({ color: '220,38,38', strength: 0.24, duration: 380 });
      }
      spawnArenaLightningStrike(BOSS_X, 1360, '255,72,96', performance.now(), 135);
    }, 1800));
  }

  function handleBossDefeated(killer) {
    const def = currentBossDef();
    const evo = currentBossEvolution();
    const nextDef = bossDefForStage(boss.stage + 1);
    const nowT = performance.now();
    clearLightningTimers();
    clearHeavyFxTimers();
    boss.phase = 'BOSS_DEFEATED';
    boss.resultOutcome = 'win';
    boss.resultStartedAt = nowT;
    boss.staggerUntil = 0;
    boss.heavyHitPulse = 0;
    boss.berserk = false;
    boss.spriteFilter = 'none';
    boss.attackState = 'IDLE';
    boss.currentSkill = null;
    boss.skillQueue.length = 0;
    bossDamageBursts.length = 0;
    bossBlastPool.releaseAll();
    screenBoltPool.releaseAll();
    clearBossSpecialEntities();
    boss.bossKills += 1;
    boss.lastHitBy = killer?.name || 'Đội Quân Liên Phòng';

    // Ghi nhận danh hiệu MVP (+1) cho người gây sát thương cao nhất ải vừa hạ
    const roundList = [...roundDamageMap.values()].sort((a, b) => b.damage - a.damage);
    if (roundList[0]?.id) {
      const mvpRec = damageMap.get(roundList[0].id);
      if (mvpRec) mvpRec.mvps = (Number(mvpRec.mvps) || 0) + 1;
    }

    const clearSec = Math.max(1, Math.round((nowT - (boss.stageStartedAt || nowT)) / 1000));
    const summary = SB.buildPostGameSummary({
      outcome: 'win',
      roundEntries: roundList,
      sessionEntries: [...damageMap.values()],
      lastHitBy: boss.lastHitBy,
      stage: boss.stage,
      bossName: def.name,
      bossEvoLabel: `${evo.badge} · ${evo.title}`,
      bossMaxHp: boss.maxHp,
      bossRemainingHp: 0,
      clearTimeSec: clearSec,
      timeLimitSec: Math.round(stageTimeLimitMs() / 1000),
      nextStage: nextDef.stage,
      nextBossName: nextDef.name,
      nextEvoLabel: nextDef.evo ? `${nextDef.evo.badge} ${nextDef.evo.title}` : '',
    });

    boss.phaseUntil = nowT + summary.durationMs;

    playSynth('victory');
    triggerBossVictoryFireworks(def);
    spawnImpact('defeat', BOSS_X, BOSS_TARGET_Y, def.color, nowT, 1500);

    showVictoryBanner(summary);
    syncBossHud(false, true);
    saveBossProgress(true);
  }

  function handleBossTimeout() {
    if (!isBossCombatPhase() || boss.hp <= 0) return;
    const def = currentBossDef();
    const evo = currentBossEvolution();
    const nowT = performance.now();
    clearLightningTimers();
    clearHeavyFxTimers();
    boss.phase = 'BOSS_ESCAPED';
    boss.resultOutcome = 'lose';
    boss.resultStartedAt = nowT;
    boss.staggerUntil = 0;
    boss.heavyHitPulse = 0;
    boss.regenerating = false;
    boss.regenCarry = 0;
    boss.attackState = 'IDLE';
    boss.attackPoseUntil = nowT + 2400;
    boss.currentSkill = null;
    boss.skillQueue.length = 0;
    bossDamageBursts.length = 0;
    bossBlastPool.releaseAll();
    screenBoltPool.releaseAll();
    clearBossSpecialEntities();

    const roundList = [...roundDamageMap.values()].sort((a, b) => b.damage - a.damage);
    const limitSec = Math.round(stageTimeLimitMs() / 1000);
    const summary = SB.buildPostGameSummary({
      outcome: 'lose',
      roundEntries: roundList,
      sessionEntries: [...damageMap.values()],
      lastHitBy: boss.lastHitBy || 'Đội Quân Liên Phòng',
      stage: boss.stage,
      bossName: def.name,
      bossEvoLabel: `${evo.badge} · ${evo.title}`,
      bossMaxHp: boss.maxHp,
      bossRemainingHp: boss.hp,
      clearTimeSec: limitSec,
      timeLimitSec: limitSec,
      nextStage: boss.stage,
      nextBossName: def.name,
      nextEvoLabel: `${evo.badge} ${evo.title}`,
    });

    boss.phaseUntil = nowT + summary.durationMs;

    playSynth('defeat');
    triggerBossDefeatSequence(def, nowT);

    showVictoryBanner(summary);
    syncBossHud(false, true);
    saveBossProgress(true);
  }

  // ---------- Đòn tấn công ngược của Boss (Chưởng lực định kỳ / Phản đòn theo Pha Boss & Berserk) ----------
  function maybeTriggerDamageRetaliation(dmg, nowT = performance.now()) {
    if (!isBossCombatPhase()) return;
    const cutoff = nowT - BOSS_DAMAGE_WINDOW_MS;
    while (bossDamageBursts.length > 0 && bossDamageBursts[0].t < cutoff) {
      bossDamageBursts.shift();
    }
    bossDamageBursts.push({ t: nowT, dmg });
    if (bossDamageBursts.length > 40) bossDamageBursts.shift();

    if (boss.attackState !== 'IDLE') return;
    const combat = currentBossCombatStats();
    if (nowT - boss.lastAttackAt < combat.retaliateCooldownMs) return;

    let burstSum = 0;
    for (let i = 0; i < bossDamageBursts.length; i++) burstSum += bossDamageBursts[i].dmg;

    const singleThreshold = Math.max(boss.berserk ? 450 : 600, Math.round(boss.maxHp * (boss.berserk ? 0.05 : 0.08)));
    const burstThreshold = Math.max(boss.berserk ? 850 : 1100, Math.round(boss.maxHp * combat.retaliateBurstPct));
    if (dmg >= singleThreshold || burstSum >= burstThreshold) {
      bossDamageBursts.length = 0;
      // Khi bị dồn sát thương mạnh, ưu tiên đưa chiêu phản công chiến thuật lên đầu hàng đợi nếu chưa trùng chiêu vừa dùng
      const counterSkillId = boss.berserk || boss.phaseTier >= 3
        ? 'apocalypse_barrage'
        : boss.phaseTier === 2
          ? 'cross_beam'
          : 'shock_ring';
      if (boss.lastSkillId !== counterSkillId) {
        enqueuePriorityBossSkill(counterSkillId);
      }
      startBossCounterAttack('retaliate', nowT);
    }
  }

  function spawnScreenLightningBolt(startX, rgb = '125,211,252', nowT = performance.now(), dur = 310) {
    const sb = screenBoltPool.acquire(true);
    sb.born = nowT;
    sb.dur = dur;
    sb.rgb = rgb;
    sb.ptCount = SCREEN_BOLT_SEGS + 1;
    sb.branchCount = 0;
    sb.hasImpact = false;

    let x = clamp(startX, 90, W - 90);
    let y = 0;
    sb.pts[0].x = x;
    sb.pts[0].y = y;

    for (let i = 1; i <= SCREEN_BOLT_SEGS; i++) {
      y = (H * i) / SCREEN_BOLT_SEGS;
      x = clamp(x + (Math.random() - 0.5) * 185, 60, W - 60);
      sb.pts[i].x = x;
      sb.pts[i].y = y;
      if (i >= 2 && i <= SCREEN_BOLT_SEGS - 2 && Math.random() < 0.45 && sb.branchCount < SCREEN_BOLT_MAX_BRANCHES) {
        const bPts = sb.branches[sb.branchCount];
        bPts[0].x = x;
        bPts[0].y = y;
        let bx = x;
        let by = y;
        const dir = Math.random() < 0.5 ? -1 : 1;
        for (let b = 1; b < SCREEN_BOLT_BRANCH_PTS; b++) {
          bx = clamp(bx + dir * (50 + Math.random() * 75), 40, W - 40);
          by = Math.min(H, by + 65 + Math.random() * 85);
          bPts[b].x = bx;
          bPts[b].y = by;
        }
        sb.branchCount += 1;
      }
    }
  }

  // Tia sét đánh chuẩn xác từ bầu trời xuống một điểm trên mặt sân đấu (kèm vòng chấn động điện dưới chân)
  function spawnArenaLightningStrike(targetX, targetY, rgb = '125,211,252', nowT = performance.now(), dur = 820, impactR = 112) {
    const sb = screenBoltPool.acquire(true);
    const tx = clamp(targetX, 110, W - 110);
    const ty = clamp(targetY, 1080, 1740);
    const sx = clamp(tx + (Math.random() - 0.5) * 160, 100, W - 100);
    sb.born = nowT;
    sb.dur = dur;
    sb.rgb = rgb;
    sb.ptCount = SCREEN_BOLT_SEGS + 1;
    sb.branchCount = 0;
    sb.hasImpact = true;
    sb.impactX = tx;
    sb.impactY = ty;
    sb.impactR = impactR;

    sb.pts[0].x = sx;
    sb.pts[0].y = 0;
    for (let i = 1; i <= SCREEN_BOLT_SEGS; i++) {
      const frac = i / SCREEN_BOLT_SEGS;
      const baseX = sx + (tx - sx) * frac;
      const jitter = i === SCREEN_BOLT_SEGS ? 0 : (Math.random() - 0.5) * (155 * (1 - frac * 0.45));
      const x = clamp(baseX + jitter, 60, W - 60);
      const y = ty * frac;
      sb.pts[i].x = x;
      sb.pts[i].y = y;

      if (i >= 2 && i <= SCREEN_BOLT_SEGS - 2 && Math.random() < 0.58 && sb.branchCount < SCREEN_BOLT_MAX_BRANCHES) {
        const bPts = sb.branches[sb.branchCount];
        bPts[0].x = x;
        bPts[0].y = y;
        let bx = x;
        let by = y;
        const dir = Math.random() < 0.5 ? -1 : 1;
        for (let b = 1; b < SCREEN_BOLT_BRANCH_PTS; b++) {
          bx = clamp(bx + dir * (42 + Math.random() * 68), 45, W - 45);
          by = Math.min(ty - 10, by + 58 + Math.random() * 75);
          bPts[b].x = bx;
          bPts[b].y = by;
        }
        sb.branchCount += 1;
      }
    }
  }

  // Đợt sấm sét giáng xuống mặt sân đấu + rung nhẹ màn hình khi Boss tung kỹ năng diện rộng
  function triggerArenaLightningStorm(targets, { rgb = '125,211,252', shakeIntensity = 8.5, shakeDuration = 360, flashStrength = 0.24, nowT = performance.now(), playSound = true } = {}) {
    const list = Array.isArray(targets) && targets.length > 0
      ? targets.slice(0, 4)
      : [{ x: 260, y: 1420 }, { x: 540, y: 1520 }, { x: 820, y: 1420 }];

    for (let i = 0; i < list.length; i++) {
      const pt = list[i];
      spawnArenaLightningStrike(pt.x, pt.y, rgb, nowT + i * 55, 840, pt.r || 114);
      if (K.fx && K.fx.count < 340) {
        K.fx.emit('spark', { x: pt.x, y: pt.y, count: 12, spread: 64, color: rgb, strong: true, layer: 'top' });
      }
    }
    if (playSound) playSynth('thunder');
    if (K.fx) {
      K.fx.shake({ intensity: shakeIntensity, duration: shakeDuration });
      K.fx.flash({ color: '224,242,254', strength: flashStrength, duration: 150 });
    }
  }

  // Hiệu ứng chớp sáng sấm sét toàn màn hình từ fx.js mỗi khi Boss tấn công ngược người xem
  function triggerBossLightningFlash({ tier = 1, isRetaliate = false, blastRgb = '125,211,252' } = {}) {
    if (!K.fx) return;
    clearLightningTimers();
    const strong = tier >= 2 || isRetaliate;
    const stormRgb = tier >= 3 ? '254,202,202' : '186,230,253';
    const boltRgb = tier >= 3 ? '248,113,113' : '125,211,252';
    const nowT = performance.now();

    // Nhịp 1 (0ms): Chớp lòa trắng-xanh toàn màn hình + cột sét dọc + tia điện fx.js
    K.fx.flash({ color: '240,249,255', strength: tier >= 3 ? 0.62 : strong ? 0.52 : 0.44, duration: 155 });
    K.fx.rays({ x: BOSS_X, y: 120, color: stormRgb, count: tier >= 3 ? 12 : 8, duration: 520 });
    const boltXs = tier >= 3 ? [220, 540, 860] : strong ? [280, 800] : [BOSS_X + (Math.random() - 0.5) * 320];
    boltXs.forEach((bx) => {
      const jitterX = clamp(bx + (Math.random() - 0.5) * 110, 120, W - 120);
      K.fx.pillar(jitterX, H, { height: H, width: tier >= 3 ? 64 : 48, color: stormRgb, duration: 290 });
      spawnScreenLightningBolt(jitterX, boltRgb, nowT, 320);
    });
    if (K.fx.count < 420) {
      K.fx.emit('boss-lightning', {
        x: W / 2,
        y: H * 0.48,
        spread: W * 0.46,
        spreadY: H * 0.68,
        count: tier >= 3 ? 28 : strong ? 22 : 16,
        color: stormRgb,
        strong: true,
        layer: 'top',
      });
    }

    // Nhịp 2 (+115ms): Chớp giật sấm sét hồi âm lần 2 phủ khắp màn hình
    lightningTimers.push(setTimeout(() => {
      if (!K.fx || boss.phase === 'BOSS_DEFEATED') return;
      K.fx.flash({ color: stormRgb, strength: tier >= 3 ? 0.48 : strong ? 0.38 : 0.32, duration: 220 });
      K.fx.shake({ intensity: tier >= 3 ? 15 : 11, duration: 240 });
      const bx2 = clamp(180 + Math.random() * (W - 360), 120, W - 120);
      K.fx.pillar(bx2, H, { height: H, width: 42, color: '240,249,255', duration: 240 });
      spawnScreenLightningBolt(bx2, '186,230,253', performance.now(), 280);
      if (K.fx.count < 420) {
        K.fx.emit('boss-lightning', {
          x: bx2,
          y: H * 0.5,
          spread: 180,
          spreadY: H * 0.6,
          count: 14,
          color: '240,249,255',
          strong: true,
          layer: 'top',
        });
      }
    }, 115));

    // Nhịp 3 (+255ms): Dư chấn chớp sáng cuối cho Pha 2 / Pha 3 hoặc đòn phản công mạnh
    if (strong) {
      lightningTimers.push(setTimeout(() => {
        if (!K.fx || boss.phase === 'BOSS_DEFEATED') return;
        K.fx.flash({ color: blastRgb, strength: tier >= 3 ? 0.34 : 0.24, duration: 290 });
        if (tier >= 3) {
          spawnScreenLightningBolt(clamp(W / 2 + (Math.random() - 0.5) * 480, 120, W - 120), boltRgb, performance.now(), 260);
        }
      }, 255));
    }
  }

  function startBossCounterAttack(reason = 'timer', nowT = performance.now()) {
    if (!isBossCombatPhase()) return;
    if (boss.attackState !== 'IDLE') return;
    const def = currentBossDef();
    const combat = currentBossCombatStats();
    const isBerserk = boss.berserk;
    const skill = dequeueNextBossSkill(def);
    const nextQueued = peekNextBossSkill(def);

    boss.currentSkill = skill;
    boss.activeChargeMs = Math.max(380, Math.round(combat.chargeMs * (skill.chargeMul || 1)));
    boss.activeBlastMs = Math.max(880, Math.round(combat.blastMs * (skill.blastMul || 1)));
    boss.attackState = 'CHARGING';
    boss.attackStartedAt = nowT;
    boss.attackReason = reason;
    boss.lastAttackAt = nowT;

    const blastRgb = skill.rgb;
    playSynth('roar');
    if (K.fx) {
      // Chớp sét báo hiệu ngắn khi Boss bắt đầu tụ chưởng phản công
      K.fx.flash({ color: isBerserk ? '254,202,202' : '215,240,255', strength: isBerserk ? 0.3 : 0.22, duration: 135 });
      if (K.fx.count < 360) {
        K.fx.halo(BOSS_X, BOSS_TARGET_Y, {
          radius: isBerserk ? 240 : boss.phaseTier >= 3 ? 215 : boss.phaseTier === 2 ? 190 : 170,
          color: blastRgb,
          duration: boss.activeChargeMs,
          layer: 'bossFx',
        });
        K.fx.emit('boss-lightning', {
          x: BOSS_X,
          y: BOSS_TARGET_Y,
          spread: 140,
          spreadY: 160,
          count: isBerserk ? 14 : 10,
          color: isBerserk ? '254,202,202' : '186,230,253',
          layer: 'top',
        });
      }
    }
    const prefix = isBerserk ? '🩸 BERSERK' : reason === 'retaliate' ? '🔥 PHẢN CÔNG' : `⚡ PHA ${boss.phaseTier}`;
    K.hud.toast(`${prefix} · ${skill.icon} ${skill.displayName} · Tiếp: ${nextQueued.icon} ${nextQueued.shortName}`, 2600);
    syncBossHud(false);
  }

  function releaseBossBlast(nowT = performance.now()) {
    const def = currentBossDef();
    const combat = currentBossCombatStats();
    const skill = boss.currentSkill || peekNextBossSkill(def);
    const isRetaliate = boss.attackReason === 'retaliate';
    const isBerserk = boss.berserk;
    const tier = boss.phaseTier;
    const blastColor = skill.color;
    const blastRgb = skill.rgb;
    const blastDur = boss.activeBlastMs || combat.blastMs;
    boss.attackState = 'RELEASING';
    boss.attackStartedAt = nowT;
    boss.attackPoseUntil = Math.max(boss.attackPoseUntil, nowT + Math.min(blastDur, 1050));

    // Lấy đối tượng chưởng lực từ Pool & phân bố cầu năng lượng theo hình thái chiêu thức trong hàng đợi
    const people = K.scene?.people?.() || [];
    const orbCount = clamp(
      combat.orbCount + (skill.orbDelta || 0) + (isRetaliate && tier === 1 ? 1 : 0),
      3,
      BOSS_BLAST_MAX_ORBS,
    );
    const delayStep = isBerserk ? 44 : tier >= 3 ? 58 : 70;
    const bl = bossBlastPool.acquire(true);
    bl.born = nowT;
    bl.dur = blastDur;
    bl.pattern = skill.pattern;
    bl.phaseTier = tier;
    bl.berserk = isBerserk;
    bl.color = blastColor;
    bl.rgb = blastRgb;
    bl.skillName = skill.displayName;
    bl.strong = isBerserk || isRetaliate || tier >= 2 || skill.pattern === 'apocalypse_barrage';

    for (let i = 0; i < orbCount; i++) {
      const orb = bl.orbs[i];
      if (skill.pattern === 'shock_ring') {
        // Bố trí cầu xung kích theo vòng tròn lan tỏa khắp sàn đấu
        const ang = (i / orbCount) * Math.PI * 2 + Math.PI * 0.12;
        orb.tx = clamp(BOSS_X + Math.cos(ang) * 345, 140, W - 140);
        orb.ty = clamp(1360 + Math.sin(ang) * 230, 1080, 1700);
      } else if (skill.pattern === 'thunder_rain') {
        // Cột sét giáng đều theo các làn dọc từ trên xuống
        const laneX = 155 + ((W - 310) * (i + 0.5)) / orbCount + (Math.random() - 0.5) * 45;
        orb.tx = clamp(laneX, 140, W - 140);
        orb.ty = 1140 + (i % 3) * 185 + Math.random() * 80;
      } else if (skill.pattern === 'cross_beam') {
        // Cầu năng lượng đan chéo theo 2 đường chéo chữ X
        const frac = orbCount > 1 ? i / (orbCount - 1) : 0.5;
        const diagLeftToRight = i % 2 === 0;
        const cx = diagLeftToRight ? 180 + frac * (W - 360) : (W - 180) - frac * (W - 360);
        orb.tx = clamp(cx, 140, W - 140);
        orb.ty = clamp(1120 + frac * 520, 1080, 1700);
      } else if (people.length > 0 && i < people.length) {
        const pick = people[(Math.floor(Math.random() * people.length) + i) % people.length];
        orb.tx = clamp(pick.x, 140, W - 140);
        orb.ty = clamp(pick.y - 40, 1080, 1720);
      } else {
        const spreadX = 160 + ((W - 320) * (i + 0.5)) / orbCount + (Math.random() - 0.5) * 70;
        orb.tx = clamp(spreadX, 140, W - 140);
        orb.ty = 1180 + Math.random() * 480;
      }
      orb.delay = i * delayStep;
      orb.burstDone = false;
    }
    bl.orbCount = orbCount;

    playSynth(skill.sfx || 'bossBlast');
    playSynth('thunder');
    const boltTier = isBerserk ? 4 : Math.min(4, tier + (skill.boltBonus >= 2 ? 1 : 0));
    triggerBossLightningFlash({ tier: boltTier, isRetaliate: isRetaliate || isBerserk || skill.boltBonus >= 1, blastRgb });
    // Giáng thêm sấm sét trực tiếp xuống mặt sân đấu tại các điểm rơi của kỹ năng diện rộng
    const isAoeBlast = skill.pattern === 'shock_ring' || skill.pattern === 'thunder_rain' || skill.pattern === 'cross_beam' || skill.pattern === 'apocalypse_barrage';
    if (isAoeBlast && orbCount > 0) {
      const boltTargets = [];
      const strikeCount = Math.min(3, orbCount);
      for (let s = 0; s < strikeCount; s++) {
        const idx = Math.floor((s * orbCount) / strikeCount);
        const o = bl.orbs[idx];
        if (o) boltTargets.push({ x: o.tx, y: o.ty, r: 108 });
      }
      triggerArenaLightningStorm(boltTargets, {
        rgb: isBerserk ? '255,96,96' : '125,211,252',
        shakeIntensity: Math.min(18, 9 + tier * 2),
        shakeDuration: 420,
        flashStrength: 0.22,
        nowT,
        playSound: false,
      });
    }
    if (K.fx) {
      const baseShake = isBerserk ? 20 : tier >= 3 ? 17 : tier === 2 || isRetaliate ? 14 : 12;
      K.fx.shake({
        intensity: Math.min(25, baseShake + (skill.shakeBonus || 0)),
        duration: isBerserk ? 760 : tier >= 3 ? 700 : 580,
      });
      if (K.fx.count < 360) {
        K.fx.rays({ x: BOSS_X, y: BOSS_TARGET_Y, color: blastRgb, count: isBerserk ? 16 : tier >= 3 ? 14 : 10, duration: blastDur });
        K.fx.emit('boss-blast', {
          x: BOSS_X,
          y: BOSS_TARGET_Y + 40,
          count: isBerserk ? 40 : tier >= 3 ? 34 : tier === 2 || isRetaliate ? 26 : 18,
          spread: isBerserk ? 125 : tier >= 3 ? 110 : 80,
          color: blastRgb,
          strong: true,
          layer: 'bossFx',
        });
      }
    }

    // Cho vài chiến binh trên màn hình phản ứng né đòn theo đúng tên chiêu thức Boss
    const shouts = isBerserk
      ? ['BOSS CUỒNG NỘ RỒI!', 'DỒN DAME KẾT LIỄU NGAY!', `NÉ ${skill.shortName.toUpperCase()}!`]
      : tier >= 3
        ? ['NGUY HIỂM! PHA 3 RỒI!', `CẨN THẬN ${skill.shortName.toUpperCase()}!`, 'DỒN SÁT THƯƠNG KẾT LIỄU!']
        : [`Á! Né ${skill.shortName}!`, 'Chặn đòn đi anh em!', 'Boss đổi chiêu rồi!', 'Giữ đội hình!'];
    const reactCount = Math.min(isBerserk || tier >= 3 ? 4 : 3, people.length);
    for (let i = 0; i < reactCount; i++) {
      const p = people[Math.floor(Math.random() * people.length)];
      if (p && !p.bubble) K.scene.P.say(p, shouts[i % shouts.length], 1900);
    }

    syncBossHud(false);
  }

  // ---------- Kỹ năng đặc biệt ngẫu nhiên định kỳ của Boss: Triệu hồi Lính nhỏ / Vùng sát thương diện rộng / Khiên Hắc Ám ----------
  function summonBossMinions(nowT = performance.now()) {
    const def = currentBossDef();
    const theme = MINION_THEMES[def.id] || MINION_THEMES.golem;
    const slots = MAX_BOSS_MINIONS - bossMinions.length;
    if (slots <= 0) return false;
    const count = Math.min(slots, boss.berserk || boss.phaseTier >= 3 ? 3 : 2);
    const minionMaxHp = Math.max(360, Math.round(boss.maxHp * (boss.phaseTier >= 3 ? 0.055 : 0.045)));
    const anchorXs = [210, 355, 725, 870, 540];

    for (let i = 0; i < count; i++) {
      // Chọn vị trí trống hai bên bệ Boss để lính không chồng lên nhau
      let bestX = anchorXs[(minionSeq + i) % anchorXs.length];
      let bestDist = -1;
      for (const cand of anchorXs) {
        let minD = 9999;
        for (const m of bossMinions) minD = Math.min(minD, Math.abs(m.homeX - cand));
        if (minD > bestDist) {
          bestDist = minD;
          bestX = cand;
        }
      }
      const x = clamp(bestX + (Math.random() - 0.5) * 34, 150, W - 150);
      const y = 925 + (i % 2) * 58 + (Math.random() - 0.5) * 24;
      minionSeq += 1;
      bossMinions.push({
        id: minionSeq,
        name: theme.name,
        shape: theme.shape,
        color: theme.color,
        rgb: theme.rgb,
        x,
        y,
        homeX: x,
        homeY: y,
        hp: minionMaxHp,
        maxHp: minionMaxHp,
        born: nowT,
        hitFlash: 0,
        recoilY: 0,
        phaseOffset: Math.random() * Math.PI * 2,
        nextZapAt: nowT + 3400 + Math.random() * 2400,
      });
      spawnImpact('summon', x, y, theme.color, nowT, 720);
      if (K.fx && K.fx.count < 320) {
        K.fx.emit('spark', { x, y: y - 20, count: 10, spread: 42, color: theme.rgb, layer: 'bossFx' });
      }
    }

    boss.attackPoseUntil = Math.max(boss.attackPoseUntil, nowT + 780);
    playSynth('roar');
    if (K.fx) K.fx.shake({ intensity: 9, duration: 360 });
    K.hud.toast(`👹 ${def.name.toUpperCase()} TRIỆU HỒI ${count} ${theme.name.toUpperCase()}! HẠ LÍNH ĐỂ PHÁ GIẢM SÁT THƯƠNG!`, 3400);
    return true;
  }

  function damageBossMinions(user, incomingDmg, isAoe, nowT = performance.now()) {
    if (bossMinions.length === 0) return;
    const hitTargets = isAoe
      ? bossMinions.slice()
      : [bossMinions.reduce((lo, m) => (m.hp < lo.hp ? m : lo), bossMinions[0])];
    const ratio = isAoe ? 0.95 : 0.65;
    const dmgPerMinion = Math.max(25, Math.round(incomingDmg * ratio));

    for (const m of hitTargets) {
      if (m.hp <= 0) continue;
      m.hp = Math.max(0, m.hp - dmgPerMinion);
      m.hitFlash = 1;
      m.recoilY = Math.min(18, m.recoilY + (isAoe ? 14 : 9));
      if (m.hp <= 0) {
        spawnImpact('meteor', m.x, m.y - 24, m.color, nowT, 520);
        if (K.fx && K.fx.count < 320) {
          K.fx.emit('spark', { x: m.x, y: m.y - 26, count: 14, spread: 58, color: m.rgb, strong: true, layer: 'bossFx' });
        }
        playSynth('slash');
        const bonusDmg = Math.max(120, Math.round(m.maxHp * 0.45));
        if (settings.showDamageNumbers !== false) {
          spawnDmgPopup(m.x, m.y - 72, `HẠ LÍNH! +${fmt(bonusDmg)}`, '#fde047', 28, nowT, 950);
        }
        // Hạ lính nổ sát thương dội thẳng vào Boss
        if (boss.hp > 0 && isBossCombatPhase()) {
          applyDamageToBoss(user, bonusDmg, {
            color: '#fde047',
            fxSource: 'command',
            skipMinionCleave: true,
            ignoreShield: true,
          });
        }
      } else if (settings.showDamageNumbers !== false && allowFx(`minion:pop:${m.id}`, 240, 999)) {
        spawnDmgPopup(m.x + (Math.random() - 0.5) * 28, m.y - 54, `-${fmt(dmgPerMinion)}`, m.color, 24, nowT, 640);
      }
    }

    for (let i = bossMinions.length - 1; i >= 0; i--) {
      if (bossMinions[i].hp <= 0) bossMinions.splice(i, 1);
    }
  }

  function spawnBossHazardZones(nowT = performance.now()) {
    const def = currentBossDef();
    const slots = MAX_HAZARD_ZONES - hazardZones.length;
    if (slots <= 0) return false;
    const count = Math.min(slots, boss.berserk || boss.phaseTier >= 3 ? 3 : 2);
    const people = K.scene?.people?.() || [];
    const zoneRgb = boss.berserk ? '255,34,34' : boss.phaseTier >= 3 ? '239,68,68' : def.rgb;
    const zoneColor = boss.berserk ? '#ff2222' : boss.phaseTier >= 3 ? '#ef4444' : def.color;
    const warnMs = boss.berserk ? 1250 : boss.phaseTier >= 3 ? 1450 : 1650;
    const activeMs = 3200;

    const spawnedTargets = [];
    for (let i = 0; i < count; i++) {
      let zx = 220 + ((W - 440) * (i + 0.5)) / count + (Math.random() - 0.5) * 90;
      let zy = 1320 + Math.random() * 290;
      if (people.length > 0) {
        const pick = people[Math.floor(Math.random() * people.length)];
        if (pick) {
          zx = clamp(pick.x + (Math.random() - 0.5) * 50, 175, W - 175);
          zy = clamp(pick.y - 10 + (Math.random() - 0.5) * 40, 1250, 1650);
        }
      }
      const radius = (boss.berserk ? 132 : 112 + (boss.phaseTier >= 3 ? 12 : 0)) + currentBossEvolution().effectiveRank * 5;
      hazardZones.push({
        x: zx,
        y: zy,
        bossId: def.id,
        evoRank: currentBossEvolution().effectiveRank,
        radius,
        warnMs,
        activeMs,
        born: nowT,
        color: zoneColor,
        rgb: zoneRgb,
        erupted: false,
        lastTickAt: 0,
      });
      spawnedTargets.push({ x: zx, y: zy, r: radius });
    }

    boss.attackPoseUntil = Math.max(boss.attackPoseUntil, nowT + 860);
    playSynth('roar');
    // Sấm sét đánh thẳng xuống từng vùng sát thương diện rộng trên sân đấu + rung nhẹ màn hình tạo uy lực
    triggerArenaLightningStorm(spawnedTargets, {
      rgb: boss.berserk ? '255,96,96' : '125,211,252',
      shakeIntensity: boss.berserk ? 11 : 8.5,
      shakeDuration: 380,
      flashStrength: 0.24,
      nowT,
    });
    // Cảnh báo người xem đang đứng trong vùng đỏ sắp nổ
    const warned = people.filter((p) => hazardZones.some((z) => Math.hypot(p.x - z.x, p.y - z.y) <= z.radius + 25));
    for (let i = 0; i < Math.min(3, warned.length); i++) {
      if (!warned[i].bubble) K.scene.P.say(warned[i], i % 2 ? '⚠ Vùng lửa dưới chân!' : 'Chạy mau, sắp nổ!', 1500);
    }
    K.hud.toast(`⚡ ${def.name.toUpperCase()} GIÁNG SẤM SÉT TẠO ${count} VÙNG SÁT THƯƠNG DIỆN RỘNG!`, 3300);
    return true;
  }

  // Kỹ năng đặc biệt mở khóa từ Tiến Hóa Bậc II+: Ma Trận Pháo Quang từ các ấn thạch quỹ đạo
  function spawnBossOrbitalBarrage(nowT = performance.now()) {
    const def = currentBossDef();
    const evo = currentBossEvolution();
    const slots = MAX_ORBITAL_BEAMS - orbitalBeams.length;
    if (slots <= 0) return false;
    const count = Math.min(slots, evo.effectiveRank >= 3 ? 4 : 3);
    const beamColor = boss.berserk ? '#ff2a2a' : (evo.accentColor || def.color);
    const beamRgb = boss.berserk ? '255,42,42' : (evo.accentRgb || def.rgb);
    const warnMs = boss.berserk ? 950 : 1180;
    const fireMs = 960;
    const lanes = count === 4 ? [190, 415, 665, 890] : [220, 540, 860];

    for (let i = 0; i < count; i++) {
      const tx = clamp(lanes[i % lanes.length] + (Math.random() - 0.5) * 65, 160, W - 160);
      const ty = 1340 + (i % 2) * 190 + (Math.random() - 0.5) * 70;
      const sx = clamp(BOSS_X + (i - (count - 1) / 2) * 150, 180, W - 180);
      const sy = BOSS_TARGET_Y - 120 - (i % 2) * 36;
      orbitalBeams.push({
        sx,
        sy,
        tx,
        ty,
        width: 56 + evo.effectiveRank * 8,
        born: nowT + i * 110,
        warnMs,
        fireMs,
        fired: false,
        color: beamColor,
        rgb: beamRgb,
      });
    }

    boss.attackPoseUntil = Math.max(boss.attackPoseUntil, nowT + 1150);
    playSynth('evo');
    if (K.fx) {
      K.fx.flash({ color: beamRgb, strength: 0.24, duration: 240 });
      K.fx.shake({ intensity: 11, duration: 360 });
    }
    K.hud.toast(`✦ ${def.name.toUpperCase()} [${evo.badge}] KHAI MỞ MA TRẬN PHÁO QUANG ×${count}!`, 3500);
    return true;
  }

  function activateBossDarkShield(nowT = performance.now()) {
    if (boss.shieldHp > 0) return false;
    const def = currentBossDef();
    const evo = currentBossEvolution();
    const pct = (boss.berserk ? 0.14 : boss.phaseTier >= 3 ? 0.12 : 0.10) + evo.effectiveRank * 0.012;
    const shieldAmount = Math.max(450, Math.round(boss.maxHp * pct));
    boss.shieldMaxHp = shieldAmount;
    boss.shieldHp = shieldAmount;
    boss.shieldStartedAt = nowT;
    boss.shieldUntil = nowT + DARK_SHIELD_DURATION_MS;
    boss.attackPoseUntil = Math.max(boss.attackPoseUntil, nowT + 740);

    playSynth('roar');
    if (K.fx) {
      K.fx.flash({ color: '192,132,252', strength: 0.24, duration: 240 });
      if (K.fx.count < 320) {
        K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 245, color: '192,132,252', duration: 900, layer: 'bossFx' });
      }
    }
    const label = evo.effectiveRank >= 1 ? 'KẾT GIỚI TIẾN HÓA' : 'KHIÊN HẮC ÁM';
    K.hud.toast(`🛡️ ${def.name.toUpperCase()} BẬT ${label} (${fmt(shieldAmount)} HP)! PHÁ TRONG 10s ĐỂ LÀM CHOÁNG BOSS!`, 3600);
    return true;
  }

  function onBossShieldBroken(user, nowT = performance.now()) {
    const evo = currentBossEvolution();
    boss.shieldHp = 0;
    boss.shieldMaxHp = 0;
    boss.shieldUntil = 0;
    boss.staggerUntil = Math.max(boss.staggerUntil, nowT + 950);
    boss.damageStartedAt = nowT;
    boss.damageUntil = Math.max(boss.damageUntil, nowT + 950);
    playSynth('crit');
    if (K.fx) {
      K.fx.shake({ intensity: 18, duration: 520 });
      K.fx.flash({ color: '253,224,71', strength: 0.34, duration: 320 });
      if (K.fx.count < 340) {
        K.fx.emit('spark', { x: BOSS_X, y: BOSS_TARGET_Y, count: 28, spread: 130, color: '253,224,71', strong: true, layer: 'bossFx' });
      }
    }
    spawnImpact('gift_heavy', BOSS_X, BOSS_TARGET_Y, '#fde047', nowT, 640);
    const shatterBonus = Math.max(300, Math.round(boss.maxHp * (0.05 + evo.effectiveRank * 0.01)));
    K.hud.toast(`💥 PHÁ KHIÊN THÀNH CÔNG! BOSS CHOÁNG & CHỊU +${fmt(shatterBonus)} SÁT THƯƠNG PHẢN CHẤN!`, 3400);
    if (boss.hp > 0 && isBossCombatPhase()) {
      applyDamageToBoss(user, shatterBonus, {
        color: '#fde047',
        heavy: true,
        fxSource: 'command',
        skipMinionCleave: true,
        ignoreShield: true,
        isShieldBreak: true,
      });
    }
  }

  const SPECIAL_CAST_PALETTES = {
    summon_minions: { color: '#38bdf8', rgb: '56,189,248', coreRgb: '224,242,254' },
    aoe_hazard_zones: { color: '#fb923c', rgb: '251,146,60', coreRgb: '254,243,199' },
    dark_shield_nova: { color: '#e879f9', rgb: '232,121,249', coreRgb: '250,232,255' },
    orbital_barrage: { color: '#fde047', rgb: '253,224,71', coreRgb: '255,252,225' },
  };

  function triggerBossSpecialCastGlow(skillId, nowT = performance.now()) {
    const def = currentBossDef();
    const pal = SPECIAL_CAST_PALETTES[skillId] || {
      color: def.color || '#fde047',
      rgb: def.rgb || '253,224,71',
      coreRgb: '255,250,215',
    };
    boss.specialCastId = skillId || '';
    boss.specialCastStartedAt = nowT;
    boss.specialCastUntil = nowT + 1750;
    boss.specialCastColor = pal.color;
    boss.specialCastRgb = pal.rgb;
    boss.specialCastCoreRgb = pal.coreRgb;
    if (K.fx && K.fx.count < 360) {
      K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 240, color: pal.rgb, duration: 920, layer: 'bossFx' });
      K.fx.rays({ x: BOSS_X, y: BOSS_TARGET_Y - 12, color: pal.rgb, count: 12, duration: 1150 });
    }
  }

  function triggerBossSpecialSkill(nowT = performance.now(), forcedId = null) {
    if (!forcedId && (!isBossCombatPhase() || boss.attackState !== 'IDLE')) return false;
    const evo = currentBossEvolution();
    const unlocked = evo.unlockedSpecials || ['summon_minions', 'aoe_hazard_zones', 'dark_shield_nova'];
    let pick = forcedId;
    if (!pick) {
      const pool = [];
      if (unlocked.includes('summon_minions') && bossMinions.length < MAX_BOSS_MINIONS) pool.push('summon_minions');
      if (unlocked.includes('aoe_hazard_zones') && hazardZones.length < MAX_HAZARD_ZONES) pool.push('aoe_hazard_zones');
      if (unlocked.includes('dark_shield_nova') && boss.shieldHp <= 0) pool.push('dark_shield_nova');
      if (unlocked.includes('orbital_barrage') && orbitalBeams.length === 0) pool.push('orbital_barrage');
      if (pool.length === 0) {
        boss.nextSpecialAt = nowT + nextSpecialDelayMs();
        return false;
      }
      const filtered = pool.length > 1 ? pool.filter((id) => id !== boss.lastSpecialId) : pool;
      pick = filtered[Math.floor(Math.random() * filtered.length)] || pool[0];
    }
    let ok = false;
    if (pick === 'summon_minions') ok = summonBossMinions(nowT);
    else if (pick === 'aoe_hazard_zones') ok = spawnBossHazardZones(nowT);
    else if (pick === 'dark_shield_nova') ok = activateBossDarkShield(nowT);
    else if (pick === 'orbital_barrage') ok = spawnBossOrbitalBarrage(nowT);
    if (ok) {
      boss.lastSpecialId = pick;
      triggerBossSpecialCastGlow(pick, nowT);
    }
    boss.nextSpecialAt = nowT + nextSpecialDelayMs();
    return ok;
  }

  function updateBossSpecialEntities(t, dt) {
    // 1. Cập nhật Khiên Hắc Ám / Kết Giới Tiến Hóa: hết giờ chưa phá → phát nổ & hồi 3% máu
    if (boss.shieldHp > 0 && boss.shieldUntil > 0 && t >= boss.shieldUntil) {
      boss.shieldHp = 0;
      boss.shieldMaxHp = 0;
      boss.shieldUntil = 0;
      if (isBossCombatPhase() && boss.hp > 0) {
        const healAmt = Math.max(150, Math.round(boss.maxHp * 0.03));
        boss.hp = Math.min(boss.maxHp, boss.hp + healAmt);
        playSynth('bossBlast');
        if (K.fx) {
          K.fx.shake({ intensity: 16, duration: 500 });
          K.fx.flash({ color: '192,132,252', strength: 0.32, duration: 300 });
          if (K.fx.count < 320) {
            K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 340, color: '192,132,252', duration: 900, layer: 'bossFx' });
          }
        }
        if (settings.showDamageNumbers !== false) {
          spawnDmgPopup(BOSS_X, BOSS_TARGET_Y - 90, `PHẢN CHẤN +${fmt(healAmt)} HP`, '#e879f9', 32, t, 1100);
        }
        K.hud.toast(`💜 KHIÊN HẮC ÁM PHÁT NỔ! BOSS HẤP THỤ +${fmt(healAmt)} HP!`, 3000);
        syncBossHud(false);
      }
    }

    // 2. Cập nhật Lính Nhỏ triệu hồi
    for (let i = bossMinions.length - 1; i >= 0; i--) {
      const m = bossMinions[i];
      m.hitFlash = Math.max(0, m.hitFlash - dt / 180);
      m.recoilY = Math.max(0, m.recoilY - dt * 0.06);
      m.x = m.homeX + Math.sin(t / 460 + m.phaseOffset) * 14;
      m.y = m.homeY + Math.cos(t / 340 + m.phaseOffset) * 7 - m.recoilY;
      if (isBossCombatPhase() && t >= m.nextZapAt) {
        m.nextZapAt = t + 4200 + Math.random() * 2600;
        const people = K.scene?.people?.() || [];
        if (people.length > 0 && K.fx && K.fx.count < 280) {
          const target = people[Math.floor(Math.random() * people.length)];
          if (target) {
            K.fx.emit('spark', { x: target.x, y: target.y - 45, count: 6, spread: 30, color: m.rgb, layer: 'top' });
            if (!target.bubble && Math.random() < 0.45) {
              K.scene.P.say(target, `Á! ${m.name} đánh kìa!`, 1500);
            }
          }
        }
      }
    }

    // 3. Cập nhật Vùng Sát Thương Diện Rộng
    for (let i = hazardZones.length - 1; i >= 0; i--) {
      const z = hazardZones[i];
      const age = t - z.born;
      if (age >= z.warnMs + z.activeMs) {
        hazardZones.splice(i, 1);
        continue;
      }
      if (!z.erupted && age >= z.warnMs) {
        z.erupted = true;
        z.lastTickAt = t;
        playSynth('bossBlast');
        spawnArenaLightningStrike(z.x, z.y, boss.berserk ? '255,96,96' : '125,211,252', t, 760, z.radius * 1.1);
        playSynth('thunder');
        if (K.fx) {
          K.fx.shake({ intensity: 10.5, duration: 400 });
          K.fx.flash({ color: '224,242,254', strength: 0.2, duration: 140 });
          if (K.fx.count < 320) {
            K.fx.halo(z.x, z.y, { radius: z.radius * 1.45, color: z.rgb, duration: 700, layer: 'top' });
            K.fx.emit('ember', { x: z.x, y: z.y, count: 18, spread: z.radius * 0.72, color: z.rgb, strong: true, layer: 'top' });
          }
        }
        spawnImpact('meteor', z.x, z.y, z.color, t, 560);
        const people = K.scene?.people?.() || [];
        const victims = people.filter((p) => Math.hypot(p.x - z.x, p.y - z.y) <= z.radius + 18);
        const hitShouts = ['Á! Trúng vùng lửa!', 'Choáng quá anh em!', 'Nóng rát quá!', 'Mau cứu đồng đội!'];
        for (let v = 0; v < Math.min(4, victims.length); v++) {
          const p = victims[v];
          if (!p.bubble) K.scene.P.say(p, hitShouts[v % hitShouts.length], 1700);
        }
        if (victims.length > 0 && combo.count >= 2 && combo.expiresAt > t) {
          combo.expiresAt = Math.max(t + 600, combo.expiresAt - 900);
        }
      } else if (z.erupted && t - z.lastTickAt >= 680) {
        z.lastTickAt = t;
        if (K.fx && K.fx.count < 260) {
          K.fx.emit('ember', {
            x: z.x + (Math.random() - 0.5) * z.radius,
            y: z.y + (Math.random() - 0.5) * (z.radius * 0.45),
            count: 4,
            spread: 28,
            color: z.rgb,
            layer: 'top',
          });
        }
      }
    }

    // 4. Cập nhật Ma Trận Pháo Quang (kỹ năng tiến hóa Bậc II+)
    for (let i = orbitalBeams.length - 1; i >= 0; i--) {
      const bm = orbitalBeams[i];
      const age = t - bm.born;
      if (age < 0) continue;
      if (age >= bm.warnMs + bm.fireMs) {
        orbitalBeams.splice(i, 1);
        continue;
      }
      if (!bm.fired && age >= bm.warnMs) {
        bm.fired = true;
        spawnArenaLightningStrike(bm.tx, bm.ty, bm.rgb || '253,224,71', t, 720, 114);
        playSynth('thunder');
        if (K.fx) {
          K.fx.shake({ intensity: 10, duration: 360 });
          if (K.fx.count < 320) {
            K.fx.halo(bm.tx, bm.ty, { radius: 135, color: bm.rgb, duration: 640, layer: 'top' });
            K.fx.emit('spark', { x: bm.tx, y: bm.ty, count: 16, spread: 75, color: bm.rgb, strong: true, layer: 'top' });
          }
        }
        spawnImpact('lightning', bm.tx, bm.ty, bm.color, t, 540);
        const people = K.scene?.people?.() || [];
        const hitP = people.filter((p) => Math.abs(p.x - bm.tx) <= 85 && Math.abs(p.y - bm.ty) <= 95);
        for (let h = 0; h < Math.min(2, hitP.length); h++) {
          if (!hitP[h].bubble) K.scene.P.say(hitP[h], '⚡ Pháo quang từ ấn thạch!', 1600);
        }
      }
    }
  }

  function drawBossHazardZones(ctx, t) {
    if (hazardZones.length === 0) return;
    ctx.save();
    for (let i = 0; i < hazardZones.length; i++) {
      const z = hazardZones[i];
      const age = t - z.born;
      const rx = z.radius;
      const ry = z.radius * 0.44;
      if (!z.erupted) {
        const k = clamp(age / Math.max(1, z.warnMs), 0, 1);
        const pulse = 0.55 + 0.45 * Math.sin(t / 75);
        // Nền cảnh báo mờ trên sàn
        ctx.fillStyle = `rgba(${z.rgb}, ${0.15 + k * 0.22})`;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Vòng đếm ngược phình dần từ tâm ra mép vùng nổ
        ctx.fillStyle = `rgba(${z.rgb}, ${0.22 + k * 0.36})`;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y, rx * k, ry * k, 0, 0, Math.PI * 2);
        ctx.fill();

        // Ấn rune nguyên tố xoay bên trong vùng cảnh báo
        ctx.save();
        ctx.translate(z.x, z.y);
        ctx.scale(1, 0.44);
        ctx.rotate(t * 0.0014 * (i % 2 ? -1 : 1));
        ctx.strokeStyle = `rgba(255, 236, 179, ${0.42 + pulse * 0.35})`;
        ctx.lineWidth = 3;
        const pts = z.bossId === 'wolf' ? 6 : z.bossId === 'apex' ? 8 : z.bossId === 'treant' ? 5 : 4;
        ctx.beginPath();
        for (let s = 0; s < pts; s++) {
          const a = (s / pts) * Math.PI * 2;
          ctx.moveTo(Math.cos(a) * rx * 0.28, Math.sin(a) * rx * 0.28);
          ctx.lineTo(Math.cos(a) * rx * 0.86, Math.sin(a) * rx * 0.86);
        }
        ctx.stroke();
        ctx.restore();

        // Viền nét đứt xoay cảnh báo
        ctx.save();
        ctx.strokeStyle = `rgba(255, 226, 150, ${0.6 + pulse * 0.38})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 10]);
        ctx.lineDashOffset = -t * 0.08;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Chữ cảnh báo rõ nét ở tâm vùng nổ
        ctx.font = '800 20px "Be Vietnam Pro", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(255, 245, 200, ${0.72 + pulse * 0.28})`;
        ctx.fillText('⚠ NGUY HIỂM', z.x, z.y);
      } else {
        const activeAge = age - z.warnMs;
        const ak = clamp(activeAge / Math.max(1, z.activeMs), 0, 1);
        const fade = ak > 0.72 ? (1 - ak) / 0.28 : 1;
        const burst = ak < 0.16 ? 1 - ak / 0.16 : 0;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gr = ctx.createRadialGradient(z.x, z.y, rx * 0.1, z.x, z.y, rx);
        gr.addColorStop(0, `rgba(255, 235, 170, ${0.58 * fade})`);
        gr.addColorStop(0.5, `rgba(${z.rgb}, ${0.44 * fade})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y, rx * (1 + burst * 0.16), ry * (1 + burst * 0.16), 0, 0, Math.PI * 2);
        ctx.fill();

        if (burst > 0.02) {
          const colH = 400 * burst;
          const colGrad = ctx.createLinearGradient(z.x, z.y, z.x, z.y - colH);
          colGrad.addColorStop(0, `rgba(255, 248, 210, ${0.88 * burst})`);
          colGrad.addColorStop(0.45, `rgba(${z.rgb}, ${0.6 * burst})`);
          colGrad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = colGrad;
          ctx.fillRect(z.x - rx * 0.55, z.y - colH, rx * 1.1, colH);
        }

        ctx.strokeStyle = `rgba(${z.rgb}, ${0.78 * fade})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawBossOrbitalBeams(ctx, t) {
    if (orbitalBeams.length === 0) return;
    ctx.save();
    for (let i = 0; i < orbitalBeams.length; i++) {
      const bm = orbitalBeams[i];
      const age = t - bm.born;
      if (age < 0) continue;
      if (!bm.fired) {
        const k = clamp(age / Math.max(1, bm.warnMs), 0, 1);
        const pulse = 0.55 + 0.45 * Math.sin(t / 60);
        // Cổng ấn thạch tụ năng lượng trên cao
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${bm.rgb}, ${0.55 + k * 0.4})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bm.sx, bm.sy, 22 + k * 14, 0, Math.PI * 2);
        ctx.stroke();

        // Tia ngắm khóa mục tiêu sắc nét
        ctx.strokeStyle = `rgba(${bm.rgb}, ${0.35 + k * 0.5})`;
        ctx.lineWidth = 2 + k * 4;
        ctx.setLineDash([14, 10]);
        ctx.lineDashOffset = -t * 0.14;
        ctx.beginPath();
        ctx.moveTo(bm.sx, bm.sy);
        ctx.lineTo(bm.tx, bm.ty);
        ctx.stroke();
        ctx.setLineDash([]);

        // Vòng khóa mục tiêu trên sàn đấu
        const r = 68 * (1.28 - k * 0.28);
        ctx.strokeStyle = `rgba(255, 240, 175, ${0.55 + pulse * 0.4})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(bm.tx, bm.ty, r, r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        const fk = clamp((age - bm.warnMs) / Math.max(1, bm.fireMs), 0, 1);
        const fade = fk < 0.18 ? fk / 0.18 : 1 - (fk - 0.18) / 0.82;
        const wNow = bm.width * (0.65 + 0.55 * fade);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        // Vỏ tia sáng ngoài
        ctx.strokeStyle = `rgba(${bm.rgb}, ${0.55 * fade})`;
        ctx.lineWidth = wNow;
        ctx.beginPath();
        ctx.moveTo(bm.sx, bm.sy);
        ctx.lineTo(bm.tx, bm.ty);
        ctx.stroke();
        // Lõi trắng chói bên trong
        ctx.strokeStyle = `rgba(255, 250, 225, ${0.92 * fade})`;
        ctx.lineWidth = Math.max(6, wNow * 0.34);
        ctx.beginPath();
        ctx.moveTo(bm.sx, bm.sy);
        ctx.lineTo(bm.tx, bm.ty);
        ctx.stroke();
        // Vụ nổ tại điểm chạm sàn
        const blastR = 86 + (1 - fade) * 44;
        const bg = ctx.createRadialGradient(bm.tx, bm.ty, 6, bm.tx, bm.ty, blastR);
        bg.addColorStop(0, `rgba(255, 252, 220, ${0.85 * fade})`);
        bg.addColorStop(0.5, `rgba(${bm.rgb}, ${0.52 * fade})`);
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(bm.tx, bm.ty, blastR, blastR * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawBossMinions(ctx, t) {
    if (bossMinions.length === 0) return;
    const evoRank = currentBossEvolution().effectiveRank;
    ctx.save();
    for (let i = 0; i < bossMinions.length; i++) {
      const m = bossMinions[i];
      const spawnK = clamp((t - m.born) / 360, 0, 1);
      const sc = 0.35 + 0.65 * spawnK;

      // Dây năng lượng liên kết từ Lính Nhỏ lên Boss
      if (boss.phase !== 'BOSS_DEFEATED') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(${m.rgb}, ${0.34 + 0.2 * Math.sin(t / 150 + i)})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 10]);
        ctx.lineDashOffset = -t * 0.06;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y - 28);
        ctx.quadraticCurveTo((m.x + BOSS_X) * 0.5, m.y - 120, BOSS_X, BOSS_TARGET_Y + 35);
        ctx.stroke();
        ctx.restore();
      }

      // Đổ bóng dưới chân lính
      ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + 18, 32 * sc, 10 * sc, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vẽ thân Lính Nhỏ riêng biệt cho 5 nguyên tố Boss
      ctx.save();
      ctx.translate(m.x, m.y - 12);
      ctx.scale(sc, sc);
      const pulse = 0.5 + 0.5 * Math.sin(t / 180 + m.phaseOffset);

      // Hào quang sau lưng lính (+ vòng rune nhỏ nếu Boss từ Bậc III trở lên)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const og = ctx.createRadialGradient(0, -12, 4, 0, -12, 46);
      og.addColorStop(0, `rgba(${m.rgb}, ${0.52 + pulse * 0.22})`);
      og.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.arc(0, -12, 46, 0, Math.PI * 2);
      ctx.fill();
      if (evoRank >= 2) {
        ctx.strokeStyle = `rgba(${m.rgb}, 0.65)`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -t * 0.05;
        ctx.beginPath();
        ctx.arc(0, -10, 38, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = m.hitFlash > 0.25 ? '#ffffff' : '#141826';
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (m.shape === 'drake') {
        const wingFlap = Math.sin(t / 105 + m.phaseOffset) * 10;
        ctx.moveTo(0, -34);
        ctx.lineTo(14, -22);
        ctx.lineTo(44, -36 - wingFlap);
        ctx.lineTo(30, -2);
        ctx.lineTo(14, 16);
        ctx.lineTo(0, 22);
        ctx.lineTo(-14, 16);
        ctx.lineTo(-30, -2);
        ctx.lineTo(-44, -36 - wingFlap);
        ctx.lineTo(-14, -22);
      } else if (m.shape === 'sentinel') {
        // Thánh Kiếm Hộ Vệ (Ma Thần Vô Cực): thân kiếm giáp + vòng thánh ấn xoay
        ctx.moveTo(0, -40);
        ctx.lineTo(12, -20);
        ctx.lineTo(30, -16);
        ctx.lineTo(14, -2);
        ctx.lineTo(10, 24);
        ctx.lineTo(0, 32);
        ctx.lineTo(-10, 24);
        ctx.lineTo(-14, -2);
        ctx.lineTo(-30, -16);
        ctx.lineTo(-12, -20);
      } else if (m.shape === 'hound') {
        // Băng Hồn Lang: tai sói băng nhọn + bờm tinh thể
        ctx.moveTo(0, -28);
        ctx.lineTo(14, -38);
        ctx.lineTo(24, -18);
        ctx.lineTo(32, -8);
        ctx.lineTo(22, 14);
        ctx.lineTo(0, 20);
        ctx.lineTo(-22, 14);
        ctx.lineTo(-32, -8);
        ctx.lineTo(-24, -18);
        ctx.lineTo(-14, -38);
      } else if (m.shape === 'lantern') {
        // Đèn Hồn Cổ Thụ: lồng đèn cổ chạm khắc + ngọn lửa ngọc bích
        ctx.moveTo(0, -36);
        ctx.lineTo(18, -24);
        ctx.lineTo(22, 4);
        ctx.lineTo(12, 20);
        ctx.lineTo(0, 26);
        ctx.lineTo(-12, 20);
        ctx.lineTo(-22, 4);
        ctx.lineTo(-18, -24);
      } else {
        // Tiểu Ma Nham (Golem): giáp vai sừng đá nhọn
        ctx.moveTo(0, -34);
        ctx.lineTo(11, -24);
        ctx.lineTo(25, -36);
        ctx.lineTo(27, -12);
        ctx.lineTo(20, 14);
        ctx.lineTo(0, 20);
        ctx.lineTo(-20, 14);
        ctx.lineTo(-27, -12);
        ctx.lineTo(-25, -36);
        ctx.lineTo(-11, -24);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lõi nguyên tố giữa ngực & đôi mắt phát sáng
      ctx.fillStyle = m.color;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(8, 2);
      ctx.lineTo(0, 12);
      ctx.lineTo(-8, 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-8, -16, 3.6, 0, Math.PI * 2);
      ctx.arc(8, -16, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Thanh máu nhỏ phía trên đầu Lính Nhỏ
      const bw = 72;
      const bh = 8;
      const bx = m.x - bw / 2;
      const by = m.y - 68;
      const ratio = clamp(m.hp / Math.max(1, m.maxHp), 0, 1);
      ctx.fillStyle = 'rgba(10, 12, 20, 0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = m.color;
      ctx.fillRect(bx, by, bw * ratio, bh);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 1, by - 1, bw + 2, bh + 2);
    }

    const drPct = Math.round(Math.min(MINION_DAMAGE_REDUCTION_CAP, bossMinions.length * MINION_DAMAGE_REDUCTION_EACH) * 100);
    ctx.font = '800 20px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(254, 240, 138, 0.94)';
    ctx.fillText(`👹 ${bossMinions.length} LÍNH HỘ VỆ · GIẢM ${drPct}% DMG LÊN BOSS`, BOSS_X, 882);
    ctx.restore();
  }

  function drawBossDarkShield(ctx, t) {
    if (boss.shieldHp <= 0 || boss.phase === 'BOSS_DEFEATED') return;
    const evo = currentBossEvolution();
    const ratio = clamp(boss.shieldHp / Math.max(1, boss.shieldMaxHp), 0, 1);
    const leftSec = Math.max(0, Math.ceil((boss.shieldUntil - t) / 1000));
    const pulse = 0.5 + 0.5 * Math.sin(t / 130);
    const r = 216 + evo.effectiveRank * 8 + pulse * 10;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sg = ctx.createRadialGradient(BOSS_X, BOSS_TARGET_Y + 6, r * 0.55, BOSS_X, BOSS_TARGET_Y + 6, r);
    sg.addColorStop(0, 'rgba(168, 85, 247, 0.04)');
    sg.addColorStop(0.78, `rgba(192, 132, 252, ${0.24 + pulse * 0.14})`);
    sg.addColorStop(1, `rgba(232, 121, 249, ${0.54 + pulse * 0.2})`);
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(BOSS_X, BOSS_TARGET_Y + 6, r, 0, Math.PI * 2);
    ctx.fill();

    // Lưới lục giác kết giới xoay cho Boss tiến hóa Bậc II+
    if (evo.effectiveRank >= 1) {
      ctx.save();
      ctx.translate(BOSS_X, BOSS_TARGET_Y + 6);
      ctx.rotate(t * 0.0005);
      ctx.strokeStyle = `rgba(245, 208, 254, ${0.42 + pulse * 0.28})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        const px = Math.cos(a) * (r * 0.94);
        const py = Math.sin(a) * (r * 0.94);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = `rgba(232, 121, 249, ${0.68 + pulse * 0.28})`;
    ctx.lineWidth = 4.5;
    ctx.setLineDash([22, 12]);
    ctx.lineDashOffset = t * 0.07;
    ctx.beginPath();
    ctx.arc(BOSS_X, BOSS_TARGET_Y + 6, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const bw = 246;
    const bh = 12;
    const bx = BOSS_X - bw / 2;
    const by = BOSS_FEET_Y + 26;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 12, 28, 0.9)';
    ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
    const barG = ctx.createLinearGradient(bx, by, bx + bw, by);
    barG.addColorStop(0, '#9333ea');
    barG.addColorStop(1, '#e879f9');
    ctx.fillStyle = barG;
    ctx.fillRect(bx, by, bw * ratio, bh);
    ctx.strokeStyle = 'rgba(232, 121, 249, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 4);

    const shieldName = evo.effectiveRank >= 1 ? 'KẾT GIỚI' : 'KHIÊN HẮC ÁM';
    ctx.font = '800 20px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5d0fe';
    ctx.fillText(`🛡️ ${shieldName} ${fmt(boss.shieldHp)} · ${leftSec}s`, BOSS_X, by + 34);
    ctx.restore();
  }

  // ---------- Hiệu ứng hình ảnh bằng Kit.fx (fx.js) — tắt shadowBlur từng hạt để giữ mượt 30 FPS ----------
  if (K.fx?.preset) {
    // Tắt shadowBlur trên các hạt phổ biến (vẫn giữ blend 'lighter' phát sáng sắc nét, giảm >80% tải GPU/CPU)
    K.fx.preset('spark', { glow: false });
    K.fx.preset('ember', { glow: false });
    K.fx.preset('star', { glow: false });
    K.fx.preset('firefly', { glow: false });

    K.fx.preset('boss-hit', {
      life: [240, 460],
      size: [3.5, 7],
      vx: [-220, 220],
      vy: [-200, 95],
      gravity: 260,
      drag: 0.93,
      alpha: 1,
      color: '255,255,255',
      shape: 'streak',
      glow: false,
      blend: 'lighter',
      layer: 'bossFx',
    });
    K.fx.preset('boss-blast', {
      life: [460, 860],
      size: [6, 12],
      vx: [-340, 340],
      vy: [220, 640],
      gravity: 120,
      drag: 0.96,
      alpha: 1,
      color: '255,140,60',
      shape: 'streak',
      glow: false,
      blend: 'lighter',
      layer: 'bossFx',
    });
    K.fx.preset('boss-lightning', {
      life: [180, 380],
      size: [4, 8.5],
      vx: [-360, 360],
      vy: [-260, 480],
      gravity: 40,
      drag: 0.91,
      alpha: 1,
      palette: ['255,255,255', '224,242,254', '125,211,252'],
      shape: 'streak',
      glow: false,
      blend: 'lighter',
      layer: 'top',
    });
    K.fx.preset('boss-crit', {
      life: [260, 560],
      size: [5, 10],
      vx: [-420, 420],
      vy: [-360, 220],
      gravity: 220,
      drag: 0.92,
      alpha: 1,
      palette: ['255,255,255', '253,224,71', '251,146,60', '239,68,68'],
      shape: 'streak',
      glow: false,
      blend: 'lighter',
      layer: 'bossFx',
    });
    K.fx.preset('gift-burst', {
      life: [320, 680],
      size: [4.5, 9.5],
      vx: [-540, 540],
      vy: [-460, 280],
      gravity: 340,
      drag: 0.93,
      alpha: 1,
      palette: ['255,255,255', '253,224,71', '251,146,60', '244,63,94'],
      shape: 'streak',
      glow: false,
      blend: 'lighter',
      layer: 'bossFx',
    });
    K.fx.preset('gift-shatter', {
      life: [500, 950],
      size: [7, 15],
      vx: [-380, 380],
      vy: [-440, -90],
      gravity: 780,
      spin: [-10, 10],
      alpha: 0.98,
      palette: ['255,244,214', '251,191,36', '249,115,22', '239,68,68'],
      shape: 'rect',
      glow: false,
      blend: 'lighter',
      layer: 'bossFx',
    });
  }

  const fxLast = new Map();
  function allowFx(key, cooldownMs, maxParticles = 210) {
    if (!K.fx || K.fx.count >= Math.min(maxParticles, 260)) return false;
    const nowT = performance.now();
    if (nowT - (fxLast.get(key) || -1e9) < cooldownMs) return false;
    fxLast.set(key, nowT);
    return true;
  }

  // Trigger hiệu ứng 'boss-hit' từ fx.js mỗi khi thanh máu Boss giảm (tia trúng đòn + rung nhẹ + flash chớp trắng)
  function triggerBossHitFx({ x = BOSS_X, y = BOSS_TARGET_Y, heavy = false, crit = false, killed = false } = {}) {
    if (!K.fx) return;
    if (allowFx('boss-hit:burst', heavy || crit ? 70 : 120, 360)) {
      K.fx.emit('boss-hit', {
        x,
        y,
        count: heavy ? 16 : crit ? 12 : 7,
        spread: heavy ? 46 : 30,
        strong: heavy || crit,
        layer: 'bossFx',
      });
      K.fx.halo(x, y, {
        radius: heavy ? 128 : crit ? 98 : 74,
        color: '255,255,255',
        duration: heavy ? 280 : 210,
        layer: 'bossFx',
      });
    }
    if (killed) return;
    if (allowFx('boss-hit:shake', heavy ? 90 : 115, 440)) {
      K.fx.shake({
        intensity: heavy ? 9.5 : crit ? 7 : 4.5,
        duration: heavy ? 260 : crit ? 200 : 145,
      });
    }
    if (allowFx('boss-hit:flash', heavy ? 110 : 145, 440)) {
      K.fx.flash({
        color: '255,255,255',
        strength: heavy ? 0.28 : crit ? 0.21 : 0.14,
        duration: heavy ? 210 : crit ? 165 : 130,
      });
    }
  }

  // Hiệu ứng kịch tính khi Boss chịu sát thương lớn từ quà tặng: bùng nổ hạt + mảnh vỡ + sóng xung kích + rung màn hình mạnh
  function triggerHeavyGiftDamageFx({ x = BOSS_X, y = BOSS_TARGET_Y, tier = 1, color = '#fb923c', killed = false } = {}) {
    const nowT = performance.now();
    const isMassive = tier >= 2;
    const fxRgb = color === '#38bdf8'
      ? '56,189,248'
      : color === '#fb7185'
        ? '251,113,133'
        : color === '#facc15' || color === '#f5c451'
          ? '250,204,21'
          : '251,146,60';

    // Giật lùi & rung thân Boss mạnh hơn rõ rệt + chớp viền xung kích
    boss.hitFlash = 1;
    boss.recoilY = Math.min(34, boss.recoilY + (isMassive ? 15 : 8));
    boss.staggerUntil = Math.max(boss.staggerUntil, nowT + (isMassive ? 540 : 340));
    boss.damageStartedAt = nowT;
    boss.damageUntil = Math.max(boss.damageUntil, nowT + (isMassive ? 600 : 420));
    boss.damageDir = boss.damageDir >= 0 ? -1 : 1;
    boss.heavyHitPulse = Math.min(1, Math.max(boss.heavyHitPulse, isMassive ? 1 : 0.68));
    boss.heavyHitRgb = fxRgb;

    // Vòng sóng xung kích kép + 8 tia vỡ lực tại điểm trúng đòn (dùng lại impactPool, không cấp phát rác)
    spawnImpact('gift_heavy', x, y, color || '#fb923c', nowT, isMassive ? 700 : 500);

    if (!K.fx) return;

    // Rung màn hình mạnh theo mức sát thương + dư chấn đợt 2 với đòn quà cực đại
    if (!killed && allowFx('gift-heavy:shake', isMassive ? 180 : 160, 480)) {
      K.fx.shake({
        intensity: isMassive ? 24 : 15,
        duration: isMassive ? 620 : 390,
      });
      if (isMassive) {
        const tid = setTimeout(() => {
          const idx = heavyFxTimers.indexOf(tid);
          if (idx >= 0) heavyFxTimers.splice(idx, 1);
          if (boss.phase === 'BOSS_DEFEATED' || !K.fx) return;
          K.fx.shake({ intensity: 13, duration: 340 });
        }, 210);
        heavyFxTimers.push(tid);
      }
    }

    // Chớp màn hình xung kích theo màu chiêu quà
    if (allowFx('gift-heavy:flash', isMassive ? 200 : 220, 480)) {
      K.fx.flash({
        color: fxRgb,
        strength: isMassive ? 0.34 : 0.2,
        duration: isMassive ? 320 : 200,
      });
    }

    // Bùng nổ hạt năng lượng + mảnh vỡ giáp văng ra từ Boss (giới hạn hạt an toàn cho phòng đông)
    if (allowFx('gift-heavy:burst', isMassive ? 130 : 160, 240)) {
      K.fx.emit('gift-burst', {
        x,
        y,
        count: isMassive ? 24 : 14,
        spread: isMassive ? 68 : 48,
        strong: isMassive,
        layer: 'bossFx',
      });
      K.fx.emit('gift-shatter', {
        x,
        y,
        count: isMassive ? 14 : 8,
        spread: isMassive ? 76 : 52,
        strong: isMassive,
        layer: 'bossFx',
      });
      K.fx.halo(x, y, {
        radius: isMassive ? 245 : 170,
        color: fxRgb,
        duration: isMassive ? 780 : 520,
        layer: 'bossFx',
      });
      if (isMassive) {
        K.fx.rays({
          x,
          y,
          color: fxRgb,
          count: 10,
          duration: 720,
        });
      }
    }
  }

  // Hiệu ứng đòn Critical Hit qua fx.js: chữ 'CRITICAL' lớn trên màn hình + rung lắc mạnh + âm thanh đặc biệt
  function triggerCriticalHitFx({ x = BOSS_X, y = BOSS_TARGET_Y, dmg = 0, user = null, heavy = false, mult = CRIT_DAMAGE_MULT, killed = false } = {}) {
    playSynth('crit');
    if (!K.fx) return;

    // Rung lắc mạnh toàn màn hình
    if (!killed && allowFx('crit:shake', 220, 480)) {
      K.fx.shake({
        intensity: heavy ? 22 : 17,
        duration: heavy ? 520 : 400,
      });
    }

    // Chớp vàng chói + hào quang + tia sáng + hạt chí mạng
    if (allowFx('crit:flash', 240, 480)) {
      K.fx.flash({
        color: '254,240,138',
        strength: heavy ? 0.36 : 0.26,
        duration: heavy ? 260 : 210,
      });
    }

    if (allowFx('crit:burst', 180, 420)) {
      K.fx.halo(x, y, {
        radius: heavy ? 210 : 165,
        color: '250,204,21',
        duration: heavy ? 680 : 540,
        layer: 'bossFx',
      });
      K.fx.rays({
        x,
        y,
        color: '253,224,71',
        count: heavy ? 12 : 8,
        duration: heavy ? 580 : 440,
      });
      K.fx.emit('boss-crit', {
        x,
        y,
        count: heavy ? 26 : 18,
        spread: 62,
        strong: true,
        layer: 'bossFx',
      });
      K.fx.emit('star', {
        x,
        y,
        count: heavy ? 16 : 10,
        spread: 72,
        color: '253,224,71',
        strong: true,
        layer: 'bossFx',
      });
    }

    // Hiển thị chữ 'CRITICAL' cỡ lớn trong vùng an toàn giữa màn hình (không bị sprite Boss che) bằng K.fx.text (fx.js)
    if (allowFx('crit:text', 380, 480)) {
      const cx = clamp(BOSS_X + (Math.random() - 0.5) * 110, 320, W - 320);
      const cy = clamp(965 + (Math.random() - 0.5) * 32, 935, 1000);
      K.fx.text(cx, cy, 'CRITICAL!', {
        color: heavy ? '#fef08a' : '#facc15',
        size: heavy ? 86 : 76,
        duration: 1350,
      });
      const rawName = String(user?.name || '').trim();
      const shortName = rawName ? (rawName.length > 14 ? `${rawName.slice(0, 13)}…` : rawName) : '';
      const subText = shortName
        ? `${shortName} · ×${mult} · -${fmt(dmg)}`
        : `CHÍ MẠNG ×${mult} · -${fmt(dmg)}`;
      K.fx.text(cx, cy + 54, subText, {
        color: '#ffffff',
        size: 30,
        duration: 1220,
      });
    }
  }

  function triggerAttackLaunchFx(from, kind, ev, opts) {
    const source = opts.fxSource || (ev?.kind === 'gift' ? 'gift' : ev?.kind === 'command' ? 'command' : '');
    if (!source || !K.fx) return;
    const isGift = source === 'gift';
    const fxType = opts.fxKind || kind;

    if (fxType === 'meteor') {
      if (!allowFx('launch:meteor', 700, 380)) return;
      K.fx.rays({ x: BOSS_X, y: BOSS_TARGET_Y - 120, color: '255,155,70', count: 10, duration: 2200 });
      K.fx.pillar(BOSS_X, BOSS_FEET_Y, { height: 840, width: 120, color: '255,120,60', duration: 1400 });
      K.fx.emit('ember', { x: from.x, y: from.y, count: 20, spread: 44, strong: true, layer: 'top' });
      K.fx.flash({ color: '255,190,110', strength: 0.3, duration: 420 });
      K.fx.shake({ intensity: 14, duration: 540 });
    } else if (fxType === 'lightning') {
      if (!allowFx('launch:lightning', 450, 360)) return;
      K.fx.pillar(BOSS_X, BOSS_FEET_Y, { height: 760, width: 88, color: '96,210,255', duration: 900 });
      K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 200, color: '56,189,248', duration: 950, layer: 'bossFx' });
      K.fx.emit('spark', { x: from.x, y: from.y, count: 16, spread: 34, color: '125,211,252', strong: true, layer: 'top' });
      K.fx.flash({ color: '186,230,253', strength: 0.22, duration: 280 });
      K.fx.shake({ intensity: 10, duration: 340 });
    } else if (fxType === 'rose') {
      if (!allowFx('launch:rose', 280, 340)) return;
      K.fx.fly('petal', from, { x: BOSS_X, y: BOSS_TARGET_Y }, {
        count: Math.min(5, Math.max(2, Number(ev?.count) || 2)),
        arc: 150,
        size: 22,
        duration: 850,
        spreadTo: 95,
      });
      K.fx.emit('petal', { x: from.x, y: from.y, count: 12, spread: 34, layer: 'top' });
    } else if (fxType === 'chest') {
      if (!allowFx('launch:chest', 400, 340)) return;
      K.fx.emit('coin', { x: from.x, y: from.y, count: 14, spread: 38, strong: true, layer: 'top' });
      K.fx.halo(from.x, from.y, { radius: 115, color: '245,196,81', duration: 950, layer: 'front' });
    } else if (fxType === 'buff') {
      if (!allowFx('launch:buff', 350, 320)) return;
      K.fx.halo(from.x, from.y, { radius: 105, color: '46,196,182', duration: 900, layer: 'front' });
      K.fx.emit('star', { x: from.x, y: from.y, count: 12, spread: 36, color: '94,234,212', layer: 'top' });
      K.fx.text(from.x, from.y - 26, 'BUFF ĐỘI HÌNH!', { color: '#5eead4', size: 26, duration: 1100 });
    } else if (fxType === 'slash') {
      if (!allowFx(isGift ? 'launch:giftSlash' : 'launch:cmdSlash', isGift ? 180 : 240, 320)) return;
      K.fx.emit('spark', {
        x: from.x,
        y: from.y,
        count: isGift ? 14 : 8,
        spread: 28,
        color: isGift ? '255,224,110' : '226,232,240',
        strong: isGift,
        layer: 'top',
      });
      if (isGift) {
        K.fx.halo(from.x, from.y, { radius: 84, color: '250,204,21', duration: 620, layer: 'front' });
      }
    }
  }

  function triggerBossImpactFx(x, y, kind, opts = {}) {
    if (!opts.fxSource || !K.fx) return;
    const isGift = opts.fxSource === 'gift';
    const fxType = opts.fxKind || kind;

    if (fxType === 'meteor') {
      if (!allowFx('hit:meteor', 240, 380)) return;
      K.fx.emit('ember', { x, y, count: 28, spread: 72, color: '255,140,60', strong: true, layer: 'bossFx' });
      K.fx.emit('spark', { x, y, count: 18, spread: 64, color: '255,230,140', strong: true, layer: 'bossFx' });
      K.fx.halo(x, y, { radius: 195, color: '249,115,22', duration: 850, layer: 'bossFx' });
      K.fx.shake({ intensity: 12, duration: 360 });
    } else if (fxType === 'lightning') {
      if (!allowFx('hit:lightning', 220, 360)) return;
      K.fx.emit('spark', { x, y, count: 22, spread: 60, color: '125,211,252', strong: true, layer: 'bossFx' });
      K.fx.halo(x, y, { radius: 155, color: '56,189,248', duration: 760, layer: 'bossFx' });
      K.fx.shake({ intensity: 9, duration: 260 });
    } else if (fxType === 'rose') {
      if (!allowFx('hit:rose', 180, 340)) return;
      K.fx.emit('petal', { x, y, count: 18, spread: 56, color: '251,113,133', strong: true, layer: 'bossFx' });
      K.fx.halo(x, y, { radius: 120, color: '251,113,133', duration: 700, layer: 'bossFx' });
      K.fx.shake({ intensity: 6, duration: 200 });
    } else if (fxType === 'buff') {
      if (!allowFx('hit:buff', 260, 320)) return;
      K.fx.emit('star', { x, y, count: 12, spread: 50, color: '94,234,212', layer: 'bossFx' });
      K.fx.halo(x, y, { radius: 125, color: '45,212,191', duration: 750, layer: 'bossFx' });
    } else if (fxType === 'chest') {
      if (!allowFx('hit:chest', 260, 340)) return;
      K.fx.emit('coin', { x, y, count: 14, spread: 58, strong: true, layer: 'bossFx' });
      K.fx.halo(x, y, { radius: 145, color: '245,196,81', duration: 820, layer: 'bossFx' });
      K.fx.shake({ intensity: 7, duration: 220 });
    } else {
      if (!allowFx(isGift ? 'hit:giftSlash' : 'hit:chatSlash', isGift ? 140 : 200, 320)) return;
      K.fx.emit('spark', {
        x,
        y,
        count: isGift ? 16 : 9,
        spread: 44,
        color: isGift ? '255,228,130' : '248,250,252',
        strong: isGift,
        layer: 'bossFx',
      });
      if (isGift) {
        K.fx.halo(x, y, { radius: 105, color: '250,204,21', duration: 540, layer: 'bossFx' });
        K.fx.shake({ intensity: 5, duration: 170 });
      }
    }
  }

  function launchAttack(person, ev, opts = {}) {
    if (isBossEndedPhase()) return;
    recordInteraction(opts.interactionWeight || 1);
    const comboState = registerComboHit(ev?.user, opts.comboSteps ?? 1);
    const from = person ? K.scene.P.head(person) : { x: BOSS_X + (Math.random() - 0.5) * 320, y: 1360 };
    const count = Math.min(opts.volleys || 1, 5);
    const perDmg = Math.max(1, Math.round((opts.damage || 20) / count));
    const kind = opts.kind || 'slash';
    const fxSource = opts.fxSource || (ev?.kind === 'gift' ? 'gift' : ev?.kind === 'command' ? 'command' : '');

    if (opts.sfx) playSynth(opts.sfx);
    if (fxSource) triggerAttackLaunchFx(from, kind, ev, { ...opts, fxSource });
    syncBossHud(false);

    for (let i = 0; i < count; i++) {
      const tx = BOSS_X + (Math.random() - 0.5) * 130;
      const ty = BOSS_TARGET_Y + (Math.random() - 0.5) * 110;
      const pr = projectilePool.acquire(false);
      if (!pr) {
        // Nếu quá đông đòn bay, cộng thẳng sát thương để không mất DMG và giữ mượt 30 FPS
        if (fxSource) triggerBossImpactFx(tx, ty, kind, { ...opts, fxSource });
        applyDamageToBoss(ev?.user, perDmg, { ...opts, fxSource, hitX: tx, hitY: ty, comboMult: comboState.mult });
        continue;
      }
      pr.kind = kind;
      pr.fxKind = opts.fxKind || kind;
      pr.fxSource = fxSource;
      pr.sx = from.x + (Math.random() - 0.5) * 24;
      pr.sy = from.y;
      pr.tx = tx;
      pr.ty = ty;
      pr.arc = (Math.random() - 0.5) * 180;
      pr.born = performance.now() + i * 95;
      pr.dur = opts.dur || (kind === 'meteor' ? 620 : kind === 'lightning' ? 320 : 460);
      pr.color = opts.color || '#f5c451';
      pr.user = ev?.user || null;
      pr.dmg = perDmg;
      pr.heavy = Boolean(opts.heavy);
      pr.forceCrit = Boolean(opts.forceCrit);
      pr.critChance = opts.critChance;
      pr.comboMult = comboState.mult;
      pr.giftCoins = Number(opts.giftCoins) || 0;
    }
  }

  // ---------- Đăng ký các Kit.action cho theme.json ----------
  K.action('skillSlash', (p, ev) => {
    const { count, totalCoins } = giftCoinValue(ev, 1);
    const gc = registerGiftComboEvent(ev, 1);
    const dmg = Math.round(Math.max(150 * count, 180 * totalCoins) * (gc.bonusDmgMult || 1));
    const weight = Math.min(6, 2 + Math.floor(Math.log10(totalCoins + 1) * 2));
    launchAttack(p, ev, { kind: 'slash', fxSource: 'gift', giftCoins: totalCoins, damage: dmg, volleys: Math.min(count, 4), color: '#facc15', heavy: totalCoins >= 10 || gc.isMilestone, sfx: 'slash', interactionWeight: weight, comboSteps: Math.min(count, 5) });
  });

  K.action('skillThunder', (p, ev) => {
    const { totalCoins } = giftCoinValue(ev, 10);
    const gc = registerGiftComboEvent(ev, 10);
    const dmg = Math.round(600 * totalCoins * (gc.bonusDmgMult || 1));
    const weight = Math.min(7, 3 + Math.floor(Math.log10(totalCoins + 1) * 2));
    launchAttack(p, ev, { kind: 'lightning', fxSource: 'gift', giftCoins: totalCoins, damage: dmg, volleys: 3, color: '#38bdf8', heavy: true, sfx: 'thunder', interactionWeight: weight, comboSteps: 3 });
  });

  K.action('skillMeteor', (p, ev) => {
    const { totalCoins } = giftCoinValue(ev, 100);
    const gc = registerGiftComboEvent(ev, 100);
    const dmg = Math.round(1200 * totalCoins * (gc.bonusDmgMult || 1));
    const weight = Math.min(8, 4 + Math.floor(Math.log10(totalCoins + 1) * 2));
    launchAttack(p, ev, { kind: 'meteor', fxSource: 'gift', giftCoins: totalCoins, damage: dmg, volleys: 5, color: '#fb7185', heavy: true, forceCrit: true, sfx: 'meteor', interactionWeight: weight, comboSteps: 5 });
  });

  K.action('skillRose', (p, ev) => {
    const { count, totalCoins } = giftCoinValue(ev, 1);
    const gc = registerGiftComboEvent(ev, 1);
    const dmg = Math.round(Math.max(180 * count, 200 * totalCoins) * (gc.bonusDmgMult || 1));
    const weight = Math.min(6, 2 + Math.floor(Math.log10(totalCoins + 1) * 2));
    launchAttack(p, ev, { kind: 'rose', fxSource: 'gift', giftCoins: totalCoins, damage: dmg, volleys: Math.min(count, 4), color: '#fb7185', heavy: totalCoins >= 10 || gc.isMilestone, forceCrit: true, sfx: 'slash', interactionWeight: weight, comboSteps: Math.min(count, 5) });
  });

  K.action('cmdAttack', (p, ev) => {
    launchAttack(p, ev, { kind: 'slash', fxSource: 'command', damage: 80, volleys: 1, color: '#fde047', sfx: 'slash', interactionWeight: 2, comboSteps: 1 });
  });

  K.action('cmdBuff', (p, ev) => {
    launchAttack(p, ev, { kind: 'buff', fxSource: 'command', damage: 120, volleys: 2, color: '#2ec4b6', sfx: 'buff', interactionWeight: 2, comboSteps: 2 });
  });

  K.action('cmdChest', (p, ev) => {
    const bonus = Number(ev?.draw?.bonusDmg) || 150;
    const isMythic = ev?.draw?.rarity === 'Thần Thoại' || ev?.draw?.rarity === 'Sử Thi';
    launchAttack(p, ev, { kind: isMythic ? 'meteor' : 'slash', fxKind: isMythic ? 'meteor' : 'chest', fxSource: 'command', damage: bonus, volleys: isMythic ? 3 : 2, color: '#f5c451', heavy: isMythic, forceCrit: isMythic, sfx: 'chest', interactionWeight: 3, comboSteps: isMythic ? 3 : 2 });
  });

  K.action('onJoinStrike', (p, ev) => {
    launchAttack(p, ev, { kind: 'heart', damage: 10, volleys: 1, color: '#93c5fd', dur: 520, interactionWeight: 1, comboSteps: 1 });
  });

  K.action('onLikeStrike', (p, ev) => {
    const likes = Math.max(1, Number(ev?.count) || 1);
    const weight = clamp(Math.ceil(likes / 5), 1, 4);
    launchAttack(p, ev, { kind: 'heart', damage: likes * 5, volleys: 1, color: '#fb7185', dur: 480, sfx: 'hit', interactionWeight: weight, comboSteps: clamp(Math.ceil(likes / 8), 1, 3) });
  });

  K.action('onChatStrike', (p, ev) => {
    launchAttack(p, ev, { kind: 'slash', fxSource: 'chat', damage: 15, volleys: 1, color: '#e2e8f0', dur: 460, interactionWeight: 1, comboSteps: 1 });
  });

  K.action('onFollowStrike', (p, ev) => {
    launchAttack(p, ev, { kind: 'buff', damage: 100, volleys: 2, color: '#34d399', sfx: 'buff', interactionWeight: 2, comboSteps: 2 });
  });

  K.action('onShareStrike', (p, ev) => {
    launchAttack(p, ev, { kind: 'buff', damage: 140, volleys: 2, color: '#38bdf8', sfx: 'buff', interactionWeight: 3, comboSteps: 2 });
  });

  K.action('onTitleBoost', (p, ev) => {
    launchAttack(p, ev, { kind: 'lightning', fxSource: 'gift', damage: 300, volleys: 2, color: '#f5c451', heavy: true, sfx: 'chest', interactionWeight: 3, comboSteps: 2 });
  });

  K.action('onRoomRage', () => {
    boss.rageModeUntil = performance.now() + 20000;
    playSynth('roar');
    K.fx.shake({ intensity: 14, duration: 500 });
    K.hud.toast('🔥 NỘ KHÍ ĐẦY! NHÂN ĐÔI SÁT THƯƠNG TOÀN PHÒNG (20 GIÂY)!', 4500);
    syncBossHud(false);
  });

  // ---------- Vẽ lớp Boss, Đòn bay & Sát thương (đồng bộ 30 FPS) ----------
  function ensureBossCanvas() {
    if (bossCanvas) return;
    const stage = document.getElementById('stage');
    if (!stage) return;
    bossCanvas = document.createElement('canvas');
    bossCanvas.id = 'boss-layer';
    bossCanvas.width = W;
    bossCanvas.height = H;
    bossCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
    const hudEl = stage.querySelector('.kit-hud');
    if (hudEl) stage.insertBefore(bossCanvas, hudEl);
    else stage.appendChild(bossCanvas);
    bctx = bossCanvas.getContext('2d');
  }

  function drawBossFallback(ctx, def, cx, feetY, size, t) {
    // Hình bóng ma vương có sừng dự phòng (chỉ dùng nếu ảnh lỗi sau 3 lần tải lại)
    const h = size * 0.88;
    const w = size * 0.72;
    const breath = Math.sin(t / 280) * 6;
    const cy = feetY - h * 0.52 + breath;
    ctx.save();
    ctx.translate(cx, cy);
    const bodyGrad = ctx.createLinearGradient(0, -h * 0.48, 0, h * 0.48);
    bodyGrad.addColorStop(0, '#1e2436');
    bodyGrad.addColorStop(0.55, '#0f1320');
    bodyGrad.addColorStop(1, '#080a12');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = def.color || '#f5c451';
    ctx.lineWidth = 4;
    ctx.beginPath();
    // Vai giáp & sừng ma vương
    ctx.moveTo(-w * 0.24, h * 0.44);
    ctx.lineTo(-w * 0.44, -h * 0.04);
    ctx.lineTo(-w * 0.3, -h * 0.28);
    ctx.lineTo(-w * 0.42, -h * 0.48);
    ctx.lineTo(-w * 0.14, -h * 0.32);
    ctx.lineTo(0, -h * 0.42);
    ctx.lineTo(w * 0.14, -h * 0.32);
    ctx.lineTo(w * 0.42, -h * 0.48);
    ctx.lineTo(w * 0.3, -h * 0.28);
    ctx.lineTo(w * 0.44, -h * 0.04);
    ctx.lineTo(w * 0.24, h * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lõi năng lượng ngực & đôi mắt sắc phát sáng
    ctx.fillStyle = def.color || '#f5c451';
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.06);
    ctx.lineTo(w * 0.11, h * 0.08);
    ctx.lineTo(0, h * 0.22);
    ctx.lineTo(-w * 0.11, h * 0.08);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-w * 0.17, -h * 0.2);
    ctx.lineTo(-w * 0.05, -h * 0.16);
    ctx.lineTo(-w * 0.14, -h * 0.13);
    ctx.closePath();
    ctx.moveTo(w * 0.17, -h * 0.2);
    ctx.lineTo(w * 0.05, -h * 0.16);
    ctx.lineTo(w * 0.14, -h * 0.13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function updateBossRegen(t) {
    if (!isBossCombatPhase() || boss.hp <= 0 || boss.hp >= boss.maxHp) {
      if (boss.regenerating) {
        boss.regenerating = false;
        boss.regenCarry = 0;
        syncBossHud(false);
        saveBossProgress();
      }
      return;
    }

    const idleMs = t - boss.lastHitAt;
    if (idleMs < BOSS_REGEN_DELAY_MS) {
      if (boss.regenerating) {
        boss.regenerating = false;
        boss.regenCarry = 0;
        syncBossHud(false);
      }
      return;
    }

    if (!boss.regenerating) {
      boss.regenerating = true;
      boss.lastRegenTickAt = t - BOSS_REGEN_TICK_MS;
      boss.regenCarry = 0;
      playSynth('heal');
      if (K.fx && K.fx.count < 340) {
        K.fx.halo(BOSS_X, BOSS_TARGET_Y, { radius: 190, color: '52,211,153', duration: 900, layer: 'bossFx' });
      }
      K.hud.toast('💚 BOSS ĐANG TỰ HỒI MÁU! TẤN CÔNG NGAY ĐỂ NGẮT!', 3200);
    }

    if (t - boss.lastRegenTickAt < BOSS_REGEN_TICK_MS) return;
    boss.lastRegenTickAt = t;

    const exactHeal = boss.maxHp * BOSS_REGEN_PCT_PER_SEC + boss.regenCarry;
    const healAmt = Math.max(1, Math.floor(exactHeal));
    boss.regenCarry = Math.max(0, exactHeal - healAmt);

    const prevHp = boss.hp;
    boss.hp = Math.min(boss.maxHp, boss.hp + healAmt);
    const gained = boss.hp - prevHp;

    if (gained > 0) {
      // Nếu hồi máu vượt lại ngưỡng 10%, 25% hoặc 50%, đồng bộ lại Berserk, Pha & Hàng đợi kỹ năng
      const hpRatio = boss.hp / Math.max(1, boss.maxHp);
      const nextTier = phaseTierForRatio(hpRatio);
      const nextBerserk = isBossBerserkRatio(hpRatio);
      const tierChanged = nextTier !== boss.phaseTier;
      const berserkChanged = nextBerserk !== boss.berserk;
      if (tierChanged) {
        boss.phaseTier = nextTier;
        boss.phase = BOSS_PHASES[nextTier].key;
      }
      boss.berserk = nextBerserk;
      if (tierChanged || berserkChanged) {
        resetBossSkillQueue(boss.phaseTier, boss.berserk, currentBossDef().id);
      }

      if (settings.showDamageNumbers !== false) {
        spawnDmgPopup(
          BOSS_X + (Math.random() - 0.5) * 150,
          BOSS_TARGET_Y - 82 + (Math.random() - 0.5) * 40,
          `+${fmt(gained)} HP`,
          '#34d399',
          30,
          t,
          1050,
        );
      }

      if (K.fx && K.fx.count < 320) {
        K.fx.emit('star', {
          x: BOSS_X + (Math.random() - 0.5) * 180,
          y: BOSS_TARGET_Y + (Math.random() - 0.5) * 110,
          count: 6,
          spread: 48,
          color: '52,211,153',
          layer: 'bossFx',
        });
      }

      if (boss.hp >= boss.maxHp) {
        boss.regenerating = false;
        boss.regenCarry = 0;
        K.hud.toast(`💚 ${currentBossDef().name.toUpperCase()} ĐÃ HỒI ĐẦY MÁU!`, 3000);
      }

      syncBossHud(false);
      saveBossProgress();
    }
  }

  // ---------- Biến đổi hình thái năng lượng gắn liền với cơ thể Boss theo Level (hào quang gai lưng, cầu vai, vương sừng huyền ảo, lõi ngực) ----------
  function drawBossEvolutionAnatomyBack(ctx, def, evo, dw, dh, t, charging) {
    const form = evo.formStage || 0;
    if (form <= 0) return;
    const rgb = boss.berserk ? '255,45,45' : (evo.rimRgb || evo.accentRgb || def.rgb);
    const color = boss.berserk ? '#ff5555' : (evo.rimColor || evo.accentColor || def.color);
    const pulse = 0.5 + 0.5 * Math.sin(t / (charging ? 115 : 260));

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Vầng sừng năng lượng huyền ảo vươn lên phía sau đỉnh đầu Boss (hòa quyện tự nhiên, không che khuôn mặt/tán cây sprite)
    const horn = evo.hornStyle || 'none';
    if (horn !== 'none') {
      const headY = -dh * 0.78 + 18;
      const headHalf = dw * 0.14;
      const hornLen = dh * (horn === 'celestial' ? 0.21 : horn === 'sovereign' ? 0.17 : horn === 'curved' ? 0.13 : 0.08);
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * headHalf, headY);
        ctx.scale(side, 1);

        // Vỏ sừng năng lượng mờ ảo phát sáng
        ctx.fillStyle = `rgba(${rgb}, ${0.24 + form * 0.05 + pulse * 0.08})`;
        ctx.strokeStyle = `rgba(${rgb}, ${0.68 + pulse * 0.24})`;
        ctx.lineWidth = form >= 3 ? 2.6 : 2;
        ctx.beginPath();
        ctx.moveTo(-4, 10);
        ctx.quadraticCurveTo(hornLen * 0.54, -hornLen * 0.2, hornLen * 0.82, -hornLen);
        ctx.quadraticCurveTo(hornLen * 0.24, -hornLen * 0.44, -10, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Nhánh vương sừng thứ 2 ở Chân Thể & Thần Hóa
        if (horn === 'sovereign' || horn === 'celestial') {
          ctx.beginPath();
          ctx.moveTo(hornLen * 0.26, -hornLen * 0.34);
          ctx.quadraticCurveTo(hornLen * 0.74, -hornLen * 0.4, hornLen * 1.06, -hornLen * 0.7);
          ctx.quadraticCurveTo(hornLen * 0.58, -hornLen * 0.2, hornLen * 0.2, -hornLen * 0.18);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Gân tinh quang sáng rực dọc sống sừng
        ctx.strokeStyle = `rgba(255, 250, 220, ${0.58 + pulse * 0.3})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-2, 4);
        ctx.quadraticCurveTo(hornLen * 0.38, -hornLen * 0.28, hornLen * 0.75, -hornLen * 0.92);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Các tia gai lưng & vầng cầu vai năng lượng tỏa ra phía sau thân Boss (không đè khối đen lên sprite)
    const spinePairs = Math.min(4, Math.max(1, Math.floor((evo.backSpines || 2) / 2)));
    for (const side of [-1, 1]) {
      for (let i = 0; i < spinePairs; i++) {
        const frac = spinePairs > 1 ? i / (spinePairs - 1) : 0;
        const baseX = side * dw * (0.18 + frac * 0.11);
        const baseY = -dh * (0.66 - frac * 0.12) + 18;
        const len = Math.min(115, dh * (0.12 + form * 0.025 - frac * 0.015)) + (charging ? 12 : 0);
        const ang = side * (0.42 + frac * 0.38 + Math.sin(t / 320 + i) * 0.035);
        const halfW = 6 + form * 1.4 - frac * 1.1;

        ctx.save();
        ctx.translate(baseX, baseY);
        ctx.rotate(ang);
        ctx.fillStyle = `rgba(${rgb}, ${0.22 + form * 0.05 + pulse * 0.07})`;
        ctx.strokeStyle = color;
        ctx.lineWidth = form >= 3 ? 2.1 : 1.6;
        ctx.beginPath();
        ctx.moveTo(-halfW, 6);
        ctx.lineTo(0, -len);
        ctx.lineTo(halfW, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 250, 220, ${0.42 + pulse * 0.28})`;
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.35, 2);
        ctx.lineTo(0, -len * 0.78);
        ctx.lineTo(halfW * 0.35, 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Vầng cầu vai năng lượng cho Bậc II+ (tỏa sáng mềm sau vai Boss)
    if (form >= 2) {
      const orb = getOrbSprite(rgb);
      const orbR = dh * (0.18 + form * 0.025);
      ctx.globalAlpha = 0.34 + pulse * 0.16;
      ctx.drawImage(orb, -dw * 0.30 - orbR * 0.5, -dh * 0.62 + 18 - orbR * 0.5, orbR, orbR);
      ctx.drawImage(orb, dw * 0.30 - orbR * 0.5, -dh * 0.62 + 18 - orbR * 0.5, orbR, orbR);
    }

    ctx.restore();
  }

  function drawBossEvolutionAnatomyFront(ctx, def, evo, dw, dh, t, charging) {
    const form = evo.formStage || 0;
    if (form <= 0) return;
    const rgb = boss.berserk ? '255,45,45' : (evo.rimRgb || evo.accentRgb || def.rgb);
    const color = boss.berserk ? '#ff5555' : (evo.rimColor || evo.accentColor || def.color);
    const pulse = 0.5 + 0.5 * Math.sin(t / (charging ? 105 : 240));

    // Lõi Năng Lượng Ngực tinh tế (dùng orb sprite cache + tia sao additive, hòa quyện hoàn hảo trên ngực Boss)
    const core = evo.chestCore || 'none';
    if (core !== 'none') {
      const coreY = -dh * 0.49 + 18;
      const coreR = (core === 'solar_core' ? 16 : core === 'arcane_star' ? 13 : core === 'sigil' ? 10.5 : 7.5) * (0.92 + pulse * 0.15);
      const orb = getOrbSprite(rgb);
      ctx.save();
      ctx.translate(0, coreY);
      ctx.globalCompositeOperation = 'lighter';

      ctx.globalAlpha = 0.58 + pulse * 0.24;
      const glowD = coreR * 4.2;
      ctx.drawImage(orb, -glowD * 0.5, -glowD * 0.5, glowD, glowD);

      // Sao năng lượng thanh mảnh xoay nhẹ ở tâm ngực
      ctx.globalAlpha = 0.86;
      const spikes = core === 'solar_core' ? 8 : core === 'arcane_star' ? 6 : 4;
      ctx.rotate(t * (core === 'solar_core' ? 0.001 : 0.00055));
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? coreR : coreR * 0.34;
        const a = (i / (spikes * 2)) * Math.PI * 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- Vẽ hào quang, ấn trận, cánh năng lượng, vương miện và ấn thạch quỹ đạo theo Bậc Tiến Hóa Boss ----------
  function drawBossEvolutionGroundSigil(ctx, def, evo, tier, isBerserk, t, feetY = BOSS_FEET_Y) {
    const rank = evo.effectiveRank;
    const form = evo.formStage || 0;
    const rgb = boss.regenerating
      ? '52,211,153'
      : isBerserk
        ? '255,34,34'
        : (evo.accentRgb || evo.rimRgb || (tier >= 3 ? '239,68,68' : def.rgb));
    const pulse = 0.5 + 0.5 * Math.sin(t / 240);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(BOSS_X, feetY - 2);
    ctx.scale(1, 0.27);

    // Vòng ngoài chính mở rộng dần theo Level & Bậc Tiến Hóa
    const outerR = 166 + form * 16 + rank * 12;
    ctx.save();
    ctx.rotate(t * 0.00045 * (rank >= 2 ? 1.3 : 1));
    ctx.strokeStyle = `rgba(${rgb}, ${0.34 + form * 0.09 + pulse * 0.12})`;
    ctx.lineWidth = 3 + rank * 0.6;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.stroke();

    // Các vạch chia ấn chú quanh vòng ngoài
    const ticks = rank >= 3 ? 12 : rank >= 2 ? 8 : form >= 1 ? 8 : 6;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (outerR - 14), Math.sin(a) * (outerR - 14));
      ctx.lineTo(Math.cos(a) * (outerR + 8), Math.sin(a) * (outerR + 8));
      ctx.stroke();
    }
    ctx.restore();

    // Bậc II+ (hoặc Lv.2 Cường Hóa): Ngôi sao lục giác / bát giác ấn pháp xoay ngược chiều
    if (rank >= 1 || form >= 1) {
      ctx.save();
      ctx.rotate(-t * 0.00065);
      const polyR = outerR * 0.84;
      const sides = rank >= 3 ? 8 : rank >= 1 ? 6 : 4;
      ctx.strokeStyle = `rgba(${rgb}, ${0.32 + form * 0.09})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const px = Math.cos(a) * polyR;
        const py = Math.sin(a) * polyR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Vòng phụ thứ 2
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.64, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Bậc IV (Thần Hóa): Ma trận tia nứt năng lượng tỏa ra từ tâm bệ đá
    if (rank >= 3) {
      ctx.save();
      ctx.rotate(t * 0.0009);
      ctx.strokeStyle = `rgba(255, 244, 180, ${0.42 + pulse * 0.25})`;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
        ctx.lineTo(Math.cos(a) * (outerR * 1.08), Math.sin(a) * (outerR * 1.08));
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function drawBossEvolutionOrbitShards(ctx, def, evo, cx, cy, rx, ry, t, charging, frontHalf) {
    const count = evo.shardCount || 0;
    if (count <= 0) return;
    const rgb = boss.berserk ? '255,48,48' : (evo.accentRgb || def.rgb);
    const color = boss.berserk ? '#ff4444' : (evo.accentColor || def.color);
    const speed = charging ? 0.0036 : 0.00145 + evo.effectiveRank * 0.00025;
    const orb = getOrbSprite(rgb);

    ctx.save();
    for (let i = 0; i < count; i++) {
      const ang = t * speed + (i / count) * Math.PI * 2;
      const sinA = Math.sin(ang);
      if (frontHalf ? sinA < 0 : sinA >= 0) continue;
      const sx = cx + Math.cos(ang) * rx;
      const sy = cy + sinA * ry + Math.sin(t / 240 + i) * 7;
      const depthScale = 0.78 + (sinA + 1) * 0.22;
      const sz = (13.5 + evo.effectiveRank * 2.2) * depthScale;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(charging ? Math.PI : Math.sin(t / 420 + i) * 0.16);
      // Hào quang quanh ấn thạch dùng orb sprite đã cache (siêu nhẹ, không tạo gradient mỗi frame)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.68;
      const glowD = sz * 3.8;
      ctx.drawImage(orb, -glowD * 0.5, -glowD * 0.5, glowD, glowD);
      ctx.restore();

      // Hình tinh thể / mũi giáo ấn thạch sắc nét
      ctx.fillStyle = '#111624';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -sz * 1.32);
      ctx.lineTo(sz * 0.58, -sz * 0.14);
      ctx.lineTo(0, sz * 1.12);
      ctx.lineTo(-sz * 0.58, -sz * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.moveTo(0, -sz * 0.68);
      ctx.lineTo(sz * 0.24, -sz * 0.08);
      ctx.lineTo(0, sz * 0.54);
      ctx.lineTo(-sz * 0.24, -sz * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBossEvolutionBackLayer(ctx, def, evo, cx, feetY, dh, t, charging) {
    const rank = evo.effectiveRank;
    const form = evo.formStage || 0;
    if (rank <= 0 && form <= 0) return;
    const rgb = boss.berserk ? '255,40,40' : (evo.accentRgb || evo.rimRgb || def.rgb);
    const color = boss.berserk ? '#ff5555' : (evo.accentColor || evo.rimColor || def.color);
    const cy = feetY - dh * 0.56;
    const pulse = 0.5 + 0.5 * Math.sin(t / (charging ? 110 : 250));
    const flap = Math.sin(t / (charging ? 140 : 340)) * (charging ? 12 : 6);
    const wingScale = clamp(dh / 410, 0.82, 1.14);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Bậc IV (Thần Hóa): Vòng hào quang Mandala xoay uy nghiêm phía sau lưng Boss
    if (rank >= 3) {
      ctx.save();
      ctx.translate(cx, cy - dh * 0.03);
      ctx.rotate(t * 0.00055);
      const mr = Math.min(182, dh * 0.37) + pulse * 5;
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.5 + pulse * 0.24})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, mr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(${rgb}, ${0.46 + pulse * 0.2})`;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2 + 0.08;
        const a1 = ((i + 1) / 8) * Math.PI * 2 - 0.16;
        ctx.beginPath();
        ctx.arc(0, 0, mr * 0.8, a0, a1);
        ctx.stroke();
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * mr * 0.78, Math.sin(a) * mr * 0.78);
        ctx.lineTo(Math.cos(a) * (mr * 1.13), Math.sin(a) * (mr * 1.13));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Đôi cánh kiếm năng lượng sắc bén mở rộng theo cấp độ (từ cặp cánh nhỏ Lv.2 → 4 đôi cánh Thần Hóa Lv.8+, giữ gọn giữa 2 bảng HUD)
    if (rank >= 1 || form >= 1) {
      const bladeSpecs = rank >= 3
        ? [
            { len: 148, ang: -0.44, w: 22, dy: -32 },
            { len: 134, ang: -0.14, w: 19, dy: -10 },
            { len: 116, ang: 0.16, w: 16, dy: 14 },
            { len: 94, ang: 0.44, w: 13, dy: 34 },
          ]
        : rank === 2
          ? [
              { len: 136, ang: -0.4, w: 19, dy: -22 },
              { len: 120, ang: -0.08, w: 16, dy: 0 },
              { len: 98, ang: 0.24, w: 13, dy: 20 },
            ]
          : rank === 1
            ? [
                { len: 110, ang: -0.34, w: 15, dy: -14 },
                { len: 88, ang: 0.06, w: 12, dy: 8 },
              ]
            : [
                { len: 74, ang: -0.26, w: 11, dy: -6 },
              ];

      const wingFill = `rgba(${rgb}, ${0.26 + rank * 0.06 + pulse * 0.06})`;
      const wingStroke = `rgba(${rgb}, ${0.68 + pulse * 0.22})`;

      for (const side of [-1, 1]) {
        const originX = cx + side * Math.min(54, dh * 0.11);
        const originY = cy - dh * 0.02;
        for (let b = 0; b < bladeSpecs.length; b++) {
          const sp = bladeSpecs[b];
          const len = Math.min(168, sp.len * wingScale + (charging ? 14 : 0));
          const rot = side * (sp.ang - flap * 0.006 * (b === 0 ? 1.2 : 0.8));
          ctx.save();
          ctx.translate(originX, originY + sp.dy);
          ctx.rotate(rot);

          ctx.fillStyle = wingFill;
          ctx.strokeStyle = wingStroke;
          ctx.lineWidth = rank >= 2 ? 2.2 : 1.7;

          ctx.beginPath();
          ctx.moveTo(0, -sp.w * 0.35);
          ctx.lineTo(side * len * 0.56, -sp.w * 0.9);
          ctx.lineTo(side * len, -sp.w * 0.14);
          ctx.lineTo(side * len * 0.68, sp.w * 0.36);
          ctx.lineTo(0, sp.w * 0.42);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Sống kiếm sáng sắc nét chạy dọc giữa lông cánh
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(side * 6, 0);
          ctx.lineTo(side * len * 0.88, -sp.w * 0.12);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();

    // Nửa sau của các Ấn Thạch quỹ đạo 3D
    drawBossEvolutionOrbitShards(ctx, def, evo, cx, feetY - dh * 0.46, Math.min(198, dh * 0.46), dh * 0.12, t, charging, false);
  }

  function drawBossEvolutionFrontLayer(ctx, def, evo, cx, feetY, dh, t, charging) {
    const rank = evo.effectiveRank;
    // Nửa trước của các Ấn Thạch quỹ đạo 3D
    if (rank >= 1) {
      drawBossEvolutionOrbitShards(ctx, def, evo, cx, feetY - dh * 0.46, Math.min(198, dh * 0.46), dh * 0.12, t, charging, true);
    }

    // Vầng hào quang Tiến Hóa nằm gọn ngay phía trên vương miện/đỉnh đầu Boss (luôn dưới thanh máu HUD y=428)
    if (rank >= 1) {
      const haloY = Math.max(444, feetY - dh * 0.86) + Math.sin(t / 320) * 2.5;
      const color = boss.berserk ? '#ff4444' : (evo.accentColor || '#fde047');
      const rgb = boss.berserk ? '255,68,68' : (evo.accentRgb || def.rgb);
      const pulse = 0.5 + 0.5 * Math.sin(t / 220);
      ctx.save();
      ctx.translate(cx, haloY);
      ctx.globalCompositeOperation = 'lighter';

      if (rank === 1) {
        // Bậc II: Vầng thánh ấn gọn + viên kim cương phát sáng nhẹ
        ctx.strokeStyle = `rgba(${rgb}, ${0.58 + pulse * 0.3})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 34, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        // Bậc III & IV: Vầng Thánh Quang kép + 3 điểm sao tinh thể (Bậc IV thêm hào quang vàng rực)
        const rx = rank >= 3 ? 52 : 44;
        const ry = rank >= 3 ? 11 : 9.5;
        ctx.strokeStyle = color;
        ctx.lineWidth = rank >= 3 ? 3 : 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (rank >= 3) {
          ctx.strokeStyle = `rgba(255, 248, 196, ${0.65 + pulse * 0.3})`;
          ctx.lineWidth = 2.2;
          const rotOff = t * 0.0012;
          for (let s = 0; s < 6; s++) {
            const a0 = rotOff + (s / 6) * Math.PI * 2;
            const a1 = a0 + 0.58;
            ctx.beginPath();
            ctx.ellipse(0, 0, rx * 1.24, ry * 1.25, 0, a0, a1);
            ctx.stroke();
          }
        }

        const pts = rank >= 3 ? [-rx, 0, rx] : [-rx * 0.86, 0, rx * 0.86];
        ctx.fillStyle = '#fef9c3';
        for (let i = 0; i < pts.length; i++) {
          const px = pts[i];
          const py = i === 1 ? -ry : 0;
          const rDot = i === 1 ? 5.5 : 4;
          ctx.beginPath();
          ctx.moveTo(px, py - rDot);
          ctx.lineTo(px + rDot * 0.7, py);
          ctx.lineTo(px, py + rDot);
          ctx.lineTo(px - rDot * 0.7, py);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Sóng biến hình bùng nổ khi vừa Tiến Hóa
    if (boss.evoBurstUntil > t) {
      const dur = Math.max(400, boss.evoBurstUntil - boss.evoBurstStartedAt);
      const k = clamp((t - boss.evoBurstStartedAt) / dur, 0, 1);
      const fade = 1 - k;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(${boss.evoBurstRgb}, ${0.85 * fade})`;
      ctx.lineWidth = 8 * fade + 2;
      ctx.beginPath();
      ctx.arc(cx, feetY - dh * 0.5, 90 + k * 280, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 250, 210, ${0.7 * fade})`;
      ctx.lineWidth = 4 * fade + 1;
      ctx.beginPath();
      ctx.arc(cx, feetY - dh * 0.5, 45 + k * 210, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---------- Hiệu ứng ánh sáng rực rỡ bao quanh Boss khi bắt đầu tung Kỹ Năng Đặc Biệt ----------
  function drawBossSpecialCastBackAura(ctx, cx, feetY, dh, t) {
    if (boss.specialCastUntil <= t) return;
    const dur = Math.max(400, boss.specialCastUntil - boss.specialCastStartedAt);
    const k = clamp((t - boss.specialCastStartedAt) / dur, 0, 1);
    const env = k < 0.16 ? k / 0.16 : Math.pow(1 - (k - 0.16) / 0.84, 1.35);
    if (env <= 0.01) return;

    const cy = feetY - dh * 0.52;
    const rgb = boss.specialCastRgb || '253,224,71';
    const coreRgb = boss.specialCastCoreRgb || '255,250,215';
    const pulse = 0.5 + 0.5 * Math.sin(t / 65);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Cột ánh sáng thánh quang dựng thẳng từ bệ đá bao trùm Boss (mờ dần trước vùng HUD trên cùng)
    const pillarH = Math.min(430, dh + 115);
    const pillarW = (195 + env * 75 + pulse * 18);
    const pg = ctx.createLinearGradient(cx, feetY + 12, cx, feetY - pillarH);
    pg.addColorStop(0, `rgba(${coreRgb}, ${0.58 * env})`);
    pg.addColorStop(0.35, `rgba(${rgb}, ${0.42 * env})`);
    pg.addColorStop(0.75, `rgba(${rgb}, ${0.18 * env})`);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.fillRect(cx - pillarW / 2, feetY - pillarH, pillarW, pillarH + 12);

    // 2. Vầng hào quang tỏa tròn rực rỡ sau lưng Boss
    const glowR = (210 + k * 95 + pulse * 18);
    const rg = ctx.createRadialGradient(cx, cy, 14, cx, cy, glowR);
    rg.addColorStop(0, `rgba(${coreRgb}, ${0.88 * env})`);
    rg.addColorStop(0.32, `rgba(${rgb}, ${0.62 * env})`);
    rg.addColorStop(0.68, `rgba(${rgb}, ${0.22 * env})`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fill();

    // 3. 12 luồng tia sáng (God Rays) xoay tỏa rực rỡ xung quanh Boss
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.0014);
    const rayCount = 12;
    for (let i = 0; i < rayCount; i++) {
      const a = (i / rayCount) * Math.PI * 2;
      const isMajor = i % 2 === 0;
      const len = (isMajor ? 255 : 190) * (0.72 + env * 0.42) + pulse * 16;
      const halfSpread = isMajor ? 0.085 : 0.052;
      const rayGrad = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      rayGrad.addColorStop(0, `rgba(${coreRgb}, ${(isMajor ? 0.72 : 0.5) * env})`);
      rayGrad.addColorStop(0.5, `rgba(${rgb}, ${(isMajor ? 0.36 : 0.24) * env})`);
      rayGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - halfSpread) * len, Math.sin(a - halfSpread) * len);
      ctx.lineTo(Math.cos(a + halfSpread) * len, Math.sin(a + halfSpread) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }

  function drawBossSpecialCastFrontAura(ctx, cx, feetY, dh, t) {
    if (boss.specialCastUntil <= t) return;
    const dur = Math.max(400, boss.specialCastUntil - boss.specialCastStartedAt);
    const k = clamp((t - boss.specialCastStartedAt) / dur, 0, 1);
    const env = k < 0.14 ? k / 0.14 : Math.pow(1 - (k - 0.14) / 0.86, 1.3);
    if (env <= 0.01) return;

    const cy = feetY - dh * 0.5;
    const rgb = boss.specialCastRgb || '253,224,71';
    const coreRgb = boss.specialCastCoreRgb || '255,250,215';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Hai vòng sóng ánh sáng đồng tâm bùng tỏa từ trung tâm Boss
    const r1 = 80 + k * 255;
    ctx.strokeStyle = `rgba(${rgb}, ${0.85 * env})`;
    ctx.lineWidth = 7 * env + 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r1, 0, Math.PI * 2);
    ctx.stroke();

    const k2 = clamp((k - 0.08) / 0.92, 0, 1);
    if (k2 > 0) {
      const r2 = 55 + k2 * 215;
      ctx.strokeStyle = `rgba(${coreRgb}, ${0.88 * env})`;
      ctx.lineWidth = 4.5 * env + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. Vòng ánh sáng dội trên bệ đá dưới chân Boss
    const floorR = 130 + k * 190;
    ctx.strokeStyle = `rgba(${coreRgb}, ${0.78 * env})`;
    ctx.lineWidth = 4.5 * env + 1;
    ctx.beginPath();
    ctx.ellipse(cx, feetY - 2, floorR, floorR * 0.27, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 3. 8 tia sao ánh sáng 4 cánh bay xoắn tỏa lên quanh thân Boss
    const starCount = 8;
    for (let i = 0; i < starCount; i++) {
      const ang = (i / starCount) * Math.PI * 2 + k * 2.1;
      const dist = 78 + k * 145 + (i % 2) * 26;
      const sx = cx + Math.cos(ang) * dist * 0.92;
      const sy = cy + Math.sin(ang) * dist * 0.72 - k * 54;
      const sz = (10 + (i % 3) * 4.5) * env;
      ctx.fillStyle = i % 2 === 0 ? `rgba(${coreRgb}, ${0.95 * env})` : `rgba(${rgb}, ${0.88 * env})`;
      ctx.beginPath();
      ctx.moveTo(sx, sy - sz * 1.45);
      ctx.lineTo(sx + sz * 0.34, sy - sz * 0.34);
      ctx.lineTo(sx + sz * 1.45, sy);
      ctx.lineTo(sx + sz * 0.34, sy + sz * 0.34);
      ctx.lineTo(sx, sy + sz * 1.45);
      ctx.lineTo(sx - sz * 0.34, sy + sz * 0.34);
      ctx.lineTo(sx - sz * 1.45, sy);
      ctx.lineTo(sx - sz * 0.34, sy - sz * 0.34);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  // ---------- Hiệu ứng sương mù ma mị đa lớp (cache sprite sương offscreen giúp 60fps siêu nhẹ) ----------
  const mistPuffSprites = new Map();
  function getMistPuffSprite(rgb) {
    let c = mistPuffSprites.get(rgb);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      // Ghép 4 cụm mây mềm lệch tâm tạo hình dải sương tự nhiên thay vì hình bầu dục đều
      const lobes = [
        { x: 128, y: 68, rx: 112, ry: 48, a: 0.42 },
        { x: 82, y: 62, rx: 72, ry: 38, a: 0.34 },
        { x: 174, y: 66, rx: 76, ry: 40, a: 0.34 },
        { x: 128, y: 52, rx: 64, ry: 30, a: 0.28 },
      ];
      for (let i = 0; i < lobes.length; i++) {
        const lb = lobes[i];
        g.save();
        g.translate(lb.x, lb.y);
        g.scale(1, lb.ry / lb.rx);
        const rg = g.createRadialGradient(0, 0, lb.rx * 0.06, 0, 0, lb.rx);
        rg.addColorStop(0, `rgba(${rgb}, ${lb.a})`);
        rg.addColorStop(0.55, `rgba(${rgb}, ${lb.a * 0.46})`);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.beginPath();
        g.arc(0, 0, lb.rx, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
    mistPuffSprites.set(rgb, c);
    return c;
  }

  // 3 tầng sương mù cố định không cấp phát rác mỗi frame: vực sâu sau bệ Boss, mặt sàn đấu, tiền cảnh dưới
  const ARENA_MIST_BACK = [
    { x0: 120, y: 845, w: 680, h: 210, speed: 14, dir: 1, alpha: 0.42, phase: 0.2, tint: 'base' },
    { x0: 660, y: 878, w: 740, h: 225, speed: 11, dir: -1, alpha: 0.38, phase: 1.7, tint: 'boss' },
    { x0: 360, y: 925, w: 660, h: 215, speed: 18, dir: 1, alpha: 0.34, phase: 3.1, tint: 'base' },
    { x0: 880, y: 960, w: 620, h: 195, speed: 15, dir: -1, alpha: 0.32, phase: 4.4, tint: 'boss' },
    { x0: 20, y: 805, w: 580, h: 180, speed: 9, dir: 1, alpha: 0.28, phase: 5.5, tint: 'boss' },
  ];

  const ARENA_MIST_FRONT = [
    // Tầng giữa sân đấu (lượn quanh chân chiến binh)
    { x0: 80, y: 1235, w: 760, h: 210, speed: 22, dir: 1, alpha: 0.26, phase: 0.6, tint: 'base' },
    { x0: 620, y: 1320, w: 820, h: 225, speed: 17, dir: -1, alpha: 0.24, phase: 2.2, tint: 'boss' },
    { x0: 240, y: 1445, w: 860, h: 245, speed: 26, dir: 1, alpha: 0.25, phase: 3.8, tint: 'base' },
    { x0: 760, y: 1535, w: 840, h: 240, speed: 20, dir: -1, alpha: 0.26, phase: 5.1, tint: 'boss' },
    // Tầng tiền cảnh sát mép dưới sân đấu (tạo chiều sâu không gian rõ rệt)
    { x0: 140, y: 1715, w: 960, h: 310, speed: 32, dir: 1, alpha: 0.36, phase: 1.1, tint: 'base' },
    { x0: 680, y: 1790, w: 980, h: 330, speed: 27, dir: -1, alpha: 0.38, phase: 2.9, tint: 'boss' },
    { x0: 380, y: 1855, w: 1020, h: 340, speed: 36, dir: 1, alpha: 0.34, phase: 4.6, tint: 'base' },
  ];

  const ARENA_MIST_MOTES = Array.from({ length: 14 }, (_, i) => ({
    xFrac: (i + 0.5) / 14,
    yMin: 1120 + (i % 3) * 120,
    ySpan: 620 + (i % 4) * 55,
    speed: 14 + (i % 5) * 4.5,
    sway: 18 + (i % 4) * 9,
    r: 2.2 + (i % 3) * 1.1,
    phase: i * 1.37,
  }));

  function resolveArenaMistPalette(def, evo) {
    if (boss.berserk) {
      return { baseRgb: '148,58,82', bossRgb: '239,68,68', moteRgb: '254,180,180', intensity: 1.24 };
    }
    if (boss.phaseTier >= 3) {
      return { baseRgb: '120,92,158', bossRgb: '248,113,113', moteRgb: '253,224,71', intensity: 1.12 };
    }
    const accent = evo?.effectiveRank >= 2 && evo.accentRgb ? evo.accentRgb : (def?.rgb || '129,140,248');
    return { baseRgb: '116,138,196', bossRgb: accent, moteRgb: '196,220,255', intensity: 1 };
  }

  function drawMistBandList(ctx, list, pal, t) {
    const sec = t * 0.001;
    const baseImg = getMistPuffSprite(pal.baseRgb);
    const bossImg = getMistPuffSprite(pal.bossRgb);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const span = W + m.w;
      const raw = (m.x0 + sec * m.speed * m.dir) % span;
      const cx = (raw < 0 ? raw + span : raw) - m.w * 0.5;
      const cy = m.y + Math.sin(sec * 0.55 + m.phase) * 14;
      const breathe = 0.84 + 0.16 * Math.sin(sec * 0.72 + m.phase * 1.3);
      const img = m.tint === 'boss' ? bossImg : baseImg;
      ctx.globalAlpha = clamp(m.alpha * breathe * pal.intensity, 0.05, 0.62);
      ctx.drawImage(img, cx - m.w * 0.5, cy - m.h * 0.5, m.w, m.h);
    }
    ctx.restore();
  }

  function drawArenaMysticalMistBack(ctx, def, evo, t) {
    const pal = resolveArenaMistPalette(def, evo);
    // Dải sương nền dịu ôm quanh vực sâu dưới bệ đá Boss
    ctx.save();
    const bgFog = ctx.createLinearGradient(0, 760, 0, 1080);
    bgFog.addColorStop(0, 'rgba(12, 18, 36, 0)');
    bgFog.addColorStop(0.48, `rgba(${pal.baseRgb}, ${0.14 * pal.intensity})`);
    bgFog.addColorStop(1, 'rgba(12, 18, 36, 0)');
    ctx.fillStyle = bgFog;
    ctx.fillRect(0, 760, W, 320);
    ctx.restore();

    drawMistBandList(ctx, ARENA_MIST_BACK, pal, t);
  }

  function drawArenaMysticalMistFront(ctx, def, evo, t) {
    const pal = resolveArenaMistPalette(def, evo);
    const sec = t * 0.001;

    // 1. Dải sương mù ma mị lướt ngang mặt sân đấu & tiền cảnh
    drawMistBandList(ctx, ARENA_MIST_FRONT, pal, t);

    // 2. Lớp sương chân màn hình tăng độ sâu tiền cảnh
    ctx.save();
    const lowGrad = ctx.createLinearGradient(0, 1580, 0, H);
    lowGrad.addColorStop(0, 'rgba(12, 16, 32, 0)');
    lowGrad.addColorStop(0.6, `rgba(${pal.baseRgb}, ${0.14 * pal.intensity})`);
    lowGrad.addColorStop(1, `rgba(${pal.bossRgb}, ${0.22 * pal.intensity})`);
    ctx.fillStyle = lowGrad;
    ctx.fillRect(0, 1580, W, H - 1580);

    // 3. Các hạt linh khí / đốm sương phát sáng lơ lửng trôi chậm trong màn sương
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < ARENA_MIST_MOTES.length; i++) {
      const mt = ARENA_MIST_MOTES[i];
      const prog = ((sec * mt.speed + mt.phase * 70) % mt.ySpan) / mt.ySpan;
      const y = mt.yMin + (1 - prog) * mt.ySpan;
      const x = clamp(mt.xFrac * W + Math.sin(sec * 0.8 + mt.phase) * mt.sway, 40, W - 40);
      const fade = prog < 0.18 ? prog / 0.18 : prog > 0.78 ? (1 - prog) / 0.22 : 1;
      const tw = 0.55 + 0.45 * Math.sin(sec * 2.4 + mt.phase);
      const a = clamp(fade * tw * 0.58 * pal.intensity, 0, 0.78);
      if (a <= 0.02) continue;
      ctx.fillStyle = i % 3 === 0 ? `rgba(${pal.bossRgb}, ${a})` : `rgba(${pal.moteRgb}, ${a})`;
      ctx.beginPath();
      ctx.arc(x, y, mt.r * 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 252, 240, ${a * 0.85})`;
      ctx.beginPath();
      ctx.arc(x, y, mt.r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Phông nền hào quang chiến thắng (vàng hoàng kim) hoặc nhật thực thất bại (đỏ huyết) trên canvas
  function drawResultBackdrop(ctx, t) {
    if (!isBossEndedPhase()) return;
    const isLose = boss.phase === 'BOSS_ESCAPED' || boss.resultOutcome === 'lose';
    const elapsed = Math.max(0, t - (boss.resultStartedAt || t));
    const fadeIn = clamp(elapsed / 420, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t / (isLose ? 460 : 520));
    const cx = BOSS_X;
    const cy = 620;

    ctx.save();
    // 1. Màn tối điện ảnh phủ toàn sân đấu tạo chiều sâu cho bảng kết quả
    const bgGrad = ctx.createRadialGradient(cx, cy, 80, cx, cy, 980);
    if (isLose) {
      bgGrad.addColorStop(0, `rgba(127, 18, 32, ${(0.38 + pulse * 0.14) * fadeIn})`);
      bgGrad.addColorStop(0.55, `rgba(28, 7, 15, ${0.56 * fadeIn})`);
      bgGrad.addColorStop(1, `rgba(8, 4, 10, ${0.74 * fadeIn})`);
    } else {
      bgGrad.addColorStop(0, `rgba(250, 204, 21, ${(0.28 + pulse * 0.12) * fadeIn})`);
      bgGrad.addColorStop(0.5, `rgba(28, 22, 12, ${0.42 * fadeIn})`);
      bgGrad.addColorStop(1, `rgba(6, 9, 20, ${0.62 * fadeIn})`);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Luồng tia sáng xoay chậm phía sau trung tâm kết quả (gom 1 path + 1 gradient duy nhất giữ 60fps mượt)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * (isLose ? -0.00018 : 0.00026));
    const rayCount = isLose ? 10 : 12;
    const len = 880;
    const rayGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, len);
    if (isLose) {
      rayGrad.addColorStop(0, `rgba(239, 68, 68, ${(0.22 + pulse * 0.08) * fadeIn})`);
      rayGrad.addColorStop(0.6, `rgba(185, 28, 28, ${0.07 * fadeIn})`);
      rayGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      rayGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.28 + pulse * 0.09) * fadeIn})`);
      rayGrad.addColorStop(0.58, `rgba(245, 158, 11, ${0.09 * fadeIn})`);
      rayGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    for (let i = 0; i < rayCount; i++) {
      const a0 = (i / rayCount) * Math.PI * 2;
      const spread = isLose ? 0.095 : 0.08;
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, len, a0 - spread, a0 + spread);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();

    // 3. Vòng sóng xung kích lan rộng khi vừa hiện kết quả
    const ringCycle = (elapsed % 2400) / 2400;
    const ringR = 140 + ringCycle * 520;
    const ringAlpha = (1 - ringCycle) * (isLose ? 0.34 : 0.42) * fadeIn;
    ctx.strokeStyle = isLose
      ? `rgba(248, 113, 113, ${ringAlpha})`
      : `rgba(253, 224, 71, ${ringAlpha})`;
    ctx.lineWidth = isLose ? 5 : 4;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // 4. Viền sáng toàn khung hình nhấn mạnh cảm giác Win (vàng rực) / Lose (đỏ huyết)
    ctx.strokeStyle = isLose
      ? `rgba(239, 68, 68, ${(0.34 + pulse * 0.16) * fadeIn})`
      : `rgba(250, 204, 21, ${(0.3 + pulse * 0.16) * fadeIn})`;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);
    ctx.restore();
  }

  function renderBossFrame(t, dt) {
    ensureBossCanvas();
    if (!bctx) return;

    // Cập nhật chuyển pha Boss, kiểm tra hết giờ (LOSE) & lịch tung chưởng lực phản công
    const combat = currentBossCombatStats();
    if (boss.phase === 'BOSS_DEFEATED' && t >= boss.phaseUntil) {
      hideVictoryBanner();
      spawnStage(boss.stage + 1, true);
    } else if (boss.phase === 'BOSS_ESCAPED' && t >= boss.phaseUntil) {
      hideVictoryBanner();
      spawnStage(boss.stage, true);
    } else if (boss.phase === 'NEXT_BOSS_ENTRANCE') {
      boss.entranceK = clamp(boss.entranceK + dt / 850, 0, 1);
      if (t >= boss.phaseUntil) {
        const hpRatio = boss.hp / Math.max(1, boss.maxHp);
        boss.phaseTier = phaseTierForRatio(hpRatio);
        boss.phase = BOSS_PHASES[boss.phaseTier].key;
        boss.berserk = isBossBerserkRatio(hpRatio);
        boss.nextAttackAt = t + currentBossCombatStats().attackIntervalMs;
        syncBossHud(false);
      }
    } else if (isBossCombatPhase()) {
      if (boss.hp > 0 && boss.stageDeadlineAt > 0 && t >= boss.stageDeadlineAt) {
        handleBossTimeout();
      } else {
        const activeChargeMs = boss.activeChargeMs || combat.chargeMs;
        const activeBlastMs = boss.activeBlastMs || combat.blastMs;
        if (boss.attackState === 'IDLE' && t >= boss.nextAttackAt) {
          startBossCounterAttack('timer', t);
        } else if (boss.attackState === 'IDLE' && t >= boss.nextSpecialAt) {
          triggerBossSpecialSkill(t);
        } else if (boss.attackState === 'CHARGING' && t - boss.attackStartedAt >= activeChargeMs) {
          releaseBossBlast(t);
        } else if (boss.attackState === 'RELEASING' && t - boss.attackStartedAt >= activeBlastMs) {
          boss.attackState = 'IDLE';
          boss.currentSkill = null;
          boss.nextAttackAt = t + combat.attackIntervalMs;
          syncBossHud(false);
        }
        updateBossRegen(t);
      }
    } else if (boss.regenerating) {
      boss.regenerating = false;
      boss.regenCarry = 0;
    }

    updateBossSpecialEntities(t, dt);

    // Mượt hóa thanh máu trễ & hiệu ứng giật
    boss.displayHp += (boss.hp - boss.displayHp) * Math.min(1, dt / 180);
    boss.hitFlash = Math.max(0, boss.hitFlash - dt / 190);
    boss.recoilY = Math.max(0, boss.recoilY - dt * 0.085);
    boss.heavyHitPulse = Math.max(0, boss.heavyHitPulse - dt / 380);

    const sh = K.fx.shakeOffset ? K.fx.shakeOffset(t) : { x: 0, y: 0 };
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, W, H);
    bctx.translate(sh.x, sh.y);

    const def = currentBossDef();
    const evo = currentBossEvolution();

    // 0. Lớp sương mù ma mị tầng vực sâu cuộn quanh bệ đá phía sau Boss
    drawArenaMysticalMistBack(bctx, def, evo, t);

    // 1. Vẽ vòng hào quang bệ đá + ấn trận tiến hóa + ngoại hình biến hóa theo Level / Pha Boss / Berserk
    if (boss.phase !== 'BOSS_DEFEATED') {
      const tier = boss.phaseTier;
      const isPhase2 = tier === 2;
      const isPhase3 = tier >= 3;
      const isBerserk = boss.berserk;
      // Nội suy mượt kích thước & vị trí chân Boss khi tăng cấp độ hoặc thức tỉnh giữa trận
      const targetEvoScale = evo.scaleMul || 0.78;
      const targetFeetOffset = evo.feetOffsetY || 0;
      const lerpK = Math.min(1, dt / 240);
      boss.visualScaleMul += (targetEvoScale - boss.visualScaleMul) * lerpK;
      boss.visualFeetOffsetY += (targetFeetOffset - boss.visualFeetOffsetY) * lerpK;
      // Nhịp phồng đàn hồi khi vừa bùng phát Tiến Hóa
      const morphPulse = boss.evoBurstUntil > t
        ? Math.sin(clamp((t - boss.evoBurstStartedAt) / Math.max(400, boss.evoBurstUntil - boss.evoBurstStartedAt), 0, 1) * Math.PI) * 0.08
        : 0;

      // Cường độ cạn máu liên tục theo % HP còn lại + hệ số tiến hóa liên tục theo từng Level
      const hpRatioSmooth = clamp(boss.displayHp / Math.max(1, boss.maxHp), 0, 1);
      const lowHpK = hpRatioSmooth >= 0.55 ? 0 : clamp((0.55 - hpRatioSmooth) / 0.55, 0, 1);
      const criticalK = hpRatioSmooth >= 0.30 ? 0 : clamp((0.30 - hpRatioSmooth) / 0.30, 0, 1);
      const lowHpPulse = lowHpK > 0 ? Math.pow(0.5 + 0.5 * Math.sin(t / (220 - criticalK * 95)), 2.2) : 0;
      const lowHpScale = 1 + lowHpK * 0.05 + criticalK * 0.04 + criticalK * lowHpPulse * 0.02;
      const phaseScale = 1 + (combat.scaleMul - 1) * 0.42;
      const effectiveScaleMul = clamp(boss.visualScaleMul * phaseScale * lowHpScale * (1 + morphPulse), 0.74, 1.42);

      const charging = boss.attackState === 'CHARGING';
      const activeChargeMs = boss.activeChargeMs || combat.chargeMs;
      const chargeK = charging ? clamp((t - boss.attackStartedAt) / activeChargeMs, 0, 1) : 0;
      const breathe = Math.sin(t / (charging ? 170 : combat.breatheMs));
      const bobY = breathe * combat.bobAmp - boss.recoilY - chargeK * 18;
      const enterScale = boss.phase === 'NEXT_BOSS_ENTRANCE' ? (0.4 + 0.6 * boss.entranceK) : 1;
      const enterAlpha = boss.phase === 'NEXT_BOSS_ENTRANCE' ? boss.entranceK : 1;
      const feetYBase = BOSS_FEET_Y + boss.visualFeetOffsetY;
      const size = clamp(def.scale * effectiveScaleMul * (1 + breathe * 0.015 + chargeK * 0.05), 280, 526) * enterScale;
      const bossCenterY = feetYBase - size * 0.48;
      boss.renderedSize = size;
      boss.renderedFeetY = feetYBase;

      // Phát tia lửa cuồng nộ định kỳ quanh thân Boss tăng dần khi tiến hóa hoặc máu giảm sâu
      const auraInterval = isBerserk ? 140 : criticalK > 0.35 ? 210 : isPhase3 ? 260 : evo.effectiveRank >= 2 ? 320 : 480;
      if ((tier >= 2 || isBerserk || lowHpK > 0.25 || evo.formStage >= 1) && K.fx && K.fx.count < 280 && t - boss.lastAuraEmitAt >= auraInterval) {
        boss.lastAuraEmitAt = t;
        K.fx.emit(isPhase3 || isBerserk || criticalK > 0.2 ? 'ember' : 'spark', {
          x: BOSS_X + (Math.random() - 0.5) * (isBerserk ? 255 : 185 + evo.formStage * 22 + lowHpK * 30),
          y: feetYBase - 60 - Math.random() * (size * 0.65 + lowHpK * 40),
          count: isBerserk ? 5 : criticalK > 0.3 ? 4 : isPhase3 || evo.effectiveRank >= 2 ? 3 : 2,
          spread: isBerserk ? 36 : 26 + criticalK * 8,
          color: (isBerserk || criticalK > 0.25) ? '255,34,34' : isPhase3 ? '239,68,68' : (evo.accentRgb || evo.rimRgb || def.rgb),
          strong: isBerserk || criticalK > 0.5 || evo.effectiveRank >= 3,
          layer: 'bossFx',
        });
      }

      bctx.save();
      bctx.globalAlpha = enterAlpha;

      // Vòng sáng dưới chân Boss (dùng orb sprite cache thay vì createRadialGradient mỗi frame)
      const auraRgb = boss.regenerating
        ? '52,211,153'
        : isBerserk
          ? '255,24,24'
          : isPhase3
            ? '239,68,68'
            : isPhase2
              ? '245,158,11'
              : (evo.accentRgb || def.rgb);
      const auraR = (boss.regenerating ? 245 : isBerserk ? 280 : isPhase3 ? 255 : isPhase2 ? 235 : 196) + evo.formStage * 18;
      const auraRy = isBerserk ? 74 : isPhase3 ? 66 : 54 + evo.formStage * 4;
      const footOrb = getOrbSprite(auraRgb);
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      bctx.globalAlpha = boss.regenerating ? 0.65 : isBerserk ? 0.78 : isPhase3 ? 0.65 : 0.56;
      bctx.drawImage(footOrb, BOSS_X - auraR, feetYBase - 6 - auraRy, auraR * 2, auraRy * 2);
      bctx.restore();

      // Ấn trận ma pháp xoay dưới chân Boss nâng cấp theo Cấp Độ & Bậc Tiến Hóa
      drawBossEvolutionGroundSigil(bctx, def, evo, tier, isBerserk, t, feetYBase);

      // Vòng sáng hồi máu xoay quanh thân Boss khi đang tự hồi HP
      if (boss.regenerating) {
        const pulse = 0.5 + 0.5 * Math.sin(t / 220);
        bctx.save();
        bctx.strokeStyle = `rgba(52, 211, 153, ${0.42 + pulse * 0.42})`;
        bctx.lineWidth = 4;
        bctx.setLineDash([16, 12]);
        bctx.lineDashOffset = t * 0.06;
        bctx.beginPath();
        bctx.ellipse(BOSS_X, bossCenterY, size * 0.44 + pulse * 14, size * 0.48 + pulse * 12, 0, 0, Math.PI * 2);
        bctx.stroke();
        bctx.restore();
      }

      // Hào quang phía sau thân Boss ở Pha 2+, hoặc Tiến Hóa từ Lv.2 trở lên (dùng orb sprite cache siêu nhẹ)
      if (tier >= 2 || evo.formStage >= 1) {
        bctx.save();
        bctx.globalCompositeOperation = 'lighter';
        const backR = (isPhase3 ? 220 : 155 + evo.formStage * 24) + Math.sin(t / 180) * 14;
        const backRgb = isBerserk ? '255,34,34' : isPhase3 ? '239,68,68' : (evo.accentRgb || evo.rimRgb || '245,158,11');
        const backOrb = getOrbSprite(backRgb);
        bctx.globalAlpha = isPhase3 ? 0.46 : 0.24 + evo.formStage * 0.05;
        bctx.drawImage(backOrb, BOSS_X - backR, bossCenterY - backR, backR * 2, backR * 2);
        bctx.restore();
      }

      // Đổ bóng chân Boss mở rộng tương ứng với độ lớn cơ thể Boss
      bctx.fillStyle = 'rgba(0, 0, 0, 0.54)';
      bctx.beginPath();
      bctx.ellipse(BOSS_X, feetYBase + 4, size * 0.35, 20 + evo.formStage * 3, 0, 0, Math.PI * 2);
      bctx.fill();

      // Ảnh hoạt hình Boss (4 khung hình: 0=idle1, 1=idle2, 2=attack, 3=damage) + biến hóa màu theo Pha / Berserk
      const sp = bossSprites.get(def.image) || ensureBossSprite(def.image, 0, def.frames || 1);
      const isReleasing = boss.attackState === 'RELEASING' || t < boss.attackPoseUntil;
      const isDamaged = !isReleasing && t < boss.damageUntil;
      let animState = 'idle';
      let frameIdx = 0;
      let animScaleX = 1 - breathe * 0.014;
      let animScaleY = 1 + breathe * 0.018;
      let animTilt = 0;
      let animOffsetY = 0;

      if (isReleasing) {
        animState = 'attack';
        frameIdx = 2;
        const activeBlastMs = boss.activeBlastMs || combat.blastMs;
        const relK = clamp((t - boss.attackStartedAt) / Math.max(200, activeBlastMs), 0, 1);
        const lunge = Math.sin(Math.min(1, relK * 2.2) * Math.PI);
        animScaleX = 1.05 + lunge * 0.07;
        animScaleY = 1.03 + lunge * 0.04;
        animOffsetY = lunge * 16;
      } else if (charging) {
        animState = 'charge';
        frameIdx = chargeK > 0.78 ? 2 : 1;
        animScaleX = 1 + chargeK * 0.065;
        animScaleY = 1 - chargeK * 0.055;
        animOffsetY = chargeK * 6;
      } else if (isDamaged) {
        animState = 'damage';
        frameIdx = 3;
        const dmgDur = Math.max(180, boss.damageUntil - boss.damageStartedAt);
        const dmgK = clamp((boss.damageUntil - t) / dmgDur, 0, 1);
        animScaleX = 1 + dmgK * 0.065;
        animScaleY = 1 - dmgK * 0.055;
        animTilt = (boss.damageDir || 1) * 0.062 * dmgK;
        animOffsetY = -dmgK * 10;
      } else {
        animState = 'idle';
        const idlePeriod = isBerserk ? 360 : isPhase3 ? 480 : isPhase2 ? 620 : 780;
        frameIdx = Math.floor(t / idlePeriod) % 2;
      }
      boss.animState = animState;

      const rageJitter = isBerserk
        ? Math.sin(t / 24) * 4.2
        : criticalK > 0.15
          ? Math.sin(t / 30) * (1.8 + criticalK * 2.2)
          : isPhase3
            ? Math.sin(t / 35) * 2.2
            : 0;
      const staggerK = boss.staggerUntil > t ? clamp((boss.staggerUntil - t) / 420, 0, 1) : 0;
      const staggerJitter = staggerK > 0 ? Math.sin(t * 0.085) * 18 * staggerK : 0;
      const jitterX = (boss.hitFlash > 0.1 ? (Math.random() - 0.5) * 14 * boss.hitFlash : 0) + rageJitter + staggerJitter;
      const drawX = BOSS_X + jitterX;
      const drawY = feetYBase + bobY + animOffsetY;
      // Giữ thanh máu đầu Boss ổn định trong dải an toàn dưới khung tên (.br-top) và trên 2 cột HUD bên
      boss.headY = clamp(340 + bobY * 0.2, 337, 344);

      const spriteFilter = getBossSpriteCssFilter(def, tier, isBerserk, evo);
      boss.spriteFilter = spriteFilter;

      if (sp && sp.ready && sp.canvas) {
        const safeIdx = sp.frameCanvases && sp.frameCanvases.length > 1
          ? clamp(frameIdx, 0, sp.frameCanvases.length - 1)
          : 0;
        const baseFrame = (sp.frameCanvases && sp.frameCanvases[safeIdx]) || sp.canvas;
        const aspect = baseFrame.width / Math.max(1, baseFrame.height);
        const dh = size;
        const dw = dh * aspect;
        const spriteImg = getFilteredBossSprite(sp, def, tier, isBerserk, safeIdx, evo) || baseFrame;

        // Hào quang đỏ rực phía sau Boss đậm dần theo lượng máu cạn (nhấp nháy theo nhịp tim cuồng nộ)
        if (lowHpK > 0.08 || isBerserk) {
          const glowAlpha = isBerserk
            ? 0.62 + 0.32 * lowHpPulse
            : clamp(lowHpK * 0.34 + criticalK * (0.28 + 0.24 * lowHpPulse), 0, 0.85);
          const orbRed = getOrbSprite(isBerserk || criticalK > 0.35 ? '255,28,28' : '249,88,36');
          bctx.save();
          bctx.globalCompositeOperation = 'lighter';
          bctx.globalAlpha = glowAlpha;
          const gr = size * (0.98 + lowHpK * 0.16 + criticalK * 0.12 + lowHpPulse * 0.06);
          bctx.drawImage(orbRed, drawX - gr / 2, drawY - dh * 0.52 - gr / 2, gr, gr);
          bctx.restore();
        }

        // Lớp ánh sáng rực rỡ phía sau Boss khi vừa kích hoạt Kỹ Năng Đặc Biệt
        drawBossSpecialCastBackAura(bctx, drawX, drawY, dh, t);

        // Lớp tiến hóa phía sau thân Boss (Cánh năng lượng, Mandala Thần Hóa, nửa sau Ấn Thạch quỹ đạo)
        drawBossEvolutionBackLayer(bctx, def, evo, drawX, drawY, dh, t, charging);

        // Vẽ khung hình Boss hiện tại + hình thái tiến hóa gắn liền trên cơ thể (gai lưng, giáp vai, sừng, lõi ngực)
        bctx.save();
        bctx.translate(drawX, drawY);
        if (animTilt) bctx.rotate(animTilt);
        bctx.scale(animScaleX, animScaleY);
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = 'medium';

        // Hình thái lưng & giáp vai tiến hóa nằm sau thân Boss (nhịp thở & nghiêng đồng bộ với sprite)
        drawBossEvolutionAnatomyBack(bctx, def, evo, dw, dh, t, charging);

        bctx.drawImage(spriteImg, -dw / 2, -dh + 18, dw, dh);

        // Lớp ánh quang sắc độ tiến hóa phủ sát thân Boss theo cấp độ (Giác Ngộ vàng cam → Chân Thể tử quang → Thần Hóa kim quang)
        if ((evo.rimAlpha || 0) > 0 && !isBerserk) {
          const rimFrame = getEvolvedBossRimFrame(sp, evo, safeIdx);
          if (rimFrame) {
            const rimPulse = 0.72 + 0.28 * Math.sin(t / 280);
            bctx.globalCompositeOperation = 'lighter';
            bctx.globalAlpha = clamp(evo.rimAlpha * 0.42 * rimPulse, 0, 0.34);
            bctx.drawImage(rimFrame, -dw / 2, -dh + 18, dw, dh);
            bctx.globalCompositeOperation = 'source-over';
            bctx.globalAlpha = 1;
          }
        }

        // Phủ sắc đỏ rực tăng tiến theo lượng máu còn lại (ứng dụng cho toàn bộ 5 Boss, đỏ rực phát sáng khi sắp hết máu)
        if (lowHpK > 0.05 || isBerserk) {
          const crimsonFrame = getCrimsonBossFrame(sp, safeIdx);
          if (crimsonFrame) {
            const flushAlpha = clamp(
              lowHpK * 0.26 + criticalK * 0.26 + (isBerserk ? 0.14 : 0) + criticalK * lowHpPulse * 0.12,
              0,
              0.62,
            );
            bctx.globalAlpha = flushAlpha;
            bctx.drawImage(crimsonFrame, -dw / 2, -dh + 18, dw, dh);

            const hotGlowAlpha = clamp(
              lowHpK * 0.12 + criticalK * (0.24 + 0.26 * lowHpPulse) + (isBerserk ? 0.16 : 0),
              0,
              0.62,
            );
            bctx.globalCompositeOperation = 'lighter';
            bctx.globalAlpha = hotGlowAlpha;
            bctx.drawImage(crimsonFrame, -dw / 2, -dh + 18, dw, dh);
            bctx.globalCompositeOperation = 'source-over';
            bctx.globalAlpha = 1;
          }
        }

        // Chớp sáng rực rỡ dọc thân Boss khi bắt đầu sử dụng Kỹ Năng Đặc Biệt
        if (boss.specialCastUntil > t) {
          const castDur = Math.max(400, boss.specialCastUntil - boss.specialCastStartedAt);
          const castK = clamp((t - boss.specialCastStartedAt) / castDur, 0, 1);
          const castFlash = castK < 0.15
            ? (castK / 0.15) * 0.72
            : Math.pow(1 - (castK - 0.15) / 0.85, 1.6) * (0.52 + 0.2 * Math.sin(t / 55));
          if (castFlash > 0.02) {
            bctx.globalCompositeOperation = 'lighter';
            bctx.globalAlpha = clamp(castFlash, 0, 0.78);
            bctx.drawImage(baseFrame, -dw / 2, -dh + 18, dw, dh);
            bctx.globalCompositeOperation = 'source-over';
            bctx.globalAlpha = 1;
          }
        }

        // Hình thái sừng đầu & lõi ngực tiến hóa nằm trước thân Boss (đồng bộ 100% với chuyển động sprite)
        drawBossEvolutionAnatomyFront(bctx, def, evo, dw, dh, t, charging);

        // Chớp trắng bám khít theo đúng tư thế hiện tại khi trúng đòn
        if (boss.hitFlash > 0.02) {
          bctx.globalCompositeOperation = 'lighter';
          bctx.globalAlpha = boss.hitFlash * 0.62;
          bctx.drawImage(baseFrame, -dw / 2, -dh + 18, dw, dh);
        }
        bctx.restore();

        // Lớp tiến hóa phía trước (nửa trước Ấn Thạch quỹ đạo, Vương miện Cổ Thần, Sóng biến hình Tiến Hóa)
        drawBossEvolutionFrontLayer(bctx, def, evo, drawX, drawY, dh, t, charging);

        // Lớp vòng sóng & tia sao sáng rực rỡ phía trước Boss khi tung Kỹ Năng Đặc Biệt
        drawBossSpecialCastFrontAura(bctx, drawX, drawY, dh, t);

        // Tia sét / điện năng bao quanh thân Boss (2 lớp nét additive thay shadowBlur, mượt gấp 15 lần)
        if (tier >= 2 || isBerserk) {
          bctx.save();
          bctx.globalCompositeOperation = 'lighter';
          bctx.lineCap = 'round';
          const arcCount = isBerserk ? 6 : isPhase3 ? 4 : 2;
          const outerStyle = isBerserk ? 'rgba(255, 30, 30, 0.36)' : isPhase3 ? 'rgba(239, 68, 68, 0.32)' : 'rgba(245, 158, 11, 0.28)';
          const coreStyle = isBerserk ? 'rgba(255, 196, 196, 0.94)' : isPhase3 ? 'rgba(254, 202, 202, 0.85)' : 'rgba(253, 224, 71, 0.72)';
          const rx = dw * 0.36;
          const ry = dh * 0.34;
          const cy = drawY - dh * 0.48;
          bctx.beginPath();
          for (let a = 0; a < arcCount; a++) {
            const ang = (t * 0.0022 * (a % 2 ? -1 : 1)) + a * (Math.PI * 2 / arcCount);
            const x0 = drawX + Math.cos(ang) * rx;
            const y0 = cy + Math.sin(ang) * ry;
            const x1 = drawX + Math.cos(ang + 0.55) * rx;
            const y1 = cy + Math.sin(ang + 0.55) * ry;
            const mx = (x0 + x1) / 2 + Math.sin(t / 40 + a * 3) * 18;
            const my = (y0 + y1) / 2 + Math.cos(t / 45 + a * 2) * 14;
            bctx.moveTo(x0, y0);
            bctx.lineTo(mx, my);
            bctx.lineTo(x1, y1);
          }
          bctx.strokeStyle = outerStyle;
          bctx.lineWidth = isBerserk ? 12 : isPhase3 ? 9 : 7;
          bctx.stroke();
          bctx.strokeStyle = coreStyle;
          bctx.lineWidth = isBerserk ? 3.8 : isPhase3 ? 3 : 2.2;
          bctx.stroke();
          bctx.restore();
        }
      } else if (sp && sp.failed) {
        drawBossFallback(bctx, def, drawX, drawY, size, t);
      } else {
        // Đang tải ảnh Boss: vẽ luồng sáng triệu hồi nhẹ thay vì nháy hình cầu tạm
        bctx.save();
        bctx.globalCompositeOperation = 'lighter';
        const pulse = 0.45 + 0.3 * Math.sin(t / 160);
        const col = bctx.createLinearGradient(drawX, drawY, drawX, drawY - size);
        col.addColorStop(0, `rgba(${def.rgb}, ${0.45 * pulse})`);
        col.addColorStop(0.55, `rgba(${def.rgb}, ${0.22 * pulse})`);
        col.addColorStop(1, 'rgba(0,0,0,0)');
        bctx.fillStyle = col;
        bctx.fillRect(drawX - size * 0.26, drawY - size, size * 0.52, size);
        bctx.restore();
      }

      bctx.restore();
    }

    // 1.5. Vẽ Vùng Sát Thương Diện Rộng, Ma Trận Pháo Quang (tiến hóa), Khiên Hắc Ám & Đội quân Lính Nhỏ
    drawBossHazardZones(bctx, t);
    drawBossOrbitalBeams(bctx, t);
    drawBossDarkShield(bctx, t);
    drawBossMinions(bctx, t);

    // 2. Cập nhật và vẽ đòn đánh bay (Projectiles) — gom chung trạng thái canvas & bỏ shadowBlur
    if (projectiles.length > 0) {
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      bctx.lineCap = 'round';
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        const age = t - pr.born;
        if (age < 0) continue;
        const k = age / pr.dur;
        if (k >= 1) {
          const {
            kind, fxKind, fxSource, tx, ty, color, user, dmg, heavy, forceCrit, critChance, comboMult, giftCoins,
          } = pr;
          projectilePool.releaseAt(i);
          spawnImpact(kind, tx, ty, color, t, kind === 'meteor' ? 620 : kind === 'lightning' ? 420 : 340);
          if (fxSource) {
            triggerBossImpactFx(tx, ty, kind, { fxKind, fxSource, heavy });
          }
          applyDamageToBoss(user, dmg, {
            color,
            heavy,
            forceCrit,
            critChance,
            fxSource,
            giftCoins,
            hitX: tx,
            hitY: ty,
            comboMult,
          });
          if (kind === 'heart') playSynth('hit');
          continue;
        }

        const ease = 1 - Math.pow(1 - k, 2);
        const x = pr.sx + (pr.tx - pr.sx) * ease + Math.sin(ease * Math.PI) * pr.arc;
        const y = pr.sy + (pr.ty - pr.sy) * ease;

        if (pr.kind === 'lightning') {
          // Tia sét dọc từ trời giáng xuống Boss (2 lớp nét không shadowBlur)
          bctx.beginPath();
          bctx.moveTo(pr.tx + (Math.random() - 0.5) * 40, 260);
          for (let s = 1; s <= 5; s++) {
            bctx.lineTo(pr.tx + (Math.random() - 0.5) * 54, 260 + ((pr.ty - 260) * s) / 5);
          }
          bctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          bctx.lineWidth = 16;
          bctx.stroke();
          bctx.strokeStyle = '#e0f2fe';
          bctx.lineWidth = 5;
          bctx.stroke();
        } else if (pr.kind === 'meteor') {
          // Thiên thạch lao từ trên phải xuống Boss
          const mx = pr.tx + 280 * (1 - ease);
          const my = pr.ty - 460 * (1 - ease);
          bctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
          bctx.lineWidth = 32;
          bctx.beginPath();
          bctx.moveTo(mx, my);
          bctx.lineTo(mx + 95, my - 155);
          bctx.stroke();
          bctx.strokeStyle = 'rgba(255, 220, 130, 0.92)';
          bctx.lineWidth = 14;
          bctx.beginPath();
          bctx.moveTo(mx, my);
          bctx.lineTo(mx + 60, my - 98);
          bctx.stroke();
          bctx.fillStyle = '#fff7ed';
          bctx.beginPath();
          bctx.arc(mx, my, 17, 0, Math.PI * 2);
          bctx.fill();
        } else {
          // Vệt năng lượng kiếm quang / tim / cánh hoa / buff (2 lớp nét additive không shadowBlur)
          const prevE = Math.max(0, ease - 0.14);
          const px = pr.sx + (pr.tx - pr.sx) * prevE + Math.sin(prevE * Math.PI) * pr.arc;
          const py = pr.sy + (pr.ty - pr.sy) * prevE;
          const baseW = pr.kind === 'slash' ? 8 : pr.kind === 'rose' ? 10 : 5.5;
          bctx.beginPath();
          bctx.moveTo(px, py);
          bctx.lineTo(x, y);
          bctx.globalAlpha = 0.34;
          bctx.strokeStyle = pr.color;
          bctx.lineWidth = baseW * 2.1;
          bctx.stroke();
          bctx.globalAlpha = 0.96;
          bctx.lineWidth = baseW;
          bctx.stroke();
          bctx.fillStyle = '#ffffff';
          bctx.beginPath();
          bctx.arc(x, y, pr.kind === 'slash' ? 6.5 : 4.8, 0, Math.PI * 2);
          bctx.fill();
        }
      }
      bctx.restore();
    }

    // 3. Vẽ hiệu ứng nổ / vết chém tại điểm trúng Boss (gom trạng thái ngoài vòng lặp)
    if (impacts.length > 0) {
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      for (let i = impacts.length - 1; i >= 0; i--) {
        const im = impacts[i];
        const k = (t - im.born) / Math.max(1, im.life);
        if (k >= 1) { impactPool.releaseAt(i); continue; }
        if (k < 0) continue;
        const a = clamp(1 - k, 0, 1);
        bctx.strokeStyle = im.color;
        if (im.type === 'slash' || im.type === 'rose') {
          bctx.globalAlpha = a;
          bctx.lineWidth = Math.max(0.5, 8 * a);
          bctx.beginPath();
          bctx.moveTo(im.x - 68 * (0.4 + k * 0.7), im.y + 42 * (0.4 + k * 0.7));
          bctx.lineTo(im.x + 68 * (0.4 + k * 0.7), im.y - 42 * (0.4 + k * 0.7));
          bctx.stroke();
        } else if (im.type === 'gift_heavy') {
          // Vòng sóng xung kích kép + 8 tia vỡ lực bung tỏa khi Boss trúng sát thương lớn từ quà
          const e = 1 - Math.pow(1 - k, 2.2);
          const r1 = Math.max(1, 36 + e * 215);
          const r2 = Math.max(1, 18 + e * 135);
          bctx.globalAlpha = a * 0.95;
          bctx.lineWidth = Math.max(0.5, 11 * a);
          bctx.beginPath();
          bctx.arc(im.x, im.y, r1, 0, Math.PI * 2);
          bctx.stroke();

          bctx.strokeStyle = '#ffffff';
          bctx.globalAlpha = a * 0.85;
          bctx.lineWidth = Math.max(0.5, 5 * a);
          bctx.beginPath();
          bctx.arc(im.x, im.y, r2, 0, Math.PI * 2);
          bctx.stroke();

          bctx.strokeStyle = im.color;
          bctx.globalAlpha = a * 0.9;
          bctx.lineWidth = Math.max(0.5, 4.5 * a);
          bctx.beginPath();
          for (let s = 0; s < 8; s++) {
            const ang = (s / 8) * Math.PI * 2 + 0.35;
            const d0 = r2 * 0.65;
            const d1 = r1 * 1.18;
            bctx.moveTo(im.x + Math.cos(ang) * d0, im.y + Math.sin(ang) * d0);
            bctx.lineTo(im.x + Math.cos(ang) * d1, im.y + Math.sin(ang) * d1);
          }
          bctx.stroke();
        } else {
          const rad = Math.max(1, (im.type === 'defeat' || im.type === 'summon' ? 280 : im.type === 'meteor' ? 160 : 90) * (0.25 + k * 0.85));
          bctx.globalAlpha = a * 0.9;
          bctx.lineWidth = Math.max(0.5, (im.type === 'meteor' || im.type === 'defeat' ? 10 : 5) * a);
          bctx.beginPath();
          bctx.arc(im.x, im.y, rad, 0, Math.PI * 2);
          bctx.stroke();
        }
      }
      bctx.restore();
    }

    // 3.4. Vẽ hiệu ứng Boss tụ chưởng & tung chưởng lực theo chiêu thức trong Hàng Đợi Kỹ Năng
    if (boss.attackState === 'CHARGING' && boss.phase !== 'BOSS_DEFEATED') {
      const ck = clamp((t - boss.attackStartedAt) / (boss.activeChargeMs || combat.chargeMs), 0, 1);
      const chargeRgb = boss.currentSkill?.rgb || (boss.berserk ? '255,30,30' : boss.phaseTier >= 3 ? '239,68,68' : boss.phaseTier === 2 ? '245,158,11' : def.rgb);
      const coreR = 24 + ck * (boss.berserk ? 92 : boss.phaseTier >= 3 ? 78 : 62) + Math.sin(t / 45) * 6;
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      // Vòng năng lượng hút tụ vào tâm Boss
      const outerR = (1 - ck) * 230 + 38;
      bctx.strokeStyle = `rgba(${chargeRgb}, ${0.25 + ck * 0.7})`;
      bctx.lineWidth = 4 + ck * 4;
      bctx.beginPath();
      bctx.arc(BOSS_X, BOSS_TARGET_Y, outerR, 0, Math.PI * 2);
      bctx.stroke();

      // Tia năng lượng hội tụ từ ngoài vào lõi chưởng
      const rayCnt = boss.phaseTier >= 3 ? 12 : 8;
      for (let r = 0; r < rayCnt; r++) {
        const ang = (r / rayCnt) * Math.PI * 2 + t * 0.005;
        const d0 = outerR + 30;
        const d1 = coreR * 0.6;
        bctx.strokeStyle = `rgba(${chargeRgb}, ${0.35 + ck * 0.55})`;
        bctx.lineWidth = boss.phaseTier >= 3 ? 4 : 3;
        bctx.beginPath();
        bctx.moveTo(BOSS_X + Math.cos(ang) * d0, BOSS_TARGET_Y + Math.sin(ang) * d0);
        bctx.lineTo(BOSS_X + Math.cos(ang) * d1, BOSS_TARGET_Y + Math.sin(ang) * d1);
        bctx.stroke();
      }

      // Quả cầu chưởng lực đang tích tụ trước ngực Boss
      const cg = bctx.createRadialGradient(BOSS_X, BOSS_TARGET_Y, 4, BOSS_X, BOSS_TARGET_Y, coreR);
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.45, `rgba(${chargeRgb}, 0.92)`);
      cg.addColorStop(1, `rgba(${chargeRgb}, 0)`);
      bctx.fillStyle = cg;
      bctx.beginPath();
      bctx.arc(BOSS_X, BOSS_TARGET_Y, coreR, 0, Math.PI * 2);
      bctx.fill();
      bctx.restore();
    }

    for (let i = bossBlasts.length - 1; i >= 0; i--) {
      const bl = bossBlasts[i];
      const k = (t - bl.born) / bl.dur;
      if (k >= 1) { bossBlastPool.releaseAt(i); continue; }
      const fade = k < 0.2 ? k / 0.2 : 1 - Math.pow((k - 0.2) / 0.8, 1.3);
      const beamReach = Math.min(1, k * 2.2);
      const beamBottomY = BOSS_TARGET_Y + (H - BOSS_TARGET_Y + 80) * beamReach;
      const pattern = bl.pattern || 'cone';

      bctx.save();
      bctx.globalCompositeOperation = 'lighter';

      // Hàm vẽ 1 luồng chưởng từ điểm phát (fromX, fromY) hướng xuống mục tiêu (targetX, beamBottomY)
      const drawBeam = (targetX, halfBottom, coreW, fromX = BOSS_X, fromY = BOSS_TARGET_Y) => {
        const coneGrad = bctx.createLinearGradient(fromX, fromY, targetX, beamBottomY);
        coneGrad.addColorStop(0, `rgba(255,255,255,${0.88 * fade})`);
        coneGrad.addColorStop(0.25, `rgba(${bl.rgb},${0.62 * fade})`);
        coneGrad.addColorStop(0.8, `rgba(${bl.rgb},${0.26 * fade})`);
        coneGrad.addColorStop(1, `rgba(${bl.rgb},0)`);
        bctx.fillStyle = coneGrad;
        bctx.beginPath();
        bctx.moveTo(fromX - 30, fromY);
        bctx.lineTo(fromX + 30, fromY);
        bctx.lineTo(targetX + halfBottom, beamBottomY);
        bctx.lineTo(targetX - halfBottom, beamBottomY);
        bctx.closePath();
        bctx.fill();

        // Lõi tia sáng trắng trung tâm của luồng chưởng
        bctx.strokeStyle = `rgba(255,255,255,${0.86 * fade})`;
        bctx.lineWidth = coreW * (1 - k * 0.35);
        bctx.lineCap = 'round';
        bctx.beginPath();
        bctx.moveTo(fromX, fromY);
        bctx.lineTo(targetX, beamBottomY);
        bctx.stroke();
      };

      if (pattern === 'twin_sweep') {
        // Song Tuyến Quét Cánh: 2 luồng chưởng quét chéo hai bên chiến trường
        const sweep = Math.sin(k * Math.PI) * 290;
        drawBeam(BOSS_X - 180 - sweep * 0.45, 200 * (0.7 + k * 0.4), 38);
        drawBeam(BOSS_X + 180 + sweep * 0.45, 200 * (0.7 + k * 0.4), 38);
      } else if (pattern === 'thunder_rain') {
        // Lôi Đình Thiên Giáng: 4 cột thiên lôi giáng dọc song song kèm hồ quang điện ngang
        const colBottom = 260 + (H - 220) * Math.min(1, k * 2.4);
        for (let c = 0; c < THUNDER_RAIN_COLS.length; c++) {
          const cx = THUNDER_RAIN_COLS[c] + Math.sin(t * 0.025 + c * 2.1) * 18;
          bctx.strokeStyle = `rgba(${bl.rgb}, ${0.52 * fade})`;
          bctx.lineWidth = 44 * (1 - k * 0.3);
          bctx.beginPath();
          bctx.moveTo(cx, 220);
          bctx.lineTo(cx, colBottom);
          bctx.stroke();

          bctx.strokeStyle = `rgba(255, 255, 255, ${0.9 * fade})`;
          bctx.lineWidth = 14 * (1 - k * 0.35);
          bctx.beginPath();
          bctx.moveTo(cx, 220);
          bctx.lineTo(cx, colBottom);
          bctx.stroke();
        }
        // Tia hồ quang điện nối ngang giữa các cột sét
        const arcY = BOSS_TARGET_Y + 240 + k * 560;
        bctx.strokeStyle = `rgba(224, 242, 254, ${0.82 * fade})`;
        bctx.lineWidth = 6 * (1 - k * 0.3);
        bctx.beginPath();
        bctx.moveTo(THUNDER_RAIN_COLS[0], arcY);
        bctx.lineTo(THUNDER_RAIN_COLS[1], arcY + Math.sin(t * 0.06) * 34);
        bctx.lineTo(THUNDER_RAIN_COLS[2], arcY - Math.cos(t * 0.06) * 34);
        bctx.lineTo(THUNDER_RAIN_COLS[3], arcY);
        bctx.stroke();
      } else if (pattern === 'shock_ring') {
        // Địa Chấn Vòng Xoáy: 8 tia năng lượng tỏa tròn + vòng địa chấn dội khắp sàn đấu
        const spokeCount = 8;
        const spokeLen = 120 + k * 920;
        const spin = k * 1.15;
        for (let s = 0; s < spokeCount; s++) {
          const ang = (s / spokeCount) * Math.PI * 2 + spin;
          const ex = BOSS_X + Math.cos(ang) * spokeLen;
          const ey = BOSS_TARGET_Y + Math.sin(ang) * spokeLen * 1.15;
          bctx.strokeStyle = `rgba(${bl.rgb}, ${0.55 * fade})`;
          bctx.lineWidth = 22 * (1 - k * 0.4);
          bctx.beginPath();
          bctx.moveTo(BOSS_X, BOSS_TARGET_Y);
          bctx.lineTo(ex, ey);
          bctx.stroke();
          bctx.strokeStyle = `rgba(255, 255, 255, ${0.85 * fade})`;
          bctx.lineWidth = 7 * (1 - k * 0.4);
          bctx.beginPath();
          bctx.moveTo(BOSS_X, BOSS_TARGET_Y);
          bctx.lineTo(ex, ey);
          bctx.stroke();
        }
      } else if (pattern === 'cross_beam') {
        // Thập Tự Hủy Diệt: 2 luồng chưởng đan chéo hình chữ X cắt ngang chiến trường
        const scissor = 250 + Math.sin(k * Math.PI) * 180;
        drawBeam(BOSS_X + scissor, 185 * (0.72 + k * 0.35), 40, BOSS_X - 210, BOSS_TARGET_Y - 20);
        drawBeam(BOSS_X - scissor, 185 * (0.72 + k * 0.35), 40, BOSS_X + 210, BOSS_TARGET_Y - 20);
        // Điểm giao thoa phát sáng chói giữa chữ X
        const crossY = BOSS_TARGET_Y + (beamBottomY - BOSS_TARGET_Y) * 0.42;
        bctx.fillStyle = `rgba(255,255,255,${0.82 * fade})`;
        bctx.beginPath();
        bctx.arc(BOSS_X, crossY, 26 + Math.sin(k * Math.PI) * 24, 0, Math.PI * 2);
        bctx.fill();
      } else if (pattern === 'apocalypse_barrage') {
        // Liên Hoàn Tuyệt Diệt: 3 luồng chưởng hình quạt phủ kín chiến trường
        const fan = 340 + k * 90;
        drawBeam(BOSS_X - fan, 195 * (0.75 + k * 0.4), 34);
        drawBeam(BOSS_X, 260 * (0.75 + k * 0.45), 54);
        drawBeam(BOSS_X + fan, 195 * (0.75 + k * 0.4), 34);
      } else {
        // Chưởng Lực Xung Kích: Luồng chưởng hình nón chính diện
        const spreadBottom = (bl.strong ? 440 : 350) * (0.65 + k * 0.55);
        drawBeam(BOSS_X, spreadBottom, bl.strong ? 52 : 40);
      }

      // Vòng sóng xung kích lan rộng từ Boss về phía màn hình (Địa Chấn & Tuyệt Diệt nhiều vòng hơn)
      const waveCount = pattern === 'shock_ring' ? 4 : pattern === 'apocalypse_barrage' ? 3 : 2;
      for (let w = 0; w < waveCount; w++) {
        const wk = clamp(k * 1.28 - w * 0.2, 0, 1);
        if (wk <= 0 || wk >= 1) continue;
        const rx = 90 + wk * 680;
        const ry = 48 + wk * 450;
        const wy = BOSS_TARGET_Y + wk * 760;
        bctx.strokeStyle = w === 0 ? `rgba(255,255,255,${0.82 * (1 - wk)})` : `rgba(${bl.rgb},${0.86 * (1 - wk)})`;
        bctx.lineWidth = (bl.strong ? 12 : 8) * (1 - wk);
        bctx.beginPath();
        bctx.ellipse(BOSS_X, wy, rx, ry, 0, 0, Math.PI * 2);
        bctx.stroke();
      }

      // Các quả cầu chưởng lực bắn xuống từng vùng chiến binh (dùng sprite cầu phát sáng cache sẵn)
      const orbTex = getOrbSprite(bl.rgb);
      for (let o = 0; o < bl.orbCount; o++) {
        const orb = bl.orbs[o];
        const ok = (t - bl.born - orb.delay) / 560;
        if (ok < 0 || ok > 1.2) continue;
        if (ok <= 1) {
          const oe = ok * ok;
          const ox = BOSS_X + (orb.tx - BOSS_X) * oe;
          const oy = BOSS_TARGET_Y + (orb.ty - BOSS_TARGET_Y) * oe;
          const or = 16 + oe * 20;
          bctx.drawImage(orbTex, ox - or, oy - or, or * 2, or * 2);
        } else if (!orb.burstDone) {
          orb.burstDone = true;
          spawnImpact('meteor', orb.tx, orb.ty, bl.color, t, 380);
          if (K.fx && K.fx.count < 220) {
            K.fx.emit('spark', { x: orb.tx, y: orb.ty, count: 8, spread: 34, color: bl.rgb, strong: true, layer: 'bossFx' });
          }
        }
      }

      // Viền xung kích chưởng lực dội vào 4 cạnh màn hình người xem
      const vigAlpha = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (bl.strong ? 0.36 : 0.26);
      if (vigAlpha > 0.01) {
        bctx.globalCompositeOperation = 'source-over';
        bctx.strokeStyle = `rgba(${bl.rgb},${vigAlpha})`;
        bctx.lineWidth = 46;
        bctx.strokeRect(12, 12, W - 24, H - 24);
      }
      bctx.restore();
    }

    // 3.45. Vẽ tia sấm sét phân nhánh rạch toàn màn hình (3 lớp nét additive thay shadowBlur)
    if (screenBolts.length > 0) {
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      bctx.lineCap = 'round';
      bctx.lineJoin = 'round';
      const trace = (list, count) => {
        bctx.beginPath();
        for (let p = 0; p < count; p++) {
          if (p === 0) bctx.moveTo(list[p].x, list[p].y);
          else bctx.lineTo(list[p].x, list[p].y);
        }
        bctx.stroke();
      };
      for (let i = screenBolts.length - 1; i >= 0; i--) {
        const sb = screenBolts[i];
        const k = (t - sb.born) / sb.dur;
        if (k < 0) continue;
        if (k >= 1) { screenBoltPool.releaseAt(i); continue; }
        const flicker = sb.hasImpact
          ? (k < 0.34
              ? 1
              : k < 0.5
                ? 0.58 + 0.32 * Math.sin(t / 16)
                : k < 0.66
                  ? 0.94
                  : Math.pow(1 - (k - 0.66) / 0.34, 1.35))
          : (k < 0.35 ? 1 : (0.55 + 0.45 * Math.sin(t / 18)) * (1 - k));
        const a = clamp(flicker, 0, 1);
        const shrink = sb.hasImpact ? (1 - k * 0.32) : (1 - k * 0.45);
        // Lớp quầng sáng rộng ngoài cùng
        bctx.strokeStyle = `rgba(${sb.rgb}, ${0.28 * a})`;
        bctx.lineWidth = 26 * shrink;
        trace(sb.pts, sb.ptCount);
        // Lớp thân sét màu chính
        bctx.strokeStyle = `rgba(${sb.rgb}, ${0.85 * a})`;
        bctx.lineWidth = 10 * shrink;
        trace(sb.pts, sb.ptCount);
        bctx.lineWidth = 5.5 * shrink;
        for (let b = 0; b < sb.branchCount; b++) trace(sb.branches[b], SCREEN_BOLT_BRANCH_PTS);
        // Lõi sét trắng chói trung tâm
        bctx.strokeStyle = `rgba(255, 255, 255, ${0.96 * a})`;
        bctx.lineWidth = 3.8 * shrink;
        trace(sb.pts, sb.ptCount);
        bctx.lineWidth = 2 * shrink;
        for (let b = 0; b < sb.branchCount; b++) trace(sb.branches[b], SCREEN_BOLT_BRANCH_PTS);

        // Điểm sét giáng xuống mặt sân đấu: chớp điện trắng xanh + vòng xung kích lan mặt đá + tia hồ quang
        if (sb.hasImpact) {
          const ix = sb.impactX;
          const iy = sb.impactY;
          const baseR = sb.impactR || 104;
          const flashR = baseR * (0.65 + (1 - k) * 0.45);
          const ig = bctx.createRadialGradient(ix, iy, 4, ix, iy, flashR);
          ig.addColorStop(0, `rgba(255, 255, 255, ${0.92 * a})`);
          ig.addColorStop(0.38, `rgba(${sb.rgb}, ${0.65 * a})`);
          ig.addColorStop(1, 'rgba(0,0,0,0)');
          bctx.fillStyle = ig;
          bctx.beginPath();
          bctx.ellipse(ix, iy, flashR, flashR * 0.44, 0, 0, Math.PI * 2);
          bctx.fill();

          const ringR = baseR * (0.35 + k * 0.95);
          bctx.strokeStyle = `rgba(${sb.rgb}, ${0.82 * a})`;
          bctx.lineWidth = 4.5 * shrink;
          bctx.beginPath();
          bctx.ellipse(ix, iy, ringR, ringR * 0.42, 0, 0, Math.PI * 2);
          bctx.stroke();

          // 3 tia hồ quang chạy dọc mặt sân xung quanh tâm sét
          bctx.strokeStyle = `rgba(240, 249, 255, ${0.88 * a})`;
          bctx.lineWidth = 2.6 * shrink;
          bctx.beginPath();
          for (let s = 0; s < 3; s++) {
            const ang = s * ((Math.PI * 2) / 3) + (i * 0.7);
            const rMid = ringR * 0.55;
            const rEnd = ringR * 0.96;
            const mx = ix + Math.cos(ang + 0.18) * rMid;
            const my = iy + Math.sin(ang + 0.18) * rMid * 0.42 - 10;
            const ex = ix + Math.cos(ang) * rEnd;
            const ey = iy + Math.sin(ang) * rEnd * 0.42;
            bctx.moveTo(ix, iy);
            bctx.lineTo(mx, my);
            bctx.lineTo(ex, ey);
          }
          bctx.stroke();
        }
      }
      bctx.restore();
    }

    // 3.5. Vẽ lớp hiệu ứng hạt & vòng sáng từ fx.js ngay phía trước Boss
    K.fx?.draw?.(bctx, 'bossFx', t);

    // 3.6. Viền xung kích rực sáng khi Boss chịu đòn sát thương lớn từ quà tặng
    if (boss.heavyHitPulse > 0.02) {
      bctx.save();
      bctx.strokeStyle = `rgba(${boss.heavyHitRgb || '251,146,60'}, ${boss.heavyHitPulse * 0.44})`;
      bctx.lineWidth = 34 * boss.heavyHitPulse;
      bctx.strokeRect(10, 10, W - 20, H - 20);
      bctx.restore();
    }

    // 3.7. Lớp sương mù ma mị trôi nổi trên mặt sân đấu & tiền cảnh + hạt linh khí lơ lửng
    drawArenaMysticalMistFront(bctx, def, evo, t);

    // 4. Vẽ con số sát thương bay nổi (gom trạng thái chung ngoài vòng lặp)
    if (dmgPopups.length > 0) {
      bctx.save();
      bctx.textAlign = 'center';
      bctx.lineWidth = 7;
      bctx.strokeStyle = 'rgba(8, 10, 18, 0.92)';
      let lastFontSize = 0;
      for (let i = dmgPopups.length - 1; i >= 0; i--) {
        const pop = dmgPopups[i];
        const k = (t - pop.born) / pop.life;
        if (k >= 1) { dmgPopupPool.releaseAt(i); continue; }
        bctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
        const y = pop.y - Math.pow(k, 0.7) * 92;
        if (pop.size !== lastFontSize) {
          lastFontSize = pop.size;
          bctx.font = `800 ${pop.size}px "JetBrains Mono", "Be Vietnam Pro", sans-serif`;
        }
        bctx.fillStyle = pop.color;
        bctx.strokeText(pop.text, pop.x, y);
        bctx.fillText(pop.text, pop.x, y);
      }
      bctx.restore();
    }

    // 3.8. Phông nền điện ảnh hào quang Chiến Thắng (Win) / Nhật Thực Thất Bại (Lose)
    drawResultBackdrop(bctx, t);

    // Cập nhật mượt thanh máu trễ và bám vị trí trên đầu Boss qua hệ thống HUD
    K.hud.bossHealthLag?.(boss.displayHp, boss.maxHp, boss.headY, !isBossEndedPhase());

    // Cập nhật thanh đếm ngược Combo liên tiếp theo từng khung hình
    if (combo.count > 0) {
      if (t >= combo.expiresAt) {
        resetComboState();
        syncBossHud(false);
      } else {
        K.hud.comboTimer?.(clamp((combo.expiresAt - t) / COMBO_WINDOW_MS, 0, 1));
      }
    }

    // Cập nhật thanh đếm ngược Thông Báo Đặc Biệt Combo Quà liên tiếp
    if (lastGiftComboSpotlight) {
      const gSpot = giftComboTracker.getSpotlightState(t);
      if (!gSpot.active) {
        lastGiftComboSpotlight = null;
        K.hud.giftComboUpdate?.(null);
      } else {
        K.hud.giftComboTimer?.(gSpot.remainingRatio);
      }
    }
  }

  // ---------- Giao diện chiến đấu chuẩn Vùng An Toàn TikTok (Kit.hud) ----------
  let hudRoot = null;
  let themeCfg = {};
  const lastWords = new Map();
  const recentStrikes = [];
  const cardQ = [];
  let cardBusy = false;
  let toastTimer = null;
  let periodicTimer = null;

  const HUD_STYLE = `
  .br-hud {
    position: absolute;
    inset: 0;
    z-index: 5;
    pointer-events: none;
    font-family: 'Be Vietnam Pro', system-ui, sans-serif;
    color: #f8fafc;
  }
  .br-panel {
    background: rgba(13, 16, 26, 0.86);
    border: 1.5px solid rgba(218, 168, 78, 0.58);
    border-radius: 14px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    contain: layout style;
  }
  .br-mono {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
  }

  /* Vùng trên an toàn: y 246..328, cách 2 mép 108px, giữ chiều cao cố định không chồng thanh máu đầu Boss */
  .br-top {
    position: absolute;
    top: 246px;
    left: 108px;
    right: 108px;
    padding: 10px 18px 9px;
    transition: border-color 0.2s ease-out, box-shadow 0.2s ease-out;
  }
  .br-top.rage2x {
    border-color: #fde047;
    box-shadow: 0 0 28px rgba(245, 196, 81, 0.42);
  }
  .br-boss-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .br-boss-title {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
  }
  .br-stage {
    font-size: 20px;
    font-weight: 800;
    color: #f5c451;
    white-space: nowrap;
  }
  .br-evo {
    font-size: 20px;
    font-weight: 800;
    color: #94a3b8;
    white-space: nowrap;
  }
  .br-evo.rank-1 { color: #fbbf24; }
  .br-evo.rank-2 { color: #e879f9; }
  .br-evo.rank-3 { color: #fde047; text-shadow: 0 0 12px rgba(253, 224, 71, 0.65); }
  .br-name {
    font-size: 25px;
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-phase {
    font-size: 20px;
    font-weight: 800;
    color: #cbd5e1;
    white-space: nowrap;
  }
  .br-phase.phase2 {
    color: #fbbf24;
  }
  .br-phase.rage {
    color: #fb7185;
  }
  .br-phase.buff {
    color: #fde047;
  }
  .br-phase.regen {
    color: #34d399;
  }
  .br-phase.berserk {
    color: #ff4444;
    text-shadow: 0 0 14px rgba(255, 30, 30, 0.85);
  }
  .br-meta-strip {
    margin-top: 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 20px;
    font-weight: 600;
    color: #cbd5e1;
  }
  .br-meta-strip .sep {
    margin: 0 8px;
    opacity: 0.45;
  }
  .br-meta-strip strong {
    color: #f8fafc;
    font-weight: 800;
  }
  .br-timer {
    font-size: 21px;
    font-weight: 900;
    color: #fef08a;
    letter-spacing: 0.03em;
    transition: color 0.2s ease, transform 0.2s ease;
  }
  .br-timer.warn {
    color: #fb923c;
  }
  .br-timer.crit {
    color: #ff4d6d;
    text-shadow: 0 0 14px rgba(255, 45, 85, 0.85);
    animation: brTimerPulse 0.72s ease-in-out infinite;
  }
  @keyframes brTimerPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.1); }
  }

  /* Thanh máu hiển thị trực tiếp trên đầu Boss, cập nhật qua Kit.hud */
  .br-boss-hp-head {
    position: absolute;
    left: 50%;
    top: 0;
    width: 396px;
    padding: 7px 12px 8px;
    transform: translate3d(-50%, 340px, 0);
    will-change: transform, opacity;
    transition: opacity 0.25s ease-out, border-color 0.14s ease-out, box-shadow 0.14s ease-out;
  }
  .br-boss-hp-head.hidden {
    opacity: 0;
  }
  .br-boss-hp-head.phase2 {
    border-color: rgba(245, 158, 11, 0.88);
    box-shadow: 0 0 22px rgba(245, 158, 11, 0.42);
  }
  .br-boss-hp-head.rage {
    border-color: rgba(251, 113, 133, 0.92);
    box-shadow: 0 0 28px rgba(225, 29, 72, 0.54);
  }
  .br-boss-hp-head.berserk {
    border-color: #ff2a2a;
    box-shadow: 0 0 36px rgba(255, 30, 30, 0.85), inset 0 0 18px rgba(255, 30, 30, 0.25);
  }
  .br-boss-hp-head.regen {
    border-color: rgba(52, 211, 153, 0.94);
    box-shadow: 0 0 28px rgba(16, 185, 129, 0.55);
  }
  .br-boss-hp-head.hit {
    border-color: #fde047;
    box-shadow: 0 0 28px rgba(253, 224, 71, 0.55);
  }
  .br-head-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 5px;
  }
  .br-hp-text {
    font-size: 20px;
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
  }
  .br-hp-pct {
    font-size: 20px;
    font-weight: 800;
    color: #fde047;
    white-space: nowrap;
  }
  .br-hp-wrap {
    position: relative;
    height: 22px;
    border-radius: 7px;
    background: rgba(7, 9, 16, 0.94);
    border: 1.5px solid rgba(255, 255, 255, 0.2);
    overflow: hidden;
  }
  .br-hp-lag {
    position: absolute;
    inset: 0;
    width: 100%;
    transform-origin: left center;
    transform: scaleX(1);
    will-change: transform;
    background: #f59e0b;
  }
  .br-hp-fill {
    position: absolute;
    inset: 0;
    width: 100%;
    transform-origin: left center;
    transform: scaleX(1);
    will-change: transform;
    background: linear-gradient(90deg, #b91c1c, #ef4444 65%, #f97316);
    transition: transform 0.1s ease-out;
  }
  .br-hp-wrap.phase2 .br-hp-fill {
    background: linear-gradient(90deg, #c2410c, #f97316 60%, #fbbf24);
  }
  .br-hp-wrap.rage .br-hp-fill {
    background: linear-gradient(90deg, #881337, #e11d48 60%, #fb7185);
  }
  .br-hp-wrap.berserk .br-hp-fill {
    background: linear-gradient(90deg, #7f1d1d, #dc2626 50%, #ff3b3b);
    box-shadow: 0 0 18px rgba(255, 30, 30, 0.9);
  }
  .br-hp-wrap.regen .br-hp-fill {
    background: linear-gradient(90deg, #047857, #10b981 60%, #6ee7b7);
  }
  .br-hp-mark {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: rgba(255, 255, 255, 0.55);
    z-index: 2;
  }
  .br-hp-mark.berserk {
    background: rgba(255, 68, 68, 0.95);
    box-shadow: 0 0 6px rgba(255, 40, 40, 0.9);
  }
  .br-head-meta {
    margin-top: 5px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 20px;
    font-weight: 700;
    color: #cbd5e1;
  }
  .br-head-freq {
    white-space: nowrap;
  }
  .br-head-freq strong {
    color: #f5c451;
    font-weight: 800;
  }
  .br-head-status {
    font-size: 20px;
    font-weight: 800;
    color: #94a3b8;
    white-space: nowrap;
  }
  .br-head-status.active {
    color: #5eead4;
  }
  .br-head-status.regen {
    color: #34d399;
  }
  .br-head-status.phase2 {
    color: #fbbf24;
  }
  .br-head-status.rage {
    color: #fb7185;
  }
  .br-head-status.berserk {
    color: #ff4444;
    text-shadow: 0 0 12px rgba(255, 30, 30, 0.85);
  }
  .br-head-status.buff {
    color: #fde047;
  }

  /* Cột trái an toàn: x 108, y 448..720 (dưới hẳn thanh máu đầu Boss và trên khung chat y 1250) */
  .br-left {
    position: absolute;
    left: 108px;
    top: 448px;
    width: 224px;
    padding: 14px 16px;
  }
  .br-left h3, .br-right h3, .br-skills h3 {
    margin: 0 0 10px;
    font-size: 21px;
    font-weight: 800;
    color: #f5c451;
    border-bottom: 1px solid rgba(255,255,255,0.1);
    padding-bottom: 6px;
  }
  .br-guide-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    font-size: 20px;
    line-height: 1.28;
    color: #e2e8f0;
  }
  .br-guide-list b {
    color: #fde047;
  }

  /* Cột phải trên an toàn: right 100, y 448..880 (bảng Top rộng 372px ở khoảng trời trên Boss để tên + danh hiệu không bị cắt; bảng Đòn vừa tung giữ gọn 264px tránh Boss) */
  .br-right {
    position: absolute;
    right: 100px;
    top: 448px;
    width: 372px;
    display: grid;
    gap: 12px;
    justify-items: end;
  }
  .br-box {
    width: 100%;
    box-sizing: border-box;
    padding: 12px 13px;
  }
  .br-right > .br-box:last-child {
    width: 264px;
  }
  .br-board, .br-ticker {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
    font-size: 20px;
  }
  .br-ticker li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .br-board li {
    display: flex;
    align-items: flex-start;
    gap: 7px;
  }
  .br-board li.br-empty {
    align-items: center;
  }
  .br-board-body {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
  }
  .br-board-head {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    line-height: 1.18;
  }
  .br-board-foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    line-height: 1.1;
  }
  .br-rank {
    width: 24px;
    height: 24px;
    flex: none;
    margin-top: 1px;
    border-radius: 6px;
    border: 1px solid rgba(245, 196, 81, 0.55);
    display: grid;
    place-items: center;
    font-size: 15px;
    font-weight: 800;
    color: #f5c451;
  }
  .br-nm {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 700;
  }
  .br-board-head .br-nm {
    flex: 0 1 auto;
    color: #f8fafc;
  }
  .br-honor-inline {
    flex: none;
    font-size: 20px;
    font-weight: 800;
    white-space: nowrap;
    letter-spacing: -0.01em;
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.85);
  }
  .br-val {
    color: #f5c451;
    font-weight: 800;
    white-space: nowrap;
    font-size: 20px;
  }
  .br-empty {
    opacity: 0.5;
    font-size: 20px;
  }

  /* Bộ đếm Combo liên tiếp (vùng phải an toàn: x 716..972, y 1072..1224, căn thẳng mép phải với bảng Top) */
  .br-combo {
    position: absolute;
    left: 716px;
    top: 1072px;
    width: 256px;
    padding: 10px 12px 10px;
    --combo-color: #38bdf8;
    --combo-rgb: 56, 189, 248;
    border-color: rgba(var(--combo-rgb), 0.78);
    box-shadow: 0 0 24px rgba(var(--combo-rgb), 0.34), 0 8px 22px rgba(0, 0, 0, 0.5);
    opacity: 0;
    transform: translateX(18px) scale(0.92);
    transition: opacity 0.18s ease-out, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease-out, box-shadow 0.2s ease-out;
  }
  .br-combo.show {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
  .br-combo.bump {
    transform: translateX(0) scale(1.07);
    box-shadow: 0 0 34px rgba(var(--combo-rgb), 0.62), 0 8px 24px rgba(0, 0, 0, 0.55);
  }
  .br-combo-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.02em;
    color: #cbd5e1;
  }
  .br-combo-tag {
    font-size: 20px;
    font-weight: 800;
    color: var(--combo-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-combo-main {
    margin-top: 3px;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
  }
  .br-combo-num {
    font-size: 38px;
    line-height: 1;
    font-weight: 900;
    color: var(--combo-color);
    text-shadow: 0 0 18px rgba(var(--combo-rgb), 0.55);
    white-space: nowrap;
  }
  .br-combo-mult {
    padding: 3px 8px;
    border-radius: 8px;
    background: rgba(var(--combo-rgb), 0.18);
    border: 1px solid rgba(var(--combo-rgb), 0.65);
    font-size: 20px;
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
  }
  .br-combo-user {
    margin-top: 5px;
    font-size: 20px;
    font-weight: 600;
    color: #e2e8f0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-combo-timer {
    margin-top: 7px;
    height: 8px;
    border-radius: 5px;
    background: rgba(5, 7, 13, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .br-combo-timer-fill {
    width: 100%;
    height: 100%;
    transform-origin: left center;
    transform: scaleX(1);
    background: linear-gradient(90deg, var(--combo-color), #ffffff);
    will-change: transform;
  }

  /* Cột dưới-phải an toàn tuyệt đối: x 716..972 (tránh chat trái & nút phải), y 1244..1740 (trên bottom 1760) */
  .br-skills {
    position: absolute;
    left: 716px;
    top: 1244px;
    width: 256px;
    display: grid;
    gap: 8px;
  }
  .br-goal-card {
    padding: 9px 12px;
  }
  .br-goal-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 20px;
    font-weight: 800;
    margin-bottom: 5px;
    color: #fde047;
  }
  .br-goal-bar {
    height: 10px;
    border-radius: 6px;
    background: rgba(5, 7, 13, 0.9);
    border: 1px solid rgba(245, 196, 81, 0.45);
    overflow: hidden;
  }
  .br-goal-fill {
    height: 100%;
    width: 100%;
    transform-origin: left center;
    transform: scaleX(0);
    will-change: transform;
    background: linear-gradient(90deg, #f59e0b, #fde047);
    transition: transform 0.35s ease-out;
  }
  .br-skills-cap {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 5px 10px;
    border-radius: 9px;
    background: linear-gradient(90deg, rgba(245, 196, 81, 0.22), rgba(14, 18, 32, 0.85));
    border: 1px solid rgba(245, 196, 81, 0.45);
    font-size: 20px;
    line-height: 1.1;
    font-weight: 800;
    color: #fde047;
    letter-spacing: 0.01em;
    white-space: nowrap;
  }
  .br-tier-list {
    display: grid;
    gap: 7px;
  }
  .br-tier {
    --tier-accent: #f5c451;
    --tier-rgb: 245, 196, 81;
    padding: 7px 10px 7px 12px;
    border-left: 4px solid var(--tier-accent);
    background: linear-gradient(110deg, rgba(var(--tier-rgb), 0.14), rgba(10, 14, 26, 0.9) 55%);
    transition: transform 0.18s ease-out, border-color 0.18s ease-out, box-shadow 0.18s ease-out;
  }
  .br-tier[data-accent="rose"] { --tier-accent: #fb7185; --tier-rgb: 251, 113, 133; }
  .br-tier[data-accent="sky"] { --tier-accent: #38bdf8; --tier-rgb: 56, 189, 248; }
  .br-tier[data-accent="amber"] { --tier-accent: #fbbf24; --tier-rgb: 251, 191, 36; }
  .br-tier[data-accent="mythic"] { --tier-accent: #f97316; --tier-rgb: 249, 115, 22; }
  .br-tier.hit {
    border-color: var(--tier-accent);
    transform: translateX(-4px) scale(1.04);
    box-shadow: 0 0 28px rgba(var(--tier-rgb), 0.68), inset 0 0 18px rgba(var(--tier-rgb), 0.28);
  }
  .br-tier-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    font-size: 20px;
    line-height: 1.15;
    font-weight: 800;
    color: var(--tier-accent);
  }
  .br-tier-gift {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-tier-coin {
    flex: none;
    padding: 1px 6px;
    border-radius: 6px;
    background: rgba(var(--tier-rgb), 0.2);
    border: 1px solid rgba(var(--tier-rgb), 0.55);
    font-size: 20px;
    line-height: 1.1;
    font-weight: 800;
    color: #fff7ed;
    white-space: nowrap;
  }
  .br-tier-name {
    margin-top: 2px;
    font-size: 20px;
    line-height: 1.15;
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-tier-fx {
    margin-top: 1px;
    font-size: 20px;
    line-height: 1.15;
    font-weight: 600;
    color: #cbd5e1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Vùng banner vinh danh / rương báu / hạ Boss nằm giữa cầu thang (y 846..1030), không che Boss hay đội quân */
  .br-banner {
    position: absolute;
    left: 132px;
    right: 132px;
    top: 846px;
    padding: 16px 24px;
    text-align: center;
    opacity: 0;
    transform: translateY(-10px) scale(0.98);
    transition: opacity 0.25s ease-out, transform 0.25s ease-out;
  }
  .br-banner.show {
    opacity: 1;
    transform: none;
  }
  .br-banner.big {
    border-color: #fde047;
    box-shadow: 0 0 42px rgba(245, 196, 81, 0.55);
  }
  .br-banner-who {
    font-size: 36px;
    font-weight: 800;
    color: #f5c451;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-banner-what {
    margin-top: 4px;
    font-size: 25px;
    font-weight: 700;
    color: #ffffff;
  }
  .br-banner-sub {
    margin-top: 4px;
    font-size: 21px;
    color: #cbd5e1;
  }

  .br-toast {
    position: absolute;
    left: 116px;
    right: 116px;
    top: 792px;
    text-align: center;
    font-size: 28px;
    font-weight: 800;
    color: #fef08a;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.95);
    opacity: 0;
    transition: opacity 0.28s ease-out;
  }
  .br-toast.show { opacity: 1; }

  /* Thông báo đặc biệt Combo Quà Liên Tiếp & Thi Đua (x 108..700, y 960..1180 — dưới chân Boss, trái .br-combo, trên vùng chat y=1250) */
  @keyframes brGiftComboPop {
    0% { transform: scale(1); }
    45% { transform: scale(1.16); }
    100% { transform: scale(1); }
  }
  .br-gift-combo {
    position: absolute;
    box-sizing: border-box;
    left: 108px;
    top: 960px;
    width: 592px;
    z-index: 8;
    padding: 13px 18px 12px;
    --gc-color: #38bdf8;
    --gc-rgb: 56, 189, 248;
    background:
      radial-gradient(ellipse at 88% 18%, rgba(var(--gc-rgb), 0.24), transparent 58%),
      linear-gradient(155deg, rgba(12, 16, 30, 0.94), rgba(8, 11, 22, 0.92));
    border: 1.5px solid rgba(var(--gc-rgb), 0.82);
    box-shadow: 0 0 30px rgba(var(--gc-rgb), 0.34), 0 12px 28px rgba(0, 0, 0, 0.6);
    opacity: 0;
    transform: translateY(14px) scale(0.94);
    transition: opacity 0.22s ease-out, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.22s ease-out, box-shadow 0.22s ease-out;
  }
  .br-gift-combo.show {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
  .br-gift-combo.bump {
    transform: translateY(-2px) scale(1.03);
    box-shadow: 0 0 42px rgba(var(--gc-rgb), 0.62), 0 14px 32px rgba(0, 0, 0, 0.64);
  }
  .br-gift-combo.king {
    border-color: rgba(253, 224, 71, 0.95);
    box-shadow: 0 0 46px rgba(253, 224, 71, 0.48), 0 14px 34px rgba(0, 0, 0, 0.68);
  }
  .br-gc-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 20px;
    line-height: 1.15;
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .br-gc-kicker {
    min-width: 0;
    color: var(--gc-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-gc-coins {
    flex: none;
    color: #fef08a;
    white-space: nowrap;
  }
  .br-gc-hero {
    margin-top: 6px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .br-gc-left {
    min-width: 0;
    flex: 1;
  }
  .br-gc-user {
    font-size: 29px;
    line-height: 1.15;
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.8);
  }
  .br-gc-gift {
    margin-top: 3px;
    font-size: 20px;
    line-height: 1.2;
    font-weight: 600;
    color: #cbd5e1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-gc-count {
    flex: none;
    font-size: 48px;
    line-height: 0.95;
    font-weight: 900;
    color: var(--gc-color);
    text-shadow: 0 0 22px rgba(var(--gc-rgb), 0.72), 0 3px 10px rgba(0, 0, 0, 0.85);
    white-space: nowrap;
  }
  .br-gift-combo.bump .br-gc-count {
    animation: brGiftComboPop 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .br-gc-rivalry {
    margin-top: 9px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 20px;
    line-height: 1.25;
    font-weight: 700;
    color: #e2e8f0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-gift-combo.king .br-gc-rivalry {
    color: #fde047;
  }
  .br-gift-combo.chase .br-gc-rivalry {
    color: #fed7aa;
  }
  .br-gc-timer {
    margin-top: 8px;
    height: 7px;
    border-radius: 4px;
    background: rgba(5, 7, 13, 0.92);
    border: 1px solid rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .br-gc-timer-fill {
    width: 100%;
    height: 100%;
    transform-origin: left center;
    transform: scaleX(1);
    background: linear-gradient(90deg, var(--gc-color), #fef9c3);
    will-change: transform;
  }

  /* Ẩn banner thường khi Thông Báo Đặc Biệt Combo Quà đang hiện để tuyệt đối không chồng lấn */
  .br-hud.gift-combo-open .br-banner:not(.big) {
    opacity: 0 !important;
  }
  .br-hud.gift-combo-open .br-banner.big {
    top: 800px;
  }

  /* Ẩn gọn các bảng phụ 2 bên khi Bảng Kết Quả Win/Lose bật lên để không bị lấp chữ ở viền */
  .br-hud.victory-open .br-left,
  .br-hud.victory-open .br-right {
    opacity: 0 !important;
    transition: opacity 0.25s ease-out;
  }
  .br-hud.victory-open .br-combo,
  .br-hud.victory-open .br-gift-combo,
  .br-hud.victory-open .br-toast {
    opacity: 0 !important;
  }

  /* Bảng Kết Quả Chiến Thắng (Win) / Thất Bại (Lose) 2 nhịp với hoạt ảnh hoành tráng (x 112..968, y 352..1185) */
  @keyframes brResultSlam {
    0% { opacity: 0; transform: translateY(-28px) scale(0.86); }
    62% { opacity: 1; transform: translateY(4px) scale(1.025); }
    100% { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes brDefeatDrop {
    0% { opacity: 0; transform: translateY(-32px) scale(1.06); }
    55% { opacity: 1; transform: translateY(4px) scale(0.99); }
    72% { transform: translateX(-6px); }
    86% { transform: translateX(5px); }
    100% { opacity: 1; transform: none; }
  }
  @keyframes brSpinSlow {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @keyframes brEmblemPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.08); }
  }
  @keyframes brItemRise {
    0% { opacity: 0; transform: translateY(14px); }
    100% { opacity: 1; transform: translateY(0); }
  }

  .br-victory {
    position: absolute;
    left: 112px;
    right: 112px;
    top: 352px;
    z-index: 30;
    padding: 18px 24px 18px;
    text-align: left;
    border-width: 2px;
    border-color: rgba(253, 224, 71, 0.88);
    background: linear-gradient(168deg, rgba(20, 22, 42, 0.96), rgba(9, 11, 22, 0.97));
    box-shadow: 0 0 68px rgba(245, 196, 81, 0.42), 0 18px 48px rgba(0, 0, 0, 0.78);
    opacity: 0;
    transform: translateY(14px) scale(0.95);
    transition: opacity 0.28s ease-out, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
    overflow: hidden;
  }
  .br-victory.show[data-outcome="win"] {
    opacity: 1;
    transform: none;
    animation: brResultSlam 0.56s cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .br-victory.show[data-outcome="lose"] {
    opacity: 1;
    transform: none;
    border-color: rgba(248, 113, 113, 0.9);
    background: linear-gradient(168deg, rgba(36, 12, 22, 0.96), rgba(12, 7, 14, 0.97));
    box-shadow: 0 0 68px rgba(225, 29, 72, 0.45), 0 18px 48px rgba(0, 0, 0, 0.82);
    animation: brDefeatDrop 0.62s cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .br-victory.show .br-v-mvp,
  .br-victory.show .br-v-podium23,
  .br-victory.show .br-v-runners,
  .br-victory.show .br-v-lasthit,
  .br-victory.show .br-v-sess-row {
    animation: brItemRise 0.38s cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .br-victory.show .br-v-podium23 { animation-delay: 80ms; }
  .br-victory.show .br-v-runners { animation-delay: 140ms; }
  .br-victory.show .br-v-lasthit { animation-delay: 200ms; }
  .br-victory.show .br-v-sess-row:nth-child(2) { animation-delay: 60ms; }
  .br-victory.show .br-v-sess-row:nth-child(3) { animation-delay: 110ms; }
  .br-victory.show .br-v-sess-row:nth-child(4) { animation-delay: 160ms; }
  .br-victory.show .br-v-sess-row:nth-child(5) { animation-delay: 210ms; }

  .br-v-head {
    text-align: center;
  }
  .br-v-emblem-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
  }
  .br-v-emblem {
    position: relative;
    width: 56px;
    height: 56px;
    flex: none;
    display: grid;
    place-items: center;
    font-size: 30px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(254, 240, 138, 0.32), rgba(245, 158, 11, 0.08));
    border: 2px solid rgba(253, 224, 71, 0.85);
    box-shadow: 0 0 26px rgba(250, 204, 21, 0.55);
    animation: brEmblemPulse 1.8s ease-in-out infinite;
  }
  .br-v-emblem::after {
    content: '';
    position: absolute;
    inset: -7px;
    border-radius: 50%;
    border: 2px dashed rgba(253, 224, 71, 0.55);
    animation: brSpinSlow 10s linear infinite;
  }
  .br-victory[data-outcome="lose"] .br-v-emblem {
    background: radial-gradient(circle, rgba(248, 113, 113, 0.34), rgba(153, 27, 27, 0.1));
    border-color: rgba(248, 113, 113, 0.9);
    box-shadow: 0 0 28px rgba(239, 68, 68, 0.62);
  }
  .br-victory[data-outcome="lose"] .br-v-emblem::after {
    border-color: rgba(248, 113, 113, 0.58);
  }
  .br-v-head-text {
    text-align: left;
    min-width: 0;
  }
  .br-v-kicker {
    font-size: 20px;
    font-weight: 800;
    letter-spacing: 0.04em;
    color: #fbbf24;
  }
  .br-victory[data-outcome="lose"] .br-v-kicker {
    color: #fca5a5;
  }
  .br-victory h2 {
    margin: 2px 0 0;
    font-size: 31px;
    line-height: 1.14;
    font-weight: 900;
    text-wrap: balance;
    color: #fef08a;
    text-shadow: 0 0 24px rgba(245, 196, 81, 0.55);
  }
  .br-victory[data-outcome="lose"] h2 {
    color: #fecdd3;
    text-shadow: 0 0 24px rgba(239, 68, 68, 0.65);
  }
  .br-v-stats {
    margin-top: 8px;
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    font-size: 20px;
    font-weight: 700;
    color: #cbd5e1;
  }
  .br-v-stat {
    white-space: nowrap;
  }
  .br-v-stat strong {
    color: #fde047;
    font-weight: 800;
  }
  .br-victory[data-outcome="lose"] .br-v-stat strong {
    color: #fda4af;
  }
  .br-v-stat-sep {
    opacity: 0.45;
  }
  .br-v-remhp {
    margin-top: 9px;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(127, 29, 29, 0.34);
    border: 1px solid rgba(248, 113, 113, 0.52);
  }
  .br-v-remhp-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 20px;
    font-weight: 800;
    color: #fecdd3;
  }
  .br-v-remhp-bar {
    margin-top: 6px;
    height: 9px;
    border-radius: 5px;
    background: rgba(10, 6, 12, 0.88);
    overflow: hidden;
  }
  .br-v-remhp-fill {
    height: 100%;
    background: linear-gradient(90deg, #dc2626, #fb7185);
  }
  .br-victory[data-outcome="lose"] .br-v-tab.active {
    color: #fecdd3;
    background: linear-gradient(90deg, rgba(225, 29, 72, 0.3), rgba(153, 27, 27, 0.22));
    border-color: rgba(248, 113, 113, 0.82);
    box-shadow: 0 0 18px rgba(239, 68, 68, 0.28);
  }
  .br-victory[data-outcome="lose"] .br-v-mvp {
    background: linear-gradient(125deg, rgba(225, 29, 72, 0.22), rgba(127, 29, 29, 0.14) 60%, rgba(15, 23, 42, 0.78));
    border-color: rgba(248, 113, 113, 0.82);
    box-shadow: 0 0 24px rgba(239, 68, 68, 0.24);
  }
  .br-victory[data-outcome="lose"] .br-v-share-fill {
    background: linear-gradient(90deg, #e11d48, #fb7185);
  }
  .br-victory[data-outcome="lose"] .br-v-prog-fill {
    background: linear-gradient(90deg, #dc2626, #fb7185);
  }
  .br-v-tabs {
    margin-top: 10px;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .br-v-tab {
    padding: 8px 12px;
    border-radius: 10px;
    text-align: center;
    font-size: 20px;
    font-weight: 800;
    color: #94a3b8;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.12);
    transition: background 0.25s ease, color 0.25s ease, border-color 0.25s ease;
  }
  .br-v-tab.active {
    color: #fef08a;
    background: linear-gradient(90deg, rgba(245, 196, 81, 0.24), rgba(251, 146, 60, 0.18));
    border-color: rgba(253, 224, 71, 0.78);
    box-shadow: 0 0 18px rgba(245, 196, 81, 0.24);
  }
  .br-v-body {
    margin-top: 12px;
    min-height: 404px;
  }
  .br-v-pane {
    display: none;
    gap: 10px;
  }
  .br-v-pane.active {
    display: grid;
  }
  .br-v-mvp {
    padding: 13px 16px;
    border-radius: 12px;
    background: linear-gradient(125deg, rgba(250, 204, 21, 0.22), rgba(245, 158, 11, 0.1) 60%, rgba(15, 23, 42, 0.75));
    border: 1.5px solid rgba(253, 224, 71, 0.85);
    box-shadow: 0 0 26px rgba(245, 196, 81, 0.25);
  }
  .br-v-mvp-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .br-v-mvp-who {
    min-width: 0;
  }
  .br-v-mvp-tag {
    font-size: 20px;
    font-weight: 800;
    color: #fde047;
  }
  .br-v-mvp-name {
    margin-top: 2px;
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    font-size: 28px;
    line-height: 1.15;
    font-weight: 900;
    color: #ffffff;
  }
  .br-v-name-txt {
    flex: 0 1 auto;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-v-honor {
    flex: none;
    font-size: 20px;
    font-weight: 800;
    white-space: nowrap;
    letter-spacing: 0.01em;
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.8);
  }
  .br-v-honor.mvp {
    font-size: 22px;
  }
  .br-v-mvp-score {
    text-align: right;
    flex: none;
  }
  .br-v-mvp-dmg {
    font-size: 30px;
    line-height: 1.1;
    font-weight: 900;
    color: #fde047;
  }
  .br-v-mvp-share {
    margin-top: 2px;
    font-size: 20px;
    font-weight: 700;
    color: #fed7aa;
  }
  .br-v-share-bar {
    margin-top: 9px;
    height: 9px;
    border-radius: 6px;
    background: rgba(5, 7, 13, 0.85);
    border: 1px solid rgba(253, 224, 71, 0.35);
    overflow: hidden;
  }
  .br-v-share-fill {
    height: 100%;
    background: linear-gradient(90deg, #f59e0b, #fef08a);
  }
  .br-v-podium23 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .br-v-pod {
    padding: 11px 14px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.16);
    min-width: 0;
  }
  .br-v-pod.rank-2 {
    border-color: rgba(226, 232, 240, 0.52);
    background: linear-gradient(135deg, rgba(226, 232, 240, 0.12), rgba(15, 23, 42, 0.6));
  }
  .br-v-pod.rank-3 {
    border-color: rgba(251, 146, 60, 0.55);
    background: linear-gradient(135deg, rgba(251, 146, 60, 0.13), rgba(15, 23, 42, 0.6));
  }
  .br-v-pod-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 20px;
    font-weight: 800;
    color: #cbd5e1;
  }
  .br-v-pod.rank-2 .br-v-pod-head { color: #f1f5f9; }
  .br-v-pod.rank-3 .br-v-pod-head { color: #fdba74; }
  .br-v-pod-name {
    margin-top: 4px;
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    font-size: 22px;
    font-weight: 800;
    color: #ffffff;
  }
  .br-v-pod-val {
    margin-top: 4px;
    font-size: 22px;
    font-weight: 800;
    color: #fde047;
  }
  .br-v-runners {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .br-v-runner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 20px;
    min-width: 0;
  }
  .br-v-runner-who {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    color: #e2e8f0;
    font-weight: 700;
  }
  .br-v-runner-dmg {
    flex: none;
    color: #f5c451;
    font-weight: 800;
  }
  .br-v-lasthit {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px;
    border-radius: 11px;
    background: linear-gradient(90deg, rgba(239, 68, 68, 0.24), rgba(245, 158, 11, 0.16));
    border: 1px solid rgba(248, 113, 113, 0.65);
    font-size: 21px;
  }
  .br-v-lh-who {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: #ffffff;
    font-weight: 800;
  }
  .br-v-lh-badge {
    flex: none;
    padding: 3px 10px;
    border-radius: 7px;
    background: rgba(239, 68, 68, 0.35);
    border: 1px solid rgba(252, 165, 165, 0.7);
    font-size: 20px;
    font-weight: 800;
    color: #fef2f2;
  }
  .br-v-sess-list {
    display: grid;
    gap: 9px;
  }
  .br-v-sess-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 11px 14px;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.14);
  }
  .br-v-sess-row.rank-1 {
    border-color: rgba(253, 224, 71, 0.78);
    background: linear-gradient(90deg, rgba(250, 204, 21, 0.2), rgba(15, 23, 42, 0.65));
  }
  .br-v-sess-row.rank-2 {
    border-color: rgba(226, 232, 240, 0.45);
  }
  .br-v-sess-row.rank-3 {
    border-color: rgba(251, 146, 60, 0.48);
  }
  .br-v-sess-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .br-v-sess-rank {
    width: 38px;
    height: 38px;
    flex: none;
    border-radius: 9px;
    display: grid;
    place-items: center;
    font-size: 20px;
    font-weight: 900;
    color: #fde047;
    background: rgba(245, 196, 81, 0.16);
    border: 1px solid rgba(245, 196, 81, 0.55);
  }
  .br-v-sess-info {
    min-width: 0;
  }
  .br-v-sess-name {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    font-size: 23px;
    line-height: 1.15;
    font-weight: 800;
    color: #ffffff;
  }
  .br-v-sess-meta {
    margin-top: 2px;
    font-size: 20px;
    font-weight: 600;
    color: #cbd5e1;
  }
  .br-v-sess-dmg {
    flex: none;
    font-size: 24px;
    font-weight: 900;
    color: #fde047;
    white-space: nowrap;
  }
  .br-v-empty {
    padding: 28px 16px;
    text-align: center;
    font-size: 22px;
    font-weight: 700;
    color: #cbd5e1;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.04);
  }
  .br-v-foot {
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.14);
  }
  .br-v-next-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 20px;
    font-weight: 800;
    color: #e2e8f0;
  }
  .br-v-next-boss {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .br-v-next-boss strong {
    color: #fb923c;
  }
  .br-v-next-sec {
    flex: none;
    color: #fde047;
  }
  .br-v-prog {
    margin-top: 8px;
    height: 10px;
    border-radius: 6px;
    background: rgba(5, 7, 13, 0.9);
    border: 1px solid rgba(253, 224, 71, 0.35);
    overflow: hidden;
  }
  .br-v-prog-fill {
    width: 100%;
    height: 100%;
    transform-origin: left center;
    transform: scaleX(1);
    background: linear-gradient(90deg, #f97316, #fde047);
    transition: transform 0.24s linear;
  }
  .br-unmute {
    position: absolute;
    left: 50%;
    top: 1120px;
    transform: translateX(-50%);
    padding: 14px 26px;
    font-size: 24px;
    font-weight: 800;
    color: #fde047;
    pointer-events: auto;
    cursor: pointer;
    display: none;
  }
  `;

  function $(sel, root = hudRoot) {
    return root ? root.querySelector(sel) : null;
  }

  let headHitTimer = null;
  let comboBumpTimer = null;
  let giftComboBumpTimer = null;
  let hudSyncTimer = null;
  let hudPendingHitPulse = false;
  let lastHudSyncAt = 0;
  let hudEls = null;
  const hudPrev = {
    stage: '',
    evoText: '',
    evoClass: '',
    name: '',
    phaseClass: '',
    phaseText: '',
    hpText: '',
    hpPctText: '',
    fillScale: '',
    lagScale: '',
    headY: -9999,
    headVisible: null,
    freqText: '',
    headStatusClass: '',
    headStatusText: '',
    killsText: '',
    topSig: '',
    comboVisible: false,
    comboColor: '',
    comboNum: '',
    comboMult: '',
    comboTag: '',
    comboUser: '',
    comboBar: '',
    gcVisible: false,
    gcColor: '',
    gcKicker: '',
    gcCoins: '',
    gcUser: '',
    gcGift: '',
    gcCount: '',
    gcRivalry: '',
    gcBar: '',
    people: '',
    likes: '',
    goal: '',
    goalScale: '',
  };

  function flushBossHud() {
    hudSyncTimer = null;
    if (!hudRoot) return;
    lastHudSyncAt = performance.now();
    const hitPulse = hudPendingHitPulse;
    hudPendingHitPulse = false;

    const def = currentBossDef();
    const evo = currentBossEvolution();
    const nowT = lastHudSyncAt;
    const metrics = getInteractionMetrics(nowT);
    const comboState = getComboState(nowT);
    const rageLeftSec = Math.max(0, Math.ceil((boss.rageModeUntil - nowT) / 1000));
    const idleMs = nowT - boss.lastHitAt;
    const regenWarnSec = (isBossCombatPhase() && boss.hp > 0 && boss.hp < boss.maxHp && !boss.regenerating && idleMs >= BOSS_REGEN_WARN_MS && idleMs < BOSS_REGEN_DELAY_MS)
      ? Math.max(1, Math.ceil((BOSS_REGEN_DELAY_MS - idleMs) / 1000))
      : 0;
    const top = SB.assignLeaderboardTitles([...damageMap.values()]).slice(0, 3);

    const nextSkill = peekNextBossSkill(def);

    K.hud.bossHealth?.({
      stage: boss.stage,
      bossId: def.id,
      evo,
      name: def.name,
      hp: boss.hp,
      maxHp: boss.maxHp,
      phase: boss.phase,
      phaseTier: boss.phaseTier,
      berserk: boss.berserk,
      attackState: boss.attackState,
      activeSkill: boss.currentSkill,
      nextSkill,
      regenerating: boss.regenerating,
      regenWarnSec,
      bossKills: boss.bossKills,
      rageLeftSec,
      rate: metrics.rate,
      freqMult: metrics.freqMult,
      comboCount: comboState.count,
      comboMult: comboState.mult,
      hitPulse,
      top,
    });
  }

  function syncBossHud(hitPulse = false, immediate = false) {
    if (!hudRoot) return;
    if (hitPulse) hudPendingHitPulse = true;
    const nowT = performance.now();
    if (immediate || nowT - lastHudSyncAt >= 100) {
      if (hudSyncTimer) { clearTimeout(hudSyncTimer); hudSyncTimer = null; }
      flushBossHud();
      return;
    }
    if (!hudSyncTimer) {
      hudSyncTimer = setTimeout(flushBossHud, Math.max(16, 100 - (nowT - lastHudSyncAt)));
    }
  }

  function setVictoryView(view = 'round') {
    const el = hudEls?.victory || $('.br-victory');
    if (!el) return;
    victoryActiveView = view === 'session' ? 'session' : 'round';
    el.dataset.view = victoryActiveView;
    const tabRound = $('[data-vtab="round"]', el);
    const tabSess = $('[data-vtab="session"]', el);
    const paneRound = $('[data-vpane="round"]', el);
    const paneSess = $('[data-vpane="session"]', el);
    tabRound?.classList.toggle('active', victoryActiveView === 'round');
    tabSess?.classList.toggle('active', victoryActiveView === 'session');
    paneRound?.classList.toggle('active', victoryActiveView === 'round');
    paneSess?.classList.toggle('active', victoryActiveView === 'session');
  }

  function renderVictoryBoardContent(el, summary) {
    const isLose = summary.outcome === 'lose';
    el.dataset.outcome = isLose ? 'lose' : 'win';
    const emblem = $('.br-v-emblem', el);
    const kicker = $('.br-v-kicker', el);
    const title = $('.br-v-title', el);
    const statsEl = $('.br-v-stats', el);
    const remHpEl = $('.br-v-remhp', el);
    const tabRound = $('[data-vtab="round"]', el);
    const paneRound = $('[data-vpane="round"]', el);
    const paneSess = $('[data-vpane="session"]', el);
    const nextBossEl = $('.br-v-next-boss', el);

    if (emblem) emblem.textContent = isLose ? '💀' : '🏆';
    if (kicker) kicker.textContent = summary.kicker || (isLose ? `HẾT GIỜ · ẢI ${summary.stage}` : `CHIẾN THẮNG · ẢI ${summary.stage}`);
    if (title) title.textContent = summary.headline || (isLose ? `THẤT BẠI! ${summary.bossName.toUpperCase()} THOÁT THÂN` : `CHIẾN THẮNG! HẠ GỤC ${summary.bossName.toUpperCase()}`);
    if (tabRound) tabRound.textContent = summary.roundTabLabel || (isLose ? '⚔️ CHIẾN BINH NỔI BẬT' : '🏆 TOP ẢI VỪA HẠ');

    if (statsEl) {
      statsEl.innerHTML = `
        <span class="br-v-stat">⏱ <strong class="br-mono">${esc(summary.stats.clearTimeText)}</strong></span>
        <span class="br-v-stat-sep" aria-hidden="true">·</span>
        <span class="br-v-stat">💥 <strong class="br-mono">${fmt(summary.stats.totalDamage)} DMG</strong></span>
        <span class="br-v-stat-sep" aria-hidden="true">·</span>
        <span class="br-v-stat">👥 <strong class="br-mono">${fmt(summary.stats.warriorsCount)}</strong> chiến binh</span>
      `;
    }

    if (remHpEl) {
      if (isLose && summary.bossHp?.remaining > 0) {
        remHpEl.style.display = 'block';
        remHpEl.innerHTML = `
          <div class="br-v-remhp-row">
            <span>🩸 Máu Boss còn lại</span>
            <span class="br-mono">${fmt(summary.bossHp.remaining)} / ${fmt(summary.bossHp.max)} HP (${summary.bossHp.remainingPct}%)</span>
          </div>
          <div class="br-v-remhp-bar"><div class="br-v-remhp-fill" style="width:${clamp(summary.bossHp.remainingPct, 3, 100)}%"></div></div>
        `;
      } else {
        remHpEl.style.display = 'none';
        remHpEl.innerHTML = '';
      }
    }

    const renderHonorInline = (honor, cls = 'br-v-honor', withDot = true) => {
      if (!honor || !honor.label) return '';
      const dot = withDot ? '· ' : '';
      const icon = honor.icon ? `${esc(honor.icon)} ` : '';
      return `<span class="${cls}" style="color:${esc(honor.color || '#fde047')}">${dot}${icon}${esc(honor.label)}</span>`;
    };

    if (paneRound) {
      const mvp = summary.podium[0];
      const p2 = summary.podium[1];
      const p3 = summary.podium[2];
      const mvpHtml = mvp ? `
        <div class="br-v-mvp">
          <div class="br-v-mvp-top">
            <div class="br-v-mvp-who">
              <div class="br-v-mvp-tag">${isLose ? '⚔️' : '👑'} #1 · ${esc(mvp.title.toUpperCase())}</div>
              <div class="br-v-mvp-name"><span class="br-v-name-txt">${esc(mvp.name)}</span>${renderHonorInline(mvp.honorTitle, 'br-v-honor mvp')}</div>
            </div>
            <div class="br-v-mvp-score">
              <div class="br-v-mvp-dmg br-mono">${fmt(mvp.damage)} DMG</div>
              <div class="br-v-mvp-share br-mono">${mvp.sharePct}% tổng sát thương</div>
            </div>
          </div>
          <div class="br-v-share-bar"><div class="br-v-share-fill" style="width:${clamp(mvp.sharePct, 4, 100)}%"></div></div>
        </div>
      ` : `<div class="br-v-empty">${isLose ? 'Boss quá mạnh! Hãy thả tim & tặng quà ở hiệp tái đấu!' : 'Cả phòng đã hợp lực hạ gục Boss!'}</div>`;

      const pod23Html = (p2 || p3) ? `
        <div class="br-v-podium23">
          ${p2 ? `
            <div class="br-v-pod rank-2">
              <div class="br-v-pod-head"><span>🥈 #2 Á Quân</span><span class="br-mono">${p2.sharePct}%</span></div>
              <div class="br-v-pod-name"><span class="br-v-name-txt">${esc(p2.name)}</span>${renderHonorInline(p2.honorTitle, 'br-v-honor')}</div>
              <div class="br-v-pod-val br-mono">${fmt(p2.damage)} DMG</div>
            </div>
          ` : ''}
          ${p3 ? `
            <div class="br-v-pod rank-3">
              <div class="br-v-pod-head"><span>🥉 #3 Hạng Ba</span><span class="br-mono">${p3.sharePct}%</span></div>
              <div class="br-v-pod-name"><span class="br-v-name-txt">${esc(p3.name)}</span>${renderHonorInline(p3.honorTitle, 'br-v-honor')}</div>
              <div class="br-v-pod-val br-mono">${fmt(p3.damage)} DMG</div>
            </div>
          ` : ''}
        </div>
      ` : '';

      const runnersHtml = summary.runnersUp.length ? `
        <div class="br-v-runners">
          ${summary.runnersUp.map((r) => `
            <div class="br-v-runner">
              <span class="br-v-runner-who"><span class="br-v-name-txt">#${r.rank} ${esc(r.name)}</span>${renderHonorInline(r.honorTitle, 'br-v-honor')}</span>
              <span class="br-v-runner-dmg br-mono">${fmt(r.damage)}</span>
            </div>
          `).join('')}
        </div>
      ` : '';

      const lastHitHtml = `
        <div class="br-v-lasthit">
          <span class="br-v-lh-who">${isLose ? '🔥' : '⚔️'} ${esc(summary.lastHit.label || `Đòn kết liễu: ${summary.lastHit.name}`)}</span>
          <span class="br-v-lh-badge">${esc(summary.lastHit.badge || (isLose ? 'TÁI ĐẤU' : 'LAST HIT'))}</span>
        </div>
      `;

      paneRound.innerHTML = mvpHtml + pod23Html + runnersHtml + lastHitHtml;
    }

    if (paneSess) {
      if (summary.sessionTop.length) {
        paneSess.innerHTML = `
          <div class="br-v-sess-list">
            ${summary.sessionTop.map((p) => {
              const badges = [];
              if (p.mvps > 0) badges.push(`👑 ×${p.mvps} MVP`);
              if (p.kills > 0) badges.push(`⚔️ ×${p.kills} Hạ Boss`);
              const metaTxt = badges.length ? badges.join(' · ') : 'Chiến binh chủ lực';
              return `
                <div class="br-v-sess-row rank-${p.rank}">
                  <div class="br-v-sess-left">
                    <span class="br-v-sess-rank br-mono">#${p.rank}</span>
                    <div class="br-v-sess-info">
                      <div class="br-v-sess-name"><span class="br-v-name-txt">${esc(p.name)}</span>${renderHonorInline(p.honorTitle, 'br-v-honor')}</div>
                      <div class="br-v-sess-meta">${esc(metaTxt)}</div>
                    </div>
                  </div>
                  <span class="br-v-sess-dmg br-mono">${fmt(p.damage)} DMG</span>
                </div>
              `;
            }).join('')}
          </div>
        `;
      } else {
        paneSess.innerHTML = '<div class="br-v-empty">Chưa có dữ liệu tích lũy toàn phiên.</div>';
      }
    }

    if (nextBossEl) {
      const nextEvo = summary.nextPreview.evoLabel ? ` (${summary.nextPreview.evoLabel})` : '';
      const label = summary.nextPreview.actionLabel || (isLose ? 'Tái đấu ngay' : 'Boss kế tiếp');
      nextBossEl.innerHTML = `${esc(label)}: <strong>LV.${summary.nextPreview.stage} · ${esc(summary.nextPreview.bossName)}</strong>${esc(nextEvo)}`;
    }
  }

  function showVictoryBanner(summary, opts = {}) {
    const el = hudEls?.victory || $('.br-victory');
    if (!el || !summary) return;
    lastVictorySummary = summary;
    renderVictoryBoardContent(el, summary);
    setVictoryView(opts.initialView || 'round');
    if (hudRoot) hudRoot.classList.add('victory-open');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');

    const secEl = $('.br-v-next-sec', el);
    const fillEl = $('.br-v-prog-fill', el);
    const totalMs = Math.max(1000, Number(summary.durationMs) || 8600);
    const started = performance.now();

    const updateCountdown = () => {
      const elapsed = performance.now() - started;
      const leftMs = Math.max(0, totalMs - elapsed);
      const ratio = clamp(leftMs / totalMs, 0, 1);
      if (secEl) secEl.textContent = `sau ${Math.max(1, Math.ceil(leftMs / 1000))}s…`;
      if (fillEl) fillEl.style.transform = `scaleX(${ratio.toFixed(3)})`;
    };
    updateCountdown();

    if (victoryFlipTimer) { clearTimeout(victoryFlipTimer); victoryFlipTimer = null; }
    if (victoryTickTimer) { clearInterval(victoryTickTimer); victoryTickTimer = null; }

    if (!opts.freezeView) {
      victoryFlipTimer = setTimeout(() => {
        if (isBossEndedPhase()) setVictoryView('session');
      }, summary.flipAtMs || 4400);
    }
    victoryTickTimer = setInterval(() => {
      if (!el.classList.contains('show')) {
        clearInterval(victoryTickTimer);
        victoryTickTimer = null;
        return;
      }
      updateCountdown();
    }, 220);
  }

  function hideVictoryBanner() {
    if (victoryFlipTimer) { clearTimeout(victoryFlipTimer); victoryFlipTimer = null; }
    if (victoryTickTimer) { clearInterval(victoryTickTimer); victoryTickTimer = null; }
    if (hudRoot) hudRoot.classList.remove('victory-open');
    const el = hudEls?.victory || $('.br-victory');
    if (el) el.classList.remove('show');
  }

  function tickHudClock() {
    const nowT = performance.now();
    const el = hudEls?.clock || $('[data-br="clock"]');
    if (el) {
      const leftSec = isBossEndedPhase()
        ? 0
        : Math.max(0, Math.ceil((boss.stageDeadlineAt - nowT) / 1000));
      const fmtTimer = SB.formatTimerMMSS
        ? SB.formatTimerMMSS(leftSec)
        : `${String(Math.floor(leftSec / 60)).padStart(2, '0')}:${String(leftSec % 60).padStart(2, '0')}`;
      el.textContent = `⏱ ${fmtTimer}`;
      const isCrit = isBossCombatPhase() && leftSec > 0 && leftSec <= 10;
      const isWarn = isBossCombatPhase() && leftSec > 10 && leftSec <= 30;
      el.classList.toggle('crit', isCrit);
      el.classList.toggle('warn', isWarn);

      if (isBossCombatPhase() && boss.hp > 0) {
        if (leftSec === 15 && boss.lastCountdownWarnSec > 15) {
          boss.lastCountdownWarnSec = 15;
          K.hud.toast('⏳ CHỈ CÒN 15 GIÂY! DỒN SÁT THƯƠNG HẠ BOSS!', 3200);
        }
        if (leftSec > 0 && leftSec <= 5 && leftSec < boss.lastCountdownWarnSec) {
          boss.lastCountdownWarnSec = leftSec;
          playSynth('countdown');
        }
        if (leftSec <= 0) {
          handleBossTimeout();
        }
      }
    }
    const regenPending = isBossCombatPhase() && boss.hp > 0 && boss.hp < boss.maxHp && (nowT - boss.lastHitAt >= BOSS_REGEN_WARN_MS - 1000);
    if (isRoomRageActive() || interactionEvents.length > 0 || boss.regenerating || regenPending) syncBossHud(false);
  }

  function nextBanner() {
    const el = hudEls?.banner || $('.br-banner');
    const item = cardQ.shift();
    if (!item || !el) {
      cardBusy = false;
      el?.classList.remove('show');
      return;
    }
    cardBusy = true;
    (hudEls?.bannerWho || $('.br-banner-who', el)).textContent = item.who || '';
    (hudEls?.bannerWhat || $('.br-banner-what', el)).textContent = item.what || '';
    (hudEls?.bannerSub || $('.br-banner-sub', el)).textContent = item.sub || '';
    el.classList.toggle('big', Boolean(item.big));
    el.classList.remove('show');
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(nextBanner, 260);
    }, cardQ.length > 3 ? 1500 : item.duration || 3200);
  }

  function enqueueBanner(item) {
    cardQ.push(item);
    if (cardQ.length > 10) cardQ.splice(0, cardQ.length - 10);
    if (!cardBusy) nextBanner();
  }

  // Thay thế Kit.hud bằng giao diện chiến đấu Săn Boss chuẩn vùng an toàn
  K.hud = {
    init(o) {
      themeCfg = o.theme || {};
      hudRoot = document.createElement('div');
      hudRoot.className = 'kit-hud br-hud';
      o.stage.appendChild(hudRoot);

      const style = document.createElement('style');
      style.textContent = HUD_STYLE;
      document.head.appendChild(style);

      const tiers = SB.buildGiftSkillCatalog(themeCfg.actions || []);

      hudRoot.innerHTML = `
        <div class="br-top br-panel">
          <div class="br-boss-head">
            <div class="br-boss-title">
              <span class="br-stage br-mono">LV.1</span>
              <span class="br-name">Hỏa Diệm Ma Tượng</span>
              <span class="br-evo">BẬC I</span>
            </div>
            <span class="br-phase">ĐANG GIAO CHIẾN</span>
          </div>
          <div class="br-meta-strip">
            <div>
              <span>Chiến binh <strong class="br-mono" data-br="people">0</strong></span>
              <span class="sep">·</span>
              <span>Tim <strong class="br-mono" data-br="likes">0</strong></span>
              <span class="sep">·</span>
              <span>Hạ Boss <strong class="br-mono" data-br="kills">0</strong></span>
            </div>
            <div class="br-timer br-mono" data-br="clock">⏱ 03:00</div>
          </div>
        </div>

        <div class="br-boss-hp-head br-panel" aria-label="Thanh máu Boss">
          <div class="br-head-row">
            <span class="br-hp-text br-mono">5.000 / 5.000 HP</span>
            <span class="br-hp-pct br-mono">100%</span>
          </div>
          <div class="br-hp-wrap">
            <div class="br-hp-lag"></div>
            <div class="br-hp-fill"></div>
            <span class="br-hp-mark berserk" style="left:10%" aria-hidden="true"></span>
            <span class="br-hp-mark" style="left:25%" aria-hidden="true"></span>
            <span class="br-hp-mark" style="left:50%" aria-hidden="true"></span>
          </div>
          <div class="br-head-meta">
            <span class="br-head-freq">Nhịp <strong class="br-mono" data-br="freq">0/5s · ×1</strong></span>
            <span class="br-head-status" data-br="headStatus">Ổn định</span>
          </div>
        </div>

        <aside class="br-left br-panel">
          <h3>Lệnh chiến đấu</h3>
          <ul class="br-guide-list">
            <li>Thả tim · <b>Gây DMG &amp; nạp Nộ</b></li>
            <li>Gõ <b>đánh</b> · Chém Boss</li>
            <li>Gõ <b>buff</b> · Cổ vũ (+120)</li>
            <li>Gõ <b>rương báu</b> · Mở báu vật</li>
            <li>Gõ <b>kiếm sĩ / pháp sư / cung thủ</b> · Đổi lớp</li>
          </ul>
        </aside>

        <aside class="br-right">
          <div class="br-box br-panel">
            <h3>Top sát thương</h3>
            <ol class="br-board"></ol>
          </div>
          <div class="br-box br-panel">
            <h3>Đòn vừa tung</h3>
            <ul class="br-ticker"><li class="br-empty">Chờ chiến binh ra đòn…</li></ul>
          </div>
        </aside>

        <div class="br-combo br-panel" aria-label="Bộ đếm Combo người xem">
          <div class="br-combo-top">
            <span>COMBO</span>
            <span class="br-combo-tag" data-br="comboTag">LIÊN KÍCH</span>
          </div>
          <div class="br-combo-main">
            <span class="br-combo-num br-mono" data-br="comboNum">×0</span>
            <span class="br-combo-mult br-mono" data-br="comboMult">×1 DMG</span>
          </div>
          <div class="br-combo-user" data-br="comboUser"></div>
          <div class="br-combo-timer"><div class="br-combo-timer-fill"></div></div>
        </div>

        <aside class="br-skills" aria-label="Bảng quy đổi quà tặng sang tuyệt chiêu">
          <div class="br-goal-card br-panel">
            <div class="br-goal-head">
              <span>Nộ Khí ×2</span>
              <span class="br-mono" data-br="goal">0/500</span>
            </div>
            <div class="br-goal-bar"><div class="br-goal-fill"></div></div>
          </div>
          <div class="br-skills-cap">🎁 QUÀ → TUYỆT CHIÊU</div>
          <div class="br-tier-list">
            ${tiers.map((a) => `
              <div class="br-tier br-panel" data-action="${esc(a.id)}" data-accent="${esc(a.accent || 'gold')}">
                <div class="br-tier-top">
                  <span class="br-tier-gift">${esc(a.icon || '')} ${esc(a.giftName || 'Quà tặng')}</span>
                  <span class="br-tier-coin br-mono">${esc(a.coinTag || a.card || '')}</span>
                </div>
                <div class="br-tier-name">${esc(a.label)}</div>
                ${a.effect ? `<div class="br-tier-fx">${esc(a.effect)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </aside>

        <div class="br-gift-combo br-panel" role="status" aria-live="polite" aria-label="Thông báo Combo quà liên tiếp">
          <div class="br-gc-meta">
            <span class="br-gc-kicker" data-br="gcKicker">LIÊN HOÀN QUÀ · +15% DMG</span>
            <span class="br-gc-coins br-mono" data-br="gcCoins">0 XU</span>
          </div>
          <div class="br-gc-hero">
            <div class="br-gc-left">
              <div class="br-gc-user" data-br="gcUser"></div>
              <div class="br-gc-gift" data-br="gcGift"></div>
            </div>
            <div class="br-gc-count br-mono" data-br="gcCount">×2</div>
          </div>
          <div class="br-gc-rivalry" data-br="gcRivalry"></div>
          <div class="br-gc-timer"><div class="br-gc-timer-fill"></div></div>
        </div>

        <div class="br-toast"></div>

        <div class="br-banner br-panel">
          <div class="br-banner-who"></div>
          <div class="br-banner-what"></div>
          <div class="br-banner-sub"></div>
        </div>

        <div class="br-victory br-panel" data-outcome="win" data-view="round" aria-label="Màn hình kết quả Win/Lose và Top Score">
          <div class="br-v-head">
            <div class="br-v-emblem-row">
              <div class="br-v-emblem" aria-hidden="true">🏆</div>
              <div class="br-v-head-text">
                <div class="br-v-kicker">CHIẾN THẮNG</div>
                <h2 class="br-v-title">HẠ GỤC BOSS!</h2>
              </div>
            </div>
            <div class="br-v-stats"></div>
            <div class="br-v-remhp" style="display:none"></div>
          </div>
          <div class="br-v-tabs">
            <div class="br-v-tab active" data-vtab="round">🏆 TOP ẢI VỪA HẠ</div>
            <div class="br-v-tab" data-vtab="session">👑 TOP TOÀN PHIÊN</div>
          </div>
          <div class="br-v-body">
            <div class="br-v-pane active" data-vpane="round"></div>
            <div class="br-v-pane" data-vpane="session"></div>
          </div>
          <div class="br-v-foot">
            <div class="br-v-next-row">
              <span class="br-v-next-boss">Boss kế tiếp đang tới…</span>
              <span class="br-v-next-sec br-mono">sau 8s…</span>
            </div>
            <div class="br-v-prog"><div class="br-v-prog-fill"></div></div>
          </div>
        </div>

        <button class="br-unmute br-panel" type="button">Bấm để bật âm thanh chiến đấu</button>
      `;

      hudEls = {
        topPanel: $('.br-top'),
        headPanel: $('.br-boss-hp-head'),
        stage: $('.br-stage'),
        evo: $('.br-evo'),
        name: $('.br-name'),
        phase: $('.br-phase'),
        hpWrap: $('.br-hp-wrap'),
        hpLag: $('.br-hp-lag'),
        hpFill: $('.br-hp-fill'),
        hpText: $('.br-hp-text'),
        hpPct: $('.br-hp-pct'),
        freq: $('[data-br="freq"]'),
        headStatus: $('[data-br="headStatus"]'),
        kills: $('[data-br="kills"]'),
        people: $('[data-br="people"]'),
        likes: $('[data-br="likes"]'),
        clock: $('[data-br="clock"]'),
        goal: $('[data-br="goal"]'),
        goalFill: $('.br-goal-fill'),
        board: $('.br-board'),
        ticker: $('.br-ticker'),
        comboBox: $('.br-combo'),
        comboNum: $('[data-br="comboNum"]'),
        comboMult: $('[data-br="comboMult"]'),
        comboTag: $('[data-br="comboTag"]'),
        comboUser: $('[data-br="comboUser"]'),
        comboBar: $('.br-combo-timer-fill'),
        giftComboBox: $('.br-gift-combo'),
        gcKicker: $('[data-br="gcKicker"]'),
        gcCoins: $('[data-br="gcCoins"]'),
        gcUser: $('[data-br="gcUser"]'),
        gcGift: $('[data-br="gcGift"]'),
        gcCount: $('[data-br="gcCount"]'),
        gcRivalry: $('[data-br="gcRivalry"]'),
        gcBar: $('.br-gc-timer-fill'),
        toast: $('.br-toast'),
        banner: $('.br-banner'),
        bannerWho: $('.br-banner-who'),
        bannerWhat: $('.br-banner-what'),
        bannerSub: $('.br-banner-sub'),
        victory: $('.br-victory'),
        tiers: new Map(Array.from(hudRoot.querySelectorAll('.br-tier[data-action]')).map((el) => [el.dataset.action, el])),
      };

      const un = $('.br-unmute');
      if (un) {
        un.onclick = () => {
          Live.audio()?.resume();
          un.style.display = 'none';
          K.audio.init();
        };
        setTimeout(() => {
          const a = Live.audio?.();
          if (a && a.state === 'suspended') un.style.display = 'block';
        }, 1500);
      }

      preloadBossSprites();
      loadBossProgress();
      syncBossHud(false, true);
      setInterval(tickHudClock, 1000);
    },

    bossHealth(info) {
      if (!hudRoot || !hudEls || !info) return;
      const ratio = clamp(info.hp / Math.max(1, info.maxHp), 0, 1);
      const pct = ratio * 100;
      const tier = Number(info.phaseTier) || 1;
      const isPhase2 = tier === 2;
      const isPhase3 = tier >= 3;
      const rage2x = info.rageLeftSec > 0;
      const defeated = info.phase === 'BOSS_DEFEATED';
      const escaped = info.phase === 'BOSS_ESCAPED';
      const ended = defeated || escaped;
      const isBerserk = Boolean(info.berserk) && !ended;
      const regenerating = Boolean(info.regenerating) && !ended;
      const regenWarnSec = Number(info.regenWarnSec) || 0;
      const evo = info.evo || currentBossEvolution();

      const e = hudEls;
      if (e.topPanel) e.topPanel.classList.toggle('rage2x', rage2x);

      hudRoot.dataset.bossStage = String(info.stage || 1);
      hudRoot.dataset.bossLevel = String(evo.level || 1);
      hudRoot.dataset.bossEvoRank = String(evo.effectiveRank || 0);
      hudRoot.dataset.bossId = String(info.bossId || 'golem');

      const stageTxt = `LV.${evo.level}`;
      if (e.stage && hudPrev.stage !== stageTxt) { hudPrev.stage = stageTxt; e.stage.textContent = stageTxt; }
      if (e.name && hudPrev.name !== info.name) { hudPrev.name = info.name; e.name.textContent = info.name; }
      if (e.evo) {
        const formLabel = evo.formName ? evo.formName.toUpperCase() : evo.title;
        const sizeBadge = evo.growthPct > 100 ? ` · ×${(evo.growthPct / 100).toFixed(2).replace('.', ',')}` : '';
        const evoTxt = `· ${evo.badge} ${formLabel}${sizeBadge}`;
        const evoCls = `br-evo rank-${evo.effectiveRank}`;
        if (hudPrev.evoText !== evoTxt) { hudPrev.evoText = evoTxt; e.evo.textContent = evoTxt; }
        if (hudPrev.evoClass !== evoCls) { hudPrev.evoClass = evoCls; e.evo.className = evoCls; }
      }

      if (e.phase) {
        const pCls = 'br-phase' + (escaped ? ' berserk' : defeated ? ' buff' : rage2x ? ' buff' : regenerating ? ' regen' : isBerserk ? ' berserk' : isPhase3 ? ' rage' : isPhase2 ? ' phase2' : '');
        const pTxt = defeated
          ? 'CHIẾN THẮNG · ĐÃ HẠ GỤC'
          : escaped
            ? 'THẤT BẠI · HẾT GIỜ'
            : rage2x
              ? `NỘ KHÍ ×2 · ${info.rageLeftSec}s`
              : regenerating
                ? 'ĐANG TỰ HỒI MÁU (+2%/s)'
                : isBerserk
                  ? '🩸 BERSERK (<10%) · PHẢN CÔNG ×2'
                  : (BOSS_PHASES[tier]?.label || 'PHA 1 · ĐANG GIAO CHIẾN');
        if (hudPrev.phaseClass !== pCls) { hudPrev.phaseClass = pCls; e.phase.className = pCls; }
        if (hudPrev.phaseText !== pTxt) { hudPrev.phaseText = pTxt; e.phase.textContent = pTxt; }
      }

      if (e.headPanel) {
        e.headPanel.classList.toggle('hidden', ended);
        e.headPanel.classList.toggle('phase2', isPhase2 && !defeated && !regenerating && !isBerserk);
        e.headPanel.classList.toggle('rage', isPhase3 && !defeated && !regenerating && !isBerserk);
        e.headPanel.classList.toggle('berserk', isBerserk && !regenerating);
        e.headPanel.classList.toggle('regen', regenerating);
        if (info.hitPulse && !defeated) {
          e.headPanel.classList.add('hit');
          clearTimeout(headHitTimer);
          headHitTimer = setTimeout(() => e.headPanel.classList.remove('hit'), 180);
        }
      }
      if (e.hpWrap) {
        e.hpWrap.classList.toggle('phase2', isPhase2 && !regenerating && !isBerserk);
        e.hpWrap.classList.toggle('rage', isPhase3 && !regenerating && !isBerserk);
        e.hpWrap.classList.toggle('berserk', isBerserk && !regenerating);
        e.hpWrap.classList.toggle('regen', regenerating);
      }
      const fillScale = ratio.toFixed(4);
      if (e.hpFill && hudPrev.fillScale !== fillScale) {
        hudPrev.fillScale = fillScale;
        e.hpFill.style.transform = `scaleX(${fillScale})`;
      }
      const hpTxt = `${fmt(info.hp)} / ${fmt(info.maxHp)} HP`;
      if (e.hpText && hudPrev.hpText !== hpTxt) { hudPrev.hpText = hpTxt; e.hpText.textContent = hpTxt; }
      const pctTxt = `${Math.ceil(pct)}%`;
      if (e.hpPct && hudPrev.hpPctText !== pctTxt) { hudPrev.hpPctText = pctTxt; e.hpPct.textContent = pctTxt; }

      const freqTxt = info.comboMult > 1
        ? `Combo ×${fmt(info.comboCount)} · ×${info.comboMult}`
        : `${fmt(info.rate)}/5s · ×${info.freqMult}`;
      if (e.freq && hudPrev.freqText !== freqTxt) { hudPrev.freqText = freqTxt; e.freq.textContent = freqTxt; }

      if (e.headStatus) {
        const bossAttacking = info.attackState === 'CHARGING' || info.attackState === 'RELEASING';
        const hsCls = 'br-head-status' + (
          bossAttacking ? (isBerserk ? ' berserk' : ' rage')
            : regenerating ? ' regen'
              : regenWarnSec > 0 ? ' phase2'
                : isBerserk ? ' berserk'
                  : rage2x ? ' buff'
                    : isPhase3 ? ' rage'
                      : isPhase2 ? ' phase2'
                        : info.freqMult > 1 ? ' active' : ''
        );
        const actSk = info.activeSkill;
        const nxtSk = info.nextSkill;
        const hsTxt = info.attackState === 'CHARGING'
          ? (actSk ? `${actSk.icon} TỤ: ${actSk.shortName.toUpperCase()}!` : (isBerserk ? '🩸 TỤ CHƯỞNG NHANH!' : 'TỤ CHƯỞNG!'))
          : info.attackState === 'RELEASING'
            ? (actSk ? `${actSk.icon} ${actSk.shortName.toUpperCase()}!` : (isBerserk ? '🩸 CUỒNG CHƯỞNG!' : 'TUNG CHƯỞNG!'))
            : regenerating
              ? '💚 ĐANG HỒI MÁU'
              : regenWarnSec > 0
                ? `Hồi máu sau ${regenWarnSec}s!`
                : rage2x
                  ? `NỘ ×2 (${info.rageLeftSec}s)`
                  : nxtSk
                    ? `Tiếp: ${nxtSk.icon} ${nxtSk.shortName}`
                    : isBerserk
                      ? '🩸 BERSERK · CUỒNG NỘ'
                      : isPhase3
                        ? 'PHA 3 · CUỒNG NỘ'
                        : isPhase2
                          ? 'PHA 2 · THỨC TỈNH'
                          : 'PHA 1 · Ổn định';
        if (hudPrev.headStatusClass !== hsCls) { hudPrev.headStatusClass = hsCls; e.headStatus.className = hsCls; }
        if (hudPrev.headStatusText !== hsTxt) { hudPrev.headStatusText = hsTxt; e.headStatus.textContent = hsTxt; }
      }

      const killsTxt = fmt(info.bossKills);
      if (e.kills && hudPrev.killsText !== killsTxt) { hudPrev.killsText = killsTxt; e.kills.textContent = killsTxt; }

      // Chỉ cập nhật DOM Top 3 sát thương khi danh sách, điểm hoặc danh hiệu thực sự thay đổi
      if (e.board && Array.isArray(info.top)) {
        const sig = info.top.map((p) => `${p.id}:${p.name}:${Math.round(p.damage)}:${p.honorTitle?.id || ''}`).join('|');
        if (hudPrev.topSig !== sig) {
          hudPrev.topSig = sig;
          e.board.innerHTML = Array.from({ length: 3 }, (_, i) => {
            const p = info.top[i];
            if (!p) return `<li class="br-empty"><span class="br-rank">${i + 1}</span><span class="br-nm">Chưa có</span></li>`;
            const honorHtml = p.honorTitle?.label
              ? `<span class="br-honor-inline" style="color:${esc(p.honorTitle.color || '#fde047')}">${p.honorTitle.icon ? `${esc(p.honorTitle.icon)} ` : ''}${esc(p.honorTitle.label)}</span>`
              : '';
            return `<li><span class="br-rank">${i + 1}</span><div class="br-board-body"><div class="br-board-head"><span class="br-nm">${esc(p.name)}</span>${honorHtml}</div><div class="br-board-foot"><span class="br-val br-mono">${fmt(p.damage)} DMG</span></div></div></li>`;
          }).join('');
        }
      }
    },

    bossHealthLag(displayHp, maxHp, headY, visible = true) {
      if (!hudEls) return;
      const e = hudEls;
      if (e.hpLag) {
        const lagScale = clamp(displayHp / Math.max(1, maxHp), 0, 1).toFixed(3);
        if (hudPrev.lagScale !== lagScale) {
          hudPrev.lagScale = lagScale;
          e.hpLag.style.transform = `scaleX(${lagScale})`;
        }
      }
      if (e.headPanel) {
        if (hudPrev.headVisible !== visible) {
          hudPrev.headVisible = visible;
          e.headPanel.classList.toggle('hidden', !visible);
        }
        if (Math.abs(headY - hudPrev.headY) >= 0.4) {
          hudPrev.headY = headY;
          e.headPanel.style.transform = `translate3d(-50%, ${headY.toFixed(1)}px, 0)`;
        }
      }
    },

    comboUpdate(info, opts = {}) {
      if (!hudEls?.comboBox) return;
      const e = hudEls;
      const box = e.comboBox;
      if (!info || info.count < 2) {
        if (hudPrev.comboVisible) {
          hudPrev.comboVisible = false;
          box.classList.remove('show', 'bump');
        }
        return;
      }
      const cKey = `${info.color || '#38bdf8'}|${info.rgb || '56, 189, 248'}`;
      if (hudPrev.comboColor !== cKey) {
        hudPrev.comboColor = cKey;
        box.style.setProperty('--combo-color', info.color || '#38bdf8');
        box.style.setProperty('--combo-rgb', info.rgb || '56, 189, 248');
      }

      const numTxt = `×${fmt(info.count)}`;
      const multTxt = `×${info.mult} DMG`;
      const tagTxt = info.label || 'LIÊN KÍCH';
      const userTxt = info.lastUserStreak > 1
        ? `${info.lastUser} · ×${fmt(info.lastUserStreak)}`
        : info.lastUser;

      if (e.comboNum && hudPrev.comboNum !== numTxt) { hudPrev.comboNum = numTxt; e.comboNum.textContent = numTxt; }
      if (e.comboMult && hudPrev.comboMult !== multTxt) { hudPrev.comboMult = multTxt; e.comboMult.textContent = multTxt; }
      if (e.comboTag && hudPrev.comboTag !== tagTxt) { hudPrev.comboTag = tagTxt; e.comboTag.textContent = tagTxt; }
      if (e.comboUser && hudPrev.comboUser !== userTxt) { hudPrev.comboUser = userTxt; e.comboUser.textContent = userTxt; }

      const barScale = clamp(info.remainingRatio ?? 1, 0, 1).toFixed(3);
      if (e.comboBar && hudPrev.comboBar !== barScale) {
        hudPrev.comboBar = barScale;
        e.comboBar.style.transform = `scaleX(${barScale})`;
      }

      if (!hudPrev.comboVisible) {
        hudPrev.comboVisible = true;
        box.classList.add('show');
      }
      if (opts.bump) {
        box.classList.add('bump');
        clearTimeout(comboBumpTimer);
        comboBumpTimer = setTimeout(() => box.classList.remove('bump'), opts.tierUp ? 260 : 140);
      }
    },

    comboTimer(ratio) {
      if (!hudEls?.comboBar) return;
      const barScale = clamp(ratio, 0, 1).toFixed(2);
      if (hudPrev.comboBar !== barScale) {
        hudPrev.comboBar = barScale;
        hudEls.comboBar.style.transform = `scaleX(${barScale})`;
      }
    },

    giftComboUpdate(res, opts = {}) {
      if (!hudEls?.giftComboBox) return;
      const e = hudEls;
      const box = e.giftComboBox;
      if (!res || !res.shouldAnnounce || !res.tier) {
        if (hudPrev.gcVisible) {
          hudPrev.gcVisible = false;
          box.classList.remove('show', 'bump', 'king', 'chase');
          hudRoot?.classList.remove('gift-combo-open');
        }
        return;
      }

      const color = res.isNewKing ? '#fde047' : (res.tier.color || '#38bdf8');
      const rgb = res.isNewKing ? '253, 224, 71' : (res.tier.rgb || '56, 189, 248');
      const cKey = `${color}|${rgb}`;
      if (hudPrev.gcColor !== cKey) {
        hudPrev.gcColor = cKey;
        box.style.setProperty('--gc-color', color);
        box.style.setProperty('--gc-rgb', rgb);
      }

      const bonusPct = Math.round(((res.bonusDmgMult || 1) - 1) * 100);
      const kickerTxt = res.isNewKing
        ? `👑 SOÁN NGÔI VUA COMBO · +${bonusPct}% DMG`
        : `${res.tier.title} · +${bonusPct}% DMG`;
      const coinsTxt = `${fmt(res.streak.totalCoins)} XU`;
      const userTxt = res.streak.userName || 'Chiến binh';
      const giftTxt = res.streak.sendWaves > 1
        ? `${res.streak.lastGiftName} liên tiếp · ${fmt(res.streak.sendWaves)} lượt`
        : `${res.streak.lastGiftName} liên hoàn`;
      const countTxt = `×${fmt(res.streak.giftCount)}`;
      const rivalryTxt = res.rivalry?.headline || '';

      if (e.gcKicker && hudPrev.gcKicker !== kickerTxt) { hudPrev.gcKicker = kickerTxt; e.gcKicker.textContent = kickerTxt; }
      if (e.gcCoins && hudPrev.gcCoins !== coinsTxt) { hudPrev.gcCoins = coinsTxt; e.gcCoins.textContent = coinsTxt; }
      if (e.gcUser && hudPrev.gcUser !== userTxt) { hudPrev.gcUser = userTxt; e.gcUser.textContent = userTxt; }
      if (e.gcGift && hudPrev.gcGift !== giftTxt) { hudPrev.gcGift = giftTxt; e.gcGift.textContent = giftTxt; }
      if (e.gcCount && hudPrev.gcCount !== countTxt) { hudPrev.gcCount = countTxt; e.gcCount.textContent = countTxt; }
      if (e.gcRivalry && hudPrev.gcRivalry !== rivalryTxt) { hudPrev.gcRivalry = rivalryTxt; e.gcRivalry.textContent = rivalryTxt; }

      box.classList.toggle('king', Boolean(res.isNewKing || res.rivalry?.kind === 'RECORD_EXTENDED'));
      box.classList.toggle('chase', res.rivalry?.kind === 'HEAD_TO_HEAD');

      if (e.gcBar) {
        hudPrev.gcBar = '1.00';
        e.gcBar.style.transform = 'scaleX(1)';
      }

      if (!hudPrev.gcVisible) {
        hudPrev.gcVisible = true;
        box.classList.add('show');
        hudRoot?.classList.add('gift-combo-open');
        // Xóa ngay banner thường đang kẹt nếu có để Spotlight Combo Quà hiển thị sạch sẽ, không bị che
        if (hudEls?.banner && !hudEls.banner.classList.contains('big')) {
          hudEls.banner.classList.remove('show');
        }
      }
      if (opts.bump) {
        box.classList.remove('bump');
        void box.offsetWidth;
        box.classList.add('bump');
        clearTimeout(giftComboBumpTimer);
        giftComboBumpTimer = setTimeout(() => box.classList.remove('bump'), opts.milestone ? 320 : 180);
      }
    },

    giftComboTimer(ratio) {
      if (!hudEls?.gcBar) return;
      const barScale = clamp(ratio, 0, 1).toFixed(2);
      if (hudPrev.gcBar !== barScale) {
        hudPrev.gcBar = barScale;
        hudEls.gcBar.style.transform = `scaleX(${barScale})`;
      }
    },

    giftCard(ev) {
      if (!hudEls) return;
      const tier = hudEls.tiers.get(ev.action || '');
      if (tier) {
        tier.classList.remove('hit');
        requestAnimationFrame(() => tier.classList.add('hit'));
        setTimeout(() => tier.classList.remove('hit'), 850);
      }
      const gc = registerGiftComboEvent(ev, 1);
      // Khi thông báo đặc biệt Combo Quà đang hiển thị, tránh đẩy thêm banner thường gây rối màn hình (chỉ giữ banner cho quà lớn 100+ xu khi không phải combo thường)
      if (gc.shouldAnnounce && !ev.big) return;
      const said = lastWords.get(ev.user?.id);
      const comboSuffix = gc.shouldAnnounce ? ` · COMBO ×${fmt(gc.streak.giftCount)}` : '';
      enqueueBanner({
        who: ev.user?.name || 'Chiến binh',
        what: `tung ${ev.label || ev.gift?.name || 'tuyệt chiêu'}${ev.count > 1 ? ` ×${ev.count}` : ''} (${fmt(ev.total)} xu)${comboSuffix}`,
        sub: said && Date.now() - said.at < 120000 ? `“${said.text}”` : `Quà: ${ev.gift?.name || 'Tuyệt chiêu'}`,
        big: Boolean(ev.big || gc.isNewKing),
        duration: ev.big ? 4200 : 2800,
      });
    },

    ticker(ev) {
      const ul = hudEls?.ticker || $('.br-ticker');
      if (!ul) return;
      recentStrikes.unshift({
        name: ev.user?.name || 'Chiến binh',
        what: `${ev.label || ev.gift?.name || 'Đòn đánh'}${ev.count > 1 ? ' ×' + ev.count : ''}`,
      });
      recentStrikes.length = Math.min(recentStrikes.length, 4);
      ul.innerHTML = recentStrikes
        .map((r) => `<li><span class="br-nm">${esc(r.name)}</span><span class="br-val">${esc(r.what)}</span></li>`)
        .join('');
    },

    state(s, peopleCount) {
      if (!hudEls || !s) return;
      const t = s.totals || {};
      const curTotals = (t.likes || 0) + (t.coins || 0) + (t.chats || 0);
      if (curTotals < lastSessionTotals && curTotals === 0) {
        // Phiên mới từ server
        K.hud.reset();
      }
      lastSessionTotals = curTotals;

      const pTxt = fmt(peopleCount);
      if (hudEls.people && hudPrev.people !== pTxt) { hudPrev.people = pTxt; hudEls.people.textContent = pTxt; }
      const lTxt = fmt(t.likes);
      if (hudEls.likes && hudPrev.likes !== lTxt) { hudPrev.likes = lTxt; hudEls.likes.textContent = lTxt; }

      const g = (s.goals || [])[0];
      if (g) {
        const gTxt = `${fmt(g.value)}/${fmt(g.target)}`;
        if (hudEls.goal && hudPrev.goal !== gTxt) { hudPrev.goal = gTxt; hudEls.goal.textContent = gTxt; }
        const gScale = clamp(g.progress || 0, 0, 1).toFixed(3);
        if (hudEls.goalFill && hudPrev.goalScale !== gScale) {
          hudPrev.goalScale = gScale;
          hudEls.goalFill.style.transform = `scaleX(${gScale})`;
        }
      }
    },

    guide() {
      // Bảng hướng dẫn đã tối ưu bố cục gọn trong vùng an toàn bên trái
    },

    toast(text, ms = 3400) {
      const el = hudEls?.toast || $('.br-toast');
      if (!el) return;
      el.textContent = text;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), ms);
    },

    periodic(ev) {
      if (!ev?.text) return;
      clearTimeout(periodicTimer);
      enqueueBanner({
        who: ev.title || 'LỆNH TRIỆU TẬP',
        what: ev.text,
        sub: '',
        big: false,
        duration: 5200,
      });
    },

    draw(ev) {
      const d = ev?.draw || {};
      enqueueBanner({
        who: `${ev?.user?.name || 'Chiến binh'} mở rương báu`,
        what: `${d.title || 'Báu vật'} · ${d.rarity || 'Hiếm'} (+${fmt(d.bonusDmg || 150)} DMG)`,
        sub: d.text || '',
        big: d.rarity === 'Thần Thoại' || d.rarity === 'Sử Thi',
        duration: 4200,
      });
    },

    remember(userId, text) {
      const t = String(text || '').trim();
      if (t.length >= 4) lastWords.set(userId, { text: t.slice(0, 80), at: Date.now() });
    },

    reset() {
      clearVictoryTimers();
      clearLightningTimers();
      clearHeavyFxTimers();
      startedAt = Date.now();
      damageMap.clear();
      roundDamageMap.clear();
      lastVictorySummary = null;
      interactionEvents.length = 0;
      viewerCombos.clear();
      resetComboState();
      giftComboTracker.reset();
      lastGiftComboSpotlight = null;
      K.hud.giftComboUpdate?.(null);
      bossDamageBursts.length = 0;
      bossBlastPool.releaseAll();
      screenBoltPool.releaseAll();
      projectilePool.releaseAll();
      impactPool.releaseAll();
      dmgPopupPool.releaseAll();
      recentStrikes.length = 0;
      cardQ.length = 0;
      boss.bossKills = 0;
      boss.rageModeUntil = 0;
      boss.phaseTier = 1;
      boss.phase = BOSS_PHASES[1].key;
      boss.berserk = false;
      boss.evoRank = 0;
      boss.evoBurstUntil = 0;
      boss.staggerUntil = 0;
      boss.heavyHitPulse = 0;
      boss.animState = 'idle';
      boss.damageUntil = 0;
      boss.damageStartedAt = 0;
      boss.attackPoseUntil = 0;
      boss.spriteFilter = 'none';
      boss.lastHitAt = performance.now();
      boss.regenerating = false;
      boss.lastRegenTickAt = 0;
      boss.regenCarry = 0;
      boss.lastAuraEmitAt = 0;
      boss.attackState = 'IDLE';
      boss.currentSkill = null;
      boss.lastSkillId = '';
      clearBossSpecialEntities();
      boss.lastSpecialId = '';
      boss.nextSpecialAt = performance.now() + 14000;
      boss.skillQueue.length = 0;
      boss.rotationCursor = 0;
      boss.lastAttackAt = -1e9;
      hideVictoryBanner();
      try { sessionStorage.removeItem(STORAGE_KEY); } catch {}
      const ul = $('.br-ticker');
      if (ul) ul.innerHTML = '<li class="br-empty">Chờ chiến binh ra đòn…</li>';
      spawnStage(1, false);
    },
  };

  // ---------- Đồng bộ cài đặt trực tiếp từ bảng điều khiển ----------
  function applySettings(v) {
    if (!v) return;
    const prevScale = Number(settings.bossHpScale) || 100;
    settings = { ...settings, ...v };
    const nextScale = Number(settings.bossHpScale) || 100;
    if (prevScale !== nextScale && boss.maxHp > 0) {
      const ratio = clamp(boss.hp / boss.maxHp, 0.01, 1);
      const def = currentBossDef();
      boss.maxHp = def.maxHp;
      boss.hp = Math.max(1, Math.round(boss.maxHp * ratio));
      boss.displayHp = boss.hp;
      if (isBossCombatPhase()) {
        const hpRatio = boss.hp / Math.max(1, boss.maxHp);
        const prevTier = boss.phaseTier;
        const prevBerserk = boss.berserk;
        boss.phaseTier = phaseTierForRatio(hpRatio);
        boss.phase = BOSS_PHASES[boss.phaseTier].key;
        boss.berserk = isBossBerserkRatio(hpRatio);
        if (boss.phaseTier !== prevTier || boss.berserk !== prevBerserk) {
          resetBossSkillQueue(boss.phaseTier, boss.berserk, def.id);
        }
      }
      syncBossHud(false, true);
      saveBossProgress(true);
    }
  }

  Live.on('ready', () => applySettings(Live.settings));
  Live.on('settings', applySettings);
  K.on('frame', renderBossFrame);

  // Nạp sẵn sprite Boss ngay khi theme.js thực thi để tránh bị rơi vào hình cầu fallback
  preloadBossSprites();

  // API lập trình nội bộ phục vụ kiểm thử tự động & kịch bản demo (không tạo UI thừa)
  window.__bossRaid = {
    setStage(stage) {
      spawnStage(Math.max(1, Math.floor(Number(stage) || 1)), true);
      const evo = currentBossEvolution();
      boss.phase = 'PHASE_1';
      boss.entranceK = 1;
      boss.visualScaleMul = evo.scaleMul || 0.78;
      boss.visualFeetOffsetY = evo.feetOffsetY || 0;
      syncBossHud(false, true);
    },
    setHpRatio(ratio) {
      const r = clamp(Number(ratio) || 0.5, 0.02, 1);
      const targetHp = Math.max(1, Math.round(boss.maxHp * r));
      const dmg = Math.max(1, boss.hp - targetHp);
      boss.phase = BOSS_PHASES[boss.phaseTier]?.key || 'PHASE_1';
      boss.entranceK = 1;
      if (targetHp < boss.hp) {
        applyDamageToBoss({ id: 'tester', name: 'Kiểm Thử' }, dmg, { heavy: true, ignoreShield: true, skipMinionCleave: true });
      } else {
        boss.hp = targetHp;
        boss.displayHp = targetHp;
      }
      syncBossHud(false, true);
    },
    triggerSpecial(id) {
      boss.phase = BOSS_PHASES[boss.phaseTier]?.key || 'PHASE_1';
      boss.entranceK = 1;
      boss.attackState = 'IDLE';
      return triggerBossSpecialSkill(performance.now(), id || null);
    },
    triggerAttack() {
      boss.phase = BOSS_PHASES[boss.phaseTier]?.key || 'PHASE_1';
      boss.entranceK = 1;
      boss.attackState = 'IDLE';
      startBossCounterAttack('timer', performance.now());
      releaseBossBlast(performance.now());
    },
    setStageTimeLeft(seconds) {
      const s = Math.max(0, Number(seconds) || 0);
      boss.stageDeadlineAt = performance.now() + s * 1000;
      boss.lastCountdownWarnSec = 999;
      tickHudClock();
    },
    triggerTimeout() {
      boss.phase = BOSS_PHASES[boss.phaseTier]?.key || 'PHASE_1';
      boss.entranceK = 1;
      if (boss.hp <= 0) boss.hp = Math.max(1, Math.round(boss.maxHp * 0.25));
      handleBossTimeout();
    },
    simulateLeaderboardDemo() {
      const sample = [
        { id: 'u1', name: 'Minh Khôi', damage: 8420, hits: 19, kills: 1, mvps: 1, giftCoins: 40, clutchDamage: 1200, maxGiftCombo: 4 },
        { id: 'u2', name: 'Linh Chi', damage: 5640, hits: 14, kills: 0, mvps: 0, giftCoins: 240, clutchDamage: 0, maxGiftCombo: 12 },
        { id: 'u3', name: 'Quang Huy', damage: 4120, hits: 12, kills: 1, mvps: 0, giftCoins: 20, clutchDamage: 2400, maxGiftCombo: 2 },
        { id: 'u4', name: 'Bảo Trâm', damage: 2790, hits: 9, kills: 0, mvps: 0, giftCoins: 5, clutchDamage: 0, maxGiftCombo: 1 },
        { id: 'u5', name: 'Hoàng Nam', damage: 1930, hits: 7, kills: 0, mvps: 0, giftCoins: 0, clutchDamage: 0, maxGiftCombo: 0 },
      ];
      roundDamageMap.clear();
      damageMap.clear();
      for (const s of sample) {
        roundDamageMap.set(s.id, { ...s });
        damageMap.set(s.id, { ...s, damage: s.damage * 2 });
      }
      syncBossHud(false, true);
      return SB.assignLeaderboardTitles([...damageMap.values()]).slice(0, 5);
    },
    triggerResultDemo(outcome = 'win', view = 'round', opts = {}) {
      if (roundDamageMap.size === 0) {
        this.simulateLeaderboardDemo();
      }
      const isLose = outcome === 'lose';
      const def = currentBossDef();
      const evo = currentBossEvolution();
      const nextDef = bossDefForStage(boss.stage + 1);
      const nowT = performance.now();
      boss.phase = isLose ? 'BOSS_ESCAPED' : 'BOSS_DEFEATED';
      boss.resultOutcome = isLose ? 'lose' : 'win';
      boss.resultStartedAt = nowT;
      boss.phaseUntil = nowT + 60000;
      if (isLose) {
        boss.hp = Math.max(1, Math.round(boss.maxHp * 0.24));
        boss.displayHp = boss.hp;
      }
      const summary = SB.buildPostGameSummary({
        outcome: isLose ? 'lose' : 'win',
        roundEntries: [...roundDamageMap.values()],
        sessionEntries: [...damageMap.values()],
        lastHitBy: 'Quang Huy',
        stage: boss.stage,
        bossName: def.name,
        bossEvoLabel: `${evo.badge} · ${evo.title}`,
        bossMaxHp: boss.maxHp,
        bossRemainingHp: isLose ? boss.hp : 0,
        clearTimeSec: isLose ? 180 : 47,
        timeLimitSec: 180,
        nextStage: isLose ? boss.stage : nextDef.stage,
        nextBossName: isLose ? def.name : nextDef.name,
        nextEvoLabel: isLose ? `${evo.badge} ${evo.title}` : (nextDef.evo ? `${nextDef.evo.badge} ${nextDef.evo.title}` : ''),
      });
      if (!opts.skipFx) {
        if (isLose) {
          triggerBossDefeatSequence(def, nowT);
        } else {
          triggerBossVictoryFireworks(def);
        }
      }
      showVictoryBanner(summary, { initialView: view, freezeView: true });
      syncBossHud(false, true);
      return summary;
    },
    triggerVictoryDemo(view = 'round') {
      return this.triggerResultDemo('win', view);
    },
    setVictoryView(view = 'round') {
      setVictoryView(view);
      return victoryActiveView;
    },
    simulateGiftCombo(opts = {}) {
      const ev = {
        kind: 'gift',
        user: {
          id: opts.userId || opts.user?.id || 'demo-vip-1',
          name: opts.userName || opts.user?.name || 'Minh Khôi',
        },
        gift: {
          name: opts.giftName || 'Hoa Hồng',
          coins: Math.max(1, Number(opts.unitCoins) || 1),
        },
        count: Math.max(1, Math.floor(Number(opts.count) || 1)),
        total: Math.max(1, Math.floor(Number(opts.totalCoins) || ((Number(opts.unitCoins) || 1) * (Number(opts.count) || 1)))),
        action: opts.action || 'rose-blade',
        label: opts.label || 'Kiếm Hoa Xuyên Phá',
        big: Boolean(opts.big),
      };
      const res = registerGiftComboEvent(ev, 1, performance.now());
      K.hud.giftCard?.(ev);
      K.hud.ticker?.(ev);
      return res;
    },
    getState() {
      const def = currentBossDef();
      const evo = currentBossEvolution();
      const sp = bossSprites.get(def.image);
      const giftComboState = giftComboTracker.getSpotlightState(performance.now());
      const topBoard = SB.assignLeaderboardTitles([...damageMap.values()]).slice(0, 5).map((p) => ({
        rank: p.rank,
        id: p.id,
        name: p.name,
        damage: p.damage,
        honorTitle: p.honorTitle?.label || '',
      }));
      return {
        stage: boss.stage,
        id: def.id,
        name: def.name,
        hp: boss.hp,
        maxHp: boss.maxHp,
        phase: boss.phase,
        phaseTier: boss.phaseTier,
        berserk: boss.berserk,
        animState: boss.animState,
        evo,
        renderedSize: Math.round(boss.renderedSize || 0),
        renderedFeetY: Math.round(boss.renderedFeetY || BOSS_FEET_Y),
        visualScaleMul: Number((boss.visualScaleMul || 0.78).toFixed(3)),
        formStage: evo.formStage || 0,
        formName: evo.formName || 'Nguyên Thể',
        growthPct: evo.growthPct || 100,
        spriteReady: Boolean(sp && sp.ready),
        spriteFrames: sp?.frameCanvases?.length || 0,
        minions: bossMinions.length,
        hazards: hazardZones.length,
        orbitalBeams: orbitalBeams.length,
        shieldHp: boss.shieldHp,
        specialCastActive: performance.now() < boss.specialCastUntil,
        specialCastId: boss.specialCastId,
        activeBolts: screenBolts.length,
        mistLayers: 3,
        giftCardCount: hudEls?.tiers?.size || 0,
        giftCombo: {
          active: giftComboState.active,
          visible: Boolean(hudEls?.giftComboBox?.classList.contains('show')),
          userName: giftComboState.userName || '',
          giftCount: giftComboState.giftCount || 0,
          totalCoins: giftComboState.totalCoins || 0,
          tierTitle: giftComboState.tier?.title || '',
          record: giftComboState.record || null,
        },
        topBoard,
        victoryOpen: Boolean(hudEls?.victory?.classList.contains('show')),
        victoryView: victoryActiveView,
        resultOutcome: boss.resultOutcome,
        timeLeftSec: Math.max(0, Math.ceil((boss.stageDeadlineAt - performance.now()) / 1000)),
      };
    },
  };

  // Tự phục hồi nếu WebSocket 'init' đã chạy xong trước khi theme.js kịp tải xong (race condition)
  if (Live.theme && !hudRoot) {
    const stage = document.getElementById('stage');
    if (stage) {
      stage.querySelectorAll('.kit-hud').forEach((el) => el.remove());
      K.hud.init({ stage, theme: Live.theme });
      if (Live.state) {
        const cnt = K.scene?.peopleCount ? K.scene.peopleCount() : (K.scene?.people?.().length || 0);
        K.hud.state(Live.state, cnt);
      }
    }
    applySettings(Live.settings);
  }
})();
