from __future__ import annotations

import os
import sys
from pathlib import Path

# Ensure workspace root is importable in both script and PyInstaller modes
if not getattr(sys, "frozen", False):
    repo_root = str(Path(__file__).resolve().parent.parent)
    if repo_root not in sys.path:
        sys.path.insert(0, repo_root)

import uvicorn

from backend.api.main import app


def main() -> None:
    host = os.getenv("AGENTX_HOST", "127.0.0.1")
    port = int(os.getenv("AGENTX_PORT", "8000"))
    uvicorn.run(app, host=host, port=port, log_level="warning")


if __name__ == "__main__":
    main()
