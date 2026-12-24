# Running and deploying Relay

## Local pipeline

Start in the repository root. Use a clean Python 3.12 environment. On Windows, create it with `py -3.12 -m venv .venv` and activate it with `.venv\Scripts\Activate.ps1`. On Linux and macOS use `python3.12 -m venv .venv` and `source .venv/bin/activate`.

```bash
python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements.txt
python -m pytest -q
python -m relay.train
python -m relay.smoke
python -m relay.export
npm ci
npm run build
python -m uvicorn relay.api:app --host 127.0.0.1 --port 7860
```

The CPU wheel command targets Linux and Windows. On macOS use `python -m pip install torch==2.8.0`. The reference setup is Linux x86-64 with two CPU threads. The training uses a fixed seed. Hardware, math libraries and package versions can still affect the selected checkpoint.

- `artifacts/model/` holds a Transformers checkpoint, tokenizer and safetensors weights.
- `artifacts/report.json` contains the dataset fingerprint, split sizes, run IDs, trial histories, predictions, checksums and release decision. Export adds separate ONNX scores.
- `artifacts/browser/` contains the ONNX encoder and decoder and tokenizer files. Large matrices use per-channel INT8 storage. Computation uses float32 activations.
- `site/` is the deployable static site. A web worker loads the model only on the first prediction. Keep the files together and serve them over HTTP.
- `mlflow.db` and `mlruns/` record training metadata and artifacts. From the same directory, run `python -m mlflow ui --backend-store-uri sqlite:///mlflow.db --host 127.0.0.1 --port 5000`. Use `MLFLOW_TRACKING_URI` for an existing tracking server. Set `RELAY_LOG_WEIGHTS=1` to log the checkpoint to that store as well.

To test the UI, keep the server running and run `make check-web`. Set `CHROME_PATH` if Chrome or Chromium is outside the default Linux paths. The test changes the chart metric, checks mobile layouts and compares a generated answer with the accepted ONNX report.

## Release policy

Only labeled training examples update the weights. The [corpus](../data/README.md) uses 96 training, 16 validation, 32 test and 16 canary questions. The full model and the browser export must both satisfy the [configured gates](../config.toml).

| Check | Minimum |
| --- | ---: |
| Exact test accuracy | 50% |
| Corpus BLEU | 50 |
| Mean ROUGE-L F1, scaled to 100 | 60 |
| Exact canary accuracy | 50% |
| Canary accuracy minus original FLAN-T5 accuracy | 0 percentage points |

These are demonstration thresholds. The comparison model is the unmodified base checkpoint. To assess a production replacement, also compare against the currently served release using a larger, independently labeled dataset. None of the checks establish fairness or safety.

## GitHub Actions and Pages

1. In a fork, select **Settings → Pages → Source → GitHub Actions**. Enable Actions if it is disabled. Review the links in the README and `web/` to point them at your fork.
2. Trigger **Train and evaluate** from **Actions** on `main` or push a training-related change. The workflow checks Python, downloads the pinned model, compares trials and scores both formats. The FastAPI smoke test uses the actual winning weights.
3. Review **Summary** and **Artifacts**. The `tracking` artifact is retained for 30 days, `fastapi-model` for 14 days and `browser` for 90 days, subject to repository retention limits. Download candidate artifacts only from trusted runs.
4. **Publish dashboard** runs after successful training, on dashboard changes or by manual dispatch. It reads the latest approved `main` run, compiles the site, tests inference in Chrome and deploys with GitHub's Pages action. No Hugging Face write token is needed. In a fresh fork, run training first. If the model artifact has expired, run training again.

Only the Pages deployment job can write Pages or request an identity token. Dataset changes can expose questions, answers and predictions publicly. Keep secrets, customer data and private corpora out of this example.

### Investigating failures and rolling back

- A bad row or repeated question fails validation before training. Correct the data at its source.
- For a quality failure, inspect the training summary and `tracking` report if available. Compare validation curves and incorrect examples before changing training parameters. Preserve test independence.
- For a browser failure, check the second evaluation and the Chrome log. A missing runtime file or incompatible export stops publication.
- Failed releases leave the existing site intact. To replace an already published release, revert the problematic change through Git and rerun the appropriate workflow. Rebuilding may differ slightly by hardware. For an exact API rollback, restore an archived approved `fastapi-model` bundle and its matching code revision.

## FastAPI and containers

GitHub Pages serves static files. The API uses its own Python process. To reuse a trained checkpoint, download `fastapi-model` from a successful run and extract it so that `artifacts/model/` and `artifacts/report.json` exist. For local Python serving, `RELAY_ARTIFACTS` can select another artifact directory.

| Route | Behavior |
| --- | --- |
| `GET /health` | Ready status and run ID after checksum verification and model load |
| `GET /metrics` | Test scores, offline canary results and release checks |
| `POST /predict` | JSON input `{"query":"Where is my order?"}`, JSON output with `answer` and `run` |
| `GET /docs` | Interactive OpenAPI documentation |

Inputs are trimmed, limited to 300 characters and truncated to 96 tokens including the prompt. Greedy decoding emits up to 24 new tokens. Inference is serialized per process. This demo has no authentication or rate limiting. Add appropriate controls before exposing a Python server to untrusted traffic.

```bash
docker build -t relay-support .
docker run --rm -p 127.0.0.1:7860:7860 relay-support
```

The [container workflow](../.github/workflows/container.yml) builds the image on GitHub after successful training and after changes to the Docker packaging. It waits for the health endpoint, checks that whitespace-only input gets HTTP 422 and compares an actual response with a saved prediction. This is an independent verification job. The Pages deployment has its own browser test.

The [Terraform module](../infra/main.tf) builds the same image with a local Docker daemon and binds to loopback. Run these commands with Terraform 1.5+ and an approved local checkpoint. Review the plan before applying. Use one of Docker or Terraform at a time on the same port.

```bash
terraform -chdir=infra init
terraform -chdir=infra validate
terraform -chdir=infra plan
terraform -chdir=infra apply
```

To tear down only resources managed by this module, review `terraform -chdir=infra plan -destroy` before running `terraform -chdir=infra destroy`.

## Optional Hugging Face Hub and Spaces

Training reads the public base model from the Hub. Publishing a new model or a Docker Space is opt-in and separate from GitHub Pages.

1. Create a dedicated Hugging Face model repository, a Docker Space, or both. Choose visibility deliberately. The Space includes model weights, so a public Space exposes them even if the model repository is private.
2. Under GitHub **Settings → Secrets and variables → Actions**, set `HF_TOKEN` as a repository secret with write access only to the intended destinations. Set `HF_MODEL_ID` and/or `HF_SPACE_ID` as repository variables using `owner/name`. Do not commit tokens.
3. Run **Publish to Hugging Face** manually or let the next successful training run trigger it. With no destination variables, the job skips. It uses the last approved API bundle, checks its manifest and uploads an allowlist of files. For a local packaging check use `python -m deploy.publish --dry-run`.
4. Wait for the Docker Space build and check its `/health` and `/docs` routes. A successful upload confirms that the files reached the Hub. The Space builds and starts separately.

The Space uses port 7860, loads packaged weights offline and runs as a non-root user. An idle Space may sleep depending on its hosting plan.
