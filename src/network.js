const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const QRCode = require('qrcode');
const cloudflared = require('cloudflared');

/**
 * Returns local Wi-Fi / Ethernet LAN URLs sorted with home 192.168.x.x networks first.
 */
function getLanAddresses(port = 3400) {
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const [name, list] of Object.entries(nets)) {
    if (!Array.isArray(list)) continue;
    const lowerName = name.toLowerCase();
    // Deprioritize virtual adapters
    const isVirtual = /vethernet|wsl|docker|vmware|virtualbox|hyper-v|loopback|teredo/i.test(lowerName);

    for (const iface of list) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      if (iface.address.startsWith('169.254.')) continue; // link-local APIPA
      let priority = 10;
      if (iface.address.startsWith('192.168.')) priority = 1;
      else if (iface.address.startsWith('10.')) priority = 2;
      else if (iface.address.startsWith('172.')) priority = 3;
      if (isVirtual) priority += 20;

      candidates.push({
        adapter: name,
        ip: iface.address,
        url: `http://${iface.address}:${port}`,
        priority
      });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates;
}

async function makeQrSvg(url) {
  if (!url) return null;
  try {
    return await QRCode.toString(url, {
      type: 'svg',
      margin: 1,
      width: 176,
      color: {
        dark: '#ffffff',
        light: '#00000000'
      }
    });
  } catch {
    return null;
  }
}

/**
 * Checks if an incoming HTTP request originated directly from this local PC
 * (and was NOT proxied through Cloudflare Tunnel or reverse proxy).
 */
function isLocalMachineRequest(req) {
  if (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.headers['cf-ray']) {
    return false;
  }
  const ip = req.ip || req.socket?.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function makePinToken(pin, secret) {
  return crypto.createHmac('sha256', secret).update(`lumina_pin:${pin}`).digest('hex');
}

/**
 * Manages an encrypted Cloudflare Quick Tunnel (https://*.trycloudflare.com)
 * so the user can optionally stream their PC library outside their home Wi-Fi.
 */
class RemoteTunnelManager {
  constructor(port = 3400) {
    this.port = port;
    this.proc = null;
    this.state = {
      active: false,
      starting: false,
      publicUrl: null,
      error: null,
      startedAt: null
    };
  }

  getState() {
    return { ...this.state };
  }

  async ensureBinary() {
    if (fs.existsSync(cloudflared.bin)) return cloudflared.bin;
    await cloudflared.install(cloudflared.bin);
    return cloudflared.bin;
  }

  async start() {
    if (this.state.active || this.state.starting) return this.getState();

    this.state = {
      active: false,
      starting: true,
      publicUrl: null,
      error: null,
      startedAt: null
    };

    try {
      const binPath = await this.ensureBinary();

      return await new Promise((resolve) => {
        let settled = false;
        const args = ['tunnel', '--url', `http://127.0.0.1:${this.port}`, '--no-autoupdate'];
        const child = spawn(binPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
        this.proc = child;

        const urlRegex = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

        const onOutput = (chunk) => {
          const text = chunk.toString();
          const match = text.match(urlRegex);
          if (match && !this.state.publicUrl) {
            this.state = {
              active: true,
              starting: false,
              publicUrl: match[0],
              error: null,
              startedAt: new Date().toISOString()
            };
            if (!settled) {
              settled = true;
              resolve(this.getState());
            }
          }
        };

        child.stdout.on('data', onOutput);
        child.stderr.on('data', onOutput);

        child.on('error', (err) => {
          this.state = {
            active: false,
            starting: false,
            publicUrl: null,
            error: err.message,
            startedAt: null
          };
          this.proc = null;
          if (!settled) {
            settled = true;
            resolve(this.getState());
          }
        });

        child.on('exit', () => {
          if (this.proc === child) {
            this.proc = null;
            this.state = {
              active: false,
              starting: false,
              publicUrl: null,
              error: this.state.starting ? 'Tunnel exited before connecting' : null,
              startedAt: null
            };
          }
          if (!settled) {
            settled = true;
            resolve(this.getState());
          }
        });

        // Timeout after 22s if URL hasn't appeared
        setTimeout(() => {
          if (!settled) {
            settled = true;
            if (!this.state.publicUrl) {
              this.stop();
              this.state.error = 'Timed out connecting to Cloudflare Tunnel';
            }
            resolve(this.getState());
          }
        }, 22000);
      });
    } catch (err) {
      this.state = {
        active: false,
        starting: false,
        publicUrl: null,
        error: err.message,
        startedAt: null
      };
      return this.getState();
    }
  }

  stop() {
    if (this.proc) {
      try {
        this.proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      this.proc = null;
    }
    this.state = {
      active: false,
      starting: false,
      publicUrl: null,
      error: null,
      startedAt: null
    };
    return this.getState();
  }
}

module.exports = {
  getLanAddresses,
  makeQrSvg,
  isLocalMachineRequest,
  parseCookies,
  makePinToken,
  RemoteTunnelManager
};
