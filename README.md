[![Relay LLMOps · Automated fine-tuning, evaluation and deployment](docs/relay.svg)](https://sumitbendarkar-netizen.github.io/Relay-LLMOps/)

<p align="center">
  <a href="https://sumitbendarkar-netizen.github.io/Relay-LLMOps/"><strong>Live dashboard</strong></a>
  &nbsp; · &nbsp;
  <a href="https://sumitbendarkar-netizen.github.io/Relay-LLMOps/#playground"><strong>Try the model</strong></a>
  &nbsp; · &nbsp;
  <a href="docs/GUIDE.md">Five-minute walkthrough</a>
  &nbsp; · &nbsp;
  <a href="docs/DEPLOYMENT.md">Deployment guide</a>
</p>

<p align="center">
  <a href="https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/pipeline.yml"><img alt="Training workflow" src="https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/pipeline.yml/badge.svg"></a>
  <a href="https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/pages.yml"><img alt="Pages deployment" src="https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/pages.yml/badge.svg"></a>
  <a href="https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/container.yml"><img alt="FastAPI container" src="https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/container.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-08795c"></a>
</p>

**Relay turns a change in training data into a tested language model you can run in a browser.** It fine-tunes Google's FLAN-T5 Small for a fictional store, compares checkpoints in MLflow and checks the winning model before publishing it. A second check tests the compressed model that visitors actually use.

Try **“Where is my order?”** in the [playground](https://sumitbendarkar-netizen.github.io/Relay-LLMOps/#playground). The first prediction downloads about 110 MB of weights, tokenizer and runtime. Your question stays on your device. No GPU or API key is required.

[![The public dashboard shows the winning model, training curves, test metrics and five release checks](docs/dashboard.png)](https://sumitbendarkar-netizen.github.io/Relay-LLMOps/)

## What the experiment found

[Training run 2](https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/runs/51625963280) compared 12 checkpoints. Trial 01 at epoch 5, with a learning rate of `0.0003`, matched all 16 validation answers. It matched **27 of 32** unseen test answers. Compressing the model to 8-bit weights preserved the measured scores in this run.

| Released model | Exact match | BLEU | ROUGE-L | Offline canary |
| --- | ---: | ---: | ---: | ---: |
| FLAN-T5 Small · PyTorch | 84.38% | 86.78 | 90.06 | 14/16 |
| Browser · ONNX | 84.38% | 86.78 | 90.06 | 14/16 |

**One useful failure** came from “Can I disable automatic renewal?” The model suggested updating a payment card instead of canceling the subscription. [Filter by Miss](https://sumitbendarkar-netizen.github.io/Relay-LLMOps/#evaluation) to inspect individual errors. The test set covers only eight scripted store policies. These numbers describe this dataset and do not establish general customer-service quality.

[Saved report for run 2](docs/run-2.json) · [Latest report](https://sumitbendarkar-netizen.github.io/Relay-LLMOps/report.json) · [Pages deployment](https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/runs/51626758846)

## From Git push to release

| Stage | What runs | Evidence |
| --- | --- | --- |
| Version | Validate four Git-tracked JSONL splits and reject duplicate queries | [Dataset](data/README.md) and SHA-256 manifest |
| Fine-tune | Train from one pinned Hugging Face revision with two learning rates | [Search configuration](config.toml) and MLflow child runs |
| Select | Compare validation accuracy after every epoch, breaking ties with ROUGE-L and BLEU | [Selection code](relay/train.py) |
| Evaluate | Generate answers on 32 test and 16 canary queries, then compare with the base model | [Metric and gate logic](relay/quality.py) |
| Package | Verify the checkpoint, test FastAPI, export ONNX and score it again | [Browser export](relay/export.py) |
| Deploy | Test a real prediction in Chromium, then publish the dashboard and weights to Pages | [Pages workflow](.github/workflows/pages.yml) |

A failed training or evaluation run stops promotion. The published site keeps serving the previous release. The offline canary is a separate set of questions. It uses no live traffic. [Read the workflow explanation](docs/GUIDE.md).

## Run it locally

Use Python 3.12, Node.js 22 or later, npm and Make. Allow several GB for the Python environment and checkpoints. The first run downloads the public base model from Hugging Face.

```bash
git clone https://github.com/sumitbendarkar-netizen/Relay-LLMOps.git
cd Relay-LLMOps
python3.12 -m venv .venv
source .venv/bin/activate
make install
make demo
```

Open [the local dashboard](http://127.0.0.1:7860/) or [interactive API docs](http://127.0.0.1:7860/docs). In a second activated terminal, run `make track` for [MLflow](http://127.0.0.1:5000). To run individual stages or use Windows, follow the [deployment guide](docs/DEPLOYMENT.md).

```bash
curl -X POST http://127.0.0.1:7860/predict \
  -H 'Content-Type: application/json' \
  -d '{"query":"I forgot my password"}'
```

GitHub Pages serves the dashboard and browser model. The Python API runs separately through [FastAPI](relay/api.py), [Docker](Dockerfile), [Terraform](infra/main.tf) or the optional [Hugging Face deployment](.github/workflows/hub.yml).

## Change the dataset

Add a question and canonical answer to [train.jsonl](data/train.jsonl), then push to `main`. Changes to data, training code, tests, dependencies or configuration trigger [Train and evaluate](.github/workflows/pipeline.yml). Dashboard-only changes reuse the most recent approved weights. Pull requests run [checks](.github/workflows/checks.yml) without publishing a model.

Use fictional or public data only. The Git repository, exported report, example queries, predictions and browser weights are publicly accessible.

## License

[Apache 2.0](LICENSE). See [NOTICE](NOTICE) and the [original FLAN-T5 Small model card](https://huggingface.co/google/flan-t5-small).
