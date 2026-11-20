#!/bin/bash
# Durable dev server supervisor with memory cap + auto-restart
cd /home/z/my-project
while true; do
  NODE_OPTIONS="--max-old-space-size=1536" bun run dev > dev.log 2>&1
  echo "[supervisor] dev server exited, restarting in 3s..." >> dev.log
  sleep 3
done
