import Monitor from '../models/Monitor.js';
import CheckResult from '../models/CheckResult.js';
import { validateMonitorUrl } from '../utils/urlValidation.js';
import { runCheckForMonitor, syncMonitorJob } from '../jobs/monitoringJob.js';
import { config } from '../config/env.js';

/**
 * GET /api/monitors — list monitors.
 * Admins see all; technical users see monitors they created (plus all if admin).
 * Query: ?status=UP|DOWN|UNKNOWN&active=true|false&search=
 */
export const getMonitors = async (req, res, next) => {
  try {
    const filter = {};
    if (req.user.role !== 'admin') filter.createdBy = req.user._id;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.active !== undefined) filter.active = req.query.active === 'true';
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { url: { $regex: req.query.search, $options: 'i' } },
      ];
    }

    const monitors = await Monitor.find(filter)
      .populate('createdBy', 'name email role')
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, count: monitors.length, monitors });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/monitors/:id — one monitor with recent check history.
 * Query: ?historyLimit=50 (default 50)
 */
export const getMonitor = async (req, res, next) => {
  try {
    const monitor = await Monitor.findById(req.params.id).populate('createdBy', 'name email role');
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Monitor not found.' });
    }
    if (req.user.role !== 'admin' && monitor.createdBy._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    const limit = Math.min(parseInt(req.query.historyLimit, 10) || 50, 500);
    const history = await CheckResult.find({ monitor: monitor._id })
      .sort({ checkedAt: -1 })
      .limit(limit);

    res.status(200).json({ success: true, monitor, history });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/monitors — create monitor (admin only)
 * Body: { name, url, intervalMs?, active? }
 */
export const createMonitor = async (req, res, next) => {
  try {
    const { name, url, intervalMs, active } = req.body;

    const validation = validateMonitorUrl(url);
    if (!validation.ok) {
      return res.status(400).json({ success: false, message: validation.error });
    }

    const monitor = await Monitor.create({
      name,
      url: validation.url,
      intervalMs: intervalMs ?? parseInt(config.monitoring.defaultIntervalMs, 10),
      active: active !== undefined ? active : true,
      createdBy: req.user._id,
    });

    await syncMonitorJob(monitor._id);

    res.status(201).json({ success: true, monitor });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/monitors/:id — update monitor (admin only)
 * Body: { name?, url?, intervalMs?, active? }
 */
export const updateMonitor = async (req, res, next) => {
  try {
    const updates = {};
    const allowed = ['name', 'url', 'intervalMs', 'active'];
    for (const field of allowed) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }

    if (updates.url) {
      const validation = validateMonitorUrl(updates.url);
      if (!validation.ok) {
        return res.status(400).json({ success: false, message: validation.error });
      }
      updates.url = validation.url;
    }
    if (updates.intervalMs !== undefined) {
      updates.intervalMs = Number(updates.intervalMs);
    }

    const monitor = await Monitor.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Monitor not found.' });
    }

    await syncMonitorJob(monitor._id);

    res.status(200).json({ success: true, monitor });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/monitors/:id — delete monitor + its history (admin only)
 */
export const deleteMonitor = async (req, res, next) => {
  try {
    const monitor = await Monitor.findById(req.params.id);
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Monitor not found.' });
    }

    await CheckResult.deleteMany({ monitor: monitor._id });
    await monitor.deleteOne();
    await syncMonitorJob(monitor._id);

    res.status(200).json({ success: true, message: 'Monitor deleted.' });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/monitors/:id/check — run an immediate check (admin only)
 */
export const checkMonitorNow = async (req, res, next) => {
  try {
    const monitor = await Monitor.findById(req.params.id);
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Monitor not found.' });
    }

    const result = await runCheckForMonitor(monitor);
    const updated = await Monitor.findById(monitor._id);

    res.status(200).json({ success: true, result, monitor: updated });
  } catch (error) {
    next(error);
  }
};
