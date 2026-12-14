import cron from 'node-cron';
import Monitor from '../models/Monitor.js';
import CheckResult from '../models/CheckResult.js';
import Incident from '../models/Incident.js';
import { checkUrl } from '../services/monitorService.js';

const jobs = new Map(); // monitorId -> cron task
const inFlight = new Set(); // monitorIds currently being checked (overlap guard)

const intervalToCron = (intervalMs) => {
  const minutes = Math.max(1, Math.round(intervalMs / 60000));
  if (minutes === 1) return '* * * * *';
  return `*/${Math.min(minutes, 59)} * * * *`;
};

const computeUptime = async (monitorId) => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [total, up] = await Promise.all([
    CheckResult.countDocuments({ monitor: monitorId, checkedAt: { $gte: since } }),
    CheckResult.countDocuments({ monitor: monitorId, status: 'UP', checkedAt: { $gte: since } }),
  ]);
  return total === 0 ? null : Math.round((up / total) * 10000) / 100;
};

/**
 * Run one check for a monitor: record result, update monitor state,
 * auto-create / auto-resolve incidents, and roll up 30-day uptime.
 */
export const runCheckForMonitor = async (monitor) => {
  const monitorId = monitor._id.toString();
  if (inFlight.has(monitorId)) return null; // avoid overlapping runs
  inFlight.add(monitorId);

  try {
    const result = await checkUrl(monitor.url);
    const checkedAt = new Date();

    await CheckResult.create({
      monitor: monitor._id,
      status: result.status,
      httpStatus: result.httpStatus,
      responseTimeMs: result.responseTimeMs,
      error: result.error,
      checkedAt,
    });

    const wasDown = monitor.status === 'DOWN';
    monitor.status = result.status;
    monitor.lastCheckedAt = checkedAt;
    monitor.lastResponseTimeMs = result.responseTimeMs;
    monitor.lastHttpStatus = result.httpStatus;
    monitor.uptime30d = await computeUptime(monitor._id);
    await monitor.save();

    if (result.status === 'DOWN' && !wasDown) {
      // Transition UP -> DOWN (or UNKNOWN -> DOWN): open an incident if none active.
      const active = await Incident.findOne({
        monitor: monitor._id,
        status: { $ne: 'Resolved' },
      });
      if (!active) {
        await Incident.create({
          monitor: monitor._id,
          title: `${monitor.name} is down`,
          description: `Automated check detected downtime for ${monitor.url}. ${result.error || ''}`.trim(),
          severity: 'High',
          status: 'Open',
          source: 'auto',
        });
      }
    } else if (result.status === 'UP' && wasDown) {
      // Recovery: resolve the open auto incident for this monitor.
      await Incident.updateMany(
        { monitor: monitor._id, source: 'auto', status: { $ne: 'Resolved' } },
        {
          status: 'Resolved',
          resolvedAt: checkedAt,
          resolution: 'Service recovered automatically after a successful check.',
        }
      );
    }

    return result;
  } finally {
    inFlight.delete(monitorId);
  }
};

const scheduleMonitor = (monitor) => {
  const id = monitor._id.toString();
  stopJob(id);
  if (!monitor.active) return;

  const expression = intervalToCron(monitor.intervalMs);
  const task = cron.schedule(expression, async () => {
    try {
      const fresh = await Monitor.findById(id);
      if (fresh && fresh.active) await runCheckForMonitor(fresh);
    } catch (error) {
      console.error(`Monitoring check failed for ${monitor.url}:`, error.message);
    }
  });
  jobs.set(id, task);
};

const stopJob = (monitorId) => {
  const task = jobs.get(monitorId);
  if (task) {
    task.stop();
    jobs.delete(monitorId);
  }
};

/**
 * Start one cron job per active monitor. Called from server.js after DB connect.
 */
export const startMonitoringJobs = async () => {
  const monitors = await Monitor.find({ active: true });
  monitors.forEach((monitor) => scheduleMonitor(monitor));
  console.log(`Monitoring scheduler started for ${monitors.length} active monitor(s).`);
};

/**
 * React to monitor CRUD so the scheduler stays in sync with the DB.
 * Call after create / update / delete / activate / deactivate.
 */
export const syncMonitorJob = async (monitorId) => {
  const monitor = await Monitor.findById(monitorId);
  if (!monitor) {
    stopJob(monitorId.toString());
    return;
  }
  scheduleMonitor(monitor);
};

export const stopMonitoringJobs = () => {
  jobs.forEach((task) => task.stop());
  jobs.clear();
};
