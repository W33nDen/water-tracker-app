const { toZonedTime, fromZonedTime } = require('date-fns-tz');
const prisma = require('../config/prisma');
const HttpError = require('../helpers/HttpError');

/**
 * Returns the UTC start and end of "today" in the given IANA timezone.
 * Interval is half-open: [startOfDay, startOfNextDay)
 *
 * @param {string} tz - IANA timezone string e.g. "Europe/Kyiv"
 * @param {Date} [referenceDate=new Date()] - reference point in time (defaults to now)
 * @returns {{ start: Date, end: Date }}
 */
function getTodayUTCBounds(tz, referenceDate = new Date()) {
  const safeZone = tz || 'UTC';
  // Current moment in the requested timezone
  const zonedNow = toZonedTime(referenceDate, safeZone);

  // Build start of local day (00:00:00.000)
  const localStart = new Date(
    zonedNow.getFullYear(),
    zonedNow.getMonth(),
    zonedNow.getDate(),
    0, 0, 0, 0
  );
  // Build start of next local day (00:00:00.000)
  const localEnd = new Date(
    zonedNow.getFullYear(),
    zonedNow.getMonth(),
    zonedNow.getDate() + 1,
    0, 0, 0, 0
  );

  const start = fromZonedTime(localStart, safeZone);
  const end   = fromZonedTime(localEnd,   safeZone);

  return { start, end };
}

/**
 * Creates a new water record for the given user.
 *
 * @param {string} userId
 * @param {{ volume: number, time: string }} data
 * @returns {Promise<{ id: string, volume: number, time: Date }>}
 */
const createWater = async (userId, { volume, time }) => {
  return prisma.waterRecord.create({
    data: {
      userId,
      volume,
      time: new Date(time),
    },
    select: { id: true, volume: true, time: true },
  });
};

/**
 * Updates an existing water record (must belong to the given user).
 *
 * @param {string} userId
 * @param {string} recordId
 * @param {{ volume?: number, time?: string }} data
 * @returns {Promise<{ id: string, volume: number, time: Date }>}
 */
const updateWater = async (userId, recordId, data) => {
  const record = await prisma.waterRecord.findUnique({
    where: { id: recordId },
    select: { id: true, userId: true },
  });

  if (!record || record.userId !== userId) {
    throw HttpError(404, 'Water record not found');
  }

  const updateData = {};
  if (data.volume !== undefined) updateData.volume = data.volume;
  if (data.time   !== undefined) updateData.time   = new Date(data.time);

  return prisma.waterRecord.update({
    where: { id: recordId },
    data: updateData,
    select: { id: true, volume: true, time: true },
  });
};

/**
 * Deletes a water record (must belong to the given user).
 *
 * @param {string} userId
 * @param {string} recordId
 * @returns {Promise<void>}
 */
const deleteWater = async (userId, recordId) => {
  const record = await prisma.waterRecord.findUnique({
    where: { id: recordId },
    select: { id: true, userId: true },
  });

  if (!record || record.userId !== userId) {
    throw HttpError(404, 'Water record not found');
  }

  await prisma.waterRecord.delete({ where: { id: recordId } });
};

/**
 * Returns today's water records + percentage of daily norm achieved.
 *
 * @param {string} userId
 * @param {string} tz  - IANA timezone (e.g. "Europe/Kyiv")
 * @returns {Promise<{ records: Array<{id,volume,time}>, percentage: number }>}
 */
