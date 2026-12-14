import Monitor from '../models/Monitor.js';
import CheckResult from '../models/CheckResult.js';
import Incident from '../models/Incident.js';

/**
 * Analytics endpoints — every number below is computed live from MongoDB
 * (Monitor, CheckResult and Incident collections). Nothing is hardcoded.
 * Query param: ?days=7|30|90 (default 30, clamped to 1..365).
 */

const clampDays = (raw) => {
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return 30;
  return Math.min(365, Math.max(1, n));
};

const sinceDate = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

const utcDayMs = 24 * 60 * 60 * 1000;

const round2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

/** Monitor visibility scope: admins see all, technical users only their own. */
const monitorScope = (user) => (user.role === 'admin' ? {} : { createdBy: user._id });

/** Incident visibility scope: admins see all, technical users only assigned ones. */
const incidentScope = (user) =>
  user.role === 'admin' ? {} : { assignedTo: user._id };

const CHECK_FIELDS = 'monitor status httpStatus responseTimeMs error checkedAt';

const last14UtcDates = () => {
  const end = new Date();
  end.setUTCHours(24, 0, 0, 0);
  const start = new Date(end.getTime() - 14 * utcDayMs);
  const dates = Array.from({ length: 14 }, (_, index) =>
    new Date(start.getTime() + index * utcDayMs).toISOString().slice(0, 10)
  );
  return { start, end, dates };
};

