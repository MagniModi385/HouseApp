FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Pango/Cairo are needed by WeasyPrint for PDF reports (ADR-005). DejaVu Sans is the one
# even sans-serif of the report (it has the rupee sign).
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libcairo2 fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ARG INSTALL_DEV=false
# A slow or flaky home connection should retry, not hang or fail the build.
ENV PIP_DEFAULT_TIMEOUT=60 PIP_RETRIES=10
# The packages go in their own layer, so changing the app code does not download them all again.
COPY pyproject.toml print_requirements.py ./
# Optional: wheels downloaded beforehand into backend/wheels (see docs/mac-hosting.md) are used
# instead of the internet, for a machine whose Docker network is slow. Empty folder = normal install.
COPY wheels /wheels
RUN python print_requirements.py > /tmp/requirements.txt \
    && if ls /wheels/*.whl >/dev/null 2>&1; then export PIP_FIND_LINKS=/wheels PIP_NO_INDEX=1; fi \
    && pip install -r /tmp/requirements.txt
COPY app ./app
COPY alembic.ini ./
COPY alembic ./alembic
RUN if ls /wheels/*.whl >/dev/null 2>&1; then export PIP_FIND_LINKS=/wheels PIP_NO_INDEX=1; fi \
    && pip install --no-deps .

# Run as an ordinary user, not root.
RUN useradd --create-home --uid 1000 app && chown -R app /app
USER app

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
