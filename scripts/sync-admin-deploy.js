'use strict';

// 把 admin-console/ 同步到工作区外的发布目录，再交给「发布应用」上传。
// 发布目录必须放在工作区之外：工作区已绑定一个小程序应用，
// 在工作区内发布会被当成那个小程序应用。
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.join(__dirname, '..');
const source = path.join(projectRoot, 'admin-console');
const target = path.join(projectRoot, '..', 'qingpao-admin-deploy');

if (!fs.existsSync(source)) {
  console.error(`找不到后台目录：${source}`);
  process.exit(1);
}

fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(source, target, { recursive: true });

console.log(`已同步到发布目录：${target}`);
