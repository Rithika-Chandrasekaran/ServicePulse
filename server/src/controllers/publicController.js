import Monitor from '../models/Monitor.js';
import Incident from '../models/Incident.js';

/**
 * Public (unauthenticated) endpoints for the status page.
 * Only the minimal display fields are exposed — never emails, creators or notes.
 */

/**
 * GET /api/public/status — monitored services, ongoing incidents, recent updates.
 */
export const getPublicStatus = async (req, res, next) => {
  try {
    const [services, activeIncidents, recentIncidents] = await Promise.all([
      Monitor.find({ active: true })
        .select('name url status lastCheckedAt lastResponseTimeMs lastHttpStatus uptime30d')
        .sort({ name: 1 }),
      Incident.find({ status: { $ne: 'Resolved' } })
        .populate('monitor', 'name url status')
        .select('title description severity status source openedAt monitor')
        .sort({ openedAt: -1 })
        .limit(25),
      Incident.find({})
        .populate('monitor', 'name url status')
        .select('title severity status source openedAt resolvedAt monitor')
        .sort({ updatedAt: -1 })
        .limit(10),
    ]);

    const downCount = services.filter((s) => s.status === 'DOWN').length;
    const upCount = services.filter((s) => s.status === 'UP').length;

    res.status(200).json({
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        summary: {
          totalServices: services.length,
          operationalServices: upCount,
          downServices: downCount,
          overallStatus: downCount > 0 ? 'degraded' : 'operational',
          activeIncidents: activeIncidents.length,
        },
        services,
        activeIncidents,
        ongoingIncidents: activeIncidents,
        recentUpdates: recentIncidents,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/public/report — visitors submit a service problem report.
 * Body: { monitor, title, description?, reporterName?, reporterEmail? }
 * Creates an Open incident with source 'report'.
 */
export const submitPublicReport = async (req, res, next) => {
  try {
    const { monitor: monitorId, title, description = '', reporterName, reporterEmail } = req.body;

    if (!monitorId) {
      return res.status(400).json({ success: false, message: 'monitor is required.' });
    }
    if (!title?.trim()) {
      return res.status(400).json({ success: false, message: 'A short problem summary is required.' });
    }

    const monitor = await Monitor.findById(monitorId);
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Monitor not found.' });
    }

    // Contact details go to PRIVATE fields — never into the publicly
    // exposed description (getPublicStatus selects description).
    const incident = await Incident.create({
      monitor: monitor._id,
      title: title.trim().slice(0, 200),
      description: description.trim().slice(0, 2000),
      severity: 'Medium',
      status: 'Open',
      source: 'report',
      reporterName: reporterName?.trim().slice(0, 100) || null,
      reporterEmail: reporterEmail?.trim().slice(0, 200) || null,
    });

    const populated = await Incident.findById(incident._id)
      .populate('monitor', 'name url status')
      .select('title description severity status source openedAt monitor');

    res.status(201).json({
      success: true,
      message: 'Report submitted. Thank you.',
      incident: populated,
    });
  } catch (error) {
    next(error);
  }
};
