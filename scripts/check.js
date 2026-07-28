const axios = require('axios');
const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'vehicles.json');
const PUSHPLUS_TOKEN = process.env.PUSHPLUS_TOKEN || '';
const ADVANCE_DAYS = 30;

function getStatus(dateStr) {
  if (!dateStr) return { status: 'normal', label: '', days: 9999 };
  const target = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  const diff = Math.ceil((target - today) / (1000 * 60 * 60 * 24));
  if (diff < 0) return { status: 'expired', label: '已过期' + Math.abs(diff) + '天', days: diff };
  if (diff <= ADVANCE_DAYS) return { status: 'warning', label: '还剩' + diff + '天', days: diff };
  return { status: 'normal', label: '还剩' + diff + '天', days: diff };
}

async function sendPushPlus(title, content) {
  if (!PUSHPLUS_TOKEN) {
    console.log('PUSHPLUS_TOKEN 未设置，跳过推送');
    return;
  }
  try {
    const resp = await axios.post('https://www.pushplus.plus/send', {
      token: PUSHPLUS_TOKEN,
      title,
      content,
      template: 'html'
    }, { timeout: 10000 });
    console.log('推送成功:', JSON.stringify(resp.data));
  } catch (err) {
    console.error('推送失败:', err.message);
  }
}

async function main() {
  console.log('=== 每日车辆检查 ===');
  console.log('检查时间:', new Date().toISOString());

  if (!fs.existsSync(DATA_FILE)) {
    console.log('无车辆数据，跳过');
    return;
  }

  const vehicles = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));

  if (vehicles.length === 0) {
    console.log('无车辆数据，跳过');
    return;
  }

  const alarms = [];
  vehicles.forEach(v => {
    (v.insurances || []).forEach(ins => {
      const s = getStatus(ins.date);
      if (s.status === 'expired' || s.status === 'warning') {
        alarms.push({ plate: v.plate, name: ins.name, label: s.label, status: s.status });
      }
    });
  });

  if (alarms.length === 0) {
    console.log('所有项目正常，无需提醒');
    return;
  }

  const now = new Date();
  const timeStr = now.getFullYear() + '-' +
    String(now.getMonth() + 1).padStart(2, '0') + '-' +
    String(now.getDate()).padStart(2, '0') + ' ' +
    String(now.getHours()).padStart(2, '0') + ':' +
    String(now.getMinutes()).padStart(2, '0');

  let html = `<h2>🚗 车辆到期提醒 (${timeStr})</h2>
    <table border="1" cellpadding="10" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px">
    <tr style="background:#f0f0f0"><th>车牌号</th><th>项目</th><th>状态</th></tr>`;

  alarms.forEach(a => {
    const color = a.status === 'expired' ? '#e74c3c' : '#f39c12';
    html += `<tr><td><b>${a.plate}</b></td><td>${a.name}</td><td style="color:${color};font-weight:bold">${a.label}</td></tr>`;
  });
  html += '</table>';

  console.log(`发现 ${alarms.length} 项到期/临期告警`);
  alarms.forEach(a => console.log(`  ${a.plate} - ${a.name}: ${a.label}`));

  await sendPushPlus(`车辆到期提醒 - ${alarms.length}项待处理`, html);
}

main().catch(e => console.error('执行失败:', e.message));