const getTodayWater = async (userId, tz) => {
  const { start, end } = getTodayUTCBounds(tz);

  const [records, user] = await Promise.all([
    prisma.waterRecord.findMany({
      where: {
        userId,
        time: { gte: start, lt: end },
      },
      select: { id: true, volume: true, time: true },
      orderBy: { time: 'asc' },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { dailyNorma: true },
    }),
  ]);

  const dailyNorma = user?.dailyNorma > 0 ? user.dailyNorma : 2000;
  const totalVolume = records.reduce((sum, r) => sum + r.volume, 0);
  // Raw percentage (not capped). Open question: cap at 100%? — see report.
  const percentage = Math.round((totalVolume / dailyNorma) * 100);

  return { records, percentage };
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/**
 * Returns the UTC half-open interval [start, end) for the given month in `tz`.
 *
 * @param {number} year - 4-digit year
 * @param {number} month - 1-based month (1..12)
 * @param {string} tz - IANA timezone
 * @returns {{ start: Date, end: Date }}
 */
function getMonthUTCBounds(year, month, tz) {
  const safeZone = tz || 'UTC';
  const localStart = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const localEnd = new Date(year, month, 1, 0, 0, 0, 0);
  return {
    start: fromZonedTime(localStart, safeZone),
    end: fromZonedTime(localEnd, safeZone),
  };
}

/**
 * Formats dailyNorma (ml) into liters without trailing zeros (e.g. "2 L", "1.8 L", "1.25 L").
 *
 * @param {number} dailyNormaMl
 * @returns {string}
 */
function formatDailyNormaLiters(dailyNormaMl) {
  const liters = Number((dailyNormaMl / 1000).toFixed(2));
  return `${liters} L`;
}

/**
 * Pure function that builds monthly water statistics for every day of the month.
 * Extracted for unit testing without database access.
 *
 * @param {Array<{ volume: number, time: Date | string }>} records
 * @param {number} dailyNorma - user's daily norm in ml (falls back to 2000 if <= 0)
 * @param {number} year - 4-digit year
 * @param {number} month - 1-based month (1..12)
 * @param {string} [tz='UTC'] - IANA timezone
 * @returns {Array<{ date: string, dailyNorma: string, percentage: string, servings: number }>}
 */
function buildMonthStats(records, dailyNorma, year, month, tz = 'UTC') {
  const safeZone = tz || 'UTC';
  const norma = dailyNorma > 0 ? dailyNorma : 2000;
  const formattedNorma = formatDailyNormaLiters(norma);
  const monthName = MONTH_NAMES[month - 1];
  const daysInMonth = new Date(year, month, 0).getDate();

  const byDay = new Map();
  for (const record of records) {
    const zoned = toZonedTime(new Date(record.time), safeZone);
    if (zoned.getFullYear() === year && zoned.getMonth() === month - 1) {
      const day = zoned.getDate();
      const prev = byDay.get(day) || { totalVolume: 0, servings: 0 };
      prev.totalVolume += record.volume;
      prev.servings += 1;
      byDay.set(day, prev);
    }
  }

  const result = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const stats = byDay.get(day);
    const totalVolume = stats ? stats.totalVolume : 0;
    const servings = stats ? stats.servings : 0;
    const percentage = `${Math.round((totalVolume / norma) * 100)}%`;

    result.push({
      date: `${day}, ${monthName}`,
      dailyNorma: formattedNorma,
      percentage,
      servings,
    });
  }

  return result;
}

/**
 * Returns daily water statistics for every day of the requested month.
 *
 * @param {string} userId
 * @param {string} [monthStr] - "YYYY-MM", defaults to current month in `tz`
 * @param {string} [tz='UTC'] - IANA timezone
 * @returns {Promise<Array<{ date: string, dailyNorma: string, percentage: string, servings: number }>>}
 */
const getMonthWater = async (userId, monthStr, tz = 'UTC') => {
  const safeZone = tz || 'UTC';
  let year;
  let month;

  if (monthStr) {
    const [y, m] = monthStr.split('-').map(Number);
    year = y;
    month = m;
  } else {
    const zonedNow = toZonedTime(new Date(), safeZone);
    year = zonedNow.getFullYear();
    month = zonedNow.getMonth() + 1;
  }

  const { start, end } = getMonthUTCBounds(year, month, safeZone);

  const [records, user] = await Promise.all([
    prisma.waterRecord.findMany({
      where: {
        userId,
        time: { gte: start, lt: end },
      },
      select: { volume: true, time: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { dailyNorma: true },
    }),
  ]);

  const dailyNorma = user?.dailyNorma > 0 ? user.dailyNorma : 2000;
  return buildMonthStats(records, dailyNorma, year, month, safeZone);
};

module.exports = {
  createWater,
  updateWater,
  deleteWater,
  getTodayWater,
  getTodayUTCBounds,
  getMonthWater,
  getMonthUTCBounds,
  buildMonthStats,
};
