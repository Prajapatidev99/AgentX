import { ChildProcess, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface BackendConnectionInfo {
  baseUrl: string;
  token: string;
  managedByElectron: boolean;
  running: boolean;
  error: string | null;
}

export class BackendSidecarManager {
  private process: ChildProcess | null = null;
  private readonly port = 8000;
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
    // Handles both desktop/dist-electron/desktop/electron/backend and desktop/electron/backend
    let current = __dirname;
    for (let i = 0; i < 6; i += 1) {
      if (fs.existsSync(path.join(current, 'backend', 'api', 'main.py'))) {
        return current;
      }
      current = path.dirname(current);
    }
    return path.resolve(__dirname, '../../../../..');
  }

  public async start(): Promise<void> {
    const repoRoot = this.resolveRepoRoot();
    const venvPython =
      process.platform === 'win32'
        ? path.join(repoRoot, 'backend', '.venv', 'Scripts', 'python.exe')
        : path.join(repoRoot, 'backend', '.venv', 'bin', 'python');

    if (!fs.existsSync(venvPython)) {
      this.lastError = `Python venv not found at ${venvPython}`;
      this.running = false;
      return;
    }

    // If backend is already listening externally, mark reachable without spawning duplicate
    if (await this.checkHealth(1200)) {
      this.running = true;
      this.lastError = null;
      return;
    }

    const env = {
      ...process.env,
      AGENTX_HOST: this.host,
      AGENTX_PORT: String(this.port),
      AGENTX_API_TOKEN: this.token,
      PYTHONUNBUFFERED: '1',
    };

    this.process = spawn(
      venvPython,
      ['-m', 'uvicorn', 'backend.api.main:app', '--host', this.host, '--port', String(this.port)],
      {
        cwd: repoRoot,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    this.process.stderr?.on('data', (chunk: Buffer) => {
      const msg = chunk.toString('utf-8').trim();
      if (msg) this.lastError = msg.slice(-300);
    });

    this.process.on('exit', () => {
      this.running = false;
      this.process = null;
    });

    // Wait up to 8s for FastAPI health endpoint
    for (let i = 0; i < 16; i += 1) {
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
    if (this.process && !this.process.killed) {
      this.process.kill();
      this.process = null;
    }
    this.running = false;
  }
}