const aggregateDailyCharts = async (monitorIds, scopedIncidents) => {
  const { start, end, dates } = last14UtcDates();
  const [checkRows, incidentRows] = await Promise.all([
    CheckResult.aggregate([
      { $match: { monitor: { $in: monitorIds }, checkedAt: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$checkedAt', timezone: 'UTC' },
          },
          checks: { $sum: 1 },
          responseCount: {
            $sum: { $cond: [{ $ne: ['$responseTimeMs', null] }, 1, 0] },
          },
          avgResponseTimeMs: { $avg: '$responseTimeMs' },
        },
      },
    ]),
    Incident.aggregate([
      { $match: { ...scopedIncidents, openedAt: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$openedAt', timezone: 'UTC' },
          },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);
  const checksByDate = new Map(checkRows.map((row) => [row._id, row]));
  const incidentsByDate = new Map(incidentRows.map((row) => [row._id, row.count]));

  return {
    responseTimeByDay: dates.map((date) => {
      const row = checksByDate.get(date);
      return {
        date,
        checks: row?.checks ?? 0,
        responseCount: row?.responseCount ?? 0,
        avgResponseTimeMs:
          row?.avgResponseTimeMs == null ? null : Math.round(row.avgResponseTimeMs),
      };
    }),
    incidentsOpenedByDay: dates.map((date) => ({
      date,
      count: incidentsByDate.get(date) ?? 0,
    })),
  };
};

/**
 * Aggregate check totals for a set of monitors over a window.
 * Returns nulls (not fake zeroes) when there is no data.
 */
const aggregateChecks = async (monitorIds, since) => {
  const [rows] = await CheckResult.aggregate([
    {
      $match: {
        monitor: { $in: monitorIds },
        checkedAt: { $gte: since },
      },
    },
    {
      $group: {
        _id: null,
        totalChecks: { $sum: 1 },
        upChecks: {
          $sum: { $cond: [{ $eq: ['$status', 'UP'] }, 1, 0] },
        },
        responseCount: {
          $sum: { $cond: [{ $ne: ['$responseTimeMs', null] }, 1, 0] },
        },
        avgResponseTimeMs: { $avg: '$responseTimeMs' },
      },
    },
  ]);

  if (!rows) {
    return {
      totalChecks: 0,
      upChecks: 0,
      downChecks: 0,
      responseCount: 0,
      avgResponseTimeMs: null,
      uptimePercent: null,
    };
  }

  return {
    totalChecks: rows.totalChecks,
    upChecks: rows.upChecks,
    downChecks: rows.totalChecks - rows.upChecks,
    responseCount: rows.responseCount,
    avgResponseTimeMs: rows.avgResponseTimeMs == null ? null : Math.round(rows.avgResponseTimeMs),
    uptimePercent:
      rows.totalChecks === 0 ? null : round2((rows.upChecks / rows.totalChecks) * 100),
  };
};

/**
 * Per-day check buckets (ascending by date) for trend charts.
 */
const dailyBuckets = async (monitorId, since) => {
  const rows = await CheckResult.aggregate([
    { $match: { monitor: monitorId, checkedAt: { $gte: since } } },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$checkedAt' } },
        checks: { $sum: 1 },
        upChecks: { $sum: { $cond: [{ $eq: ['$status', 'UP'] }, 1, 0] } },
        responseCount: {
          $sum: { $cond: [{ $ne: ['$responseTimeMs', null] }, 1, 0] },
        },
        avgResponseTimeMs: { $avg: '$responseTimeMs' },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  return rows.map((r) => ({
    date: r._id,
    checks: r.checks,
    upChecks: r.upChecks,
    responseCount: r.responseCount,
    avgResponseTimeMs: r.avgResponseTimeMs == null ? null : Math.round(r.avgResponseTimeMs),
    uptimePercent: r.checks === 0 ? null : round2((r.upChecks / r.checks) * 100),
  }));
};

/**
 * GET /api/analytics/dashboard?days=30 — services, summary stats, recent incidents.
 */
export const getDashboardAnalytics = async (req, res, next) => {
  try {
    const days = clampDays(req.query.days);
    const since = sinceDate(days);

    const services = await Monitor.find(monitorScope(req.user))
      .select(
        'name url status active intervalMs lastCheckedAt lastResponseTimeMs lastHttpStatus uptime30d createdAt updatedAt'
      )
      .sort({ name: 1 });

    const monitorIds = services.map((s) => s._id);
    const checks = await aggregateChecks(monitorIds, since);

    const scopedIncidents = incidentScope(req.user);
    const [activeIncidents, incidentsInRange, dailyCharts] = await Promise.all([
      Incident.countDocuments({ ...scopedIncidents, status: { $ne: 'Resolved' } }),
      Incident.countDocuments({ ...scopedIncidents, openedAt: { $gte: since } }),
      aggregateDailyCharts(monitorIds, scopedIncidents),
    ]);

    const recentIncidents = await Incident.find({
      ...scopedIncidents,
      openedAt: { $gte: since },
    })
      .populate('monitor', 'name url status')
      .populate('assignedTo', 'name email role')
      .sort({ openedAt: -1 })
      .limit(10);

    res.status(200).json({
      success: true,
      data: {
        rangeDays: days,
        summary: {
          totalServices: services.length,
          operationalServices: services.filter((s) => s.status === 'UP').length,
          downServices: services.filter((s) => s.status === 'DOWN').length,
          unknownServices: services.filter((s) => s.status === 'UNKNOWN').length,
          activeIncidents,
          incidentsInRange,
          totalChecks: checks.totalChecks,
          avgResponseTimeMs: checks.avgResponseTimeMs,
          overallUptimePercent: checks.uptimePercent,
        },
        services,
        recentIncidents,
        ...dailyCharts,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/analytics/services/:id?days=30 — per-service uptime, trends, incidents.
 */
export const getServiceAnalytics = async (req, res, next) => {
  try {
    const days = clampDays(req.query.days);
    const since = sinceDate(days);

    const monitor = await Monitor.findById(req.params.id);
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Service not found.' });
    }

    if (
      req.user.role !== 'admin' &&
      monitor.createdBy.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    const [checksAgg, daily, checks, incidents] = await Promise.all([
      aggregateChecks([monitor._id], since),
      dailyBuckets(monitor._id, since),
      CheckResult.find({ monitor: monitor._id, checkedAt: { $gte: since } })
        .select(CHECK_FIELDS)
        .sort({ checkedAt: -1 })
        .limit(500),
      Incident.find({
        monitor: monitor._id,
        openedAt: { $gte: since },
        ...incidentScope(req.user),
      })
        .populate('assignedTo', 'name email role')
        .sort({ openedAt: -1 })
        .limit(50),
    ]);

    res.status(200).json({
      success: true,
      data: {
        monitor,
        rangeDays: days,
        totalChecks: checksAgg.totalChecks,
        upChecks: checksAgg.upChecks,
        downChecks: checksAgg.downChecks,
        responseCount: checksAgg.responseCount,
        uptimePercent: checksAgg.uptimePercent,
        avgResponseTimeMs: checksAgg.avgResponseTimeMs,
        checks,
        daily,
        incidents,
      },
    });
  } catch (error) {
    next(error);
  }
};
