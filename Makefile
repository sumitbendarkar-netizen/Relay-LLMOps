PYTHON ?= python
PORT ?= 7860

.PHONY: install test train export dashboard serve track check-web demo
install:
	$(PYTHON) -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
	$(PYTHON) -m pip install -r requirements.txt

test:
	$(PYTHON) -m ruff check relay deploy tests
	$(PYTHON) -m pytest -q

train:
	$(PYTHON) -m relay.train
	$(PYTHON) -m relay.smoke

export:
	$(PYTHON) -m relay.export

dashboard:
	npm ci
	npm run build

serve:
	$(PYTHON) -m uvicorn relay.api:app --host 127.0.0.1 --port $(PORT)

track:
	$(PYTHON) -m mlflow ui --backend-store-uri sqlite:///mlflow.db --host 127.0.0.1 --port 5000

check-web:
	RELAY_URL=http://127.0.0.1:$(PORT)/ node web/check.mjs

demo:
	$(MAKE) test
	$(MAKE) train
	$(MAKE) export
	$(MAKE) dashboard
	$(MAKE) serve
