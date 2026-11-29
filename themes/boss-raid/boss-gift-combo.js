// Hệ thống nhận diện & thi đua Combo Quà Liên Tiếp (pure logic — dùng chung cho trình duyệt & unit test Node)
(function (root) {
  const GIFT_COMBO_WINDOW_MS = 10000;
  const MAX_TRACKED_STREAKS = 80;

  // 5 cấp bậc Combo Quà liên tiếp (từ 2 quà trở lên kích hoạt thông báo đặc biệt)
  const GIFT_COMBO_TIERS = [
    {
      rank: 1,
      minCount: 2,
      code: 'streak',
      title: 'LIÊN HOÀN QUÀ',
      badge: 'COMBO QUÀ',
      bonusDmgMult: 1.15,
      color: '#38bdf8',
      rgb: '56, 189, 248',
      durationMs: 4200,
    },
    {
      rank: 2,
      minCount: 5,
      code: 'storm',
      title: 'BÃO QUÀ TẶNG',
      badge: 'SIÊU COMBO',
      bonusDmgMult: 1.3,
      color: '#f59e0b',
      rgb: '245, 158, 11',
      durationMs: 5200,
    },
    {
      rank: 3,
      minCount: 10,
      code: 'tempest',
      title: 'CUỒNG PHONG QUÀ',
      badge: 'BÙNG NỔ',
      bonusDmgMult: 1.5,
      color: '#f97316',
      rgb: '249, 115, 22',
      durationMs: 6000,
    },
    {
      rank: 4,
      minCount: 20,
      code: 'tycoon',
      title: 'ĐẠI GIA BÙNG NỔ',
      badge: 'CỰC PHẨM',
      bonusDmgMult: 1.75,
      color: '#ec4899',
      rgb: '236, 72, 153',
      durationMs: 7000,
    },
    {
      rank: 5,
      minCount: 50,
      code: 'legend',
      title: 'HUYỀN THOẠI LIÊN QUÀ',
      badge: 'HUYỀN THOẠI',
      bonusDmgMult: 2.0,
      color: '#fde047',
      rgb: '253, 224, 71',
      durationMs: 8000,
    },
  ];

  const MILESTONE_COUNTS = new Set([5, 10, 15, 20, 30, 50, 75, 100, 150, 200]);

  function getGiftComboTier(giftCount) {
    const n = Math.max(0, Math.floor(Number(giftCount) || 0));
    let matched = null;
    for (let i = 0; i < GIFT_COMBO_TIERS.length; i++) {
      if (n >= GIFT_COMBO_TIERS[i].minCount) matched = GIFT_COMBO_TIERS[i];
    }
    return matched;
  }

  function cleanName(raw, fallback = 'Chiến binh') {
    const s = String(raw || '').trim();
    return s || fallback;
  }

  function createGiftComboTracker(opts = {}) {
    const windowMs = Math.max(1500, Number(opts.windowMs) || GIFT_COMBO_WINDOW_MS);
    const maxTracked = Math.max(10, Number(opts.maxTracked) || MAX_TRACKED_STREAKS);
    const activeStreaks = new Map(); // userId -> entry
    let record = null; // { userId, userName, giftCount, totalCoins, giftName, achievedAt }
    let lastActiveUserId = '';

    function pruneExpired(nowT) {
      for (const [uid, entry] of activeStreaks) {
        if (nowT > entry.expiresAt) {
          activeStreaks.delete(uid);
        }
      }
      if (activeStreaks.size > maxTracked) {
        const ordered = [...activeStreaks.values()].sort((a, b) => a.lastAt - b.lastAt);
        const dropCount = activeStreaks.size - Math.floor(maxTracked * 0.8);
        for (let i = 0; i < dropCount && i < ordered.length; i++) {
          activeStreaks.delete(ordered[i].userId);
        }
      }
    }

    function getActiveLeaderboard(nowT, limit = 3) {
      pruneExpired(nowT);
      return [...activeStreaks.values()]
        .filter((e) => e.giftCount >= 2)
        .sort((a, b) => b.giftCount - a.giftCount || b.totalCoins - a.totalCoins || b.lastAt - a.lastAt)
        .slice(0, limit)
        .map((e) => ({
          userId: e.userId,
          userName: e.userName,
          giftCount: e.giftCount,
          totalCoins: e.totalCoins,
          giftName: e.lastGiftName,
        }));
    }

    function recordGift(input = {}, nowT = Date.now()) {
      const ts = Number.isFinite(Number(nowT)) ? Number(nowT) : Date.now();
      pruneExpired(ts);

      const userName = cleanName(input.userName || input.user?.name, 'Chiến binh');
      const userId = String(input.userId || input.user?.id || userName).trim() || userName;
      const count = Math.max(1, Math.floor(Number(input.count) || 1));
      const coins = Math.max(1, Math.floor(Number(input.totalCoins ?? input.coins) || count));
      const giftName = cleanName(input.giftName || input.gift?.name, 'Quà tặng');
      const action = String(input.action || '').trim();

      const existing = activeStreaks.get(userId);
      let entry;
      if (existing && ts <= existing.expiresAt) {
        entry = existing;
        entry.userName = userName;
        entry.giftCount += count;
        entry.sendWaves += 1;
        entry.totalCoins += coins;
        entry.lastGiftName = giftName;
        entry.lastAction = action || entry.lastAction;
        entry.lastAt = ts;
        entry.expiresAt = ts + windowMs;
      } else {
        entry = {
          userId,
          userName,
          giftCount: count,
          sendWaves: 1,
          totalCoins: coins,
          lastGiftName: giftName,
          lastAction: action,
          startedAt: ts,
          lastAt: ts,
          expiresAt: ts + windowMs,
          tierRank: 0,
        };
        activeStreaks.set(userId, entry);
      }

      const prevTierRank = entry.tierRank;
      const tier = getGiftComboTier(entry.giftCount);
      const nextTierRank = tier ? tier.rank : 0;
      const tierUp = nextTierRank > prevTierRank;
      entry.tierRank = nextTierRank;
      lastActiveUserId = userId;

      const shouldAnnounce = Boolean(tier && entry.giftCount >= 2);
      const prevRecord = record ? { ...record } : null;
      let isNewKing = false;
      let recordExtended = false;

      if (shouldAnnounce) {
        if (!record) {
          record = {
            userId,
            userName,
            giftCount: entry.giftCount,
            totalCoins: entry.totalCoins,
            giftName,
            achievedAt: ts,
          };
          recordExtended = entry.giftCount >= 5;
        } else if (entry.giftCount > record.giftCount || (entry.giftCount === record.giftCount && entry.totalCoins > record.totalCoins && record.userId !== userId)) {
          isNewKing = record.userId !== userId;
          recordExtended = record.userId === userId;
          record = {
            userId,
            userName,
            giftCount: entry.giftCount,
            totalCoins: entry.totalCoins,
            giftName,
            achievedAt: ts,
          };
        } else if (record.userId === userId && entry.giftCount >= record.giftCount) {
          record.userName = userName;
          record.totalCoins = Math.max(record.totalCoins, entry.totalCoins);
          record.giftName = giftName;
        }
      }

      const activeRivals = getActiveLeaderboard(ts, 3);
      const otherActive = activeRivals.find((r) => r.userId !== userId) || null;

      let rivalry = {
        kind: 'BUILDING',
        headline: '',
        leaderName: record ? record.userName : userName,
        leaderCount: record ? record.giftCount : entry.giftCount,
        gap: 0,
        rivalName: otherActive ? otherActive.userName : '',
        rivalCount: otherActive ? otherActive.giftCount : 0,
      };

      const shortName = (name, maxLen = 16) => {
        const s = cleanName(name);
        return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
      };

      if (shouldAnnounce) {
        if (isNewKing && prevRecord) {
          rivalry = {
            kind: 'NEW_KING',
            headline: `👑 SOÁN NGÔI! Vượt ${shortName(prevRecord.userName)} (×${prevRecord.giftCount}) dẫn đầu!`,
            leaderName: userName,
            leaderCount: entry.giftCount,
            gap: 0,
            rivalName: prevRecord.userName,
            rivalCount: prevRecord.giftCount,
          };
        } else if (record && record.userId !== userId) {
          const gap = Math.max(1, record.giftCount - entry.giftCount + 1);
          rivalry = {
            kind: 'HEAD_TO_HEAD',
            headline: `⚔️ Kém ${shortName(record.userName)} (×${record.giftCount}) ${gap} quà · Bám đuổi!`,
            leaderName: record.userName,
            leaderCount: record.giftCount,
            gap,
            rivalName: record.userName,
            rivalCount: record.giftCount,
          };
        } else if (otherActive) {
          const lead = Math.max(0, entry.giftCount - otherActive.giftCount);
          rivalry = {
            kind: 'DEFENDING_LEAD',
            headline: lead > 0
              ? `👑 Dẫn đầu · Hơn ${shortName(otherActive.userName)} (×${otherActive.giftCount}) ${lead} quà`
              : `⚔️ Song mã ngang tài cùng ${shortName(otherActive.userName)} (×${otherActive.giftCount})!`,
            leaderName: userName,
            leaderCount: entry.giftCount,
            gap: 0,
            rivalName: otherActive.userName,
            rivalCount: otherActive.giftCount,
          };
        } else if (recordExtended && entry.giftCount >= 5) {
          rivalry = {
            kind: 'RECORD_EXTENDED',
            headline: `🔥 Kỷ lục mới ×${entry.giftCount} · Ai dám phá chuỗi?`,
            leaderName: userName,
            leaderCount: entry.giftCount,
            gap: 0,
            rivalName: '',
            rivalCount: 0,
          };
        } else {
          rivalry = {
            kind: 'LEADING',
            headline: `🔥 Chuỗi ×${entry.giftCount} · Ai gửi quà phá kỷ lục?`,
            leaderName: userName,
            leaderCount: entry.giftCount,
            gap: 0,
            rivalName: '',
            rivalCount: 0,
          };
        }
      }

      const isMilestone = shouldAnnounce && (
        tierUp
        || isNewKing
        || MILESTONE_COUNTS.has(entry.giftCount)
      );

      return {
        shouldAnnounce,
        isMilestone,
        tierUp,
        prevTierRank,
        isNewKing,
        bonusDmgMult: tier ? tier.bonusDmgMult : 1,
        tier,
        streak: {
          userId: entry.userId,
          userName: entry.userName,
          giftCount: entry.giftCount,
          sendWaves: entry.sendWaves,
          totalCoins: entry.totalCoins,
          lastGiftName: entry.lastGiftName,
          lastAction: entry.lastAction,
          expiresAt: entry.expiresAt,
          windowMs,
        },
        record: record ? { ...record } : null,
        rivalry,
        activeRivals,
      };
    }

    function getSpotlightState(nowT = Date.now()) {
      const ts = Number.isFinite(Number(nowT)) ? Number(nowT) : Date.now();
      pruneExpired(ts);
      const entry = lastActiveUserId ? activeStreaks.get(lastActiveUserId) : null;
      if (!entry || entry.giftCount < 2) {
        return {
          active: false,
          remainingMs: 0,
          remainingRatio: 0,
          record: record ? { ...record } : null,
          activeCount: activeStreaks.size,
        };
      }
      const remainingMs = Math.max(0, entry.expiresAt - ts);
      return {
        active: remainingMs > 0,
        remainingMs,
        remainingRatio: Math.max(0, Math.min(1, remainingMs / windowMs)),
        userId: entry.userId,
        userName: entry.userName,
        giftCount: entry.giftCount,
        totalCoins: entry.totalCoins,
        tier: getGiftComboTier(entry.giftCount),
        record: record ? { ...record } : null,
        activeCount: activeStreaks.size,
      };
    }

    function reset() {
      activeStreaks.clear();
      record = null;
      lastActiveUserId = '';
    }

    return {
      recordGift,
      getSpotlightState,
      getActiveLeaderboard,
      getRecord: () => (record ? { ...record } : null),
      getActiveCount: () => activeStreaks.size,
      reset,
    };
  }

  root.BossRaidGiftCombo = {
    GIFT_COMBO_WINDOW_MS,
    GIFT_COMBO_TIERS,
    getGiftComboTier,
    createGiftComboTracker,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
