const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const { getUser } = require('../middleware/auth');
const { h, str } = require('../utils');

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'För många inloggningsförsök. Vänta 15 minuter och försök igen.' },
});

const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

// OBS: Det finns medvetet ingen registreringsroute. Nya inloggningar skapas bara av en inloggad admin.
router.post(
  '/login',
  limiter,
  h(async (req, res) => {
    const email = str(req.body.email, 200).toLowerCase();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email });
    const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !ok) return res.status(401).json({ error: 'Fel e-postadress eller lösenord.' });

    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '12h' });
    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 12 * 60 * 60 * 1000,
    });
    res.json({ ok: true });
  })
);

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get(
  '/me',
  h(async (req, res) => {
    const user = await getUser(req);
    if (!user) return res.status(401).json({ error: 'Inte inloggad' });
    res.json({
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role || 'custom',
      permissions: user.permissions || {},
    });
  })
);

module.exports = router;
