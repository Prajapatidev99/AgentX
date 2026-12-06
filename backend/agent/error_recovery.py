from __future__ import annotations

from dataclasses import dataclass

from backend.ai.provider import AIProviderError


@dataclass(frozen=True)
class RecoveryDecision:
    recoverable: bool
    requires_user_action: bool
    user_reason: str | None
    message: str


class ErrorRecoveryManager:
    def classify(self, exc: Exception) -> RecoveryDecision:
        if isinstance(exc, AIProviderError):
            if exc.code == "missing_api_key":
                return RecoveryDecision(
                    recoverable=False,
                    requires_user_action=True,
                    user_reason="Configure your NVIDIA_API_KEY in backend/.env to run AI planning.",
                    message=str(exc),
                )
            if exc.code == "unauthorized":
                return RecoveryDecision(
                    recoverable=False,
                    requires_user_action=True,
                    user_reason="AI provider rejected API key (401). Update backend/.env.",
                    message=str(exc),
                )
            return RecoveryDecision(
                recoverable=exc.retryable,
                requires_user_action=False,
                user_reason=None,
                message=str(exc),
            )

        msg = str(exc)
        lowered = msg.lower()
        if any(k in lowered for k in ("captcha", "2fa", "login", "authentication")):
            return RecoveryDecision(
                recoverable=False,
                requires_user_action=True,
                user_reason=msg,
                message=msg,
            )

        return RecoveryDecision(
            recoverable=False,
            requires_user_action=False,
            user_reason=None,
            message=msg,
        )


error_recovery = ErrorRecoveryManager()
