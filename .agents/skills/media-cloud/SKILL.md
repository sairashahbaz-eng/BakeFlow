---
name: media-cloud
description: "Configure Cloudflare Vite Worker bindings, image handling and deployment checks."
---

# media-cloud

Read docs/DEPLOY.md. Distinguish local and remote resources, check the active project and keep secrets outside source control. Use DB and MEDIA bindings. Inspect MIME, bytes, size and ownership before writing. Stream public and private media through separate checks. Test a broken upload and orphan cleanup locally. For a release verify the build and dry run first. Change remote resources only on an explicit deployment request. Record the environment, migrations, smoke checks and fallback version without credentials.

