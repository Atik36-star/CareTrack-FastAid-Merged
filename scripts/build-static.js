const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'public');
for (const file of ['login.html', 'login.css', 'login.js', 'register.html', 'register.js']) {
  fs.copyFileSync(path.join(root, file), path.join(output, file));
}
console.log('Static build assets are ready in public/.');
