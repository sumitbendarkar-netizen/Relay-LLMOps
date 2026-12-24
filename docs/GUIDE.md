# Relay, explained in five minutes

[Open the dashboard](https://sumitbendarkar-netizen.github.io/Relay-LLMOps/) · [Inspect a training run](https://github.com/sumitbendarkar-netizen/Relay-LLMOps/actions/workflows/pipeline.yml)

Imagine an online store that wants consistent answers to questions about orders, returns and passwords. A customer asks **“Where is my order?”**. The store wants **“Track your order in purchase history.”** Relay trains a model to produce that kind of answer, measures how well it works and publishes a version you can try.

It cannot actually look up an order or reset a password. The store, its policies and the customer messages are fictional.

## Try the dashboard

1. Start on **Overview**. Select any stage in the green panel to see the data, training settings and release decision. Select a score to see what it measures. The small charts on the score cards show validation history. The large numbers are final test results and the chosen epoch's training loss.
2. In **Experiments**, switch from training loss to validation accuracy. The model can get better at predicting its training sentences while doing worse on unseen questions. Relay saves the best validation checkpoint, even if it occurs before the last epoch.
3. In **Evaluation**, select **Miss**. Compare the actual response with the expected one. Switch from **Fine-tuned** to **Base** to see what changed. Then switch the split to **Canary queries** for the independent release check.
4. In **Playground**, enter **“I forgot my password”** and choose **Run model**. The first run downloads around 110 MB, so allow time on a slower connection. Once loaded, the model runs on your device. No API key is needed. Use fictional questions only.

## What happens after a push

```mermaid
flowchart LR
    A[Push to main] --> B[Check and fingerprint data]
    B --> C[Train two FLAN-T5 trials]
    C --> D[Choose best validation checkpoint]
    D --> E[Score test and canary queries]
    E -->|Pass| F[Check FastAPI and ONNX]
    E -->|Fail| G[Keep previous release]
    F -->|Pass| H[Publish dashboard and playground]
    F -->|Fail| G
    F -. Optional .-> I[Hugging Face Space]
```

**Fine-tuning** starts with an existing model. Google's FLAN-T5 Small already understands text. Training updates its weights using 96 question and answer pairs. This is a small, CPU-friendly model with about 77 million parameters.

**AutoML** automates the choice of training settings. Each trial uses a different learning rate, the size of the changes the optimizer makes. Relay compares six checkpoints per trial on 16 validation questions. Accuracy ranks them first, then ROUGE-L and BLEU. The first checkpoint wins an exact tie.

**MLflow** keeps the experiment record. The parent run stores the data fingerprint, Git revision, configuration and final evaluation. Each child run stores one trial's learning rate and epoch metrics.

**A release gate** is a rule the model has to pass before deployment. Relay uses 32 test queries and 16 separate canary queries. The canary is an offline check against the original model. It does not route live customer traffic.

## Reading the scores

| Metric | Meaning | Useful caution |
| --- | --- | --- |
| Accuracy | Percentage of answers matching the reference, ignoring case and whitespace | A sensible paraphrase can count as a miss |
| BLEU | Corpus-level word sequence overlap with a length penalty, on a 0–100 scale | Low for valid answers worded differently |
| ROUGE-L | Mean F1 for the longest shared ordered sequence of stemmed words, scaled to 100 | A wrong answer can still share words |
| Training loss | Average batch cross-entropy at the selected epoch | Lower is better on training examples, but check validation too |

A single test answer changes accuracy by 3.125 percentage points. A single canary answer changes it by 6.25 points. These scores describe a narrow experiment with eight repeated answer patterns. They do not predict performance on real customers. Training can vary slightly across CPU types even with a fixed seed. The dashboard shows the actual released run.

## Explain it in an interview

> I built a GitHub Actions pipeline that fine-tunes FLAN-T5 for a fictional support desk. I versioned four data splits, compared two learning rates in MLflow and selected the best validation checkpoint. The release has to pass test and canary checks twice, once for the Python model and again for compressed browser weights. Visitors can inspect errors and run the model on GitHub Pages. FastAPI serves the full model separately.

To show a change without retraining during the demo, open an existing successful run, show the quality table and download the report. For a live demonstration, commit a new training question with a verified answer to `data/train.jsonl` on `main` and watch **Train and evaluate**. Keep validation, test and canary data independent.

