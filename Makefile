.PHONY: install build test typecheck seed dev-server dev-web clean

install:
	npm install --no-package-lock

build:
	npm run build

test:
	npm test

typecheck:
	npm run typecheck

seed:
	npm run seed

dev-server:
	npm run dev:server

dev-web:
	npm run dev:web

clean:
	rm -rf dist dist-test .next riskgraph.db
