#!/bin/sh

npm run build && git add . && git commit -m "deploy-script" && git push origin main
