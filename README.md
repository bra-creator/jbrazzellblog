# Insert title here - the blog of J B Razzell

Two post types: original articles with inline uploaded photos, and standalone URL reposts. Public chronological feed, RSS, search, private draft editor and preview.

## Deploy
1. Cloudflare dashboard > Workers & Pages > Create application > Import a Git repository. Select bra-creator/jbrazzellblog, branch main.
2. Worker name jbrazzellblog; deploy command npm run deploy. Leave build command blank. D1 automatic provisioning should create jbrazzellblog-db with binding DB. If needed create D1 manually and add its database_id to wrangler.jsonc.
3. In Worker Settings > Variables and Secrets, add a Secret named ADMIN_PASSWORD (unique random ASCII password, at least 24 characters).
4. Add a text variable MICROLINK_ENABLED with value true to enable article preview lookup. This sends submitted article URLs to Microlink's public metadata service, subject to its free limits. Only submit public article URLs. Without it the repost displays a plain link card. Some publishers block previews.
5. Visit the Worker URL, then /admin. Username admin, password as configured. Use a private browser window and close it after administration; browser Basic Auth has no logout button.
6. Create a draft, write text, position your cursor, select an image, then save or publish. For reposts, paste the URL and publish. Verify that drafts are not public and images and previews display correctly.

Images are stored in D1, up to 1.5 MB each. The editor resizes larger JPEG, PNG and WebP images in the browser before uploading. GIFs retain their animation and must already fit the limit. The visual editor supports formatted text and inline photos; older Markdown-style posts are converted on the next save. Save draft unpublishes an existing post. GitHub stores code, not article data; export D1 periodically. Configure rate limiting for /admin if available.

## Check locally
npm install
npm run check
npm run dev

Local secrets go in .dev.vars (git-ignored). Live deployment and end-to-end checks are required before use.

## Email subscriptions
The public subscription form is disabled until all four runtime settings below exist. Use a Resend account and verify a domain that you own; set up SPF/DKIM and a working reply/contact mailbox. Configure in Worker Settings > Variables and Secrets:

- RESEND_API_KEY: Secret, sending-access key restricted to the verified domain if available.
- EMAIL_FROM: Text, e.g. J B Razzell <updates@your-verified-domain.example> (replace with real verified address).
- EMAIL_CONTACT: Text, real monitored email address for replies and privacy requests.
- BLOG_URL: Text, canonical HTTPS origin of the deployed blog (no path).

Never place credentials in GitHub. Disable Resend open/click tracking for this sender if enabled. Check processor agreements and the privacy notice before opening subscriptions. Configure Cloudflare rate limiting on POST /subscribe if available; application limits confirmation requests to three per IP and 20 globally per UTC day.

The Worker cron runs each minute. New posts are queued atomically with publication, and become eligible after 30 minutes. Only subscribers who confirmed before publication are eligible. Each recipient gets a separate email; edits don't resend and draft posts aren't sent. Republishing a previously queued article does not send twice. Existing published posts are not backfilled. Delivery may be delayed by quota, errors, or backlog; the retry window ends 20 hours after publication, and delivery status is visible in /admin/subscribers. The worker processes at most eight recipients per invocation. Resend's free plan limits apply; check quota and bounces/complaints in Resend dashboard. No webhook-based bounce management is implemented yet; monitor provider suppression and remove problematic recipients as needed.

Before public launch: confirm a subscription with an address you control, publish a test update, verify no email is sent before 30 minutes, confirm receipt and unsubscribe, publish another test update and confirm the unsubscribed address receives nothing. Test that drafts and edits don't send, and that subscriber details cannot be accessed without admin authentication. Use a staging deployment or avoid publishing test content on the public blog.


## Site settings
Open /admin/settings to edit the blog title and subtitle. Defaults are the requested blog title and subtitle. Changes are stored in D1, escaped in the website and RSS, and require no redeployment. The current blog title is also used in outgoing emails. Blank subtitle hides it in the header.

## Comments
Published blog posts and reposts accept public plain-text comments with a display name, no account or email address required. Comments appear immediately. The homepage links to each post's comment section. Open /admin/comments to review and permanently delete comments. Admin authentication and same-origin checks apply to deletion. Comments are escaped, limited to 2,000 characters, and protected by a honeypot and hourly rate limits (five per IP and 100 globally). Temporary pseudonymous rate-limit records expire within two hours and are cleaned on comment submission and hourly cron. The comment database tables are created automatically. Test comment submission, rendering, and deletion on the deployed site; verify anonymous requests cannot delete comments and draft posts do not accept comments.

## Visual editor and iPhone sharing
Use the administration dashboard to create a blog post. The visual editor supports headings, emphasis, lists, quotations, links, undo/redo, inline images, and preview. Unsaved changes are backed up locally on the current device, not synced across devices; save drafts to sync them through D1. Pasted text is plain text for safety. Photos are resized when the browser supports decoding them; unsupported HEIC files may need conversion to JPEG. Existing posts remain readable. Test on iPhone Safari and desktop before relying on it for long articles.

To share an article from iPhone, create a shortcut named Repost to my blog, enable Show in Share Sheet, receive URLs and Safari webpages, extract URLs from Shortcut Input, URL Encode the first URL, then use a Text action containing https://jbrazzellblog.barnie-razzell.workers.dev/admin/share?url= followed by the URL-encoded variable. Add Open URLs with the Text output. The page requires the normal admin login and an explicit Publish repost or Save draft action. GET never publishes content. Some apps do not expose public article URLs; those cannot be reposted directly. No password is stored in the shortcut.
