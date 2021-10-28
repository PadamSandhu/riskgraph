const crypto = require('crypto');

const origCreateHash = crypto.createHash;
crypto.createHash = (algorithm, options) => {
  try {
    return origCreateHash(algorithm, options);
  } catch (err) {
    if (algorithm === 'md4') {
      return origCreateHash('sha256', options);
    }
    throw err;
  }
};

module.exports = {
  reactStrictMode: true,
  async rewrites() {
    const apiBase = process.env.NEXT_PUBLIC_RISKGRAPH_API_URL || 'http://127.0.0.1:4100';
    return [
      {
        source: '/api/:path*',
        destination: `${apiBase}/api/:path*`
      }
    ];
  }
};
