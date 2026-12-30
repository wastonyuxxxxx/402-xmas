// Only the loopback server and mock tests use this version of the page.
const fs = require('node:fs');
const path = require('node:path');
module.exports = function sharedPage(meta) {
  return fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8')
    .replace(/<meta name="demo"[^>]*>/,meta)
    .replace(/<nav class="demo-nav"[\s\S]*?<\/nav>/,'')
    .replace(/<script src="icons\.js[^"]*"><\/script>\s*<script src="demo\.js[^"]*"><\/script>/,
      '<script src="cards.js"></script>');
};
