import bcrypt from 'bcryptjs';
import User from '../models/User.js';

/**
 * GET /api/users — list all users (admin only, enforced by route middleware)
 */
export const getUsers = async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: users.length, users });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/users/:id
 */
export const getUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    res.status(200).json({ success: true, user });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/users — create a user (admin only)
 * Body: { name, email, password, role }
 */
export const createUser = async (req, res, next) => {
  try {
    const { name, email, password, role = 'technical' } = req.body;

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email already exists.',
      });
    }

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role,
    });

    res.status(201).json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/users/:id — update profile fields (admin only)
 * Body: { name?, email?, role?, isActive?, password? }
 */
export const updateUser = async (req, res, next) => {
  try {
    const updates = {};
    const allowed = ['name', 'email', 'role', 'isActive', 'password'];
    for (const field of allowed) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }
    if (updates.email) updates.email = updates.email.toLowerCase();

    // findByIdAndUpdate bypasses the model's pre('save') hashing hook —
    // hash explicitly so PATCHed passwords are never stored in plaintext.
    if (updates.password) {
      const salt = await bcrypt.genSalt(12);
      updates.password = await bcrypt.hash(updates.password, salt);
    }

    // Prevent demoting / deactivating the last admin
    if ((updates.role && updates.role !== 'admin') || updates.isActive === false) {
      const target = await User.findById(req.params.id);
      if (target?.role === 'admin') {
        const adminCount = await User.countDocuments({ role: 'admin', isActive: true });
        if (adminCount <= 1) {
          return res.status(400).json({
            success: false,
            message: 'Cannot demote or deactivate the last admin.',
          });
        }
      }
    }

    const user = await User.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    res.status(200).json({ success: true, user });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/users/:id — delete a user (admin only)
 * Refuses to delete the last admin.
 */
export const deleteUser = async (req, res, next) => {
  try {
    const target = await User.findById(req.params.id);
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (target.role === 'admin') {
      const adminCount = await User.countDocuments({ role: 'admin' });
      if (adminCount <= 1) {
        return res.status(400).json({
          success: false,
          message: 'Cannot delete the last admin.',
        });
      }
    }

    if (req.user._id.toString() === target._id.toString()) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own account.',
      });
    }

    await target.deleteOne();
    res.status(200).json({ success: true, message: 'User deleted.' });
  } catch (error) {
    next(error);
  }
};
