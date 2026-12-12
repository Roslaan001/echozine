# EchoZine

**Turn a moment into a voice-led story that travels in one link.**

EchoZine is a web studio for independent visual storytellers. It helps a creator shape a memory from their own words, photos, and voice into a short, scene-by-scene zine. Readers can move through the scenes, hear the creator’s narration, and pin a response to a specific moment.

## Why EchoZine

Photos preserve how a moment looked; voice preserves its texture and context. Those pieces often sit in separate apps, while turning them into a short film takes time and editing skills. EchoZine offers a lighter format for people who want to tell a personal story without making a video.

The studio creates a scene outline from the creator’s text, then layers in optional images, ambient sound, narration, and spatial voice pins. A share link contains a compressed version of the story in its URL fragment. The browser opens that story locally; the app does not upload story text, photos, or audio to a story database. Anyone with the link can read and forward it. Adding a pin changes the local story; create a refreshed link to pass along that version.

## Try it

- **Live app:** [echozine-proto on AWS Amplify](https://preview-sn6u--echozine-proto.amplify.app)
- **Source:** [github.com/Roslaan001/echozine](https://github.com/Roslaan001/echozine)
- **Category:** Personal Expression (`#personal-expression`)

The sample stories are illustrative product demos, not recorded interviews. Use stories, photos, and voice recordings you have permission to share.

## Features

- Read scene-based stories with chapter navigation, narration, and generated ambient sound.
- Compose a story from text, up to six optimized photos, and an optional short voice recording.
- Add a text or voice pin at a position on a scene.
- Create a compressed, shareable URL. The browser includes the story data in the URL fragment, which is not sent as part of the page request.
- Use the reader and studio on desktop or mobile.

Large media can make a story link too long to share. EchoZine caps the encoded link and explains when to reduce media or narration. The tradeoff is deliberate: there is no account, server database, or story-storage bill in this version.

## Built with

- HTML, CSS, and JavaScript, bundled with Vite.
- AWS Amplify Gen 3 hosting for the live web app.
- Browser media APIs for image compression, microphone recording, and audio playback.
- Browser gzip streams for portable story links.

The app’s hosting configuration was created and deployed with the AWS Agent Toolkit Amplify skill installed in the local toolkit. The skill was used to guide the Amplify Gen 3 project configuration and preview deployment.

## Run locally

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Microphone recording requires browser permission and a secure context such as `localhost` or HTTPS. Build the static production site with:

```sh
npm run build
```

The build output is `dist/`. Amplify Gen 3 preview deployments use `amplify.jsonc`.

## License

MIT. See [LICENSE](LICENSE).
