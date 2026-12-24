"""Shared text formatting and deterministic greedy decoding."""

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer


def load(source, revision=None):
    options = {"revision": revision} if revision else {"local_files_only": True}
    tokenizer = AutoTokenizer.from_pretrained(source, **options)
    model = AutoModelForSeq2SeqLM.from_pretrained(
        source, use_safetensors=True, **options
    )
    return tokenizer, model


def prompt(query):
    return "Answer this customer support question in one sentence: " + query.strip()


def encode(tokenizer, queries):
    return tokenizer(
        [prompt(q) for q in queries],
        padding=True,
        max_length=96,
        truncation=True,
        return_tensors="pt",
    )


@torch.inference_mode()
def predict(tokenizer, model, queries):
    model.eval()
    result = []
    for start in range(0, len(queries), 8):
        inputs = encode(tokenizer, queries[start : start + 8])
        ids = model.generate(**inputs, max_new_tokens=24, do_sample=False, num_beams=1)
        result.extend(tokenizer.batch_decode(ids, skip_special_tokens=True))
    return result
