'use strict';

// 把 server/ 同步到独立的发布目录，再交给「发布应用」上传。
// 发布目录必须放在工作区之外：工作区已经绑定了一个小程序应用，
// 在工作区内的目录发布会被当成那个小程序应用，存在互相覆盖的风险。
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.join(__dirname, '..');
const source = path.join(projectRoot, 'server');
const target = path.join(projectRoot, '..', 'qingpao-server-deploy');

if (!fs.existsSync(source)) {
  console.error(`找不到服务端目录：${source}`);
  process.exit(1);
}

fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(source, target, {
  recursive: true,
  filter: (from) => {
    const relative = path.relative(source, from).split(path.sep);
    // 本地数据库、密钥、依赖都不上传
    if (relative.includes('data')) return false;
    if (relative.includes('node_modules')) return false;
    return true;
  }
});

console.log(`已同步到发布目录：${target}`);
