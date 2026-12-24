FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HUB_OFFLINE=1
WORKDIR /app
COPY requirements-api.txt .
RUN python -m pip install --no-cache-dir torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu \
    && python -m pip install --no-cache-dir -r requirements-api.txt
RUN useradd --create-home --uid 1000 relay
COPY --chown=relay:relay relay/ ./relay/
COPY --chown=relay:relay artifacts/model ./artifacts/model
COPY --chown=relay:relay artifacts/report.json ./artifacts/report.json
COPY LICENSE NOTICE ./
USER relay
EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:7860/health',timeout=4)"
CMD ["python", "-m", "uvicorn", "relay.api:app", "--host", "0.0.0.0", "--port", "7860"]
