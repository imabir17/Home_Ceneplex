/**
 * Portable Windows auto-start helper for Home Cineplex.
 * Writes a VBS launcher into the user's Startup folder pointing at THIS
 * install location and THIS machine's node.exe, so it works on any PC.
 *
 *   node src/autostart.js enable | disable | status
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function startupDir() {
  return path.join(
    process.env.APPDATA || '',
    'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'
  );
}

const vbsPath = path.join(startupDir(), 'HomeCineplex-Autostart.vbs');
const legacyVbsPath = path.join(startupDir(), 'LuminaTV-Autostart.vbs');

function removeLegacy() {
  try {
    if (fs.existsSync(legacyVbsPath)) fs.unlinkSync(legacyVbsPath);
  } catch {
    // ignore
  }
}

function enable() {
  if (process.platform !== 'win32') throw new Error('Auto-start is only supported on Windows.');
  removeLegacy();
  const daemon = path.join(ROOT, 'src', 'daemon.js');
  const content = [
    'Set s = CreateObject("WScript.Shell")',
    `s.CurrentDirectory = "${ROOT}"`,
    `s.Run """${process.execPath}"" ""${daemon}""", 0, False`,
    ''
  ].join('\r\n');
  fs.mkdirSync(startupDir(), { recursive: true });
  fs.writeFileSync(vbsPath, content, 'utf8');
  return true;
}

function disable() {
  removeLegacy();
  if (fs.existsSync(vbsPath)) fs.unlinkSync(vbsPath);
  return true;
}

function isEnabled() {
  return process.platform === 'win32' && (fs.existsSync(vbsPath) || fs.existsSync(legacyVbsPath));
}

module.exports = { enable, disable, isEnabled, vbsPath, ROOT };

if (require.main === module) {
  const cmd = (process.argv[2] || 'status').toLowerCase();
  try {
    if (cmd === 'enable') {
      enable();
      console.log('Auto-start ENABLED. Home Cineplex will start silently when you sign in to Windows.');
    } else if (cmd === 'disable') {
      disable();
      console.log('Auto-start DISABLED.');
    } else {
      console.log(isEnabled() ? 'Auto-start is enabled.' : 'Auto-start is disabled.');
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
