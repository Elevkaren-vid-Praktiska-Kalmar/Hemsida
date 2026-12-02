const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function getUser(req) {
  const token = req.cookies && req.cookies.token;
  if (!token) return null;
  try {
    const { id } = jwt.verify(token, process.env.JWT_SECRET);
    // Slås upp i databasen varje gång – borttagna användare förlorar åtkomst direkt
    return await User.findById(id).select('-passwordHash');
  } catch {
    return null;
  }
}

exports.getUser = getUser;

exports.requireAuth = async (req, res, next) => {
  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: 'Du är inte inloggad.' });
  req.user = user;
  next();
};

// För själva adminsidorna: skicka till inloggning om man inte är inloggad
exports.authPage = async (req, res, next) => {
  const user = await getUser(req);
  if (!user) return res.redirect('/login.html');
  res.set('Cache-Control', 'no-store');
  next();
};
