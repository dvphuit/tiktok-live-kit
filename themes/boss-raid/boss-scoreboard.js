// Bảng quy đổi Quà → Tuyệt chiêu & Tổng kết Top Score sau mỗi ải Boss (module thuần, dùng được cả trình duyệt lẫn Node test)
(function (root) {
  'use strict';

  const DEFAULT_GIFT_META = {
    'rose-blade': {
      order: 1,
      icon: '🌹',
      giftName: 'Hoa Hồng',
      coinTag: '1 XU',
      label: 'Kiếm Hoa Xuyên Phá',
      effect: 'Chí mạng ×1,5',
      accent: 'rose',
    },
    slash: {
      order: 2,
      icon: '⚔️',
      giftName: 'Quà nhỏ',
      coinTag: '1+ XU',
      label: 'Liên Hoàn Trảm',
      effect: 'Kiếm quang · +150/món',
      accent: 'sky',
    },
    thunder: {
      order: 3,
      icon: '⚡',
      giftName: 'Quà vừa',
      coinTag: '10+ XU',
      label: 'Lôi Đình Kích',
      effect: 'Sấm sét · +600/xu',
      accent: 'amber',
    },
    meteor: {
      order: 4,
      icon: '☄️',
      giftName: 'Quà lớn',
      coinTag: '100+ XU',
      label: 'Long Viêm Thiên Thạch',
      effect: 'Mưa lửa · Toàn phòng',
      accent: 'mythic',
    },
  };

  function buildGiftSkillCatalog(actions = []) {
    const list = Array.isArray(actions) ? actions : [];
    const mapped = [];
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a || !a.id) continue;
      const preset = DEFAULT_GIFT_META[a.id];
      if (!a.card && !preset) continue;
      mapped.push({
        id: a.id,
        order: Number.isFinite(a.cardOrder) ? a.cardOrder : (preset ? preset.order : 10 + i),
        icon: a.icon || preset?.icon || '✨',
        giftName: a.giftName || preset?.giftName || 'Quà tặng',
        coinTag: a.card || preset?.coinTag || '1 XU',
        label: a.label || preset?.label || a.id,
        effect: a.effect || preset?.effect || '',
        accent: a.accent || preset?.accent || 'gold',
      });
    }
    mapped.sort((a, b) => a.order - b.order);
    return mapped.slice(0, 4);
  }

  function formatClearDuration(seconds) {
    const sec = Math.max(1, Math.round(Number(seconds) || 0));
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}p ${String(s).padStart(2, '0')}s`;
  }

  function formatTimerMMSS(seconds) {
    const sec = Math.max(0, Math.ceil(Number(seconds) || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function normalizeEntries(entries) {
    if (!Array.isArray(entries)) return [];
    const out = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e) continue;
      const dmg = Math.max(0, Math.round(Number(e.damage) || 0));
      if (dmg <= 0) continue;
      out.push({
        id: String(e.id || e.name || i),
        name: String(e.name || 'Chiến binh'),
        damage: dmg,
        hits: Math.max(0, Math.round(Number(e.hits) || 0)),
        kills: Math.max(0, Math.round(Number(e.kills) || 0)),
        mvps: Math.max(0, Math.round(Number(e.mvps) || 0)),
        giftCoins: Math.max(0, Math.round(Number(e.giftCoins) || 0)),
        clutchDamage: Math.max(0, Math.round(Number(e.clutchDamage) || 0)),
        maxGiftCombo: Math.max(0, Math.round(Number(e.maxGiftCombo) || 0)),
      });
    }
    out.sort((a, b) => b.damage - a.damage || b.kills - a.kills || b.hits - a.hits);
    return out;
  }

  // Hệ thống danh hiệu vinh danh người chơi đứng đầu / đóng góp nổi bật trên bảng xếp hạng
  const HONOR_TITLES = {
    war_god: { id: 'war_god', label: 'Chiến Thần', icon: '⚔️', color: '#fde047' },
    tycoon: { id: 'tycoon', label: 'Đại Gia', icon: '💎', color: '#f472b6' },
    savior: { id: 'savior', label: 'Người Cứu Thế', icon: '🛡️', color: '#38bdf8' },
    general: { id: 'general', label: 'Chiến Tướng', icon: '🔥', color: '#fb923c' },
    champion: { id: 'champion', label: 'Dũng Sĩ', icon: '⚡', color: '#34d399' },
    vanguard: { id: 'vanguard', label: 'Chủ Lực', icon: '✦', color: '#c084fc' },
  };

  function assignLeaderboardTitles(entries = [], opts = {}) {
    const sorted = normalizeEntries(entries);
    if (!sorted.length) return [];

    let totalDamage = 0;
    for (let i = 0; i < sorted.length; i++) totalDamage += sorted[i].damage;
    const denom = Math.max(1, totalDamage);
    const lastHitLower = String(opts.lastHitBy || '').trim().toLowerCase();

    // Tìm người đứng đầu về quà tặng (Đại Gia) và người có pha cứu nguy / kết liễu Boss (Người Cứu Thế)
    let topGifterId = '';
    let topGiftCoins = 0;
    let topSaviorId = '';
    let topSaviorScore = 0;

    for (let i = 0; i < sorted.length; i++) {
      const p = sorted[i];
      if (i > 0) {
        const giftScore = p.giftCoins + (p.maxGiftCombo >= 5 ? p.maxGiftCombo * 5 : 0);
        if ((p.giftCoins >= 10 || p.maxGiftCombo >= 5) && giftScore > topGiftCoins) {
          topGiftCoins = giftScore;
          topGifterId = p.id;
        }
        const isLastHit = Boolean(lastHitLower && p.name.trim().toLowerCase() === lastHitLower);
        const saviorScore = p.kills * 5000 + p.clutchDamage + (isLastHit ? 4000 : 0);
        if (saviorScore > 0 && saviorScore > topSaviorScore) {
          topSaviorScore = saviorScore;
          topSaviorId = p.id;
        }
      }
    }

    return sorted.map((p, idx) => {
      const rank = idx + 1;
      const sharePct = Math.min(100, Math.max(1, Math.round((p.damage / denom) * 100)));
      const isLastHit = Boolean(lastHitLower && p.name.trim().toLowerCase() === lastHitLower);
      let honorTitle = null;

      if (rank === 1) {
        honorTitle = HONOR_TITLES.war_god;
      } else if (p.id === topGifterId || p.giftCoins >= 100 || p.maxGiftCombo >= 10) {
        honorTitle = HONOR_TITLES.tycoon;
      } else if (p.id === topSaviorId || p.kills >= 1 || p.clutchDamage > 0 || isLastHit) {
        honorTitle = HONOR_TITLES.savior;
      } else if (rank === 2) {
        honorTitle = HONOR_TITLES.general;
      } else if (rank === 3) {
        honorTitle = HONOR_TITLES.champion;
      } else if (sharePct >= 12) {
        honorTitle = HONOR_TITLES.vanguard;
      }

      return {
        ...p,
        rank,
        sharePct,
        honorTitle,
      };
    });
  }

  const WIN_PODIUM_TITLES = ['MVP Sát Long', 'Á Quân', 'Hạng Ba'];
  const LOSE_PODIUM_TITLES = ['Chủ Lực Tấn Công', 'Á Quân', 'Hạng Ba'];

  function buildPostGameSummary({
    outcome = 'win',
    roundEntries = [],
    sessionEntries = [],
    lastHitBy = 'Đội Quân Liên Phòng',
    stage = 1,
    bossName = 'Boss',
    bossEvoLabel = '',
    bossMaxHp = 5000,
    bossRemainingHp = 0,
    clearTimeSec = 30,
    timeLimitSec = 180,
    nextStage = 2,
    nextBossName = 'Boss Tiếp Theo',
    nextEvoLabel = '',
  } = {}) {
    const safeOutcome = outcome === 'lose' ? 'lose' : 'win';
    const isLose = safeOutcome === 'lose';
    const safeStage = Math.max(1, Math.floor(Number(stage) || 1));
    const safeMaxHp = Math.max(1, Math.round(Number(bossMaxHp) || 5000));
    const safeRemHp = isLose ? Math.max(1, Math.min(safeMaxHp, Math.round(Number(bossRemainingHp) || 0))) : 0;
    const remainingHpPct = isLose ? Math.min(100, Math.max(1, Math.ceil((safeRemHp / safeMaxHp) * 100))) : 0;

    const roundTitled = assignLeaderboardTitles(roundEntries, { lastHitBy: isLose ? '' : lastHitBy });
    const sessionTitled = assignLeaderboardTitles(sessionEntries.length ? sessionEntries : roundEntries, { lastHitBy: isLose ? '' : lastHitBy });
    const activeRound = roundTitled.length ? roundTitled : sessionTitled;

    let roundTotal = 0;
    for (let i = 0; i < activeRound.length; i++) roundTotal += activeRound[i].damage;
    const denom = Math.max(1, roundTotal, safeMaxHp - safeRemHp);
    const titles = isLose ? LOSE_PODIUM_TITLES : WIN_PODIUM_TITLES;

    const podium = activeRound.slice(0, 3).map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      name: p.name,
      damage: p.damage,
      hits: p.hits,
      giftCoins: p.giftCoins,
      kills: p.kills,
      sharePct: Math.min(100, Math.max(1, Math.round((p.damage / denom) * 100))),
      title: titles[idx] || `Top ${idx + 1}`,
      honorTitle: p.honorTitle,
    }));

    const runnersUp = activeRound.slice(3, 5).map((p, idx) => ({
      rank: idx + 4,
      id: p.id,
      name: p.name,
      damage: p.damage,
      sharePct: Math.min(100, Math.max(1, Math.round((p.damage / denom) * 100))),
      honorTitle: p.honorTitle,
    }));

    const sessionTop = sessionTitled.slice(0, 5).map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      name: p.name,
      damage: p.damage,
      kills: p.kills,
      mvps: p.mvps,
      giftCoins: p.giftCoins,
      honorTitle: p.honorTitle,
    }));

    const bossUpper = String(bossName || 'Boss').toUpperCase();
    const evoSuffix = bossEvoLabel ? ` · ${bossEvoLabel}` : '';

    return {
      outcome: safeOutcome,
      stage: safeStage,
      bossName: String(bossName || 'Boss'),
      bossEvoLabel: String(bossEvoLabel || ''),
      durationMs: 8600,
      flipAtMs: 4400,
      kicker: isLose
        ? `THẤT BẠI · HẾT GIỜ · ẢI ${safeStage}${evoSuffix}`
        : `CHIẾN THẮNG · ẢI ${safeStage}${evoSuffix}`,
      headline: isLose
        ? `${bossUpper} ĐÃ THOÁT THÂN!`
        : `HẠ GỤC ${bossUpper}!`,
      roundTabLabel: isLose ? '⚔️ CHIẾN BINH NỔI BẬT' : '🏆 TOP ẢI VỪA HẠ',
      podium,
      runnersUp,
      sessionTop,
      lastHit: {
        name: String(lastHitBy || 'Đội Quân Liên Phòng'),
        badge: isLose ? 'TÁI ĐẤU' : 'LAST HIT',
        label: isLose
          ? `Boss còn ${remainingHpPct}% máu — Cả phòng đồng lòng phục thù!`
          : `Đòn kết liễu: ${String(lastHitBy || 'Đội Quân Liên Phòng')}`,
      },
      bossHp: {
        max: safeMaxHp,
        remaining: safeRemHp,
        remainingPct: remainingHpPct,
      },
      stats: {
        totalDamage: roundTotal || (isLose ? Math.max(0, safeMaxHp - safeRemHp) : safeMaxHp),
        clearTimeText: isLose ? `Hết ${formatTimerMMSS(timeLimitSec)}` : formatClearDuration(clearTimeSec),
        warriorsCount: activeRound.length,
      },
      nextPreview: {
        actionLabel: isLose ? 'Tái đấu ngay' : 'Boss kế tiếp',
        stage: isLose ? safeStage : Math.max(2, Math.floor(Number(nextStage) || safeStage + 1)),
        bossName: isLose ? String(bossName || 'Boss') : String(nextBossName || 'Boss Kế Tiếp'),
        evoLabel: isLose ? String(bossEvoLabel || '') : String(nextEvoLabel || ''),
      },
    };
  }

  root.BossRaidScoreboard = {
    DEFAULT_GIFT_META,
    HONOR_TITLES,
    buildGiftSkillCatalog,
    assignLeaderboardTitles,
    formatClearDuration,
    formatTimerMMSS,
    buildPostGameSummary,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
