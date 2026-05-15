# Pinpole MCP Server

Model Context Protocol (MCP) server for exporting Pinpole architecture graphs to Terraform and listing AWS service configuration specs.

**Canonical product:** [https://pinpole.cloud](https://pinpole.cloud)  
**App:** [https://app.pinpole.cloud](https://app.pinpole.cloud)

## Tools

| Tool | Description |
|------|-------------|
| `export_terraform` | Generate a Terraform project from a Pinpole `ArchitectureGraph` JSON |
| `list_aws_service_specs` | List available AWS service spec files used by the canvas |

## Quick start

```bash
npm install
npm run mcp:build
npm run mcp:start
```

Configure in Cursor / Claude Desktop (stdio):

```json
{
  "mcpServers": {
    "pinpole": {
      "command": "node",
      "args": ["/absolute/path/to/cloud-labs/mcp/dist/server.js"],
      "cwd": "/absolute/path/to/cloud-labs"
    }
  }
}
```

HTTP mode (optional):

```bash
npm run mcp:http
```

## Open source & backlinks

This directory is intended to be published as a **standalone public GitHub repository** (e.g. `pinpole/mcp-server`) with:

- MIT license
- Link in README to [pinpole.cloud](https://pinpole.cloud)
- `repository` URL in `package.json` pointing to the public repo

That gives Pinpole a credible open-source footprint for organic backlinks from MCP directories, blog posts, and integration guides.

## License

Proprietary until published — confirm license with Pinpole before making the repo public.
