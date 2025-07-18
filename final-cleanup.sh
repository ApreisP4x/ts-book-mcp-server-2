#!/bin/bash
# Final cleanup script - run after confirming persistence works

echo "🧹 Removing temporary client data file..."
rm data/initial-clients.json

echo "🗂️ Removing empty data directory..."
rmdir data 2>/dev/null || true

echo "📦 Staging changes..."
git add .

echo "💾 Committing cleanup..."
git commit -m "Final cleanup: remove temporary client data after successful persistence

Persistent storage is confirmed working on Railway.
Client IDs now persist across deployments via Railway volume.

🤖 Generated with [Claude Code](https://claude.ai/code)

Co-Authored-By: Claude <noreply@anthropic.com>"

echo "✅ Ready to push! Run: git push"