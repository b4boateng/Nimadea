import logging
import os
import re
import threading
import time
import requests


EMBEDDING_MODEL = os.environ.get("GEMINI_EMBEDDING_MODEL", "gemini-embedding-2")
EMBEDDING_DIMENSIONS = 768
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"
logger = logging.getLogger(__name__)
_model_cache = {}
_model_cache_lock = threading.Lock()


def _model_version(model_name):
    versions = re.findall(r"\d+(?:\.\d+)?", model_name)
    return tuple(float(version) for version in versions) or (0,)


def _available_models(api_key, mode):
    cache_key = mode
    now = time.monotonic()
    with _model_cache_lock:
        cached = _model_cache.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]

    response = requests.get(
        f"{GEMINI_API_BASE}/models", params={"key": api_key}, timeout=20
    )
    response.raise_for_status()
    models = response.json().get("models", [])
    candidates = []
    for model in models:
        name = model.get("name", "").removeprefix("models/")
        methods = model.get("supportedGenerationMethods", [])
        if not name or "generateContent" not in methods:
            continue
        lowered_name = name.lower()
        if mode == "fast" and "flash" not in lowered_name:
            continue
        if any(token in lowered_name for token in ("-tts", "-image", "-audio", "-embedding")):
            continue
        candidates.append(name)

    candidates.sort(key=_model_version, reverse=True)
    with _model_cache_lock:
        _model_cache[cache_key] = (now + 900, candidates)
    return candidates


def _extract_response_text(data):
    candidates = data.get("candidates") or []
    for candidate in candidates:
        parts = (candidate.get("content") or {}).get("parts") or []
        text = "".join(part.get("text", "") for part in parts if part.get("text"))
        if text:
            return text

    prompt_feedback = data.get("promptFeedback") or {}
    block_reason = prompt_feedback.get("blockReason")
    if block_reason:
        return f"System Error: Gemini blocked this request ({block_reason})."

    finish_reason = candidates[0].get("finishReason") if candidates else None
    if finish_reason:
        return f"System Error: Gemini returned no text (finish reason: {finish_reason})."

    raise ValueError("Gemini response did not contain text")


def generate_embedding(text, is_query=False, title=None):
    """Return a Gemini embedding, or None when one cannot be produced."""
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        logger.warning("Embedding skipped: GEMINI_API_KEY is not set.")
        return None

    # gemini-embedding-2 takes the retrieval task as a prefix on the text.
    if EMBEDDING_MODEL.startswith("gemini-embedding-2"):
        if is_query:
            text = f"task: search result | query: {text}"
        else:
            text = f"title: {title or 'none'} | text: {text}"

    url = f"{GEMINI_API_BASE}/models/{EMBEDDING_MODEL}:embedContent"
    payload = {
        "model": f"models/{EMBEDDING_MODEL}",
        "content": {"parts": [{"text": text}]},
        "outputDimensionality": EMBEDDING_DIMENSIONS,
    }

    try:
        for attempt in range(4):
            response = requests.post(
                url, json=payload, headers={"x-goog-api-key": api_key}, timeout=60
            )
            if response.status_code not in {429, 500, 502, 503, 504} or attempt == 3:
                break
            time.sleep(2 ** (attempt + 1))
        response.raise_for_status()
        values = response.json()["embedding"]["values"]
    except (requests.exceptions.RequestException, KeyError, TypeError, ValueError) as error:
        logger.warning("Embedding with %s failed: %s", EMBEDDING_MODEL, error)
        return None

    if len(values) != EMBEDDING_DIMENSIONS:
        logger.warning(
            "Embedding with %s returned %d dimensions, expected %d.",
            EMBEDDING_MODEL, len(values), EMBEDDING_DIMENSIONS,
        )
        return None
    return values


class GeminiProvider:
    def __init__(self, model=None):
        self.model = model

    def generate(self, user_query, context, mode="fast"):
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            return "System Error: GEMINI_API_KEY environment variable is not set."

        configured_model = self.model or os.environ.get(
            "LLM_FAST_MODEL" if mode == "fast" else "LLM_POWER_MODEL"
        )
        try:
            discovered_models = _available_models(api_key, mode)
        except (requests.exceptions.RequestException, ValueError, TypeError):
            discovered_models = []

        models = []
        auto_model = os.environ.get("LLM_AUTO_MODEL", "true").lower() in {
            "1", "true", "yes", "on"
        }
        if configured_model and not auto_model:
            models.append(configured_model.removeprefix("models/"))
        for discovered_model in discovered_models:
            if discovered_model not in models:
                models.append(discovered_model)
        if configured_model and auto_model and not discovered_models:
            models.append(configured_model.removeprefix("models/"))
        fallback_model = os.environ.get("LLM_FALLBACK_MODEL", "gemini-3.5-flash-lite")
        if fallback_model not in models:
            models.append(fallback_model)
        if not models:
            models = ["gemini-3.6-flash"]
        self.model = models[0]

        if not context or not context.strip():
            context = "No specific study material was retrieved for this question."

        prompt = f"""
You are an expert AI study assistant and technical tutor.

Use the retrieved study material as the primary source of truth.
If the material is incomplete, supplement it carefully and say that the answer
includes relevant general academic knowledge.

Do not fabricate that a fact came from the student's material.

RETRIEVED STUDY MATERIAL
{context}

STUDENT QUESTION
{user_query}
"""

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:generateContent?key={api_key}"
        )

        payload = {
            "contents": [
                {"role": "user", "parts": [{"text": prompt}]}
            ]
        }

        try:
            response = None
            response_format_error = None
            for model in models:
                model_url = (
                    f"{GEMINI_API_BASE}/models/"
                    f"{model}:generateContent?key={api_key}"
                )
                for attempt in range(3):
                    try:
                        response = requests.post(model_url, json=payload, timeout=60)
                    except requests.exceptions.RequestException:
                        # Timed out or unreachable: move on to the next model.
                        response = None
                        break
                    if response.status_code not in {429, 500, 502, 503, 504}:
                        break
                    if attempt < 2:
                        time.sleep(2 ** attempt)
                if response is None or response.status_code in {429, 500, 502, 503, 504}:
                    continue
                response.raise_for_status()
                try:
                    return _extract_response_text(response.json())
                except (KeyError, IndexError, TypeError, ValueError) as error:
                    response_format_error = error
                    continue

            if response_format_error:
                raise response_format_error
            if response is None:
                return "System Error: Gemini did not respond. Please try again."
            response.raise_for_status()
            return "System Error: Gemini returned no usable response."
        except requests.exceptions.HTTPError as e:
            status_code = e.response.status_code if e.response is not None else "unknown"
            return f"System Error: LLM service returned HTTP {status_code}. Please try again."
        except requests.exceptions.RequestException:
            # The message omits the exception text, which can include the API key.
            return "System Error: Could not reach the LLM service. Please try again."
        except (KeyError, IndexError, TypeError, ValueError):
            return "System Error: Gemini returned an empty or unsupported response."


def query_hosted_llm(user_query, context, mode="fast"):
    """Compatibility wrapper for the existing code paths."""
    return GeminiProvider().generate(user_query, context, mode=mode)