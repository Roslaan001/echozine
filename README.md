# EchoZine

**A voice-led story studio for the moments a photo cannot hold on its own.**

EchoZine helps independent visual storytellers shape photos, words, and recorded narration into short, scene-by-scene web stories. Readers can follow the scenes, listen to the creator’s voice, and leave a text or voice note pinned to a specific moment.

## The problem

Photos and voice memos often live in separate apps. Turning them into a story people can move through usually means editing a video, learning a timeline, and exporting another large file. EchoZine offers a lighter format for a personal story: a creator’s words, images, and voice arranged as scenes, shared with one link.

## Try EchoZine

- **Live preview:** [echozine-proto on AWS Amplify](https://preview-sn6u--echozine-proto.amplify.app)
- **Source:** [github.com/Roslaan001/echozine](https://github.com/Roslaan001/echozine)
- **Category:** Personal Expression (`#personal-expression`)

The Kyoto, Lagos, Lisbon, and New York examples are fictional, illustrative demos, not recorded interviews or claims about real people. Use stories, images, and recordings you have permission to share.

## How it works

1. Write a short memory. EchoZine arranges the sentences into scenes.
2. Add up to six optimized photos, choose a generated ambient sound, and optionally record a short narration.
3. Create an account and publish the story. Amplify stores public stories and their scene data in managed PostgreSQL.
4. Share the story link. Readers can add a text or recorded voice response pinned to a position in a scene.

Stories are public after publishing. Readers can open the link without an account; publishing and leaving a lasting response require sign-in. The preview includes a fictional sample story.

## Built with

- HTML, CSS, and JavaScript, bundled with Vite.
- AWS Amplify Gen 3 hosting, email/password sign-in, managed PostgreSQL, and a PostgREST-compatible data API.
- Row-level security policies that let readers view public stories while restricting story changes to their authors; signed-in readers can reply to public stories.
- Browser media APIs for image compression, microphone recording, and playback; browser audio synthesis for ambient textures.

The AWS Agent Toolkit Amplify skill was installed and used to guide the Amplify Gen 3 configuration, schema, and preview deployment.

### Media and size limits

This prototype stores compressed media inside the story record rather than in separate object storage. The app limits the combined story image and narration payload to 800,000 characters and limits recorded narration to about 20 seconds. Large or unusually detailed images may still make a story too large to publish. A future storage layer should move media to object storage and keep only references in PostgreSQL.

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

The app uses AWS Amplify hosting and one Gen 3 backend. On Amplify Basic, usage is $0/month within the plan’s included allowances. The backend includes its own capacity and storage allowances; when Basic allowances are reached, affected resources pause until the next month. EchoZine uses no paid AI service or separate media storage. See [AWS Amplify pricing](https://aws.amazon.com/amplify/pricing/) for current limits.

## License

MIT. See [LICENSE](LICENSE).
