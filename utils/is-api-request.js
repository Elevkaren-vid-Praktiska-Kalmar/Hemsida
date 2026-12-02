function isApiRequest(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

module.exports = isApiRequest;
