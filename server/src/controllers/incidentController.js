import Incident from '../models/Incident.js';
import Monitor from '../models/Monitor.js';
import User from '../models/User.js';

/**
 * GET /api/incidents — list incidents.
 * Admins see all; technical users see incidents assigned to them (plus unassigned? no — assigned only).
 * Query: ?status=&severity=&monitor=&assignedTo=&source=
 */
export const getIncidents = async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.severity) filter.severity = req.query.severity;
    if (req.query.source) filter.source = req.query.source;
    if (req.query.monitor) filter.monitor = req.query.monitor;
    if (req.user.role === 'admin') {
      if (req.query.assignedTo) filter.assignedTo = req.query.assignedTo;
    } else {
      // Forced last: a technical user can never widen their scope via ?assignedTo=
      filter.assignedTo = req.user._id;
    }

    const incidents = await Incident.find(filter)
      .populate('monitor', 'name url status')
      .populate('assignedTo', 'name email role')
      .sort({ openedAt: -1 });

    res.status(200).json({ success: true, count: incidents.length, incidents });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/incidents/:id
 */
export const getIncident = async (req, res, next) => {
  try {
    const incident = await Incident.findById(req.params.id)
      .populate('monitor', 'name url status lastCheckedAt lastResponseTimeMs')
      .populate('assignedTo', 'name email role')
      .populate('notes.author', 'name email role');

    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    if (
      req.user.role === 'technical' &&
      incident.assignedTo?._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    res.status(200).json({ success: true, incident });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents — create manual incident (admin) or public report.
 * Body: { monitor, title, description?, severity? }
 * Public reports are created with source 'report' and an Open status.
 * Authenticated admins create source 'manual'.
 */
export const createIncident = async (req, res, next) => {
  try {
    const { monitor: monitorId, title, description = '', severity = 'Medium' } = req.body;

    if (!monitorId) {
      return res.status(400).json({ success: false, message: 'monitor is required.' });
    }
    const monitor = await Monitor.findById(monitorId);
    if (!monitor) {
      return res.status(404).json({ success: false, message: 'Monitor not found.' });
    }

    const isAdmin = req.user?.role === 'admin';
    const incident = await Incident.create({
      monitor: monitor._id,
      title,
      description,
      severity,
      status: 'Open',
      source: isAdmin ? 'manual' : 'report',
    });

    const populated = await Incident.findById(incident._id)
      .populate('monitor', 'name url status')
      .populate('assignedTo', 'name email role');

    res.status(201).json({ success: true, incident: populated });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/incidents/:id — update title/description/severity/status/resolution/assignedTo.
 * Admins may change anything; technical users may update status/notes/resolution on their own incidents.
 * Body: { title?, description?, severity?, status?, resolution?, assignedTo? }
 */
export const updateIncident = async (req, res, next) => {
  try {
    const incident = await Incident.findById(req.params.id);
    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    const isAdmin = req.user.role === 'admin';
    const isAssignee = incident.assignedTo?.toString() === req.user._id.toString();

    if (!isAdmin && !isAssignee) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    const allowedAdmin = ['title', 'description', 'severity', 'status', 'resolution', 'assignedTo'];
    const allowedTech = ['status', 'resolution'];
    const allowed = isAdmin ? allowedAdmin : allowedTech;

    for (const field of allowed) {
      if (req.body[field] !== undefined) incident[field] = req.body[field];
    }

    if (incident.status === 'Resolved' && !incident.resolvedAt) {
      incident.resolvedAt = new Date();
    }
    if (incident.status !== 'Resolved') {
      incident.resolvedAt = null;
    }

    await incident.save();

    const populated = await Incident.findById(incident._id)
      .populate('monitor', 'name url status')
      .populate('assignedTo', 'name email role')
      .populate('notes.author', 'name email role');

    res.status(200).json({ success: true, incident: populated });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents/:id/assign — assign a technician (admin only)
 * Body: { assignedTo }
 */
export const assignIncident = async (req, res, next) => {
  try {
    const { assignedTo } = req.body;
    if (!assignedTo) {
      return res.status(400).json({ success: false, message: 'assignedTo is required.' });
    }

    const incident = await Incident.findById(req.params.id);
    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    const assignee = await User.findById(assignedTo);
    if (!assignee) {
      return res.status(404).json({ success: false, message: 'Assignee not found.' });
    }
    if (assignee.role !== 'technical') {
      return res.status(400).json({
        success: false,
        message: 'Incidents can only be assigned to technical team members.',
      });
    }

    incident.assignedTo = assignee._id;
    if (incident.status === 'Open') incident.status = 'In Progress';
    await incident.save();

    const populated = await Incident.findById(incident._id)
      .populate('monitor', 'name url status')
      .populate('assignedTo', 'name email role');

    res.status(200).json({ success: true, incident: populated });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/incidents/:id/notes — add investigation note.
 * Body: { text }
 * Allowed for admins and the assigned technician.
 */
export const addNote = async (req, res, next) => {
  try {
    const { text } = req.body;
    if (!text?.trim()) {
      return res.status(400).json({ success: false, message: 'Note text is required.' });
    }

    const incident = await Incident.findById(req.params.id);
    if (!incident) {
      return res.status(404).json({ success: false, message: 'Incident not found.' });
    }

    const isAdmin = req.user.role === 'admin';
    const isAssignee = incident.assignedTo?.toString() === req.user._id.toString();
    if (!isAdmin && !isAssignee) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    incident.notes.push({ author: req.user._id, text: text.trim() });
    if (incident.status === 'Open') incident.status = 'In Progress';
    await incident.save();

    const populated = await Incident.findById(incident._id)
      .populate('monitor', 'name url status')
      .populate('assignedTo', 'name email role')
      .populate('notes.author', 'name email role');

    res.status(201).json({ success: true, incident: populated });
  } catch (error) {
    next(error);
  }
};
