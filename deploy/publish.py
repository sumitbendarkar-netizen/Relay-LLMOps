"""Stage a reviewed allowlist, then update dedicated Hugging Face repositories."""

import argparse
import os
import shutil
import tempfile
from pathlib import Path

from huggingface_hub import HfApi

from relay.release import verified_report


def stage(bundle: Path, dest: Path):
    report = verified_report(bundle)
    model = dest / "model"
    space = dest / "space"
    model.mkdir(parents=True)
    space.mkdir(parents=True)
    for name in report["files"]:
        shutil.copy2(bundle / "model" / name, model / name)
    shutil.copytree(model, space / "artifacts/model")
    for location in (model, space):
        for name in ("LICENSE", "NOTICE"):
            shutil.copyfile(name, location / name)
    shutil.copy2(bundle / "report.json", model / "report.json")
    shutil.copy2(bundle / "report.json", space / "artifacts/report.json")
    for name in (
        "Dockerfile",
        ".dockerignore",
        "requirements-api.txt",
        "relay/__init__.py",
        "relay/model.py",
        "relay/api.py",
        "relay/release.py",
    ):
        (space / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(name, space / name)
    info = f"""# Relay · Support Desk

A FLAN-T5 Small checkpoint fine-tuned on fictional store support questions.
Training commit `{report["commit"]}` and dataset `{report["dataset"]["version"]}`.

Exact match on {len(report["examples"])} test queries was {report["metrics"]["accuracy"]}%.
The offline canary scored {report["canary"]["accuracy"]}%.
This educational demo cannot retrieve orders or perform account actions.
Use only fictional questions. Do not rely on its answers for real customer service.
"""
    (model / "README.md").write_text(
        "---\nlicense: apache-2.0\nbase_model: google/flan-t5-small\nlibrary_name: transformers\npipeline_tag: text2text-generation\n---\n"
        + info
        + "\nUse the prefix `Answer this customer support question in one sentence: ` before the query. Decode greedily with up to 24 new tokens.\n"
    )
    (space / "README.md").write_text(
        "---\ntitle: Relay Support Desk\nsdk: docker\napp_port: 7860\nlicense: apache-2.0\n---\n"
        + info
        + "\nOpen /docs for the interactive API or send a JSON query to POST /predict.\n"
    )
    return report["id"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Verify and stage files without connecting to the Hub",
    )
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        release = stage(Path("artifacts"), folder)
        print("Staged", release)
        if args.dry_run:
            return
        api = HfApi(token=os.environ["HF_TOKEN"])
        for kind, env in [("model", "HF_MODEL_ID"), ("space", "HF_SPACE_ID")]:
            repo = os.getenv(env)
            if not repo:
                continue
            # The operator creates these repositories and chooses visibility.
            api.repo_info(repo_id=repo, repo_type=kind)
            api.upload_folder(
                repo_id=repo,
                repo_type=kind,
                folder_path=folder / kind,
                commit_message=f"Deploy Relay {release}",
            )


if __name__ == "__main__":
    main()
