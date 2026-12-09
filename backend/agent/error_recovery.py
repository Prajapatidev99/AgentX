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
        # Strip noisy Playwright multi-line Call log details for end-user readability
        clean_msg = msg.split("Call log:")[0].strip()
        lowered = clean_msg.lower()
        if any(k in lowered for k in ("captcha", "2fa", "login", "authentication", "human verification")):
            return RecoveryDecision(
                recoverable=False,
                requires_user_action=True,
                user_reason=clean_msg,
                message=clean_msg,
            )

        if "err_http2_protocol_error" in lowered or "err_connection" in lowered or "http 403" in lowered:
            friendly = "Website blocked automated access or closed connection. Open the website directly in the Browser tab."
            return RecoveryDecision(
                recoverable=False,
                requires_user_action=False,
                user_reason=None,
                message=friendly,
            )

        return RecoveryDecision(
            recoverable=False,
            requires_user_action=False,
            user_reason=None,
            message=clean_msg or msg,
        )


error_recovery = ErrorRecoveryManager()
