/**
 * Portable Windows & macOS auto-start helper for Home Cineplex.
 * - Windows: writes a VBS launcher into the user's Startup folder.
 * - macOS: writes a LaunchAgent plist into ~/Library/LaunchAgents.
 *
 *   node src/autostart.js enable | disable | status
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MAC_LABEL = 'com.homecineplex.server';

function startupDir() {
  return path.join(
    process.env.APPDATA || '',
    'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'
  );
}

function macLaunchAgentsDir() {
  return path.join(os.homedir(), 'Library', 'LaunchAgents');
}

const vbsPath = path.join(startupDir(), 'HomeCineplex-Autostart.vbs');
const legacyVbsPath = path.join(startupDir(), 'LuminaTV-Autostart.vbs');
const plistPath = path.join(macLaunchAgentsDir(), `${MAC_LABEL}.plist`);

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function removeLegacy() {
  try {
    if (fs.existsSync(legacyVbsPath)) fs.unlinkSync(legacyVbsPath);
  } catch {
    // ignore
  }
}

function enable() {
  const daemon = path.join(ROOT, 'src', 'daemon.js');

  if (process.platform === 'win32') {
    removeLegacy();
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

  if (process.platform === 'darwin') {
    const logPath = path.join(ROOT, 'data', 'server.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.mkdirSync(macLaunchAgentsDir(), { recursive: true });
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${MAC_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(process.execPath)}</string>
    <string>${escapeXml(daemon)}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${escapeXml(ROOT)}</string>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(logPath)}</string>
</dict>
</plist>
`;
    fs.writeFileSync(plistPath, plist, 'utf8');
    try {
      execFileSync('launchctl', ['unload', '-w', plistPath], { stdio: 'ignore' });
    } catch { /* ignore */ }
    try {
      execFileSync('launchctl', ['load', '-w', plistPath], { stdio: 'ignore' });
    } catch { /* ignore */ }
    return true;
  }

  throw new Error('Auto-start is only supported on Windows and macOS.');
}

function disable() {
  if (process.platform === 'darwin') {
    if (fs.existsSync(plistPath)) {
      try {
        execFileSync('launchctl', ['unload', '-w', plistPath], { stdio: 'ignore' });
      } catch { /* ignore */ }
      fs.unlinkSync(plistPath);
    }
    return true;
  }
  removeLegacy();
  if (fs.existsSync(vbsPath)) fs.unlinkSync(vbsPath);
  return true;
}

function isEnabled() {
  if (process.platform === 'darwin') return fs.existsSync(plistPath);
  return process.platform === 'win32' && (fs.existsSync(vbsPath) || fs.existsSync(legacyVbsPath));
}

module.exports = { enable, disable, isEnabled, vbsPath, plistPath, ROOT };

if (require.main === module) {
  const cmd = (process.argv[2] || 'status').toLowerCase();
  try {
    if (cmd === 'enable') {
      enable();
      console.log(`Auto-start ENABLED. Home Cineplex will start silently when you sign in to ${process.platform === 'darwin' ? 'macOS' : 'Windows'}.`);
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
