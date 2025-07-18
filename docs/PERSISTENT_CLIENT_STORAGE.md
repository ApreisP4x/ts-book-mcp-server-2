# Persistent OAuth Client Storage for Railway

This guide explains how to set up and use persistent storage for OAuth client registrations when deploying to Railway.

## Overview

By default, the OAuth server stores client registrations in memory, which means all registered clients are lost when the server restarts or redeploys. With persistent storage enabled, client registrations are saved to disk and survive deployments.

## How It Works

1. **File-Based Storage**: Client data is stored as JSON files on disk
2. **Railway Volumes**: Uses Railway's persistent volume feature to maintain data across deployments
3. **Automatic Backups**: Creates periodic backups to prevent data loss
4. **Graceful Fallback**: If persistence fails, the server continues with in-memory storage

## Railway Setup

### 1. Create a Volume in Railway

In your Railway project dashboard:

1. Go to your OAuth service
2. Click on "Settings" tab
3. Scroll to "Volumes" section
4. Click "Add Volume"
5. Configure:
   - Mount Path: `/data`
   - Volume Name: `oauth-client-storage` (or any name you prefer)
   - Size: 1GB (adjust based on your needs)

### 2. Deploy with Volume Configuration

The `railway-oauth.toml` file already includes the volume configuration:

```toml
[volumes]
"/data" = "oauth-client-storage"

[env]
CLIENT_STORE_PATH = "/data/clients"
ENABLE_PERSISTENT_STORAGE = "true"
```

### 3. Environment Variables

These are automatically set in `railway-oauth.toml`, but you can override them in Railway dashboard:

- `ENABLE_PERSISTENT_STORAGE`: Set to `"true"` to enable persistence
- `CLIENT_STORE_PATH`: Path where client data is stored (default: `/data/clients`)

## Local Development

For local development, persistence is optional. To enable it:

```bash
# Create local data directory
mkdir -p ./data/clients

# Set environment variables
export ENABLE_PERSISTENT_STORAGE=true
export CLIENT_STORE_PATH=./data/clients

# Run the OAuth server
npm run dev:auth-server
```

## Data Management

### CLI Utility

Use the provided CLI tool to manage client data:

```bash
# Show statistics
ts-node src/utils/client-data-cli.ts stats

# Export all clients to a file
ts-node src/utils/client-data-cli.ts export clients-backup.json

# Import clients from a file
ts-node src/utils/client-data-cli.ts import clients-backup.json

# List all registered clients
ts-node src/utils/client-data-cli.ts list

# Create a manual backup
ts-node src/utils/client-data-cli.ts backup

# Use custom storage path
ts-node src/utils/client-data-cli.ts stats --path /custom/path
```

### Data Structure

Client data is stored in the following structure:

```
/data/clients/
├── clients.json          # Main client registry
├── backups/             # Automatic backups
│   ├── clients-2025-01-17T12-00-00Z-periodic.json
│   ├── clients-2025-01-17T13-00-00Z-periodic.json
│   └── ...
└── .lock                # File lock (for future use)
```

### Backup Strategy

- **Automatic Backups**: Created every hour
- **Manual Backups**: Created on-demand using CLI
- **Pre-Operation Backups**: Created before imports or when corruption is detected
- **Retention**: Keeps last 10 backups (configurable)

## Migration from In-Memory

If you have existing clients in memory that you want to persist:

1. **Before enabling persistence**, export current clients:
   ```bash
   # Connect to your running server and export data
   curl https://your-oauth-server.up.railway.app/admin/export > clients.json
   ```

2. **Enable persistence** in Railway environment variables

3. **Import the data** after redeployment:
   ```bash
   ts-node src/utils/client-data-cli.ts import clients.json
   ```

## Monitoring

The OAuth server logs persistence-related events:

- Client registration persistence
- Storage initialization
- Backup creation
- Error recovery

Check logs in Railway dashboard for:
```
[INFO] PersistentClientStore: Persistent client store initialized
[INFO] Auth0ClientStore: Loaded clients from persistent storage
[INFO] PersistentClientStore: Created backup: clients-2025-01-17T12-00-00Z-periodic.json
```

## Troubleshooting

### Common Issues

1. **"Failed to initialize persistent storage"**
   - Check that the volume is properly mounted in Railway
   - Verify the mount path matches `CLIENT_STORE_PATH`
   - Check file permissions in the container

2. **"Failed to persist client registration"**
   - Check available disk space on the volume
   - Verify write permissions to the data directory
   - Check Railway logs for detailed error messages

3. **Clients not persisting across deployments**
   - Ensure `ENABLE_PERSISTENT_STORAGE=true` is set
   - Verify the volume is attached to the correct service
   - Check that the volume mount path is correct

### Recovery Options

1. **From Backups**:
   ```bash
   # List available backups
   ls /data/clients/backups/
   
   # Restore from a specific backup
   cp /data/clients/backups/clients-[timestamp].json /data/clients/clients.json
   ```

2. **From Export**:
   ```bash
   # If you have an export file
   ts-node src/utils/client-data-cli.ts import backup.json --replace
   ```

3. **Force Fresh Start**:
   ```bash
   # Remove corrupted data (last resort)
   rm /data/clients/clients.json
   # Server will create fresh file on next start
   ```

## Security Considerations

1. **Access Control**: The `/data` directory is only accessible within your Railway service
2. **Backup Security**: Backups contain client secrets - handle exports with care
3. **Transport Security**: Always use HTTPS when transferring client data
4. **Volume Encryption**: Railway volumes are encrypted at rest

## Performance Impact

- **Minimal Overhead**: Writes are debounced (1 second delay)
- **Async Operations**: Storage operations don't block OAuth flows
- **Memory Efficiency**: No change to memory usage patterns
- **Startup Time**: Slight increase (<100ms) to load existing clients

## Best Practices

1. **Regular Exports**: Periodically export data for off-site backup
2. **Monitor Disk Usage**: Check volume usage in Railway dashboard
3. **Test Recovery**: Practice recovery procedures before you need them
4. **Update Documentation**: Document your backup/recovery procedures
5. **Version Control**: Don't commit client data files to git

## Future Enhancements

Potential improvements for production use:

1. **Database Backend**: PostgreSQL/MySQL for better scalability
2. **Encryption**: Encrypt client secrets at rest
3. **Replication**: Multi-region data replication
4. **Audit Logging**: Track all client data modifications
5. **API Endpoints**: RESTful API for client management

---

**Note**: This persistent storage solution is suitable for small to medium deployments. For large-scale production use, consider migrating to a proper database backend.