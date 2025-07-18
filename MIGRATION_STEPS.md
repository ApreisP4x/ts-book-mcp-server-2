# Migration Steps for Persistent Client Storage

Follow these steps to migrate your existing OAuth clients to persistent storage on Railway.

## Current Client Data

Your existing clients have been saved to `data/initial-clients.json`:
- **Client 1**: `b417c0cf-3784-4830-b88f-b7a06d3b6cd1` (claudeai)
- **Client 2**: `94e4d77f-bc13-45dc-902b-31c5e2101def` (claudeai)

## Deployment Steps

### 1. Build and Test Locally (Optional)
```bash
# Test the persistent storage works
npm run build
ENABLE_PERSISTENT_STORAGE=true npm run dev:auth-server

# In another terminal, import the data
ts-node src/utils/client-data-cli.ts import data/initial-clients.json

# Verify the import
ts-node src/utils/client-data-cli.ts list
```

### 2. Deploy to Railway

```bash
# Commit and push changes
git add .
git commit -m "Add persistent OAuth client storage"
git push

# Railway will automatically deploy
```

### 3. Set Up Volume in Railway Dashboard

1. Go to your OAuth service in Railway
2. Click "Settings" tab
3. Scroll to "Volumes" section
4. Click "Add Volume"
5. Configure:
   - **Mount Path**: `/data`
   - **Volume Name**: `oauth-client-storage`
   - **Size**: 1GB

### 4. Automatic Import on First Startup

✅ **This is now automated!** The system will automatically:

1. Check for `data/initial-clients.json` on first startup
2. Import the data if found and valid
3. Save it to persistent storage
4. Log successful import

**No manual steps required** - your clients will be available immediately after deployment.

### Verification

Check Railway logs for these messages:
```
[INFO] PersistentClientStore: Found initial client data, importing automatically
[INFO] PersistentClientStore: Successfully imported initial client data
[INFO] Auth0ClientStore: Loaded clients from persistent storage
```

## Verification Steps

After migration:

1. **Check logs** for successful storage initialization:
   ```
   [INFO] PersistentClientStore: Persistent client store initialized
   [INFO] Auth0ClientStore: Loaded clients from persistent storage
   ```

2. **Test client registration** still works by registering a new client

3. **Verify persistence** by redeploying and checking clients are still there

4. **Test OAuth flow** with existing client IDs

## Rollback Plan

If something goes wrong:

1. **Disable persistence** by setting `ENABLE_PERSISTENT_STORAGE=false`
2. **Re-register clients** manually if needed
3. **Export working data** for future migration attempts

## Important Notes

⚠️ **Client Secrets**: The original client secrets are not in your provided data. The import will generate new secrets, which may break existing integrations. You may need to:

1. Update any hardcoded client secrets in your applications
2. Use the dynamic registration flow instead of hardcoded credentials
3. Re-register clients if needed

✅ **Client IDs**: The client IDs will be preserved, so existing integrations should continue working.

## Next Steps

1. Deploy the code changes
2. Set up the Railway volume
3. Import the client data
4. Test the OAuth flow
5. Monitor for any issues

Let me know if you'd like me to implement the pre-seeding approach or if you have any questions about the migration process!