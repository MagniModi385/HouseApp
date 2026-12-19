# The segmentation service: SAM 2.1 Tiny on the CPU. Runs on its own small machine (ADR-001).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 HF_HOME=/cache/hf

WORKDIR /srv
ENV PIP_DEFAULT_TIMEOUT=60 PIP_RETRIES=10
COPY requirements.txt ./
# Optional: wheels downloaded beforehand into segmenter/wheels (see docs/mac-hosting.md) are used
# instead of the internet, for a machine whose Docker network is slow. Empty folder = normal install.
COPY wheels /wheels
RUN if ls /wheels/*.whl >/dev/null 2>&1; then \
        PIP_FIND_LINKS=/wheels PIP_NO_INDEX=1 pip install -r requirements.txt; \
    else \
        pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu \
        && pip install -r requirements.txt; \
    fi
COPY app ./app

RUN useradd --create-home --uid 1000 seg && mkdir -p /cache/hf && chown -R seg /srv /cache
USER seg
EXPOSE 8800
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8800/health', timeout=4).status==200 else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8800"]
