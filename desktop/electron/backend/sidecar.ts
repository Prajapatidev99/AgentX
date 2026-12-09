import { app } from 'electron';
import { ChildProcess, execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export interface BackendConnectionInfo {
  baseUrl: string;
  token: string;
  managedByElectron: boolean;
  running: boolean;
  error: string | null;
}

function findFreePort(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, host, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 8000;
      srv.close(() => resolve(port));
    });
  });
}

export class BackendSidecarManager {
  private process: ChildProcess | null = null;
  private port = 8000;
  private readonly host = '127.0.0.1';
  private readonly token: string;
  private running = false;
  private lastError: string | null = null;

  constructor() {
    this.token = crypto.randomBytes(24).toString('hex');
  }

  public getConnectionInfo(): BackendConnectionInfo {
    return {
      baseUrl: `http://${this.host}:${this.port}`,
      token: this.token,
      managedByElectron: this.process !== null,
      running: this.running,
      error: this.lastError,
    };
  }

  private resolveRepoRoot(): string {
    const packagedRoot =
      typeof process.resourcesPath === 'string' ? process.resourcesPath : '';
    const exeName = process.platform === 'win32' ? 'agentx-backend.exe' : 'agentx-backend';
    if (
      packagedRoot &&
      (fs.existsSync(path.join(packagedRoot, 'backend', exeName)) ||
        fs.existsSync(path.join(packagedRoot, 'backend', 'api', 'main.py')))
    ) {
      return packagedRoot;
    }

    let current = __dirname;
    for (let i = 0; i < 6; i += 1) {
      if (fs.existsSync(path.join(current, 'backend', 'api', 'main.py'))) {
        return current;
      }
      current = path.dirname(current);
    }
    return path.resolve(__dirname, '../../../../..');
  }

  private resolveLaunchTarget(repoRoot: string): { command: string; args: string[]; cwd: string } | null {
    const exeName = process.platform === 'win32' ? 'agentx-backend.exe' : 'agentx-backend';
    const packagedBinary = path.join(repoRoot, 'backend', exeName);
    if (fs.existsSync(packagedBinary)) {
      return {
        command: packagedBinary,
        args: [],
        cwd: path.dirname(packagedBinary),
      };
    }

    const venvPython =
      process.platform === 'win32'
        ? path.join(repoRoot, 'backend', '.venv', 'Scripts', 'python.exe')
        : path.join(repoRoot, 'backend', '.venv', 'bin', 'python');

    if (fs.existsSync(venvPython)) {
      return {
        command: venvPython,
        args: [
          '-m',
          'uvicorn',
          'backend.api.main:app',
          '--host',
          this.host,
          '--port',
          String(this.port),
        ],
        cwd: repoRoot,
      };
    }

    return null;
  }

  public async start(): Promise<void> {
    if (this.process && (await this.checkHealth(800))) {
      return;
    }

    const repoRoot = this.resolveRepoRoot();
    // Always allocate a fresh free port so we never collide with a stale uvicorn holding an old token
    this.port = await findFreePort(this.host);

    const launch = this.resolveLaunchTarget(repoRoot);
    if (!launch) {
      this.lastError = `AgentX backend runtime not found under ${repoRoot}`;
      this.running = false;
      return;
    }

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      AGENTX_HOST: this.host,
      AGENTX_PORT: String(this.port),
      AGENTX_API_TOKEN: this.token,
      PYTHONUNBUFFERED: '1',
    };

    if (app?.isPackaged) {
      env.AGENTX_DATA_DIR = path.join(app.getPath('userData'), 'backend-data');
    }

    this.process = spawn(launch.command, launch.args, {
      cwd: launch.cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    this.process.stderr?.on('data', (chunk: Buffer) => {
      const msg = chunk.toString('utf-8').trim();
      if (msg) this.lastError = msg.slice(-300);
    });

    this.process.on('exit', () => {
      this.running = false;
      this.process = null;
    });

    for (let i = 0; i < 24; i += 1) {
      if (await this.checkHealth(600)) {
        this.running = true;
        this.lastError = null;
        return;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  public async checkHealth(timeoutMs = 1500): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`http://${this.host}:${this.port}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      this.running = res.ok;
      return res.ok;
    } catch {
      return false;
    }
  }

  public stop(): void {
    const pid = this.process?.pid;
    if (this.process && !this.process.killed) {
      try {
        this.process.kill();
      } catch {
        // ignore
      }
    }
    if (process.platform === 'win32' && pid) {
      try {
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => {});
      } catch {
        // ignore
      }
    }
    this.process = null;
    this.running = false;
  }
}
