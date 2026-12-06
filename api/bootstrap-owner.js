import { askAdminSocket } from './admin-socket.js';

const [flag, id, ...extra] = process.argv.slice(2);
if (flag !== '--uid' || !/^[A-Za-z0-9_-]{1,64}$/.test(id || '') || extra.length) {
  console.error('Usage: node bootstrap-owner.js --uid ACCOUNT_ID (same DATA_DIR as the running API)');
  process.exitCode = 2;
} else {
  try {
    const result = await askAdminSocket({ cmd: 'bootstrap-owner', id });
    if (result.error) {
      console.error(result.error);
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify(result));
    }
  } catch (e) {
    console.error('Cannot reach the local admin socket:', e.code || e.message);
    process.exitCode = 1;
  }
}
