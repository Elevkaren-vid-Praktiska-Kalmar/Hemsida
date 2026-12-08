const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Session = require('../models/Session');
const { isAdmin } = require('../utils/accounts');

async function getUser(req) {
  const token = req.cookies && req.cookies.token;
  if (!token) return null;
  try {
    const { id, sid } = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof sid !== 'string' || typeof id !== 'string') return null;
    const session = await Session.findOne({ sid, userId: id, expiresAt: { $gt: new Date() } });
    if (!session) return null;
    const user = await User.findById(id).select('-passwordHash');
    if (!user || (user.authVersion||0) !== session.version) return null;
    req.session = session;
    return user;
  } catch {
    return null;
  }
}

function hasPermission(user, permission) {
  if (!user || user.selfRegistered === true) return false;
  if (user.role === 'superadmin') return true;
  return user.permissions?.[permission] === true;
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!hasPermission(req.user, permission)) {
      return res.status(403).json({ error: 'Du saknar behörighet till den här delen av adminpanelen.' });
    }
    next();
  };
}

function requireAnyPermission(...permissions) {
  return (req, res, next) => {
    if (!permissions.some((permission) => hasPermission(req.user, permission))) {
      return res.status(403).json({ error: 'Du saknar behörighet att ladda upp bilder.' });
    }
    next();
  };
}

exports.getUser = getUser;
exports.hasPermission = hasPermission;
exports.requirePermission = requirePermission;
exports.requireAnyPermission = requireAnyPermission;

exports.requireAuth = (req, res, next) => {
  getUser(req)
    .then((user) => {
      if (!user) return res.status(401).json({ error: 'Du är inte inloggad.' });
      req.user = user;
      next();
    })
    .catch(next);
};

// Själva adminsidan innehåller bara gränssnittet; alla data och åtgärder skyddas av API:ts rättighetskontroller.
exports.authPage = (req, res, next) => {
  getUser(req)
    .then((user) => {
      if (!user) return res.redirect('/login.html');
      if (!isAdmin(user)) return res.redirect('/profil');
      req.user = user;
      res.set('Cache-Control', 'no-store');
      next();
    })
    .catch(next);
};
