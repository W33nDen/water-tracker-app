const { buildMonthStats, getMonthUTCBounds } = require('../src/services/waterService');

describe('buildMonthStats (pure unit tests)', () => {
  test('returns all days of April with 0% and 0 servings when records are empty', () => {
    const res = buildMonthStats([], 2000, 2026, 4, 'UTC');
    expect(res).toHaveLength(30);
    expect(res[0]).toEqual({
      date: '1, April',
      dailyNorma: '2 L',
      percentage: '0%',
      servings: 0,
    });
    expect(res[29]).toEqual({
      date: '30, April',
      dailyNorma: '2 L',
      percentage: '0%',
      servings: 0,
    });
  });

  test('formats dailyNorma without trailing zeros and allows percentage > 100%', () => {
    const records = [
      { volume: 1000, time: '2026-04-05T10:00:00.000Z' },
      { volume: 1250, time: '2026-04-05T14:00:00.000Z' },
    ];
    const res = buildMonthStats(records, 1800, 2026, 4, 'UTC');
    expect(res[4]).toEqual({
      date: '5, April',
      dailyNorma: '1.8 L',
      percentage: '125%',
      servings: 2,
    });
  });

  test('handles February in leap year (2024 -> 29 days) and non-leap year (2026 -> 28 days)', () => {
    expect(buildMonthStats([], 2000, 2024, 2, 'UTC')).toHaveLength(29);
    expect(buildMonthStats([], 2000, 2026, 2, 'UTC')).toHaveLength(28);
  });

  test('groups month boundary records accurately by target timezone (Europe/Kyiv +03:00 in April)', () => {
    // 2026-03-31T21:30:00Z is 2026-04-01 00:30 in Europe/Kyiv (belongs to April 1)
    // 2026-04-30T20:30:00Z is 2026-04-30 23:30 in Europe/Kyiv (belongs to April 30)
    // 2026-04-30T21:30:00Z is 2026-05-01 00:30 in Europe/Kyiv (belongs to May, ignored for April)
    const records = [
      { volume: 300, time: '2026-03-31T21:30:00.000Z' },
      { volume: 600, time: '2026-04-30T20:30:00.000Z' },
      { volume: 500, time: '2026-04-30T21:30:00.000Z' },
    ];
    const res = buildMonthStats(records, 1500, 2026, 4, 'Europe/Kyiv');
    expect(res[0]).toEqual({
      date: '1, April',
      dailyNorma: '1.5 L',
      percentage: '20%',
      servings: 1,
    });
    expect(res[29]).toEqual({
      date: '30, April',
      dailyNorma: '1.5 L',
      percentage: '40%',
      servings: 1,
    });
  });

  test('getMonthUTCBounds returns half-open UTC interval for timezone', () => {
    const { start, end } = getMonthUTCBounds(2026, 4, 'Europe/Kyiv');
    // April 1 00:00 EEST (UTC+3) = March 31 21:00 UTC
    expect(start.toISOString()).toBe('2026-03-31T21:00:00.000Z');
    // May 1 00:00 EEST (UTC+3) = April 30 21:00 UTC
    expect(end.toISOString()).toBe('2026-04-30T21:00:00.000Z');
  });
});
