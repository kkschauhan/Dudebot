'use strict';

const fs = require('node:fs');
const path = require('node:path');
const env = path.join(__dirname, 'server', '.env');
if (+process.versions.node.split('.')[0] < 22) {
  console.error('Use Node.js 22 or newer.');
  process.exit(1);
}
if (fs.existsSync(env)) process.loadEnvFile(env);
console.log('Node', process.version);
console.log('Groq integration', process.env.GROQ_API_KEY ? 'configured' : 'off (local mode)');
