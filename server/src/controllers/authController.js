import User from '../models/User.js';
import { signToken } from '../middleware/auth.js';
import { config } from '../config/env.js';

/**
 * POST /api/auth/register — bootstrap first admin (open when no users), otherwise admin-only.
 * Body: { name, email, password, role? }
 */
export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const role = req.body.role || 'technical';

    const userCount = await User.countDocuments();
    const isBootstrap = userCount === 0;

    if (!isBootstrap) {
      // After bootstrap, creation of users goes through admin-only /users route.
      // Allow here only if the caller is an authenticated admin.
      let token = null;
      const authHeader = req.get('Authorization') || req.get('authorization');
      if (authHeader?.startsWith('Bearer ')) token = authHeader.split(' ')[1];
      if (!token) {
        return res.status(403).json({
          success: false,
          message: 'Registration is closed. Ask an admin to create your account.',
        });
      }
      const jwt = (await import('jsonwebtoken')).default;
      let decoded;
      try {
        decoded = jwt.verify(token, config.jwtSecret);
      } catch {
        return res.status(401).json({ success: false, message: 'Invalid token' });
      }
      const caller = await User.findById(decoded.id);
      if (!caller || caller.role !== 'admin' || caller.isActive === false) {
        return res.status(403).json({
          success: false,
          message: 'Only admins can register new users after setup.',
        });
      }
    }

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
      role: isBootstrap ? 'admin' : role,
    });

    const token = signToken(user._id);

    res.status(201).json({
      success: true,
      token,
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
 * POST /api/auth/login — Body: { email, password }
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (user.isActive === false) {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated.',
      });
    }

    const token = signToken(user._id);

    res.status(200).json({
      success: true,
      token,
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
 * POST /api/auth/logout
 */
export const logout = async (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
};

/**
 * GET /api/auth/me — current authenticated user
 */
export const getMe = async (req, res) => {
  res.status(200).json({
    success: true,
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
  });
};
