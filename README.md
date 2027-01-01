# EchoZine

**A voice-led story studio for the moments a photo cannot hold on its own.**

EchoZine helps independent visual storytellers shape photos, words, and recorded narration into short, scene-by-scene web stories. Readers can follow the scenes, listen to the creator’s voice, and leave a text or voice note pinned to a specific moment.

The distinctive interaction is the **scene pin**. A reply keeps its scene and position, so the reader can respond to a detail in the story instead of leaving a context-free comment. See [ARCHITECTURE.md](ARCHITECTURE.md) for the data flow and access boundaries.

## The problem

Photos and voice memos often live in separate apps. Turning them into a story people can move through usually means editing a video, learning a timeline, and exporting another large file. EchoZine offers a lighter format for a personal story: a creator’s words, images, and voice arranged as scenes, shared with one link.

## Try EchoZine

- **Production:** [EchoZine](https://echozine.amplify.app)
- **Source:** [github.com/Roslaan001/echozine](https://github.com/Roslaan001/echozine)

The app starts without prefilled stories. Use stories, images, and recordings you have permission to share.

## How it works

1. Write a short memory. EchoZine arranges the sentences into scenes.
2. Add up to six optimized photos, choose a generated ambient sound, and optionally record a short narration.
3. Create an account and choose whether the story is public or private. Amplify stores each saved story and its scene data in managed PostgreSQL.
4. Share the story link. Readers can add a text or recorded voice response pinned to a position in a scene.

Public stories can be opened by anyone with the link. Private stories are available to their signed-in owner and can also be shared through a limited-access link. A creator can set a 1-hour, 1-day, or 7-day expiry, allow two or three successful unlocks, or bind a one-use link to a recipient's verified email. The creator copies and sends invite links themselves. Links can also require an optional passphrase. Each successful unlock uses one opening. The link secret is stored only as a SHA-256 hash, passphrases are stored as salted scrypt hashes, and private story data is served through the media API after it validates a short-lived viewing session. Existing private links can be revoked from Settings. The open limit counts successful unlocks, so it limits uses rather than proving how many distinct people viewed a story.

Story Studio autosaves a draft in the current browser, including compressed photos and recorded narration, and restores it when the creator returns to that browser. Draft data stays local until the creator saves a story. Creators can add a text transcript for narration, which readers can expand below the audio player.

Saving a story and leaving a lasting response require a verified email account and a password of at least 9 characters. Password reset is available from the sign-in panel. Signed-in readers can report a public story once. Reports appear in the EchoZine moderation queue and to the story owner. Moderators can review reports and make stories private. Settings supports account deletion, including the account's stories, replies, and uploaded media. Stories open from a creator's link.

The public [privacy notice](https://echozine.amplify.app/privacy.html) and [terms](https://echozine.amplify.app/terms.html) describe the service. For support or safety concerns, email [abdulsomad005@gmail.com](mailto:abdulsomad005@gmail.com).

## Built with

- HTML, CSS, and JavaScript, bundled with Vite.
- AWS Amplify Gen 3 hosting, email/password sign-in, managed PostgreSQL, and a PostgREST-compatible data API.
- A private S3 bucket for story images and narration, accessed through a small presigned upload API.
- A server-only private-sharing API with atomic open-count enforcement, expiry, revocation, passphrase checks, and short-lived sessions for private story content and media.
- Verified-email invitations that use Amplify Auth identity claims and row-level security to restrict an invite to the recipient's verified address.
- Row-level security policies that let readers view public stories while restricting story changes to their authors; signed-in readers can reply to public stories.
- Browser media APIs for image compression, microphone recording, and playback; browser audio synthesis for ambient textures.

## Quality checks

Run the focused regression tests and production build before deploying:

```sh
npm test
npm run build
```

The automated tests cover recovery from expired narration and scene-photo URLs, and confirm that stories without uploaded narration do not request media URLs. Preview deployment checks confirmed the new migration and API guards. A browser smoke check verified that an unsaved draft survives a reload. The signed-in invitation and story publishing paths still need an authenticated preview test.

The AWS Agent Toolkit Amplify skill was installed and used to guide the Amplify Gen 3 configuration, schema, and preview deployment.

### Media and size limits

Each image, narration, or scene-reply voice note upload is limited to 10 MB. The app stores media asset IDs in PostgreSQL and keeps the objects in a private S3 bucket; the media API issues short-lived upload and playback URLs. Recorded narration and reply voice notes are limited to about 20 seconds. Story deletion first makes the story private, then removes attached S3 objects and metadata before deleting the story and replies.

To provision the preview bucket and presigning API, then deploy the frontend and media-table migration to the Amplify preview environment, run `infra/media-api/deploy-preview.sh` with AWS credentials for the EchoZine account. The script deploys the API and S3 bucket in `us-east-2`, sets the preview API URL, and deploys the app. It limits browser access to the EchoZine preview origin. Set `ECHOZINE_ALLOWED_ORIGIN` to an exact HTTPS origin when using another host.

For production deployments, run `infra/media-api/deploy-production.sh` with AWS credentials for the EchoZine account. It provisions a separate private media bucket and API, allows the production origin, and redeploys production with the API URL.

## Run locally

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

The browser studio can create a local preview. Sign-in and database publishing require an Amplify Gen 3 backend. To run one locally, configure Docker and use `aws amplifygen3 local run`; to build the static frontend, run:

```sh
npm run build
```

Amplify’s build service injects `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` into the Vite build for the browser client. The publishable key is intended for client use; row-level security enforces data access.

## Cost

The app uses AWS Amplify hosting and one Gen 3 backend, plus an S3 bucket and a small API for private media uploads and playback. AWS charges depend on the selected plan and actual storage, request, and data-transfer usage; review current [AWS Amplify pricing](https://aws.amazon.com/amplify/pricing/) and [Amazon S3 pricing](https://aws.amazon.com/s3/pricing/) before a public launch. EchoZine uses no paid AI generation service.

## License

MIT. See [LICENSE](LICENSE).
