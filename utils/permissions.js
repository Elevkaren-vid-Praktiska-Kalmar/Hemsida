const User = require('../models/User');
const { hasPermission } = require('../middleware/auth');

function permissionsFor(actor, requested, current = {}) {
  const next = {};
  for (const key of User.PERMISSION_KEYS) {
    // Delegerade användaransvariga kan bara dela ut rättigheter som de själva har.
    next[key] = hasPermission(actor, key)
      ? Boolean(requested && requested[key])
      : Boolean(current && current[key]);
  }
  return next;
}

module.exports = { permissionsFor };
