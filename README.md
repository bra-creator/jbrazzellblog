# J Brazzell Blog

Two post types: original articles with inline uploaded photos, and standalone URL reposts. Public chronological feed, RSS, search, private draft editor and preview.

## Deploy
1. Cloudflare dashboard > Workers & Pages > Create application > Import a Git repository. Select bra-creator/jbrazzellblog, branch main.
2. Worker name jbrazzellblog; deploy command npm run deploy. Leave build command blank. D1 automatic provisioning should create jbrazzellblog-db with binding DB. If needed create D1 manually and add its database_id to wrangler.jsonc.
3. In Worker Settings > Variables and Secrets, add a Secret named ADMIN_PASSWORD (unique random ASCII password, at least 24 characters).
4. Add a text variable MICROLINK_ENABLED with value true to enable article preview lookup. This sends submitted article URLs to Microlink's public metadata service, subject to its free limits. Only submit public article URLs. Without it the repost displays a plain link card. Some publishers block previews.
5. Visit the Worker URL, then /admin. Username admin, password as configured. Use a private browser window and close it after administration; browser Basic Auth has no logout button.
6. Create a draft, write text, position your cursor, select an image, then save or publish. For reposts, paste the URL and publish. Verify that drafts are not public and images and previews display correctly.

Images are stored in D1, up to 1.5 MB each. The editor resizes larger JPEG, PNG and WebP images in the browser before uploading. GIFs retain their animation and must already fit the limit. The editor uses lightweight Markdown-style formatting and image markers rather than a full WYSIWYG editor. Save draft unpublishes an existing post. GitHub stores code, not article data; export D1 periodically. Configure rate limiting for /admin if available.

## Check locally
npm install
npm run check
npm run dev

Local secrets go in .dev.vars (git-ignored). Live deployment and end-to-end checks are required before use.
