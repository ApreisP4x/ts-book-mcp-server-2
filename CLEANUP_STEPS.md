# Cleanup Steps After Successful Deployment

After confirming the persistent storage is working on Railway, follow these steps to clean up the temporary migration files.

## Files to Remove

1. **`data/initial-clients.json`** - Temporary migration data (contains sensitive client info)
2. **`MIGRATION_STEPS.md`** - Migration guide (no longer needed)
3. **`CLEANUP_STEPS.md`** - This file (after cleanup is complete)

## Cleanup Commands

```bash
# Remove temporary migration files
rm data/initial-clients.json
rm MIGRATION_STEPS.md
rm CLEANUP_STEPS.md

# Remove empty data directory if no other files
rmdir data 2>/dev/null || true

# Commit the cleanup
git add .
git commit -m "Remove temporary migration files after successful deployment"
git push
```

## Verification Before Cleanup

Before removing the files, ensure:

1. ✅ Railway deployment is successful
2. ✅ Volume is attached and working
3. ✅ Logs show successful client import:
   ```
   [INFO] PersistentClientStore: Successfully imported initial client data
   ```
4. ✅ OAuth flow works with existing client IDs
5. ✅ Clients persist after a test redeployment

## Files to Keep

- `src/auth/persistent-client-store.ts` - Core persistent storage
- `src/auth/auth0-client-store.ts` - Updated client store
- `src/utils/client-data-cli.ts` - CLI management tool
- `docs/PERSISTENT_CLIENT_STORAGE.md` - Documentation
- `railway-oauth.toml` - Railway configuration with volume

## Post-Cleanup

After cleanup:
- The auto-import code will harmlessly check for the missing file and continue normally
- Your clients will continue to persist from the Railway volume
- You can use the CLI tool for future client management

## Security Note

⚠️ **Important**: The `data/initial-clients.json` file contains client secrets (even if temporary). Make sure to remove it to avoid accidentally committing sensitive data to your repository.