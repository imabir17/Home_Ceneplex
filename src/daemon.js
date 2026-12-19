const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const LOG_PATH = path.join(DATA_DIR, 'server.log');
const PID_PATH = path.join(DATA_DIR, 'daemon.pid');
const SERVER_PID_PATH = path.join(DATA_DIR, 'server.pid');
const STOP_FLAG = path.join(DATA_DIR, 'daemon.stop');
const PORT = Number(process.env.PORT || 3400);

fs.mkdirSync(DATA_DIR, { recursive: true });
if (fs.existsSync(STOP_FLAG)) {
  try { fs.unlinkSync(STOP_FLAG); } catch {}
}

function logLine(msg) {
  try {
    if (fs.existsSync(LOG_PATH) && fs.statSync(LOG_PATH).size > 1024 * 1024) {
      const tail = fs.readFileSync(LOG_PATH, 'utf8').slice(-300 * 1024);
      fs.writeFileSync(LOG_PATH, tail, 'utf8');
    }
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch {
    // ignore
  }
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1200);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, '127.0.0.1');
  });
}

let childProc = null;
let shuttingDown = false;

async function supervise() {
  if (await isPortOpen(PORT)) {
    logLine(`Port ${PORT} is already active; supervisor exiting cleanly.`);
    process.exit(0);
  }

  fs.writeFileSync(PID_PATH, String(process.pid), 'utf8');
  logLine(`Home Cineplex background supervisor started (PID ${process.pid}).`);

  const launch = () => {
    if (shuttingDown || fs.existsSync(STOP_FLAG)) {
      cleanupAndExit();
      return;
    }

    const logStream = fs.createWriteStream(LOG_PATH, { flags: 'a' });
    childProc = spawn(process.execPath, [path.join(ROOT_DIR, 'server.js')], {
      cwd: ROOT_DIR,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    if (childProc.pid) {
      try { fs.writeFileSync(SERVER_PID_PATH, String(childProc.pid), 'utf8'); } catch {}
    }

    childProc.stdout.pipe(logStream);
    childProc.stderr.pipe(logStream);

    childProc.on('exit', (code, signal) => {
      logStream.end();
      if (shuttingDown || fs.existsSync(STOP_FLAG)) {
        cleanupAndExit();
        return;
      }
      logLine(`Server exited (code=${code}, signal=${signal}). Restarting in 3s...`);
      setTimeout(launch, 3000);
    });
  };

  launch();
}

function cleanupAndExit() {
  shuttingDown = true;
  if (childProc) {
    try { childProc.kill('SIGTERM'); } catch {}
  }
  try { if (fs.existsSync(PID_PATH)) fs.unlinkSync(PID_PATH); } catch {}
  try { if (fs.existsSync(SERVER_PID_PATH)) fs.unlinkSync(SERVER_PID_PATH); } catch {}
  try { if (fs.existsSync(STOP_FLAG)) fs.unlinkSync(STOP_FLAG); } catch {}
  logLine('Home Cineplex background supervisor stopped.');
  process.exit(0);
}

process.on('SIGINT', cleanupAndExit);
process.on('SIGTERM', cleanupAndExit);

supervise();
